const { query } = require('../../config/db.config');
const logger = require('../../utils/logger');
const { getIO } = require('../../config/socket.config');

const TRUST_SCORE_EVENTS = {
  // Increases
  HELPED_SUCCESSFULLY: { amount: +10, reason: 'Helped a peer successfully' },
  RECEIVED_5_STAR: { amount: +5, reason: 'Received 5-star rating' },
  RECEIVED_4_STAR: { amount: +3, reason: 'Received 4-star rating' },
  QUICK_RESPONSE: { amount: +3, reason: 'Responded within 5 minutes' },
  HELPED_CRITICAL: { amount: +15, reason: 'Helped with critical urgency request' },
  CONSISTENT_HELPER: { amount: +5, reason: 'Helped 5+ people this week' },

  // Decreases
  WARNING_RECEIVED: { amount: -2, reason: 'Safety warning received' },
  CONTENT_REMOVED: { amount: -4, reason: 'Content removed by moderator' },
  SUSPENSION: { amount: -6, reason: 'Account suspended for violation' },
  UNRESPONSIVE: { amount: -2, reason: 'Did not respond to matched request' },
  NEGATIVE_FEEDBACK: { amount: -3, reason: 'Received negative feedback' }
};

/**
 * Trust Service — Handles reputation, badges, and rankings.
 */
class TrustService {
  /**
   * Main entry point for triggering score changes
   */
  async handleTrustEvent(userId, eventType) {
    const event = TRUST_SCORE_EVENTS[eventType];
    if (!event) return;
    const componentOnlyEvents = ['HELPED_SUCCESSFULLY', 'RECEIVED_5_STAR', 'RECEIVED_4_STAR'];
    if (componentOnlyEvents.includes(eventType)) return;

    if (['WARNING_RECEIVED', 'CONTENT_REMOVED', 'SUSPENSION'].includes(eventType)) {
      await query(`
        INSERT INTO trust_score_components (user_id, violation_count)
        VALUES (?, 1)
        ON DUPLICATE KEY UPDATE violation_count = violation_count + 1
      `, [userId]);
    } else {
      await query(`
        INSERT INTO trust_score_components (user_id, event_adjustment)
        VALUES (?, ?)
        ON DUPLICATE KEY UPDATE event_adjustment = GREATEST(-20, LEAST(20, event_adjustment + VALUES(event_adjustment)))
      `, [userId, event.amount]);
    }
    await this.recalculateTrustScore(userId, event.reason);
  }

  async updateBadgeTier(userId, newScore) {
    let newTier = 'bronze';
    if (newScore >= 80) newTier = 'platinum';
    else if (newScore >= 60) newTier = 'gold';
    else if (newScore >= 40) newTier = 'silver';

    const [current] = await query('SELECT current_tier FROM badge_tiers WHERE user_id = ?', [userId]);
    const oldTier = current.length ? current[0].current_tier : 'bronze';

    if (!current.length || oldTier !== newTier) {
      await query(`
        INSERT INTO badge_tiers (user_id, current_tier, previous_tier, tier_achieved_at)
        VALUES (?, ?, ?, NOW())
        ON DUPLICATE KEY UPDATE
          previous_tier = current_tier,
          current_tier = ?,
          tier_achieved_at = NOW()
      `, [userId, newTier, current.length ? oldTier : null, newTier]);

      // Notify user via Socket
      const io = getIO();
      if (io) {
        const [userProfile] = await query('SELECT anonymous_id FROM profiles WHERE user_id = ?', [userId]);
        const anonId = userProfile[0]?.anonymous_id;
        if (anonId) {
          io.to(anonId).emit('badge:tier_upgraded', {
            previous_tier: oldTier,
            new_tier: newTier,
            message: `Congratulations! You reached ${newTier.toUpperCase()} tier!`
          });
        }
      }
      logger.info(`User ${userId} upgraded to ${newTier} tier`);
    }
  }

  async recalculateTrustScore(userId) {
    await query('INSERT IGNORE INTO trust_score_components (user_id) VALUES (?)', [userId]);
    const [[components]] = await query('SELECT * FROM trust_score_components WHERE user_id = ?', [userId]);
    const [[activity]] = await query(`
      SELECT COUNT(*) AS resolution_count,
             AVG(TIMESTAMPDIFF(MINUTE, created_at, matched_at)) AS avg_response_time_minutes
      FROM academic_requests
      WHERE matched_helper_id = ? AND status = 'resolved' AND matched_at IS NOT NULL
    `, [userId]);
    const [[rating]] = await query(
      'SELECT AVG(rating) AS avg_rating, COUNT(*) AS rating_count FROM feedback WHERE to_user = ?',
      [userId]
    );
    const [[violations]] = await query(
      'SELECT COUNT(*) AS count FROM violation_history WHERE user_id = ?',
      [userId]
    );
    const [[profile]] = await query('SELECT trust_score, anonymous_id FROM profiles WHERE user_id = ?', [userId]);
    if (!profile) return;

    const componentRatingCount = Number(components.total_ratings_received || 0);
    const feedbackRatingCount = Number(rating.rating_count || 0);
    const ratingCount = componentRatingCount + feedbackRatingCount;
    const helpfulnessRating = ratingCount > 0
      ? ((Number(components.helpfulness_rating || 0) * componentRatingCount) +
         (Number(rating.avg_rating || 0) * feedbackRatingCount)) / ratingCount
      : 3;
    const resolutionCount = Math.max(Number(components.resolution_count || 0), Number(activity.resolution_count || 0));
    const violationCount = Math.max(Number(components.violation_count || 0), Number(violations.count || 0));
    const avgResponse = activity.avg_response_time_minutes === null || activity.avg_response_time_minutes === undefined
      ? null
      : Number(activity.avg_response_time_minutes);

    // 50-point starting score; remaining weights: helpfulness 20, resolutions 20,
    // response time 10, and violations up to a 30-point penalty.
    const helpfulnessDelta = Math.round((helpfulnessRating - 3) * 10);
    const resolutionScore = Math.min(resolutionCount * 2, 20);
    const violationPenalty = Math.min(violationCount * 10, 30);
    let responseScore = 0;
    if (avgResponse !== null && avgResponse <= 5) responseScore = 10;
    else if (avgResponse !== null && avgResponse <= 15) responseScore = 8;
    else if (avgResponse !== null && avgResponse <= 30) responseScore = 6;
    else if (avgResponse !== null && avgResponse <= 60) responseScore = 4;
    else if (avgResponse !== null && avgResponse <= 120) responseScore = 2;

    const finalScore = Math.max(0, Math.min(100, Math.round(
      50 + helpfulnessDelta + resolutionScore + responseScore - violationPenalty + Number(components.event_adjustment || 0)
    )));
    const oldScore = Number(profile.trust_score ?? 50);

    await query(`
      UPDATE trust_score_components
      SET resolution_count = ?, avg_response_time_minutes = ?, last_calculated = NOW()
      WHERE user_id = ?
    `, [resolutionCount, avgResponse, userId]);

    if (oldScore !== finalScore) {
      await query('UPDATE profiles SET trust_score = ? WHERE user_id = ?', [finalScore, userId]);
      await query(`
        INSERT INTO trust_score_history (user_id, old_score, new_score, change_amount, change_reason, change_type)
        VALUES (?, ?, ?, ?, ?, ?)
      `, [userId, oldScore, finalScore, finalScore - oldScore, 'Weighted 24-hour recalculation', finalScore > oldScore ? 'increase' : 'decrease']);
      await this.updateBadgeTier(userId, finalScore);
      const io = getIO();
      if (io && profile.anonymous_id) {
        io.to(profile.anonymous_id).emit('trust:score_changed', { badge_tier: this.getBadgeTier(finalScore) });
        io.to('admin_room').emit('trust:score_updated', { user_id: userId, badge_tier: this.getBadgeTier(finalScore) });
      }
      logger.info(`Trust score recalculated for user ${userId}: ${oldScore} -> ${finalScore}`);
    } else {
      await this.updateBadgeTier(userId, finalScore);
    }
  }

  getBadgeTier(score) {
    if (score === null || score === undefined) return null;
    if (score >= 80) return 'platinum';
    if (score >= 60) return 'gold';
    if (score >= 40) return 'silver';
    return 'bronze';
  }

  /**
   * Canonical department names used for filtering and display. Stored
   * department values are free-text, so the same department can appear as
   * "Computer Science", "computer science", "COMPUTER SCIENCE" or "CS".
   * Normalisation is presentation/filtering only; stored rows are never rewritten
   * and unknown department values are kept as stored (trimmed).
   */
  normalizeDepartment(rawDepartment) {
    const trimmed = typeof rawDepartment === 'string' ? rawDepartment.trim().replace(/\s+/g, ' ') : '';
    if (!trimmed) return 'Unassigned';
    const key = trimmed.toLowerCase();
    const canonical = {
      'computer science': 'Computer Science',
      'cs': 'Computer Science',
      'electrical engineering': 'Electrical Engineering',
      'psychology': 'Psychology',
      'student affairs': 'Student Affairs',
    };
    return canonical[key] || trimmed;
  }

  /** Trust score persisted on the profile, or null when it has never been set. */
  persistedTrustScore(value) {
    if (value === null || value === undefined || value === '') return null;
    const score = Number(value);
    return Number.isFinite(score) ? score : null;
  }

  /**
   * Build the aggregate student query for a month.
   *
   * Completed help is counted from academic_requests rows that reached a
   * terminal state (`resolved` or `closed` with a resolution timestamp); the
   * only completed request in the live data is stored as `closed` even though
   * it has `resolved_at`. Ratings come from both feedback tables that record
   * helper ratings: `helper_feedback` (academic request resolution) and
   * `feedback` (accepted chat sessions). Only rows belonging to the requested
   * month are included.
   */
  buildLeaderboardAggregateQuery(monthYear, department) {
    const canonicalDept = department ? this.normalizeDepartment(department) : null;
    const normalizedDeptSql = `
      CASE
        WHEN p.department IS NULL OR TRIM(p.department) = '' THEN 'Unassigned'
        WHEN LOWER(TRIM(p.department)) IN ('computer science', 'cs') THEN 'Computer Science'
        WHEN LOWER(TRIM(p.department)) = 'electrical engineering' THEN 'Electrical Engineering'
        WHEN LOWER(TRIM(p.department)) = 'psychology' THEN 'Psychology'
        WHEN LOWER(TRIM(p.department)) = 'student affairs' THEN 'Student Affairs'
        ELSE TRIM(p.department)
      END
    `;
    const departmentFilter = canonicalDept ? ` AND (${normalizedDeptSql}) = ?` : '';

    const sql = `
      SELECT
        u.id AS user_id,
        p.id AS profile_id,
        p.anonymous_id,
        (${normalizedDeptSql}) AS department,
        p.trust_score,
        (
          SELECT COUNT(*)
          FROM academic_requests ar
          WHERE ar.matched_helper_id = u.id
            AND ar.status IN ('resolved', 'closed')
            AND ar.resolved_at IS NOT NULL
            AND DATE_FORMAT(ar.resolved_at, '%Y-%m') = ?
        ) AS help_count,
        (
          SELECT AVG(r.rating) FROM (
            SELECT hf.helper_user_id AS uid, hf.rating, hf.created_at
            FROM helper_feedback hf
            UNION ALL
            SELECT f.to_user AS uid, f.rating, f.created_at
            FROM feedback f
          ) r
          WHERE r.uid = u.id
            AND r.rating IS NOT NULL
            AND DATE_FORMAT(r.created_at, '%Y-%m') = ?
        ) AS avg_rating,
        (
          SELECT COUNT(*) FROM (
            SELECT hf.helper_user_id AS uid, hf.rating, hf.created_at
            FROM helper_feedback hf
            UNION ALL
            SELECT f.to_user AS uid, f.rating, f.created_at
            FROM feedback f
          ) r
          WHERE r.uid = u.id
            AND r.rating IS NOT NULL
            AND DATE_FORMAT(r.created_at, '%Y-%m') = ?
        ) AS rating_count
      FROM users u
      JOIN profiles p ON u.id = p.user_id
      WHERE u.role = 'student'
        AND (u.is_deleted = 0 OR u.is_deleted IS NULL)
        AND (u.deletion_scheduled_at IS NULL OR u.deletion_scheduled_at > NOW())
        ${departmentFilter}
      ORDER BY trust_score DESC, help_count DESC, avg_rating DESC, p.anonymous_id ASC
    `;
    const params = [monthYear, monthYear, monthYear];
    if (canonicalDept) params.push(canonicalDept);
    return { sql, params };
  }

  /**
   * One leaderboard row per eligible student. Two users currently have duplicate
   * `profiles` rows; the row with a department, then the lowest profile id, wins.
   */
  dedupeEligibleStudents(rows) {
    const chosen = new Map();
    for (const row of rows) {
      const key = row.user_id !== undefined ? `u:${row.user_id}` : `a:${row.anonymous_id}`;
      const current = chosen.get(key);
      if (!current) {
        chosen.set(key, row);
        continue;
      }
      const currentHasDept = current.department && current.department !== 'Unassigned';
      const rowHasDept = row.department && row.department !== 'Unassigned';
      if (rowHasDept && !currentHasDept) {
        chosen.set(key, row);
      } else if (rowHasDept === currentHasDept
        && Number(row.profile_id ?? Number.MAX_SAFE_INTEGER) < Number(current.profile_id ?? Number.MAX_SAFE_INTEGER)) {
        chosen.set(key, row);
      }
    }
    return [...chosen.values()];
  }

  async updateMonthlyLeaderboard(monthYear = new Date().toISOString().slice(0, 7)) {
    const { sql, params } = this.buildLeaderboardAggregateQuery(monthYear, null);
    const [rawStudents] = await query(sql, params);
    const students = this.dedupeEligibleStudents(rawStudents);

    let rank = 0;
    let position = 0;
    let previousScore = null;

    for (const student of students) {
      position++;
      const score = this.persistedTrustScore(student.trust_score);
      if (previousScore === null || score !== previousScore) {
        rank = position;
        previousScore = score;
      }

      await query(`
        INSERT INTO monthly_leaderboard
          (user_id, anonymous_id, department, month_year, help_count, avg_rating, trust_score, rank_position)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE
          anonymous_id = VALUES(anonymous_id),
          department = VALUES(department),
          help_count = VALUES(help_count),
          avg_rating = VALUES(avg_rating),
          trust_score = VALUES(trust_score),
          rank_position = VALUES(rank_position)
      `, [student.user_id, student.anonymous_id, student.department,
          monthYear, student.help_count, student.avg_rating ?? 0,
          score, rank]);
    }

    const io = getIO();
    if (io) {
      io.emit('leaderboard:updated', { month_year: monthYear });
    }
  }

  /**
   * Normalise stored/live rows into public rows with a single consistent
   * competition rank (equal scores share a rank; the next rank skips).
   */
  formatLeaderboardRows(rows) {
    const ordered = [...rows].sort((a, b) => {
      const scoreDiff = (this.persistedTrustScore(b.trust_score) ?? -1) - (this.persistedTrustScore(a.trust_score) ?? -1);
      if (scoreDiff !== 0) return scoreDiff;
      const helpDiff = Number(b.help_count || 0) - Number(a.help_count || 0);
      if (helpDiff !== 0) return helpDiff;
      const ratingDiff = Number(b.avg_rating || 0) - Number(a.avg_rating || 0);
      if (ratingDiff !== 0) return ratingDiff;
      return String(a.anonymous_id || '').localeCompare(String(b.anonymous_id || ''));
    });

    let position = 0;
    let rank = 0;
    let previousScore = null;
    return ordered.map(row => {
      position++;
      const score = this.persistedTrustScore(row.trust_score);
      if (previousScore === null || score !== previousScore) {
        rank = position;
        previousScore = score;
      }
      const publicRow = { ...row };
      delete publicRow.user_id;
      delete publicRow.profile_id;
      delete publicRow.trust_score;
      return {
        ...publicRow,
        department: this.normalizeDepartment(row.department),
        help_count: Number(row.help_count || 0),
        avg_rating: row.avg_rating === null || row.avg_rating === undefined ? 0 : Number(row.avg_rating),
        rating_count: Number(row.rating_count || 0),
        trust_score: score,
        badge_tier: this.getBadgeTier(score),
        rank_position: rank,
      };
    });
  }

  async getLeaderboard(department = null, requestedMonth = null) {
    const currentMonth = new Date().toISOString().slice(0, 7);
    const monthYear = requestedMonth || currentMonth;
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(monthYear)) {
      const AppError = require('../../utils/AppError');
      throw AppError.badRequest('Month must use the YYYY-MM format.');
    }
    const canonicalDepartment = department ? this.normalizeDepartment(department) : null;

    // Stored monthly snapshots are the historical source of truth for a month.
    let sql = 'SELECT * FROM monthly_leaderboard WHERE month_year = ?';
    const params = [monthYear];
    if (department) {
      sql += ' AND LOWER(TRIM(department)) = LOWER(TRIM(?))';
      params.push(department);
    }
    sql += ' ORDER BY trust_score DESC, help_count DESC, avg_rating DESC, anonymous_id ASC LIMIT 100';
    const [storedRows] = await query(sql, params);

    if (storedRows.length > 0) {
      const rows = storedRows.map(row => ({ ...row, department: this.normalizeDepartment(row.department) }));
      if (canonicalDepartment) {
        return this.formatLeaderboardRows(rows.filter(row => row.department === canonicalDepartment));
      }
      return this.formatLeaderboardRows(rows);
    }

    // No snapshot exists for the requested month. Only the current month may be
    // derived live; historical months must not silently mix current scores.
    if (monthYear !== currentMonth) {
      return [];
    }

    const { sql: liveSql, params: liveParams } = this.buildLeaderboardAggregateQuery(monthYear, canonicalDepartment);
    const [rawLiveRows] = await query(liveSql, liveParams);
    const liveRows = this.dedupeEligibleStudents(rawLiveRows)
      .filter(row => !canonicalDepartment || this.normalizeDepartment(row.department) === canonicalDepartment);
    return this.formatLeaderboardRows(liveRows);
  }

  async getUserBadge(userId) {
    const [rows] = await query(`
      SELECT bt.current_tier, bt.tier_achieved_at,
        CASE
          WHEN p.trust_score >= 80 THEN 'platinum'
          WHEN p.trust_score >= 60 THEN 'gold'
          WHEN p.trust_score >= 40 THEN 'silver'
          ELSE 'bronze'
        END AS calculated_tier
      FROM profiles p
      LEFT JOIN badge_tiers bt ON p.user_id = bt.user_id
      WHERE p.user_id = ?
    `, [userId]);

    if (!rows.length) return { current_tier: 'bronze' };
    
    return {
      current_tier: rows[0].current_tier || rows[0].calculated_tier || 'bronze',
      tier_achieved_at: rows[0].tier_achieved_at
    };
  }

  async getTrustHistory(userId) {
    const [rows] = await query(
      'SELECT * FROM trust_score_history WHERE user_id = ? ORDER BY created_at DESC LIMIT 50',
      [userId]
    );
    return rows;
  }
}

module.exports = new TrustService();

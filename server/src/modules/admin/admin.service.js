const { query } = require('../../config/db.config');
const logger = require('../../utils/logger');
const { AUDIT_ACTIONS } = require('../../utils/constants');
const AppError = require('../../utils/AppError');

/**
 * AdminService — core administrative logic.
 */
class AdminService {
  /**
   * Get all users with their profile data.
   */
  async getAllUsers() {
    const [users] = await query(`
      SELECT 
        u.id, 
        u.email,
        u.role, u.is_locked, u.created_at,
        p.anonymous_id, p.department,
        COALESCE(
          bt.current_tier,
          CASE
            WHEN p.trust_score >= 80 THEN 'platinum'
            WHEN p.trust_score >= 60 THEN 'gold'
            WHEN p.trust_score >= 40 THEN 'silver'
            ELSE 'bronze'
          END
        ) AS badge_tier
      FROM users u
      LEFT JOIN (
        SELECT p1.* FROM profiles p1
        JOIN (SELECT user_id, MAX(id) as max_id FROM profiles GROUP BY user_id) p2
          ON p1.id = p2.max_id
      ) p ON u.id = p.user_id
      LEFT JOIN badge_tiers bt ON bt.user_id = u.id
      ORDER BY u.id DESC
    `);
    return users;
  }

  async getViolations() {
    const [violations] = await query(`
      SELECT 
        v.*, 
        p.anonymous_id 
      FROM violation_history v
      JOIN profiles p ON v.user_id = p.user_id
      ORDER BY v.created_at DESC
    `);
    return violations;
  }

  /**
   * Get platform audit logs.
   */
  async getAuditLogs() {
    const [logs] = await query(`
      SELECT 
        a.*, 
        p.anonymous_id 
      FROM audit_logs a
      LEFT JOIN profiles p ON a.user_id = p.user_id
      ORDER BY a.created_at DESC
    `);
    return logs;
  }

  /**
   * Aggregate platform usage statistics.
   */
  async getPlatformStats() {
    try {
      const [totalRows] = await query('SELECT COUNT(*) as total FROM users WHERE role != "super_admin"');
      const [violationRows] = await query('SELECT COUNT(*) as total FROM violation_history');

      const [activeRows] = await query(`
        SELECT COUNT(*) as total FROM users 
        WHERE last_login >= DATE_SUB(NOW(), INTERVAL 24 HOUR)
      `);
      const [matchRows] = await query(
        "SELECT COUNT(*) as total FROM academic_requests WHERE status IN ('matched', 'in_progress', 'resolved', 'closed')"
      ).catch(() => [[{ total: 0 }]]);
      const [sessionRows] = await query(
        'SELECT COUNT(*) as total FROM conversations WHERE is_active = 1'
      ).catch(() => [[{ total: 0 }]]);

      const stats = {
        total_users: totalRows[0]?.total || 0,
        active_today: activeRows[0]?.total || 0,
        total_violations: violationRows[0]?.total || 0,
        peer_matches: matchRows[0]?.total || 0,
        support_sessions: sessionRows[0]?.total || 0,
      };

      logger.info('Platform stats aggregated', stats);
      return stats;
    } catch (err) {
      logger.error('Failed to get platform stats', { error: err.message });
      return { total_users: 0, active_today: 0, total_violations: 0, peer_matches: 0, support_sessions: 0 };
    }
  }

  async getRepeatOffenders() {
    const [rows] = await query(`
      SELECT v.user_id, p.anonymous_id, p.behavior_score,
             COUNT(*) AS violation_count,
             SUM(v.severity = 'HIGH') AS high_severity_count,
             MAX(v.created_at) AS last_violation_at
      FROM violation_history v
      JOIN profiles p ON p.user_id = v.user_id
      WHERE v.created_at >= DATE_SUB(NOW(), INTERVAL 90 DAY)
      GROUP BY v.user_id, p.anonymous_id, p.behavior_score
      HAVING COUNT(*) >= 3
      ORDER BY high_severity_count DESC, violation_count DESC, last_violation_at DESC
      LIMIT 100
    `);
    if (rows.length > 0) return rows;

    // Fallback: if no violations in the last 90 days, show repeat offenders from recorded history
    const [allRows] = await query(`
      SELECT v.user_id, p.anonymous_id, p.behavior_score,
             COUNT(*) AS violation_count,
             SUM(v.severity = 'HIGH') AS high_severity_count,
             MAX(v.created_at) AS last_violation_at
      FROM violation_history v
      JOIN profiles p ON p.user_id = v.user_id
      GROUP BY v.user_id, p.anonymous_id, p.behavior_score
      HAVING COUNT(*) >= 3
      ORDER BY high_severity_count DESC, violation_count DESC, last_violation_at DESC
      LIMIT 100
    `);
    return allRows;
  }

  async getSecuritySignals() {
    const [accounts] = await query(`
      SELECT u.id AS user_id, u.email, u.failed_attempts, u.is_locked, u.lock_until,
             p.anonymous_id
      FROM users u
      LEFT JOIN profiles p ON p.user_id = u.id
      WHERE u.is_locked = 1 OR u.failed_attempts >= 3
      ORDER BY u.is_locked DESC, u.failed_attempts DESC
      LIMIT 100
    `);
    const [highSeverity] = await query(`
      SELECT COUNT(*) AS count
      FROM violation_history
      WHERE severity = 'HIGH' AND created_at >= DATE_SUB(NOW(), INTERVAL 24 HOUR)
    `);
    const [[accountCounts]] = await query(`
      SELECT COUNT(*) AS requiring_review,
             SUM(is_locked = 1) AS locked_accounts
      FROM users
      WHERE is_locked = 1 OR failed_attempts >= 3
    `);
    return {
      accounts_requiring_review: accounts,
      accounts_requiring_review_count: Number(accountCounts?.requiring_review || 0),
      locked_account_count: Number(accountCounts?.locked_accounts || 0),
      high_severity_violations_24h: Number(highSeverity[0]?.count || 0),
    };
  }

  async getPendingNoticeAppeals(status = null) {
    let sql = `
      SELECT a.id, a.post_id, a.reason, a.status, a.created_at,
             p.title, p.body, p.category, p.severity, pr.anonymous_id
      FROM notice_appeals a
      JOIN notice_posts p ON p.id = a.post_id
      LEFT JOIN profiles pr ON pr.user_id = a.user_id
    `;
    const params = [];
    if (status && status !== 'all') {
      sql += ' WHERE a.status = ?';
      params.push(status);
    } else if (!status) {
      sql += " WHERE a.status = 'pending'";
    }
    sql += ' ORDER BY a.created_at DESC';
    const [rows] = await query(sql, params);

    // If no pending appeals exist, fall back to showing recent appeals
    if (rows.length === 0 && !status) {
      const [allRows] = await query(`
        SELECT a.id, a.post_id, a.reason, a.status, a.created_at,
               p.title, p.body, p.category, p.severity, pr.anonymous_id
        FROM notice_appeals a
        JOIN notice_posts p ON p.id = a.post_id
        LEFT JOIN profiles pr ON pr.user_id = a.user_id
        ORDER BY a.created_at DESC
        LIMIT 50
      `);
      return allRows;
    }

    return rows;
  }

  async reviewNoticeAppeal(appealId, adminId, decision, note) {
    if (!['publish', 'reject'].includes(decision)) {
      throw AppError.badRequest('Decision must be publish or reject.');
    }
    const [rows] = await query(
      "SELECT post_id FROM notice_appeals WHERE id = ? AND status = 'pending'",
      [appealId]
    );
    if (!rows.length) throw AppError.notFound('Pending appeal not found.');
    await require('../notices/notices.service').reviewPost(rows[0].post_id, adminId, decision, note);
  }

  async getModerationRules() {
    const [rows] = await query(
      'SELECT id, term, severity, enabled, created_at, updated_at FROM moderation_rules ORDER BY term ASC'
    );
    return rows;
  }

  async createModerationRule(term, severity, adminId) {
    const [result] = await query(
      'INSERT INTO moderation_rules (term, severity, created_by, updated_by) VALUES (?, ?, ?, ?)',
      [term, severity, adminId, adminId]
    );
    logger.audit(AUDIT_ACTIONS.ADMIN_ACTION, {
      admin_id: adminId,
      action: 'MODERATION_RULE_CREATED',
      details: { rule_id: result.insertId, term, severity },
    });
    return result.insertId;
  }

  async updateModerationRule(ruleId, updates, adminId) {
    const [rows] = await query('SELECT id, term, severity, enabled FROM moderation_rules WHERE id = ?', [ruleId]);
    if (!rows.length) throw AppError.notFound('Moderation rule not found.');
    const term = updates.term === undefined ? rows[0].term : updates.term;
    const severity = updates.severity === undefined ? rows[0].severity : updates.severity;
    const enabled = updates.enabled === undefined ? rows[0].enabled : updates.enabled;
    await query(
      'UPDATE moderation_rules SET term = ?, severity = ?, enabled = ?, updated_by = ? WHERE id = ?',
      [term, severity, enabled ? 1 : 0, adminId, ruleId]
    );
    logger.audit(AUDIT_ACTIONS.ADMIN_ACTION, {
      admin_id: adminId,
      action: 'MODERATION_RULE_UPDATED',
      details: { rule_id: ruleId, term, severity, enabled: Boolean(enabled) },
    });
  }

  async deleteModerationRule(ruleId, adminId) {
    const [result] = await query('DELETE FROM moderation_rules WHERE id = ?', [ruleId]);
    if (!result.affectedRows) throw AppError.notFound('Moderation rule not found.');
    logger.audit(AUDIT_ACTIONS.ADMIN_ACTION, {
      admin_id: adminId,
      action: 'MODERATION_RULE_DELETED',
      details: { rule_id: ruleId },
    });
  }

  async getPolicyReviews() {
    const [rows] = await query(`
      SELECT r.id, r.review_week, r.summary, r.completed_at, u.email AS reviewer_email
      FROM policy_reviews r
      LEFT JOIN users u ON u.id = r.reviewer_id
      ORDER BY r.review_week DESC LIMIT 26
    `);
    return rows;
  }

  async recordPolicyReview(adminId, summary) {
    const [result] = await query(`
      INSERT INTO policy_reviews (review_week, reviewer_id, summary)
      VALUES (DATE_SUB(CURDATE(), INTERVAL WEEKDAY(CURDATE()) DAY), ?, ?)
      ON DUPLICATE KEY UPDATE reviewer_id = VALUES(reviewer_id), summary = VALUES(summary), completed_at = NOW()
    `, [adminId, summary]);
    logger.audit(AUDIT_ACTIONS.ADMIN_ACTION, {
      admin_id: adminId,
      action: 'WEEKLY_POLICY_REVIEW_RECORDED',
      details: { summary },
    });
    return result;
  }

  /**
   * Update a user's role.
   */
  async updateUserRole(userId, newRole, adminId, adminRole) {
    const assignableRoles = ['student', 'faculty', 'admin'];
    if (!assignableRoles.includes(newRole)) {
      throw AppError.badRequest('Only student, faculty, and admin roles can be assigned here.');
    }
    if (newRole === 'admin' && adminRole !== 'super_admin') {
      throw AppError.forbidden('Only a Super Admin can assign the Admin role.');
    }

    const [targetUsers] = await query('SELECT role FROM users WHERE id = ?', [userId]);
    if (!targetUsers.length) throw AppError.notFound('User not found.');
    if (targetUsers[0].role === 'super_admin') {
      throw AppError.forbidden('Super Admin accounts are managed by IT and cannot be changed here.');
    }

    await query('UPDATE users SET role = ? WHERE id = ?', [newRole, userId]);

    logger.audit(AUDIT_ACTIONS.ADMIN_ACTION, {
      admin_id: adminId,
      target_user_id: userId,
      action: 'UPDATE_ROLE',
      new_role: newRole
    });

    return true;
  }

  async overrideBehaviorScore(userId, newScore, justification, adminId) {
    const [rows] = await query('SELECT behavior_score FROM profiles WHERE user_id = ?', [userId]);
    if (!rows.length) throw AppError.notFound('User profile not found.');

    const oldScore = Number(rows[0].behavior_score ?? 50);
    await query('UPDATE profiles SET behavior_score = ? WHERE user_id = ?', [newScore, userId]);
    await query(
      'INSERT INTO audit_logs (user_id, admin_id, target_user_id, action, target_type, target_id, severity, details) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [
        userId,
        adminId,
        userId,
        'BEHAVIOR_SCORE_OVERRIDE',
        'user',
        String(userId),
        'MEDIUM',
        JSON.stringify({ old_score: oldScore, new_score: newScore, justification }),
      ]
    );
    return { old_score: oldScore, new_score: newScore };
  }

  async invalidateNonAdminSessions(adminId, justification) {
    const [targets] = await query(
      "SELECT id FROM users WHERE role IN ('student', 'faculty') AND COALESCE(is_deleted, 0) = 0"
    );
    for (const row of targets) {
      await query(
        'INSERT INTO blacklisted_tokens (user_id) SELECT ? FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM blacklisted_tokens WHERE user_id = ?)',
        [row.id, row.id]
      );
    }
    await query(
      'INSERT INTO audit_logs (admin_id, action, target_type, severity, details) VALUES (?, ?, ?, ?, ?)',
      [adminId, 'SECURITY_BREACH_SESSION_INVALIDATION', 'security', 'HIGH', JSON.stringify({ justification, invalidated_count: targets.length })]
    );
    return targets.length;
  }

}

module.exports = new AdminService();
const { query, pool } = require('../../config/db.config');
const logger = require('../../utils/logger');
const AppError = require('../../utils/AppError');

async function writeAdminAudit(adminId, action, targetType, targetId, severity, details) {
  await query(
    'INSERT INTO audit_logs (user_id, action, target_type, target_id, severity, details) VALUES (?, ?, ?, ?, ?, ?)',
    [adminId, action, targetType, targetId === null ? null : String(targetId), severity, JSON.stringify(details)]
  );
}

function dateCondition(column, range) {
  return range ? `${column} >= ? AND ${column} < DATE_ADD(?, INTERVAL 1 DAY)` : '';
}

function dateParams(range) {
  return range ? [range.from, range.to] : [];
}

/**
 * AdminService — core administrative logic.
 */
class AdminService {
  /**
   * Get all users with their profile data.
   */
  async getAllUsers(department = null) {
    const departmentFilter = department ? 'WHERE p.department = ?' : '';
    const [users] = await query(`
      SELECT 
        u.id, 
        u.role, u.is_locked, u.created_at,
        p.anonymous_id, p.department, p.behavior_score,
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
      ${departmentFilter}
      ORDER BY u.id DESC
    `, department ? [department] : []);
    return users;
  }

  async getViolations(department = null) {
    const departmentFilter = department ? 'AND p.department = ?' : '';
    const [violations] = await query(`
      SELECT 
        v.*, 
        p.anonymous_id 
      FROM violation_history v
      JOIN profiles p ON v.user_id = p.user_id
      WHERE 1 = 1 ${departmentFilter}
      ORDER BY v.created_at DESC
    `, department ? [department] : []);
    return violations;
  }

  /**
   * Get platform audit logs.
   */
  async getAuditLogs(department = null) {
    const departmentFilter = department ? 'WHERE scoped_profile.department = ?' : '';
    const [logs] = await query(`
      SELECT 
        a.*,
        scoped_profile.anonymous_id,
        actor_profile.anonymous_id AS actor_anonymous_id,
        actor_user.role AS actor_role,
        target_profile.anonymous_id AS target_anonymous_id,
        target_user.role AS target_role
      FROM audit_logs a
      LEFT JOIN users actor_user ON actor_user.id = a.user_id
      LEFT JOIN profiles actor_profile ON actor_profile.user_id = a.user_id
      LEFT JOIN users target_user ON LOWER(a.target_type) = 'user'
        AND a.target_id REGEXP '^[0-9]+$'
        AND target_user.id = CAST(a.target_id AS UNSIGNED)
      LEFT JOIN profiles target_profile ON target_profile.user_id = target_user.id
      LEFT JOIN profiles scoped_profile ON scoped_profile.user_id = COALESCE(
        CASE
          WHEN LOWER(a.target_type) = 'user' AND a.target_id REGEXP '^[0-9]+$'
            THEN CAST(a.target_id AS UNSIGNED)
        END,
        a.user_id
      )
      ${departmentFilter}
      ORDER BY a.created_at DESC
    `, department ? [department] : []);
    return logs;
  }

  /**
   * Aggregate platform usage statistics.
   */
  async getPlatformStats(department = null, range = null) {
    const userDepartmentFilter = department ? 'AND p.department = ?' : '';
    const userDepartmentParams = department ? [department] : [];
    const violationDepartmentFilter = department
      ? 'AND EXISTS (SELECT 1 FROM profiles p WHERE p.user_id = v.user_id AND p.department = ?)'
      : '';
    const matchDepartmentFilter = department
      ? `AND EXISTS (
          SELECT 1 FROM profiles p
          WHERE p.department = ? AND p.user_id IN (pm.requester_id, pm.matched_user_id)
        )`
      : '';
    const sessionDepartmentFilter = department
      ? 'AND (p1.department = ? OR p2.department = ?)'
      : '';
    const activityDateFilter = range
      ? dateCondition('u.last_login', range)
      : 'u.last_login >= DATE_SUB(NOW(), INTERVAL 24 HOUR)';
    const rangeDateFilter = dateCondition('v.created_at', range);
    const matchDateFilter = dateCondition('pm.created_at', range);
    const sessionDateFilter = dateCondition('c.created_at', range);

    const [totalRows] = await query(
      `SELECT COUNT(DISTINCT u.id) AS total
       FROM users u LEFT JOIN profiles p ON p.user_id = u.id
       WHERE u.role <> 'super_admin' ${userDepartmentFilter}`,
      userDepartmentParams
    );
    const [activeRows] = await query(
      `SELECT COUNT(DISTINCT u.id) AS total
       FROM users u LEFT JOIN profiles p ON p.user_id = u.id
       WHERE ${activityDateFilter} ${userDepartmentFilter}`,
      [...dateParams(range), ...userDepartmentParams]
    );
    const [violationRows] = await query(
      `SELECT COUNT(*) AS total FROM violation_history v
       WHERE 1 = 1 ${rangeDateFilter} ${violationDepartmentFilter}`,
      [...dateParams(range), ...(department ? [department] : [])]
    );
    const [matchRows] = await query(
      `SELECT COUNT(*) AS total FROM peer_matches pm
       WHERE UPPER(pm.status) = 'ACCEPTED' ${matchDateFilter} ${matchDepartmentFilter}`,
      [...dateParams(range), ...(department ? [department] : [])]
    );
    const [sessionRows] = await query(
      `SELECT COUNT(DISTINCT c.id) AS total
       FROM conversations c
       LEFT JOIN profiles p1 ON p1.user_id = c.participant_one
       LEFT JOIN profiles p2 ON p2.user_id = c.participant_two
       WHERE c.is_active = 1 ${sessionDateFilter} ${sessionDepartmentFilter}`,
      [...dateParams(range), ...(department ? [department, department] : [])]
    );

    const stats = {
      total_users: Number(totalRows[0]?.total || 0),
      active_today: Number(activeRows[0]?.total || 0),
      total_violations: Number(violationRows[0]?.total || 0),
      peer_matches: Number(matchRows[0]?.total || 0),
      support_sessions: Number(sessionRows[0]?.total || 0),
    };

    logger.info('Platform stats aggregated', stats);
    return stats;
  }

  async getRepeatOffenders(department = null) {
    const departmentFilter = department ? 'AND p.department = ?' : '';
    const params = department ? [department] : [];
    const [rows] = await query(`
      SELECT v.user_id, p.anonymous_id, p.behavior_score,
             COUNT(*) AS violation_count,
             SUM(v.severity = 'HIGH') AS high_severity_count,
             MAX(v.created_at) AS last_violation_at
      FROM violation_history v
      JOIN profiles p ON p.user_id = v.user_id
      WHERE v.created_at >= DATE_SUB(NOW(), INTERVAL 90 DAY)
        ${departmentFilter}
      GROUP BY v.user_id, p.anonymous_id, p.behavior_score
      HAVING COUNT(*) >= 3
      ORDER BY high_severity_count DESC, violation_count DESC, last_violation_at DESC
      LIMIT 100
    `, params);
    if (rows.length > 0) return rows;

    // Fallback: if no violations in the last 90 days, show repeat offenders from recorded history
    const [allRows] = await query(`
      SELECT v.user_id, p.anonymous_id, p.behavior_score,
             COUNT(*) AS violation_count,
             SUM(v.severity = 'HIGH') AS high_severity_count,
             MAX(v.created_at) AS last_violation_at
      FROM violation_history v
      JOIN profiles p ON p.user_id = v.user_id
      ${department ? 'WHERE p.department = ?' : ''}
      GROUP BY v.user_id, p.anonymous_id, p.behavior_score
      HAVING COUNT(*) >= 3
      ORDER BY high_severity_count DESC, violation_count DESC, last_violation_at DESC
      LIMIT 100
    `, params);
    return allRows;
  }

  async getSecuritySignals(department = null) {
    const departmentFilter = department ? 'AND p.department = ?' : '';
    const [accounts] = await query(`
      SELECT u.id AS user_id, u.failed_attempts, u.is_locked, u.lock_until,
             p.anonymous_id
      FROM users u
      LEFT JOIN profiles p ON p.user_id = u.id
      WHERE (u.is_locked = 1 OR u.failed_attempts >= 3) ${departmentFilter}
      ORDER BY u.is_locked DESC, u.failed_attempts DESC
      LIMIT 100
    `, department ? [department] : []);
    const violationFilter = department
      ? 'AND user_id IN (SELECT user_id FROM profiles WHERE department = ?)'
      : '';
    const [highSeverity] = await query(`
      SELECT COUNT(*) AS count
      FROM violation_history
      WHERE severity = 'HIGH' AND created_at >= DATE_SUB(NOW(), INTERVAL 24 HOUR)
      ${violationFilter}
    `, department ? [department] : []);
    const accountDepartmentFilter = department
      ? 'AND id IN (SELECT user_id FROM profiles WHERE department = ?)'
      : '';
    const [[accountCounts]] = await query(`
      SELECT COUNT(*) AS requiring_review,
             SUM(is_locked = 1) AS locked_accounts
      FROM users
      WHERE (is_locked = 1 OR failed_attempts >= 3)
      ${accountDepartmentFilter}
    `, department ? [department] : []);
    const incidentDepartmentFilter = department
      ? `AND a.action = 'AUTOMATIC_SESSION_INVALIDATION'
         AND a.target_type = 'user'
         AND a.target_id REGEXP '^[0-9]+$'
         AND EXISTS (
           SELECT 1 FROM profiles target_profile
           WHERE target_profile.user_id = CAST(a.target_id AS UNSIGNED)
             AND target_profile.department = ?
         )`
      : '';
    const [confirmedIncidents] = await query(`
      SELECT a.id, a.action, a.target_type, a.target_id, a.severity, a.details,
             a.created_at, p.anonymous_id
      FROM audit_logs a
      LEFT JOIN profiles p
        ON a.target_type = 'user'
       AND a.target_id REGEXP '^[0-9]+$'
       AND p.user_id = CAST(a.target_id AS UNSIGNED)
      WHERE a.action IN ('AUTOMATIC_SESSION_INVALIDATION', 'SECURITY_BREACH_SESSION_INVALIDATION')
        ${incidentDepartmentFilter}
      ORDER BY a.created_at DESC
      LIMIT 50
    `, department ? [department] : []);
    const suspiciousSignals = department ? [] : (await query(`
      SELECT a.id, a.action, a.severity, a.details, a.created_at
      FROM audit_logs a
      WHERE a.action = 'BREACH_SIGNAL_DETECTED'
        AND a.created_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)
      ORDER BY a.created_at DESC
      LIMIT 50
    `))[0];
    const loginDepartmentFilter = department ? 'AND p.department = ?' : '';
    const [sourceLoginAlerts] = await query(`
      SELECT COUNT(*) AS failure_count,
             COUNT(DISTINCT JSON_UNQUOTE(JSON_EXTRACT(a.details, '$.account_key_hash'))) AS targeted_accounts,
             MAX(a.created_at) AS last_attempt_at
      FROM audit_logs a
      LEFT JOIN profiles p ON p.user_id = a.user_id
      WHERE a.action = 'FAILED_LOGIN_ATTEMPT'
        AND a.created_at >= DATE_SUB(NOW(), INTERVAL 15 MINUTE)
        AND JSON_EXTRACT(a.details, '$.source_key_hash') IS NOT NULL
        ${loginDepartmentFilter}
      GROUP BY JSON_UNQUOTE(JSON_EXTRACT(a.details, '$.source_key_hash'))
      HAVING COUNT(*) >= 10
          OR COUNT(DISTINCT JSON_UNQUOTE(JSON_EXTRACT(a.details, '$.account_key_hash'))) >= 3
      ORDER BY failure_count DESC, last_attempt_at DESC
      LIMIT 50
    `, department ? [department] : []);
    const [accountLoginAlerts] = await query(`
      SELECT COUNT(*) AS failure_count,
             COUNT(DISTINCT JSON_UNQUOTE(JSON_EXTRACT(a.details, '$.source_key_hash'))) AS source_count,
             MAX(a.created_at) AS last_attempt_at
      FROM audit_logs a
      LEFT JOIN profiles p ON p.user_id = a.user_id
      WHERE a.action = 'FAILED_LOGIN_ATTEMPT'
        AND a.created_at >= DATE_SUB(NOW(), INTERVAL 15 MINUTE)
        AND JSON_EXTRACT(a.details, '$.account_key_hash') IS NOT NULL
        ${loginDepartmentFilter}
      GROUP BY JSON_UNQUOTE(JSON_EXTRACT(a.details, '$.account_key_hash'))
      HAVING COUNT(*) >= 5
          OR COUNT(DISTINCT JSON_UNQUOTE(JSON_EXTRACT(a.details, '$.source_key_hash'))) >= 3
      ORDER BY failure_count DESC, last_attempt_at DESC
      LIMIT 50
    `, department ? [department] : []);
    return {
      accounts_requiring_review: accounts,
      accounts_requiring_review_count: Number(accountCounts?.requiring_review || 0),
      locked_account_count: Number(accountCounts?.locked_accounts || 0),
      high_severity_violations_24h: Number(highSeverity[0]?.count || 0),
      suspicious_breach_signals: suspiciousSignals,
      confirmed_incidents: confirmedIncidents,
      login_anomalies: [
        ...sourceLoginAlerts.map(alert => ({
          type: 'source_spray',
          failure_count: Number(alert.failure_count),
          targeted_accounts: Number(alert.targeted_accounts),
          last_attempt_at: alert.last_attempt_at,
        })),
        ...accountLoginAlerts.map(alert => ({
          type: 'targeted_account',
          failure_count: Number(alert.failure_count),
          source_count: Number(alert.source_count),
          last_attempt_at: alert.last_attempt_at,
        })),
      ],
      login_detection_rules: {
        window_minutes: 15,
        failures_per_source: 10,
        distinct_accounts_per_source: 3,
        failures_per_account: 5,
        distinct_sources_per_account: 3,
      },
    };
  }

  async getPendingNoticeAppeals(status = null, department = null) {
    let sql = `
      SELECT a.id, a.post_id, a.reason, a.status, a.created_at,
             p.title, p.body, p.category, p.severity, pr.anonymous_id
      FROM notice_appeals a
      JOIN notice_posts p ON p.id = a.post_id
      LEFT JOIN profiles pr ON pr.user_id = p.user_id
    `;
    const params = [];
    const conditions = [];
    if (status && status !== 'all') {
      conditions.push('a.status = ?');
      params.push(status);
    } else if (!status) {
      conditions.push("a.status = 'pending'");
    }
    if (department) {
      conditions.push('pr.department = ?');
      params.push(department);
    }
    if (conditions.length) sql += ` WHERE ${conditions.join(' AND ')}`;
    sql += ' ORDER BY a.created_at DESC';
    const [rows] = await query(sql, params);

    // If no pending appeals exist, fall back to showing recent appeals
    if (rows.length === 0 && !status && !department) {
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

  async reviewNoticeAppeal(appealId, adminId, decision, note, department = null) {
    if (!['publish', 'reject'].includes(decision)) {
      throw AppError.badRequest('Decision must be publish or reject.');
    }
    const [rows] = await query(
      `SELECT a.post_id FROM notice_appeals a
       JOIN notice_posts p ON p.id = a.post_id
       LEFT JOIN profiles pr ON pr.user_id = p.user_id
       WHERE a.id = ? AND a.status = 'pending'
       ${department ? 'AND pr.department = ?' : ''}`,
      department ? [appealId, department] : [appealId]
    );
    if (!rows.length) throw AppError.notFound('Pending appeal not found.');
    await require('../notices/notices.service').reviewPost(rows[0].post_id, adminId, decision, note);
  }

  async getPendingAcademicAppeals(department = null) {
    const [rows] = await query(`
      SELECT a.id, a.request_id, a.appeal_reason, a.status, a.created_at,
             ar.title, ar.description, ar.subject, ar.ai_moderation_status,
             p.anonymous_id, p.department
      FROM request_appeals a
      JOIN academic_requests ar ON ar.id = a.request_id
      LEFT JOIN profiles p ON p.user_id = a.user_id
      WHERE a.status = 'pending'
        AND ar.ai_moderation_status IN ('hold', 'rejected')
        ${department ? 'AND p.department = ?' : ''}
      ORDER BY a.created_at ASC
    `, department ? [department] : []);
    return rows;
  }

  async reviewAcademicAppeal(appealId, adminId, decision, note, department = null) {
    if (!['approved', 'rejected'].includes(decision)) {
      throw AppError.badRequest('Decision must be approved or rejected.');
    }

    const connection = await pool.getConnection();
    let requestId;
    try {
      await connection.beginTransaction();
      const [rows] = await connection.query(
        `SELECT a.request_id, a.user_id, a.appeal_reason
         FROM request_appeals a
         JOIN academic_requests ar ON ar.id = a.request_id
         LEFT JOIN profiles p ON p.user_id = a.user_id
         WHERE a.id = ? AND a.status = 'pending'
           AND ar.ai_moderation_status IN ('hold', 'rejected')
           ${department ? 'AND p.department = ?' : ''}
         FOR UPDATE`,
        department ? [appealId, department] : [appealId]
      );
      if (!rows.length) throw AppError.notFound('Pending academic appeal not found.');
      requestId = Number(rows[0].request_id);

      const [appealUpdate] = await connection.query(
        'UPDATE request_appeals SET status = ?, reviewed_by = ?, reviewed_at = NOW() WHERE id = ? AND status = ?',
        [decision, adminId, appealId, 'pending']
      );
      if (!appealUpdate.affectedRows) throw AppError.notFound('Pending academic appeal not found.');
      await connection.query(
        'UPDATE academic_requests SET ai_moderation_status = ?, appeal_status = ? WHERE id = ?',
        [decision === 'approved' ? 'clean' : 'rejected', decision, requestId]
      );
      await connection.query(
        'UPDATE moderation_queue SET status = ?, reviewed_by = ?, reviewed_at = NOW() WHERE content_type = ? AND content_id = ? AND status = ?',
        [decision === 'approved' ? 'approved' : 'rejected', adminId, 'academic_request', requestId, 'pending']
      );
      await connection.query(
        'INSERT INTO audit_logs (user_id, action, target_type, target_id, severity, details) VALUES (?, ?, ?, ?, ?, ?)',
        [
          adminId,
          `ACADEMIC_APPEAL_${decision.toUpperCase()}`,
          'academic_request',
          String(requestId),
          'MEDIUM',
          JSON.stringify({ appeal_id: appealId, decision_note: note || null }),
        ]
      );
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }

    if (decision === 'approved') {
      await require('../academic/academic.service')._offerToNextHelper(requestId);
    }
  }

  async getModerationRules() {
    const [rows] = await query(
      'SELECT id, term, severity, enabled, created_at, updated_at FROM moderation_rules ORDER BY term ASC'
    );
    return rows;
  }

  async getModerationSettings() {
    const [rows] = await query(
      "SELECT setting_value AS ai_abuse_threshold, updated_at FROM moderation_settings WHERE setting_key = 'ai_abuse_threshold'"
    );
    return {
      ai_abuse_threshold: Number(rows[0]?.ai_abuse_threshold ?? 0.7),
      updated_at: rows[0]?.updated_at || null,
    };
  }

  async updateModerationThreshold(threshold, adminId) {
    const [previousRows] = await query(
      "SELECT setting_value FROM moderation_settings WHERE setting_key = 'ai_abuse_threshold'"
    );
    const oldThreshold = Number(previousRows[0]?.setting_value ?? 0.7);
    await query(`
      INSERT INTO moderation_settings (setting_key, setting_value, updated_by)
      VALUES ('ai_abuse_threshold', ?, ?)
      ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value),
                              updated_by = VALUES(updated_by),
                              updated_at = NOW()
    `, [threshold, adminId]);
    await writeAdminAudit(adminId, 'MODERATION_THRESHOLD_UPDATED', 'moderation_setting', 'ai_abuse_threshold', 'MEDIUM', {
      old_threshold: oldThreshold,
      new_threshold: threshold,
    });
  }

  async createModerationRule(term, severity, adminId) {
    const [result] = await query(
      'INSERT INTO moderation_rules (term, severity, created_by, updated_by) VALUES (?, ?, ?, ?)',
      [term, severity, adminId, adminId]
    );
    await writeAdminAudit(adminId, 'MODERATION_RULE_CREATED', 'moderation_rule', result.insertId, 'MEDIUM', { term, severity });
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
    await writeAdminAudit(adminId, 'MODERATION_RULE_UPDATED', 'moderation_rule', ruleId, 'MEDIUM', {
      term, severity, enabled: Boolean(enabled),
    });
  }

  async deleteModerationRule(ruleId, adminId) {
    const [result] = await query('DELETE FROM moderation_rules WHERE id = ?', [ruleId]);
    if (!result.affectedRows) throw AppError.notFound('Moderation rule not found.');
    await writeAdminAudit(adminId, 'MODERATION_RULE_DELETED', 'moderation_rule', ruleId, 'MEDIUM', {});
  }

  async getPolicyReviews() {
    const [rows] = await query(`
      SELECT r.id, r.review_week, r.summary, r.completed_at,
             COALESCE(u.email, 'Automated weekly report') AS reviewer_email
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
      ON DUPLICATE KEY UPDATE
        summary = IF(reviewer_id IS NULL, CONCAT(summary, '\n\nManual review:\n', VALUES(summary)), VALUES(summary)),
        reviewer_id = VALUES(reviewer_id),
        completed_at = NOW()
    `, [adminId, summary]);
    await writeAdminAudit(adminId, 'WEEKLY_POLICY_REVIEW_RECORDED', 'policy_review', null, 'LOW', { summary });
    return result;
  }

  async generateWeeklyPolicyReview() {
    const [[weekRow]] = await query(
      'SELECT DATE_SUB(CURDATE(), INTERVAL WEEKDAY(CURDATE()) DAY) AS review_week'
    );
    const reviewWeek = weekRow.review_week;
    const rangeParams = [reviewWeek, reviewWeek];
    const [[violations]] = await query(
      'SELECT COUNT(*) AS total FROM violation_history WHERE created_at >= ? AND created_at < DATE_ADD(?, INTERVAL 7 DAY)',
      rangeParams
    );
    const [[noticeAppeals]] = await query(
      'SELECT COUNT(*) AS total FROM notice_appeals WHERE created_at >= ? AND created_at < DATE_ADD(?, INTERVAL 7 DAY)',
      rangeParams
    );
    const [[academicAppeals]] = await query(
      'SELECT COUNT(*) AS total FROM request_appeals WHERE created_at >= ? AND created_at < DATE_ADD(?, INTERVAL 7 DAY)',
      rangeParams
    );
    const [[moderation]] = await query(
      `SELECT COUNT(*) AS submitted,
              SUM(reviewed_at >= ? AND reviewed_at < DATE_ADD(?, INTERVAL 7 DAY)) AS reviewed
       FROM moderation_queue
       WHERE created_at >= ? AND created_at < DATE_ADD(?, INTERVAL 7 DAY)`,
      [...rangeParams, ...rangeParams]
    );
    const [[policyChanges]] = await query(
      `SELECT COUNT(*) AS total FROM audit_logs
       WHERE action IN ('MODERATION_RULE_CREATED', 'MODERATION_RULE_UPDATED',
                        'MODERATION_RULE_DELETED', 'MODERATION_THRESHOLD_UPDATED')
         AND created_at >= ? AND created_at < DATE_ADD(?, INTERVAL 7 DAY)`,
      rangeParams
    );
    const summary = [
      'Automated weekly moderation report',
      `Week starting ${new Date(reviewWeek).toISOString().slice(0, 10)}`,
      `Recorded violations: ${Number(violations.total || 0)}`,
      `Notice appeals submitted: ${Number(noticeAppeals.total || 0)}`,
      `Academic appeals submitted: ${Number(academicAppeals.total || 0)}`,
      `Moderation items submitted: ${Number(moderation.submitted || 0)}`,
      `Moderation items reviewed: ${Number(moderation.reviewed || 0)}`,
      `Moderation policy changes: ${Number(policyChanges.total || 0)}`,
    ].join('\n');

    try {
      await query(
        'INSERT INTO policy_reviews (review_week, reviewer_id, summary) VALUES (?, NULL, ?)',
        [reviewWeek, summary]
      );
      logger.info('Automated weekly policy review recorded', { reviewWeek });
      return { created: true, reviewWeek };
    } catch (error) {
      if (error.code === 'ER_DUP_ENTRY') return { created: false, reviewWeek };
      throw error;
    }
  }

  /**
   * Update a user's role.
   */
  async updateUserRole(userId, newRole, adminId, adminRole, department = null) {
    const assignableRoles = ['student', 'faculty', 'department_admin'];
    if (!['admin', 'super_admin'].includes(adminRole)) {
      throw AppError.forbidden('Only authorized administrators can change roles.');
    }
    if (!assignableRoles.includes(newRole)) {
      throw AppError.badRequest('Only student, faculty, and department_admin roles can be assigned; admin accounts are provisioned outside public role management.');
    }
    if (newRole === 'department_admin' && adminRole !== 'super_admin') {
      throw AppError.forbidden('Only a Super Admin can assign the Department Admin role.');
    }
    if (newRole === 'department_admin' &&
        (typeof department !== 'string' || department.trim().length === 0 || department.trim().length > 100)) {
      throw AppError.badRequest('A valid department assignment is required for Department Admin.');
    }

    const [targetUsers] = await query('SELECT role FROM users WHERE id = ?', [userId]);
    if (!targetUsers.length) throw AppError.notFound('User not found.');
    if (targetUsers[0].role === 'super_admin') {
      throw AppError.forbidden('Super Admin accounts are managed by IT and cannot be changed here.');
    }

    if (newRole === 'department_admin') {
      const [profiles] = await query('SELECT user_id FROM profiles WHERE user_id = ?', [userId]);
      if (!profiles.length) throw AppError.notFound('User profile not found.');
      await query('UPDATE profiles SET department = ? WHERE user_id = ?', [department.trim(), userId]);
    }
    await query('UPDATE users SET role = ? WHERE id = ?', [newRole, userId]);

    await writeAdminAudit(adminId, 'UPDATE_ROLE', 'user', userId, 'MEDIUM', {
      new_role: newRole,
      department: newRole === 'department_admin' ? department.trim() : null,
    });

    return true;
  }

  async assertUserInDepartment(userId, department) {
    if (!department) return;
    const [rows] = await query(
      'SELECT user_id FROM profiles WHERE user_id = ? AND department = ?',
      [userId, department]
    );
    if (!rows.length) throw AppError.notFound('User not found.');
  }

  async overrideBehaviorScore(userId, newScore, justification, adminId, department = null) {
    const connection = await pool.getConnection();
    let oldScore;
    try {
      await connection.beginTransaction();
      const [rows] = await connection.query(
        `SELECT behavior_score FROM profiles WHERE user_id = ? ${department ? 'AND department = ?' : ''} FOR UPDATE`,
        department ? [userId, department] : [userId]
      );
      if (!rows.length) throw AppError.notFound('User profile not found.');
      oldScore = Number(rows[0].behavior_score ?? 50);
      const [updateResult] = await connection.query(
        `UPDATE profiles SET behavior_score = ? WHERE user_id = ? ${department ? 'AND department = ?' : ''}`,
        department ? [newScore, userId, department] : [newScore, userId]
      );
      if (!updateResult.affectedRows) throw AppError.notFound('User profile not found.');
      await connection.query(
        'INSERT INTO audit_logs (user_id, action, target_type, target_id, severity, details) VALUES (?, ?, ?, ?, ?, ?)',
        [
          adminId,
          'BEHAVIOR_SCORE_OVERRIDE',
          'user',
          String(userId),
          'MEDIUM',
          JSON.stringify({ old_score: oldScore, new_score: newScore, justification }),
        ]
      );
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
    return { old_score: oldScore, new_score: newScore };
  }

  async invalidateNonAdminSessions(adminId, justification) {
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const [result] = await connection.query(
        "UPDATE users SET session_version = COALESCE(session_version, 0) + 1 WHERE role IN ('student', 'faculty') AND COALESCE(is_deleted, 0) = 0"
      );
      await connection.query(
        'INSERT INTO audit_logs (user_id, action, target_type, severity, details) VALUES (?, ?, ?, ?, ?)',
        [adminId, 'SECURITY_BREACH_SESSION_INVALIDATION', 'security', 'HIGH', JSON.stringify({
          justification,
          invalidated_count: Number(result.affectedRows || 0),
        })]
      );
      await connection.commit();
      return Number(result.affectedRows || 0);
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

}

module.exports = new AdminService();
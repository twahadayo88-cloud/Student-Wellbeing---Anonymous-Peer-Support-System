const { query, pool } = require('../../config/db.config');
const safetyService = require('./safety.service');
const asyncHandler = require('../../utils/asyncHandler');
const AppError = require('../../utils/AppError');

function moderationDepartmentCondition(department) {
  if (!department) return { sql: '', params: [] };
  return {
    sql: `AND (
      (mq.content_type = 'complaint' AND EXISTS (
        SELECT 1 FROM reports scoped_report
        LEFT JOIN profiles scoped_reported ON scoped_reported.user_id = scoped_report.reported_id
        LEFT JOIN profiles scoped_reporter ON scoped_reporter.user_id = scoped_report.reporter_id
        WHERE scoped_report.id = mq.content_id
          AND COALESCE(NULLIF(TRIM(scoped_reported.department), ''), scoped_reporter.department) = ?
      ))
      OR (mq.content_type = 'notice_post' AND EXISTS (
        SELECT 1 FROM notice_posts scoped_notice
        JOIN profiles scoped_author ON scoped_author.user_id = scoped_notice.user_id
        WHERE scoped_notice.id = mq.content_id AND scoped_author.department = ?
      ))
      OR (mq.content_type NOT IN ('complaint', 'notice_post') AND EXISTS (
        SELECT 1 FROM profiles scoped_owner
        WHERE scoped_owner.user_id = mq.user_id AND scoped_owner.department = ?
      ))
    )`,
    params: [department, department, department],
  };
}

async function ensureModerationItemInDepartment(item, department) {
  if (!department) return;
  let rows;
  if (item.content_type === 'complaint') {
    [rows] = await query(
      `SELECT r.id FROM reports r
       LEFT JOIN profiles reported ON reported.user_id = r.reported_id
       LEFT JOIN profiles reporter ON reporter.user_id = r.reporter_id
       WHERE r.id = ?
         AND COALESCE(NULLIF(TRIM(reported.department), ''), reporter.department) = ?`,
      [item.content_id, department]
    );
  } else if (item.content_type === 'notice_post') {
    [rows] = await query(
      `SELECT p.id FROM notice_posts p
       JOIN profiles author ON author.user_id = p.user_id
       WHERE p.id = ? AND author.department = ?`,
      [item.content_id, department]
    );
  } else {
    [rows] = await query(
      'SELECT user_id FROM profiles WHERE user_id = ? AND department = ?',
      [item.user_id, department]
    );
  }
  if (!rows.length) throw AppError.notFound('Item not found.');
}

async function ensureModerationPenaltyTargetInDepartment(item, department) {
  if (!department || item.content_type !== 'complaint') return;
  const [rows] = await query(
    'SELECT user_id FROM profiles WHERE user_id = ? AND department = ?',
    [item.user_id, department]
  );
  if (!rows.length) throw AppError.notFound('Item not found.');
}

async function applyModerationDecision(item, adminId, decision) {
  const connection = await pool.getConnection();
  let transactionStarted = false;
  try {
    await connection.beginTransaction();
    transactionStarted = true;

    const [pendingRows] = await connection.execute(
      "SELECT id FROM moderation_queue WHERE id = ? AND status = 'pending' FOR UPDATE",
      [item.id]
    );
    if (!pendingRows.length) {
      throw AppError.conflict('This moderation item has already been reviewed.');
    }

    if (item.content_id) {
      const sourceTables = {
        notice_post: 'notice_posts',
        resource: 'resources',
        academic_request: 'academic_requests',
        message: 'chat_messages',
        complaint: 'reports',
      };
      const sourceTable = sourceTables[item.content_type];
      if (!sourceTable) {
        throw AppError.badRequest(`No moderation source handler exists for ${item.content_type}.`);
      }

      const [sourceRows] = await connection.execute(
        `SELECT id FROM ${sourceTable} WHERE id = ? FOR UPDATE`,
        [item.content_id]
      );
      if (!sourceRows.length) throw AppError.notFound('The originating content no longer exists.');

      if (decision !== 'escalated') {
        const reviewValues = {
          approved: {
            notice_post: "UPDATE notice_posts SET status = 'published', is_flagged = 0, reviewed_by = ?, reviewed_at = NOW() WHERE id = ? AND status IN ('held', 'rejected')",
            resource: "UPDATE resources SET status = 'approved', is_flagged = 0, moderation_reason = NULL, reviewed_by = ?, reviewed_at = NOW() WHERE id = ? AND status IN ('pending', 'flagged')",
            academic_request: "UPDATE academic_requests SET ai_moderation_status = 'clean' WHERE id = ? AND ai_moderation_status IN ('hold', 'rejected')",
            message: 'UPDATE chat_messages SET is_flagged = 0 WHERE id = ?',
            complaint: 'UPDATE reports SET is_flagged = 0 WHERE id = ?',
          },
          rejected: {
            notice_post: "UPDATE notice_posts SET status = 'rejected', is_flagged = 1, appeal_available = 0, reviewed_by = ?, reviewed_at = NOW() WHERE id = ?",
            resource: "UPDATE resources SET status = 'rejected', is_flagged = 1, reviewed_by = ?, reviewed_at = NOW() WHERE id = ?",
            academic_request: "UPDATE academic_requests SET ai_moderation_status = 'rejected' WHERE id = ?",
            message: 'UPDATE chat_messages SET is_flagged = 1, is_deleted = 1 WHERE id = ?',
            complaint: "UPDATE reports SET status = 'dismissed', is_flagged = 0, resolved_at = COALESCE(resolved_at, NOW()) WHERE id = ?",
          },
        };
        const statement = reviewValues[decision][item.content_type];
        const sourceParams = ['notice_post', 'resource'].includes(item.content_type)
          ? [adminId, item.content_id]
          : [item.content_id];
        const [sourceUpdate] = await connection.execute(statement, sourceParams);
        if (sourceUpdate.affectedRows !== 1) {
          throw AppError.conflict('The originating content is no longer awaiting this moderation decision.');
        }

        if (item.content_type === 'notice_post') {
          await connection.execute(
            "UPDATE notice_appeals SET status = 'reviewed' WHERE post_id = ? AND status = 'pending'",
            [item.content_id]
          );
        } else if (item.content_type === 'complaint') {
          await connection.execute(
            'INSERT INTO complaint_history (complaint_id, actor_id, action, details) VALUES (?, ?, ?, ?)',
            [
              item.content_id,
              adminId,
              decision === 'approved' ? 'COMPLAINT_MODERATION_APPROVED' : 'COMPLAINT_MODERATION_DISMISSED',
              JSON.stringify({ moderation_queue_id: item.id }),
            ]
          );
        }
      }
    }

    const [queueUpdate] = await connection.execute(
      'UPDATE moderation_queue SET status = ?, reviewed_by = ?, reviewed_at = NOW() WHERE id = ? AND status = ?',
      [decision, adminId, item.id, 'pending']
    );
    if (queueUpdate.affectedRows !== 1) {
      throw AppError.conflict('This moderation item has already been reviewed.');
    }
    await connection.execute(
      'INSERT INTO audit_logs (user_id, action, target_type, target_id, severity, details) VALUES (?, ?, ?, ?, ?, ?)',
      [
        adminId,
        `MODERATION_ITEM_${decision.toUpperCase()}`,
        'moderation_queue',
        String(item.id),
        item.ai_severity || 'MEDIUM',
        JSON.stringify({
          content_type: item.content_type,
          content_id: item.content_id,
          decision,
        }),
      ]
    );
    await connection.commit();
    transactionStarted = false;
  } catch (error) {
    if (transactionStarted) await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

/**
 * Get Moderation Queue — unified view of everything the abuse-detection service
 * flagged across chat (message), notice board (notice_post), resources, academic
 * board (academic_request), profiles, uploads, and complaints.
 * Filterable by source module (content_type) and severity.
 */
const getModerationQueue = asyncHandler(async (req, res) => {
  const conditions = [
    "mq.status = 'pending'",
    `(mq.content_type <> 'complaint' OR EXISTS (
      SELECT 1 FROM reports complaint
      WHERE complaint.id = mq.content_id
        AND complaint.level = 2 AND complaint.status = 'escalated'
    ))`,
  ];
  const params = [];
  const departmentCondition = moderationDepartmentCondition(req.departmentScope);
  if (departmentCondition.sql) conditions.push(departmentCondition.sql);
  params.push(...departmentCondition.params);

  const contentType = typeof req.query.source === 'string' ? req.query.source.trim() : '';
  if (contentType) {
    conditions.push('mq.content_type = ?');
    params.push(contentType);
  }

  const severity = typeof req.query.severity === 'string' ? req.query.severity.trim().toUpperCase() : '';
  if (['LOW', 'MEDIUM', 'HIGH'].includes(severity)) {
    conditions.push('mq.ai_severity = ?');
    params.push(severity);
  }

  const limit = Number.isInteger(Number(req.query.limit)) && Number(req.query.limit) > 0
    ? Math.min(Number(req.query.limit), 500)
    : 200;

  const [rows] = await query(
    `SELECT mq.* FROM moderation_queue mq WHERE ${conditions.join(' AND ')} ORDER BY mq.created_at DESC LIMIT ${limit}`,
    params
  );
  res.status(200).json({ success: true, data: rows });
});

/**
 * List distinct source modules and severities present in the queue (for UI filter chips).
 */
const getModerationQueueFacets = asyncHandler(async (req, res) => {
  const departmentCondition = moderationDepartmentCondition(req.departmentScope);
  const [sources] = await query(
    `SELECT mq.content_type, COUNT(*) AS count FROM moderation_queue mq
     WHERE mq.status = 'pending'
       AND (mq.content_type <> 'complaint' OR EXISTS (
         SELECT 1 FROM reports complaint
         WHERE complaint.id = mq.content_id
           AND complaint.level = 2 AND complaint.status = 'escalated'
       ))
       ${departmentCondition.sql}
     GROUP BY mq.content_type ORDER BY count DESC`,
    departmentCondition.params
  );
  const [severities] = await query(
    `SELECT mq.ai_severity, COUNT(*) AS count FROM moderation_queue mq
     WHERE mq.status = 'pending'
       AND (mq.content_type <> 'complaint' OR EXISTS (
         SELECT 1 FROM reports complaint
         WHERE complaint.id = mq.content_id
           AND complaint.level = 2 AND complaint.status = 'escalated'
       ))
       ${departmentCondition.sql}
     GROUP BY mq.ai_severity`,
    departmentCondition.params
  );
  res.status(200).json({ success: true, data: { sources, severities } });
});

/**
 * Approve Content
 */
const approveContent = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const adminId = req.user.user_id;

  const [rows] = await query('SELECT * FROM moderation_queue WHERE id = ?', [id]);
  if (!rows.length) throw new AppError('Item not found', 404);

  const item = rows[0];
  await ensureModerationItemInDepartment(item, req.departmentScope);
  await applyModerationDecision(item, adminId, 'approved');

  const [[ownerProfile]] = await query('SELECT department FROM profiles WHERE user_id = ?', [item.user_id]);
  const { emitAdminEvent } = require('../../config/socket.config');
  emitAdminEvent('admin:moderation_updated', { id: Number(id), status: 'approved' }, ownerProfile?.department);
  res.status(200).json({ success: true, message: 'Content approved' });
});

/**
 * Reject Content
 */
const rejectContent = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const adminId = req.user.user_id;

  const [rows] = await query('SELECT * FROM moderation_queue WHERE id = ?', [id]);
  if (!rows.length) throw new AppError('Item not found', 404);

  const item = rows[0];
  const { user_id, content_id, content_type, ai_severity } = item;
  await ensureModerationItemInDepartment(rows[0], req.departmentScope);
  if (content_type !== 'complaint') {
    await ensureModerationPenaltyTargetInDepartment(item, req.departmentScope);
  }
  await applyModerationDecision(item, adminId, 'rejected');

  if (content_type !== 'complaint') {
    await safetyService.escalateUser(
      user_id,
      'removal',
      `Content rejected by admin: ${item.ai_reason}`,
      content_id,
      false,
      content_type,
      ai_severity
    );
  }

  const [[ownerProfile]] = await query('SELECT department FROM profiles WHERE user_id = ?', [rows[0].user_id]);
  const { emitAdminEvent } = require('../../config/socket.config');
  emitAdminEvent('admin:moderation_updated', { id: Number(id), status: 'rejected' }, ownerProfile?.department);
  res.status(200).json({
    success: true,
    message: content_type === 'complaint'
      ? 'Complaint dismissed after moderation review'
      : 'Content rejected and user penalized',
  });
});

/**
 * Escalate Content
 */
const escalateContent = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const adminId = req.user.user_id;

  const [rows] = await query('SELECT * FROM moderation_queue WHERE id = ?', [id]);
  if (!rows.length) throw new AppError('Item not found', 404);

  const item = rows[0];
  await ensureModerationItemInDepartment(item, req.departmentScope);
  if (item.content_type === 'complaint') {
    throw AppError.badRequest('Resolve complaint moderation through the complaint workflow.');
  }
  await ensureModerationPenaltyTargetInDepartment(item, req.departmentScope);
  await applyModerationDecision(item, adminId, 'escalated');

  // Escalate to level 3 (SUSPENSION)
  await safetyService.escalateUser(
    item.user_id,
    'suspension',
    'Admin escalation from moderation queue',
    item.content_id,
    false,
    item.content_type,
    item.ai_severity
  );

  const [[ownerProfile]] = await query('SELECT department FROM profiles WHERE user_id = ?', [item.user_id]);
  const { emitAdminEvent } = require('../../config/socket.config');
  emitAdminEvent('admin:moderation_updated', { id: Number(id), status: 'escalated' }, ownerProfile?.department);
  res.status(200).json({ success: true, message: 'User suspended' });
});

/**
 * Get Escalation History
 */
const getEscalationHistory = asyncHandler(async (req, res) => {
  const page = req.query.page === undefined ? 1 : Number(req.query.page);
  const limit = req.query.limit === undefined ? 100 : Number(req.query.limit);
  const level = req.query.level === undefined ? null : String(req.query.level);
  const allowedLevels = ['warning', 'removal', 'suspension', 'identity_reveal'];
  if (!Number.isSafeInteger(page) || page < 1 ||
      !Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
    throw AppError.badRequest('Page must be positive and limit must be between 1 and 100.');
  }
  if (level && !allowedLevels.includes(level)) {
    throw AppError.badRequest('Invalid escalation level.');
  }

  const joins = req.departmentScope ? 'JOIN profiles p ON p.user_id = er.user_id' : '';
  const conditions = [];
  const params = [];
  if (req.departmentScope) {
    conditions.push('p.department = ?', "er.level <> 'identity_reveal'");
    params.push(req.departmentScope);
  }
  if (level) {
    conditions.push('er.level = ?');
    params.push(level);
  }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const [countRows] = await query(
    `SELECT COUNT(*) AS total FROM escalation_records er ${joins} ${where}`,
    params
  );
  const totalRecords = Number(countRows[0]?.total || 0);
  const totalPages = Math.ceil(totalRecords / limit);
  const offset = (page - 1) * limit;
  if (!Number.isSafeInteger(offset)) {
    throw AppError.badRequest('Page is outside the supported range.');
  }
  const [rows] = page > totalPages
    ? [[]]
    : await query(
      `SELECT er.* FROM escalation_records er ${joins} ${where}
       ORDER BY er.created_at DESC, er.id DESC LIMIT ${limit} OFFSET ${offset}`,
      params
    );

  res.status(200).json({
    success: true,
    data: {
      records: rows,
      pagination: { page, limit, totalRecords, totalPages },
    },
  });
});

/**
 * Get Low Score Users
 */
const getLowScoreUsers = asyncHandler(async (req, res) => {
  const [rows] = await query(
    `SELECT user_id, anonymous_id, behavior_score FROM profiles
     WHERE behavior_score < 30 ${req.departmentScope ? 'AND department = ?' : ''}
     ORDER BY behavior_score ASC`,
    req.departmentScope ? [req.departmentScope] : []
  );
  res.status(200).json({ success: true, data: rows });
});

module.exports = {
  getModerationQueue,
  getModerationQueueFacets,
  approveContent,
  rejectContent,
  escalateContent,
  getEscalationHistory,
  getLowScoreUsers
};

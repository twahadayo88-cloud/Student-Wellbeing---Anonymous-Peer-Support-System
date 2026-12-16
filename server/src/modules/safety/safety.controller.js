const { query } = require('../../config/db.config');
const safetyService = require('./safety.service');
const asyncHandler = require('../../utils/asyncHandler');
const AppError = require('../../utils/AppError');

/**
 * Get Moderation Queue — unified view of everything the abuse-detection service
 * flagged across chat (message), notice board (notice_post), resources, academic
 * board (academic_request), profiles, uploads, and complaints.
 * Filterable by source module (content_type) and severity.
 */
const getModerationQueue = asyncHandler(async (req, res) => {
  const conditions = [
    "status = 'pending'",
    `(content_type <> 'complaint' OR EXISTS (
      SELECT 1 FROM reports complaint
      WHERE complaint.id = moderation_queue.content_id
        AND complaint.level = 2 AND complaint.status = 'escalated'
    ))`,
  ];
  const params = [];

  const contentType = typeof req.query.source === 'string' ? req.query.source.trim() : '';
  if (contentType) {
    conditions.push('content_type = ?');
    params.push(contentType);
  }

  const severity = typeof req.query.severity === 'string' ? req.query.severity.trim().toUpperCase() : '';
  if (['LOW', 'MEDIUM', 'HIGH'].includes(severity)) {
    conditions.push('ai_severity = ?');
    params.push(severity);
  }

  const limit = Number.isInteger(Number(req.query.limit)) && Number(req.query.limit) > 0
    ? Math.min(Number(req.query.limit), 500)
    : 200;

  const [rows] = await query(
    `SELECT * FROM moderation_queue WHERE ${conditions.join(' AND ')} ORDER BY created_at DESC LIMIT ${limit}`,
    params
  );
  res.status(200).json({ success: true, data: rows });
});

/**
 * List distinct source modules and severities present in the queue (for UI filter chips).
 */
const getModerationQueueFacets = asyncHandler(async (_req, res) => {
  const [sources] = await query(
    `SELECT content_type, COUNT(*) AS count FROM moderation_queue
     WHERE status = 'pending'
       AND (content_type <> 'complaint' OR EXISTS (
         SELECT 1 FROM reports complaint
         WHERE complaint.id = moderation_queue.content_id
           AND complaint.level = 2 AND complaint.status = 'escalated'
       ))
     GROUP BY content_type ORDER BY count DESC`
  );
  const [severities] = await query(
    `SELECT ai_severity, COUNT(*) AS count FROM moderation_queue
     WHERE status = 'pending'
       AND (content_type <> 'complaint' OR EXISTS (
         SELECT 1 FROM reports complaint
         WHERE complaint.id = moderation_queue.content_id
           AND complaint.level = 2 AND complaint.status = 'escalated'
       ))
     GROUP BY ai_severity`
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
  await query(
    'UPDATE moderation_queue SET status = \'approved\', reviewed_by = ?, reviewed_at = NOW() WHERE id = ?',
    [adminId, id]
  );

  // Sync underlying source record state when applicable
  if (item.content_id) {
    if (item.content_type === 'notice_post') {
      await query(
        "UPDATE notice_posts SET status = 'published', is_flagged = 0, reviewed_by = ?, reviewed_at = NOW() WHERE id = ? AND status IN ('held', 'rejected')",
        [adminId, item.content_id]
      );
      await query("UPDATE notice_appeals SET status = 'reviewed' WHERE post_id = ? AND status = 'pending'", [item.content_id]);
    } else if (item.content_type === 'resource') {
      await query(
        "UPDATE resources SET status = 'approved', is_flagged = 0, moderation_reason = NULL, reviewed_by = ?, reviewed_at = NOW() WHERE id = ? AND status IN ('pending', 'flagged')",
        [adminId, item.content_id]
      );
    } else if (item.content_type === 'academic_request') {
      await query(
        "UPDATE academic_requests SET ai_moderation_status = 'clean' WHERE id = ? AND ai_moderation_status IN ('hold', 'rejected')",
        [item.content_id]
      );
    }
  }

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

  const { user_id, content_id, content_type } = rows[0];

  await query(
    'UPDATE moderation_queue SET status = \'rejected\', reviewed_by = ?, reviewed_at = NOW() WHERE id = ?',
    [adminId, id]
  );

  if (content_id) {
    if (content_type === 'notice_post') {
      await query(
        "UPDATE notice_posts SET status = 'rejected', appeal_available = 0, reviewed_by = ?, reviewed_at = NOW() WHERE id = ?",
        [adminId, content_id]
      );
      await query("UPDATE notice_appeals SET status = 'reviewed' WHERE post_id = ? AND status = 'pending'", [content_id]);
    } else if (content_type === 'resource') {
      await query(
        "UPDATE resources SET status = 'rejected', reviewed_by = ?, reviewed_at = NOW() WHERE id = ?",
        [adminId, content_id]
      );
    } else if (content_type === 'academic_request') {
      await query(
        "UPDATE academic_requests SET ai_moderation_status = 'rejected' WHERE id = ?",
        [content_id]
      );
    }
  }

  // Escalate to level 2 (REMOVAL)
  await safetyService.escalateUser(user_id, 'removal', `Content rejected by admin: ${rows[0].ai_reason}`, content_id);

  res.status(200).json({ success: true, message: 'Content rejected and user penalized' });
});

/**
 * Escalate Content
 */
const escalateContent = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const adminId = req.user.user_id;

  const [rows] = await query('SELECT * FROM moderation_queue WHERE id = ?', [id]);
  if (!rows.length) throw new AppError('Item not found', 404);

  await query(
    'UPDATE moderation_queue SET status = \'escalated\', reviewed_by = ?, reviewed_at = NOW() WHERE id = ?',
    [adminId, id]
  );

  // Escalate to level 3 (SUSPENSION)
  await safetyService.escalateUser(rows[0].user_id, 'suspension', 'Admin escalation from moderation queue');

  res.status(200).json({ success: true, message: 'User suspended' });
});

/**
 * Identity Reveal (Requires Dual Approval)
 */
const revealIdentity = asyncHandler(async (req, res) => {
  const { userId } = req.params;
  const adminId = req.user.user_id;
  const justification = typeof req.body.justification === 'string' ? req.body.justification.trim() : '';
  if (justification.length < 20) {
    throw new AppError('Identity reveal justification must be at least 20 characters.', 400);
  }

  // Check if there is already a pending escalation for identity reveal that needs secondary approval
  const [existing] = await query(
    'SELECT * FROM escalation_records WHERE user_id = ? AND level = \'identity_reveal\' AND secondary_approval_by IS NULL',
    [userId]
  );

  if (existing.length > 0) {
    // This is the second approval
    if (existing[0].actioned_by === adminId) {
      throw new AppError('Secondary approval must be by a different administrator', 400);
    }

    await query(
      'UPDATE escalation_records SET secondary_approval_by = ? WHERE id = ?',
      [adminId, existing[0].id]
    );

    // Get real identity
    const [userRows] = await query('SELECT email FROM users WHERE id = ?', [userId]);
    const realEmail = userRows[0]?.email;

    // Notify student anonymously
    await safetyService.logAuditAction(userId, 'IDENTITY_REVEALED', 'user', userId, 'HIGH', { 
      reason: existing[0].reason,
      admin_1: existing[0].actioned_by,
      admin_2: adminId
    });

    res.status(200).json({ 
      success: true, 
      message: 'Identity revealed successfully', 
      data: { email: realEmail } 
    });
  } else {
    // This is the first approval
    await query(
      'INSERT INTO escalation_records (user_id, level, reason, actioned_by) VALUES (?, \'identity_reveal\', ?, ?)',
      [userId, justification, adminId]
    );

    res.status(200).json({ success: true, message: 'Identity reveal requested. Awaiting secondary admin approval.' });
  }
});

/**
 * Get Escalation History
 */
const getEscalationHistory = asyncHandler(async (req, res) => {
  const [rows] = await query('SELECT * FROM escalation_records ORDER BY created_at DESC');
  res.status(200).json({ success: true, data: rows });
});

/**
 * Get Low Score Users
 */
const getLowScoreUsers = asyncHandler(async (req, res) => {
  const [rows] = await query('SELECT user_id, anonymous_id, behavior_score FROM profiles WHERE behavior_score < 30 ORDER BY behavior_score ASC');
  res.status(200).json({ success: true, data: rows });
});

module.exports = {
  getModerationQueue,
  getModerationQueueFacets,
  approveContent,
  rejectContent,
  escalateContent,
  revealIdentity,
  getEscalationHistory,
  getLowScoreUsers
};

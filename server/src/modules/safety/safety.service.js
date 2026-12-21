const { query } = require('../../config/db.config');
const logger = require('../../utils/logger');
const contentSafety = require('../../services/contentSafety.service');
const AppError = require('../../utils/AppError');
const { ROLES } = require('../../utils/constants');


// ============================================================
// 2. SCORE CHANGES
// ============================================================

const SCORE_CHANGES = {
  helpful_response: 5,
  resolved_chat: 3,
  warning_received: -2,
  content_removed: -4,
  suspension: -6,
};


// ============================================================
// 5. UNIFIED MONITORING PIPELINE
// ============================================================

async function monitorContent(
  content,
  contentType,
  userId,
  contentId = null,
  options = { useAi: false }
) {

  const safetyResult = await contentSafety.analyzeContent(content, options);
  const severity = safetyResult.severity.toUpperCase();
  const reason = safetyResult.isFlagged
    ? `Content flagged: ${safetyResult.matchedTerms.join(', ') || 'local toxicity model'}`
    : null;
  const source = safetyResult.moderation_source
    || (safetyResult.matchedTerms.some(term => term.startsWith('ai_flag_'))
      ? 'sklearn'
      : safetyResult.isFlagged
        ? 'keyword'
        : 'clean');

  if (safetyResult.ai_fallback) {
    await logAuditAction(
      userId,
      'MODERATION_AI_FALLBACK',
      contentType,
      contentId,
      'MEDIUM',
      { source, reason: safetyResult.ai_fallback_reason || null }
    );
  }


  // ==========================================================
  // ACTION BASED ON SEVERITY
  // ==========================================================

  if (severity === 'HIGH') {

    await addToModerationQueue(
      contentType,
      contentId,
      content,
      userId,
      'HIGH',
      reason
    );

    if (contentType === 'message') {

      // For live chat:
      // warn the user instead of immediate removal/suspension.
      await escalateUser(
        userId,
        'warning',
        reason,
        contentId,
        false,
        contentType,
        severity
      );

    } else {

      // For posts, uploads, profiles:
      // remove the content.
      await escalateUser(
        userId,
        'removal',
        reason,
        contentId,
        false,
        contentType,
        severity
      );
    }


  } else if (
    severity === 'MEDIUM' &&
    (contentType !== 'message' || contentId)
  ) {

    await addToModerationQueue(
      contentType,
      contentId,
      content,
      userId,
      'MEDIUM',
      reason
    );
  }


  if (severity !== 'LOW') {
    await logAuditAction(
      userId,
      'CONTENT_FLAGGED',
      contentType,
      contentId,
      severity,
      { reason, source, ai_fallback: Boolean(safetyResult.ai_fallback) }
    );
  }


  return {
    isFlagged: safetyResult.isFlagged,
    severity,
    reason,
    source,
    aiFallback: Boolean(safetyResult.ai_fallback),
    matchedTerms: safetyResult.matchedTerms,
    sentimentScore: safetyResult.sentimentScore
  };
}


// ============================================================
// 6. ESCALATION SYSTEM
// ============================================================

async function escalateUser(
  userId,
  level,
  reason,
  contentId = null,
  skipScoreUpdate = false,
  contentType = null,
  severity = 'HIGH'
) {

  if (level === 'suspension') {
    const [targetRows] = await query(
      'SELECT role FROM users WHERE id = ?',
      [userId]
    );
    if (!targetRows[0]) {
      throw AppError.notFound('User not found for safety suspension');
    }
    if (targetRows[0].role === ROLES.SUPER_ADMIN) {
      throw AppError.forbidden('Safety moderation cannot suspend a Super Admin');
    }
  }

  const [userRows] = await query(
    'SELECT anonymous_id, department FROM profiles WHERE user_id = ?',
    [userId]
  );

  const anonId = userRows[0]?.anonymous_id;


  // 1. Create Escalation Record

  await query(
    'INSERT INTO escalation_records (user_id, anonymous_id, level, reason, content_ref) VALUES (?, ?, ?, ?, ?)',
    [
      userId,
      anonId || null,
      level,
      reason,
      contentId ? String(contentId) : null
    ]
  );


  // 2. Perform Action

  let scoreChange = 0;

  const trustService =
    require('../trust/trust.service');


  if (level === 'warning') {

    scoreChange =
      SCORE_CHANGES.warning_received;

    await notifyUser(
      userId,
      'SAFETY_WARNING',
      `Warning: ${reason}`
    );

    await trustService.handleTrustEvent(
      userId,
      'WARNING_RECEIVED'
    );


  } else if (level === 'removal') {

    scoreChange =
      SCORE_CHANGES.content_removed;

    await notifyUser(
      userId,
      'CONTENT_REMOVED',
      `Your content was removed due to: ${reason}`
    );

    await trustService.handleTrustEvent(
      userId,
      'CONTENT_REMOVED'
    );


  } else if (level === 'suspension') {

    scoreChange =
      SCORE_CHANGES.suspension;

    const authService =
      require('../auth/auth.service');

    await authService.suspendUserAndInvalidateSessions(userId, 24, reason);

    // Emit socket event

    const { getIO } =
      require('../../config/socket.config');

    const io = getIO();


    if (io && anonId) {

      io.to(anonId).emit(
        'user:suspended',
        {
          message:
            'Your account has been suspended for 24 hours due to a safety violation.'
        }
      );
      io.in(anonId).disconnectSockets(true);
    }

    await trustService.handleTrustEvent(
      userId,
      'SUSPENSION'
    );
  }

  if (contentId && contentType && ['warning', 'removal', 'suspension'].includes(level)) {
    await addViolationRecord(
      userId,
      `${contentType}_violation`,
      severity,
      contentId
    );
  }


  // 3. Update Behavior Score

  if (
    !skipScoreUpdate &&
    scoreChange !== 0
  ) {

    await updateBehaviorScore(
      userId,
      scoreChange
    );
  }


  // 4. Audit Log

  const actionMap = {

    warning:
      'WARNING_ISSUED',

    removal:
      'CONTENT_REMOVED',

    suspension:
      'ACCOUNT_SUSPENDED',

    identity_reveal:
      'IDENTITY_REVEALED'
  };


  await logAuditAction(
    userId,
    actionMap[level],
    'user',
    userId,
    'HIGH',
    {
      reason,
      score_change: scoreChange,
      escalation_level: level
    }
  );


  // 5. Trigger Socket Alert for HIGH severity

  const { emitAdminEvent } =
    require('../../config/socket.config');
  emitAdminEvent('safety:alert', {
    anonymous_id: anonId,
    content_type: 'escalation',
    severity: 'HIGH',
    escalation_level: level,
    timestamp: new Date()
  }, userRows[0]?.department);
}


// ============================================================
// 7. BEHAVIOR SCORE
// ============================================================

async function updateBehaviorScore(
  userId,
  change
) {

  const [oldRows] = await query(
    'SELECT behavior_score FROM profiles WHERE user_id = ?',
    [userId]
  );

  const oldScore =
    oldRows[0]?.behavior_score ?? 100;


  await query(
    'UPDATE profiles SET behavior_score = GREATEST(0, LEAST(100, behavior_score + ?)) WHERE user_id = ?',
    [
      change,
      userId
    ]
  );


  const [rows] = await query(
    'SELECT behavior_score, anonymous_id, department FROM profiles WHERE user_id = ?',
    [userId]
  );

  const newScore =
    rows[0]?.behavior_score;

  const anonId =
    rows[0]?.anonymous_id;


  // Threshold:
  // Only trigger suspension if score JUST crossed below 10

  if (
    newScore < 10 &&
    oldScore >= 10
  ) {

    await escalateUser(
      userId,
      'suspension',
      'Behavior score fell below 10',
      null,
      true
    );
  }


  // Socket Alert if below 30

  if (newScore < 30) {

    const { emitAdminEvent } =
      require('../../config/socket.config');
    emitAdminEvent('safety:low_score', {
      anonymous_id: anonId,
      behavior_score: newScore,
      timestamp: new Date()
    }, rows[0]?.department);
  }
}


// ============================================================
// 8. MODERATION QUEUE
// ============================================================

async function addToModerationQueue(
  contentType,
  contentId,
  text,
  userId,
  severity,
  reason
) {

  const [userRows] = await query(
    'SELECT anonymous_id, department FROM profiles WHERE user_id = ?',
    [userId]
  );

  const anonId =
    userRows[0]?.anonymous_id;


  const [result] = await query(
    'INSERT INTO moderation_queue (content_type, content_id, content_text, user_id, anonymous_id, ai_severity, ai_reason) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [
      contentType,
      contentId,
      text,
      userId,
      anonId || null,
      severity,
      reason
    ]
  );


  // Emit real-time alert to admins

  const { emitAdminEvent } =
    require('../../config/socket.config');
  emitAdminEvent('admin:new_moderation', {
    id: result.insertId,
    content_type: contentType,
    content_id: contentId,
    content_text: text,
    user_id: userId,
    anonymous_id: anonId || null,
    ai_severity: severity,
    ai_reason: reason,
    status: 'pending',
    created_at: new Date()
  }, userRows[0]?.department);
}


// ============================================================
// 10. AUDIT LOG
// ============================================================

async function logAuditAction(
  userId,
  action,
  targetType,
  targetId,
  severity,
  details
) {

  await query(
    'INSERT INTO audit_logs (user_id, action, target_type, target_id, severity, details) VALUES (?, ?, ?, ?, ?, ?)',
    [
      userId,
      action,
      targetType,
      targetId
        ? String(targetId)
        : null,
      severity,
      JSON.stringify(details)
    ]
  );
}


// ============================================================
// 11. USER NOTIFICATION
// ============================================================

async function notifyUser(
  userId,
  type,
  message
) {

  try {

    await query(
      'INSERT INTO notifications (user_id, type, message) VALUES (?, ?, ?)',
      [
        userId,
        type,
        message
      ]
    );

  } catch (err) {

    logger.warn(
      `Failed to notify user ${userId}: ${err.message}`
    );
  }
}


// ============================================================
// 12. GET BEHAVIOR SCORE
// ============================================================

async function getBehaviorScore(
  userId
) {

  const [rows] = await query(
    'SELECT behavior_score FROM profiles WHERE user_id = ?',
    [userId]
  );

  return rows[0]?.behavior_score || 0;
}


// ============================================================
// 13. VIOLATION RECORD
// ============================================================

async function addViolationRecord(
  userId,
  violationType,
  severity,
  messageLink = null
) {
  const sourceKey = messageLink === null || messageLink === undefined
    ? null
    : `${userId}:${violationType}:${messageLink}`;
  try {
    const [result] = await query(
      `INSERT INTO violation_history
         (user_id, violation_type, severity, message_link, source_key)
       VALUES (?, ?, ?, ?, ?)`,
      [userId, violationType, severity, messageLink, sourceKey]
    );
    const [[profile]] = await query(
      'SELECT anonymous_id, department FROM profiles WHERE user_id = ?',
      [userId]
    );
    const { emitAdminEvent } = require('../../config/socket.config');
    emitAdminEvent('admin:new_violation', {
      id: result.insertId,
      user_id: userId,
      anonymous_id: profile?.anonymous_id || null,
      violation_type: violationType,
      severity,
      created_at: new Date(),
    }, profile?.department);
    return result;
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY' && sourceKey !== null) {
      return { insertId: null, duplicate: true };
    }
    throw error;
  }
}


// ============================================================
// EXPORTS
// ============================================================

module.exports = {
  monitorContent,
  escalateUser,
  updateBehaviorScore,
  getBehaviorScore,
  addViolationRecord,
  addToModerationQueue,
  logAuditAction
};
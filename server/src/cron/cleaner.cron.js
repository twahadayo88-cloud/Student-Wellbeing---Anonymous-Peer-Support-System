const cron = require('node-cron');
const { query, pool } = require('../config/db.config');
const logger = require('../utils/logger');
const env = require('../config/env.config');
const noticesService = require('../modules/notices/notices.service');
const { getMoodSubjectId } = require('../modules/mood/moodIdentity');

/**
 * PeerBridge — Cleaner Crons
 * ===========================
 * Handles GDPR-style data minimization, account purges, and offer-window enforcement.
 */

async function purgeScheduledAccount(userId) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [eligibleUsers] = await connection.execute(
      'SELECT id FROM users WHERE id = ? AND deletion_scheduled_at < NOW() FOR UPDATE',
      [userId]
    );
    if (!eligibleUsers.length) {
      await connection.commit();
      return false;
    }

    await connection.execute(
      'DELETE FROM mood_entries WHERE mood_subject_id = ?',
      [getMoodSubjectId(userId)]
    );
    await connection.execute(
      'DELETE FROM chat_messages WHERE (sender_id = ? OR receiver_id = ?) AND (is_flagged = 0 OR is_flagged IS NULL)',
      [userId, userId]
    );
    await connection.execute(
      'UPDATE chat_messages SET sender_id = NULL, receiver_id = NULL, is_deleted = 1 WHERE is_flagged = 1 AND (sender_id = ? OR receiver_id = ?)',
      [userId, userId]
    );
    await connection.execute(
      'UPDATE moderation_queue SET user_id = NULL, anonymous_id = NULL WHERE user_id = ?',
      [userId]
    );
    await connection.execute(
      `UPDATE complaint_history
       SET actor_id = NULL,
           details = JSON_REMOVE(details, '$.faculty_id', '$.reviewer_id', '$.user_id',
             '$.reporter_id', '$.reported_id', '$.assigned_to', '$.evidence_ref',
             '$.reason', '$.faculty_note', '$.justification', '$.email', '$.ip')
       WHERE actor_id = ?
          OR JSON_EXTRACT(details, '$.faculty_id') = ?
          OR JSON_EXTRACT(details, '$.reviewer_id') = ?
          OR JSON_EXTRACT(details, '$.user_id') = ?
          OR JSON_EXTRACT(details, '$.reporter_id') = ?
          OR JSON_EXTRACT(details, '$.reported_id') = ?
          OR JSON_EXTRACT(details, '$.assigned_to') = ?`,
      [userId, userId, userId, userId, userId, userId, userId]
    );
    await connection.execute(
      `UPDATE reports
       SET reporter_id = NULL,
           reason = '[Complaint details redacted after account deletion]',
           evidence_ref = NULL,
           faculty_note = NULL
       WHERE reporter_id = ?`,
      [userId]
    );
    await connection.execute(
      `UPDATE reports
       SET reported_id = NULL,
           reason = '[Complaint details redacted after account deletion]',
           evidence_ref = NULL,
           faculty_note = NULL
       WHERE reported_id = ?`,
      [userId]
    );
    await connection.execute(
      'UPDATE escalation_records SET user_id = NULL, anonymous_id = NULL, reason = ? WHERE user_id = ?',
      ['[Escalation evidence redacted after account deletion]', userId]
    );
    await connection.execute(
      'UPDATE escalation_records SET actioned_by = NULL, secondary_approval_by = NULL WHERE actioned_by = ? OR secondary_approval_by = ?',
      [userId, userId]
    );
    await connection.execute(
      'UPDATE violation_history SET user_id = NULL, source_key = NULL, justification = NULL WHERE user_id = ?',
      [userId]
    );
    await connection.execute(
      'UPDATE violation_history SET reviewed_by = NULL WHERE reviewed_by = ?',
      [userId]
    );
    await connection.execute(
      `UPDATE audit_logs
       SET user_id = NULL,
           target_id = IF(target_type = 'user' AND target_id = ?, NULL, target_id),
           details = JSON_REMOVE(details, '$.email', '$.ip', '$.user_id', '$.target_user_id',
             '$.reporter_id', '$.reported_id', '$.evidence_ref', '$.reason',
             '$.faculty_note', '$.justification')
       WHERE user_id = ? OR (target_type = 'user' AND target_id = ?)`,
      [String(userId), userId, String(userId)]
    );
    await connection.execute(
      'DELETE FROM users WHERE id = ? AND deletion_scheduled_at < NOW()',
      [userId]
    );
    await connection.commit();
    return true;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function cleanupExpiredEvidence() {
  const [expiredEvidence] = await query(`
    DELETE cm FROM chat_messages cm
    JOIN moderation_queue mq
      ON mq.content_type = 'message' AND mq.content_id = cm.id
    WHERE cm.is_deleted = 1
      AND mq.status IN ('approved', 'rejected')
      AND mq.reviewed_at <= DATE_SUB(NOW(), INTERVAL 30 DAY)
  `);
  if (expiredEvidence.affectedRows > 0) {
    logger.info(`Purged ${expiredEvidence.affectedRows} retained chat evidence records`);
  }

  await query(`
    UPDATE complaint_history h
    JOIN reports r ON r.id = h.complaint_id
    SET h.details = JSON_REMOVE(h.details, '$.evidence_ref')
    WHERE r.status IN ('resolved', 'rejected', 'dismissed')
      AND r.resolved_at <= DATE_SUB(NOW(), INTERVAL 30 DAY)
      AND h.action = 'COMPLAINT_SUBMITTED'
  `);
  const [expiredComplaintEvidence] = await query(`
    UPDATE reports
    SET reason = '[Complaint evidence redacted after retention period]',
        evidence_ref = NULL,
        faculty_note = NULL,
        is_flagged = 0
    WHERE status IN ('resolved', 'rejected', 'dismissed')
      AND resolved_at <= DATE_SUB(NOW(), INTERVAL 30 DAY)
      AND (evidence_ref IS NOT NULL OR is_flagged = 1)
  `);
  if (expiredComplaintEvidence.affectedRows > 0) {
    logger.info(`Redacted ${expiredComplaintEvidence.affectedRows} closed complaint evidence records`);
  }

  const [expiredQueueItems] = await query(`
    DELETE FROM moderation_queue
    WHERE status IN ('approved', 'rejected')
      AND reviewed_at <= DATE_SUB(NOW(), INTERVAL 30 DAY)
  `);
  if (expiredQueueItems.affectedRows > 0) {
    logger.info(`Cleared ${expiredQueueItems.affectedRows} reviewed moderation items after retention`);
  }
}

function initCronJobs() {
  // ─── 0. Academic Offer Expiry (Every 1 minute) ─────────────────────────────
  // Enforces the 15-minute offer window for academic help chat_requests.
  // On expiry, records the timed-out helper as excluded and cascades to the
  // next-best eligible helper (Prompt 1 Follow-up Item 1).
  cron.schedule('* * * * *', async () => {
    try {
      const [expiredOffers] = await query(`
        SELECT cr.id, cr.receiver_id, cr.academic_request_id
        FROM chat_requests cr
        WHERE cr.status = 'pending'
          AND cr.expires_at < NOW()
          AND cr.academic_request_id IS NOT NULL
      `);

      if (!expiredOffers.length) return;

      for (const offer of expiredOffers) {
        try {
          const [expireResult] = await query(
            'UPDATE chat_requests SET status = "expired" WHERE id = ? AND status = "pending"',
            [offer.id]
          );
          if (!expireResult.affectedRows) continue;

          await query(`
            UPDATE academic_requests
            SET status = 'open', matched_helper_id = NULL, matched_at = NULL
            WHERE id = ? AND status = 'matched' AND matched_at IS NULL
          `, [offer.academic_request_id]);

          try {
            await query(
              'INSERT IGNORE INTO chat_offer_exclusions (academic_request_id, helper_user_id) VALUES (?, ?)',
              [offer.academic_request_id, offer.receiver_id]
            );
          } catch (exclErr) {
            logger.error('offer-expiry cron: exclusion insert failed — skipping cascade', {
              chatRequestId: offer.id,
              academicRequestId: offer.academic_request_id,
              error: exclErr.message
            });
            continue;
          }

          let excludedIds = [];
          try {
            const [excRows] = await query(
              'SELECT helper_user_id FROM chat_offer_exclusions WHERE academic_request_id = ?',
              [offer.academic_request_id]
            );
            excludedIds = excRows.map(r => Number(r.helper_user_id));
          } catch (readErr) {
            logger.error('offer-expiry cron: exclusion read failed — skipping cascade', {
              academicRequestId: offer.academic_request_id,
              error: readErr.message
            });
            continue;
          }

          const academicService = require('../modules/academic/academic.service');
          await academicService._offerToNextHelper(offer.academic_request_id, excludedIds);
          logger.info(`offer-expiry cron: cascaded chatRequestId=${offer.id} academicRequestId=${offer.academic_request_id}`);
        } catch (offerErr) {
          logger.error('offer-expiry cron: per-offer processing failed', { id: offer.id, error: offerErr.message });
        }
      }
    } catch (err) {
      logger.error('offer-expiry cron: top-level failure', { error: err.message });
    }
  });


  // ─── 1. Data Minimization CRON (Daily at 2AM) ──────────────
  // Deletes messages where expires_at < NOW() and is_flagged = FALSE
  cron.schedule('0 2 * * *', async () => {
    logger.info('Starting daily data minimization cron job');
    try {
      const [result] = await query(`
        DELETE FROM chat_messages 
        WHERE expires_at < NOW() 
          AND is_flagged = 0
      `);
      if (result.affectedRows > 0) {
        logger.audit('DATA_MINIMIZATION', {
          action: 'DAILY_MESSAGE_PURGE',
          recordsDeleted: result.affectedRows
        });
      }
    } catch (err) {
      logger.error('Failed to run daily data minimization cron', { error: err.message });
    }
  });

  // ─── 2. Account Deletion & Warning System (Hourly) ───────────────────
  cron.schedule('0 * * * *', async () => {
    logger.info('Starting hourly account maintenance cron job');
    try {
      const { sendDeletionWarningEmail } = require('../utils/email');

      const [warningUsers] = await query(`
        SELECT id, email FROM users 
        WHERE deletion_scheduled_at IS NOT NULL 
          AND deletion_warning_sent_at IS NULL
          AND deletion_scheduled_at < DATE_ADD(NOW(), INTERVAL 24 HOUR)
      `);

      const cancelLink = `${env.clientUrl}/profile`;

      for (const wu of warningUsers) {
        await sendDeletionWarningEmail(wu.email, cancelLink);
        await query('UPDATE users SET deletion_warning_sent_at = NOW() WHERE id = ?', [wu.id]);
        logger.info(`Sent account deletion warning to ${wu.email}`);
      }

      // B. Hard delete users where scheduled time has passed
      const [users] = await query(`
        SELECT id FROM users 
        WHERE deletion_scheduled_at < NOW()
      `);

      if (users.length > 0) {
        const userIds = users.map(u => u.id);
        logger.audit('ACCOUNT_PURGE_STARTED', { action: 'GDPR_HARD_DELETE', targetCount: userIds.length });

        for (const uid of userIds) {
          await purgeScheduledAccount(uid);
        }
        logger.audit('ACCOUNT_PURGE_COMPLETED', { action: 'GDPR_HARD_DELETE_COMPLETE', recordsDeleted: userIds.length });
      }

      // C. Auto-expire Chat Requests (Pending > 48h)
      const [expiredChat] = await query(`
        UPDATE chat_requests 
        SET status = 'expired' 
        WHERE status = 'pending' AND expires_at < NOW()
      `);
      if (expiredChat.affectedRows > 0) {
        logger.info(`Auto-expired ${expiredChat.affectedRows} chat requests`);
      }

      const [reopenedAcademic] = await query(`
        UPDATE academic_requests ar
        JOIN chat_requests cr ON cr.academic_request_id = ar.id
        SET ar.status = 'open', ar.matched_helper_id = NULL, ar.matched_at = NULL
        WHERE cr.status = 'expired' AND ar.status = 'matched' AND ar.matched_at IS NULL
      `);
      if (reopenedAcademic.affectedRows > 0) {
        const { getIO } = require('../config/socket.config');
        const io = getIO();
        if (io) io.emit('academic:requests_refresh');
      }

    } catch (err) {
      logger.error('Failed to run account maintenance cron', { error: err.message });
    }
  });

  // ─── 3. Sunday Midnight: Rotate Anonymous IDs (GDPR Compliance) ──────────────
  cron.schedule('0 0 * * 0', async () => {
    logger.info('Starting weekly anonymous ID rotation');
    try {
      const crypto = require('crypto');
      const ADJECTIVES = ['Silent', 'Brave', 'Clever', 'Calm', 'Swift', 'Gentle', 'Fierce', 'Noble', 'Wise', 'Bright'];
      const ANIMALS = ['Falcon', 'Wolf', 'Bear', 'Owl', 'Fox', 'Stag', 'Hawk', 'Lion', 'Tiger', 'Eagle'];

      const generateNewId = () => {
        const adj = ADJECTIVES[crypto.randomInt(0, ADJECTIVES.length)];
        const animal = ANIMALS[crypto.randomInt(0, ANIMALS.length)];
        const num = crypto.randomInt(1000, 10000);
        return `${adj}${animal}#${num}`;
      };

      // Fetch all student profiles
      const [profiles] = await query(`
        SELECT p.user_id, p.anonymous_id 
        FROM profiles p
        JOIN users u ON p.user_id = u.id
        WHERE u.role = 'student'
      `);

      for (const p of profiles) {
        for (let attempt = 0; attempt < 5; attempt++) {
          const newId = generateNewId();
          try {
            await query('UPDATE profiles SET anonymous_id = ? WHERE user_id = ?', [newId, p.user_id]);
            await query('UPDATE anonymous_id_map SET anonymous_id = ? WHERE user_id = ?', [newId, p.user_id]);
            await query(
              'INSERT INTO anonymous_id_history (user_id, old_anonymous_id, new_anonymous_id) VALUES (?, ?, ?)',
              [p.user_id, p.anonymous_id, newId]
            );
            break;
          } catch (rotErr) {
            if (rotErr.code !== 'ER_DUP_ENTRY' || attempt === 4) {
              logger.warn(`Failed to rotate ID for user ${p.user_id}`, { error: rotErr.message });
            }
          }
        }
      }

      logger.info(`Rotated IDs for ${profiles.length} students`);
    } catch (err) {
      logger.error('Failed to rotate anonymous IDs', { error: err.message });
    }
  });

  // ─── 5. GDPR Cleanup (Daily at 3AM) ──────────────
  cron.schedule('0 3 * * *', async () => {
    logger.info('Starting GDPR cleanup tasks');
    try {
      // A. Posts auto-delete after 90 days (non-flagged)
      const tables = ['academic_requests', 'notice_posts'];
      for (const table of tables) {
        try {
          let queryStr = `
            DELETE FROM ${table} 
            WHERE created_at < DATE_SUB(NOW(), INTERVAL 90 DAY)
          `;
          if (table === 'academic_requests') {
            queryStr += ` AND ai_moderation_status = 'clean'`;
          } else {
            queryStr += ` AND (is_flagged = 0 OR is_flagged IS NULL)`;
          }
          const [res] = await query(queryStr);
          if (res.affectedRows > 0) logger.info(`Purged ${res.affectedRows} records from ${table}`);
        } catch (e) {
          // Table might not exist yet or different schema, ignore for now but log
          logger.warn(`Cleanup failed for table ${table}: ${e.message}`);
        }
      }

      // B. Retain flagged evidence until review closes and for 30 more days.
      await cleanupExpiredEvidence();

      // C. Chat logs auto-delete after 30 days (already handled in task 1, but ensuring consistency)
      // Task 1 already handles chat_messages based on expires_at.

    } catch (err) {
      logger.error('Failed GDPR cleanup', { error: err.message });
    }
  });

  // ─── 6. Academic Support Board: Maintenance ──────────────
  cron.schedule('15 * * * *', async () => {
    try {
      await noticesService.expireAndRemind();
    } catch (err) {
      logger.error('Notice expiry/reminder job failed', { error: err.message });
    }
  });

  cron.schedule('*/15 * * * *', async () => {
    try {
      await noticesService.recalculateTrending();
    } catch (err) {
      logger.error('Notice trending recalculation failed', { error: err.message });
    }
  });

  // ─── 7. Academic Support Board: Maintenance ──────────────
  // Auto-close resolved requests after 48 hours
  cron.schedule('0 * * * *', async () => {
    logger.info('Starting academic auto-close cron');
    try {
      const [result] = await query(`
        UPDATE academic_requests 
        SET status = 'closed', closed_at = NOW()
        WHERE status = 'resolved' 
        AND resolved_at < DATE_SUB(NOW(), INTERVAL 48 HOUR)
      `);
      if (result.affectedRows > 0) logger.info(`Auto-closed ${result.affectedRows} academic requests`);
    } catch (err) {
      logger.error('Failed academic auto-close cron', { error: err.message });
    }
  });

  // Reset daily post counter midnight
  cron.schedule('0 0 * * *', async () => {
    logger.info('Starting academic daily reset cron');
    try {
      await query(
        'DELETE FROM daily_post_tracker WHERE post_date < DATE_SUB(CURDATE(), INTERVAL 7 DAY)'
      );
    } catch (err) {
      logger.error('Failed academic daily reset cron', { error: err.message });
    }
  });

  // ─── 8. Trust Score & Leaderboard Maintenance ──────────────
  // Daily Trust Score Recalculation (Midnight)
  cron.schedule('0 0 * * *', async () => {
    logger.info('Starting daily trust score recalculation');
    try {
      const trustService = require('../modules/trust/trust.service');
      const [users] = await query('SELECT id FROM users WHERE role = "student" AND deletion_scheduled_at IS NULL');
      for (const user of users) {
        await trustService.recalculateTrustScore(user.id);
      }
      logger.info(`Trust scores recalculated for ${users.length} users`);
    } catch (err) {
      logger.error('Trust score recalculation failed', { error: err.message });
    }
  });

  // Weekly Leaderboard Update (Sunday Midnight)
  cron.schedule('0 0 * * 0', async () => {
    logger.info('Starting weekly leaderboard update');
    try {
      const trustService = require('../modules/trust/trust.service');
      await trustService.updateMonthlyLeaderboard();
      logger.info('Monthly leaderboard updated successfully');
    } catch (err) {
      logger.error('Leaderboard update failed', { error: err.message });
    }
  });

  cron.schedule('0 2 * * 1', async () => {
    try {
      await require('../modules/admin/admin.service').generateWeeklyPolicyReview();
    } catch (err) {
      logger.error('Automated weekly policy review failed', { error: err.message });
    }
  });

  logger.info('✓ Cleaner cron jobs registered');
}

module.exports = { initCronJobs, purgeScheduledAccount, cleanupExpiredEvidence };

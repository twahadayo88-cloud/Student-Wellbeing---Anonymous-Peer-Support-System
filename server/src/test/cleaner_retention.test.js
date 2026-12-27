const { after, test } = require('node:test');
const assert = require('node:assert/strict');

process.env.DB_HOST = process.env.DB_HOST || 'localhost';
process.env.DB_USER = process.env.DB_USER || 'root';
process.env.DB_NAME = process.env.DB_NAME || 'peerbridge';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';

const loggerModuleId = require.resolve('../utils/logger');
require.cache[loggerModuleId] = {
  id: loggerModuleId,
  filename: loggerModuleId,
  loaded: true,
  exports: {
    info() {},
    warn() {},
    error() {},
    debug() {},
    audit() {},
  },
};

const dbConfig = require('../config/db.config');
const queryCalls = [];
dbConfig.query = async (sql, params = []) => {
  const normalized = sql.replace(/\s+/g, ' ').trim();
  queryCalls.push({ sql: normalized, params });
  if (normalized.startsWith('CREATE TABLE IF NOT EXISTS')) return [[]];
  if (normalized.startsWith('DELETE cm FROM chat_messages')) return [{ affectedRows: 2 }];
  if (normalized.startsWith('UPDATE complaint_history')) return [{ affectedRows: 1 }];
  if (normalized.startsWith('UPDATE reports')) return [{ affectedRows: 1 }];
  if (normalized.startsWith('DELETE FROM moderation_queue')) return [{ affectedRows: 1 }];
  throw new Error(`Unexpected cleanup query: ${normalized}`);
};

const transactionCalls = [];
dbConfig.pool.getConnection = async () => ({
  beginTransaction: async () => {},
  execute: async (sql, params = []) => {
    const normalized = sql.replace(/\s+/g, ' ').trim();
    transactionCalls.push({ sql: normalized, params });
    if (normalized.startsWith('SELECT id FROM users WHERE id = ?')) return [[{ id: params[0] }]];
    return [{ affectedRows: 1 }];
  },
  commit: async () => {},
  rollback: async () => {},
  release: () => {},
});

const cleaner = require('../cron/cleaner.cron');
after(async () => {
  await dbConfig.pool.end();
});

test('scheduled account purge scrubs identities while retaining flagged queue evidence', async () => {
  transactionCalls.length = 0;
  assert.equal(await cleaner.purgeScheduledAccount(17), true);

  const deleteUnflaggedMessages = transactionCalls.findIndex(call =>
    call.sql.startsWith('DELETE FROM chat_messages')
  );
  const detachFlaggedMessages = transactionCalls.findIndex(call =>
    call.sql.startsWith('UPDATE chat_messages SET sender_id = NULL')
  );
  const preserveQueueEvidence = transactionCalls.findIndex(call =>
    call.sql.startsWith('UPDATE moderation_queue SET user_id = NULL')
  );
  const scrubComplaintHistory = transactionCalls.findIndex(call =>
    call.sql.startsWith('UPDATE complaint_history')
  );
  const deleteUser = transactionCalls.findIndex(call =>
    call.sql.startsWith('DELETE FROM users')
  );
  const scrubReporterComplaint = transactionCalls.find(call =>
    call.sql.startsWith('UPDATE reports') && call.sql.includes('reporter_id = NULL')
  );
  const scrubReportedComplaint = transactionCalls.find(call =>
    call.sql.startsWith('UPDATE reports') && call.sql.includes('reported_id = NULL')
  );

  assert.ok(deleteUnflaggedMessages >= 0);
  assert.ok(detachFlaggedMessages > deleteUnflaggedMessages);
  assert.ok(preserveQueueEvidence > detachFlaggedMessages);
  assert.ok(scrubComplaintHistory > preserveQueueEvidence);
  assert.ok(deleteUser > scrubComplaintHistory);
  assert.match(transactionCalls[preserveQueueEvidence].sql, /anonymous_id = NULL/);
  assert.doesNotMatch(transactionCalls[preserveQueueEvidence].sql, /content_text = NULL/);
  assert.deepEqual(transactionCalls[deleteUnflaggedMessages].params, [17, 17]);
  assert.ok(scrubReporterComplaint);
  assert.ok(scrubReportedComplaint);
  assert.deepEqual(scrubReporterComplaint.params, [17]);
  assert.deepEqual(scrubReportedComplaint.params, [17]);
  assert.ok(transactionCalls.some(call =>
    call.sql.startsWith('UPDATE escalation_records')
  ));
  assert.ok(transactionCalls.some(call =>
    call.sql.startsWith('UPDATE violation_history')
  ));
});

test('closed flagged evidence is retained until review closure plus 30 days', async () => {
  queryCalls.length = 0;
  await cleaner.cleanupExpiredEvidence();

  assert.match(queryCalls[0].sql, /mq\.status IN \('approved', 'rejected'\)/);
  assert.match(queryCalls[0].sql, /mq\.reviewed_at <= DATE_SUB\(NOW\(\), INTERVAL 30 DAY\)/);
  assert.match(queryCalls[1].sql, /r\.resolved_at <= DATE_SUB\(NOW\(\), INTERVAL 30 DAY\)/);
  assert.match(queryCalls[3].sql, /reviewed_at <= DATE_SUB\(NOW\(\), INTERVAL 30 DAY\)/);
  assert.doesNotMatch(queryCalls[3].sql, /created_at < DATE_SUB\(NOW\(\), INTERVAL 6 MONTH\)/);
});

test('purge rollback is invoked when a deletion step fails', async () => {
  let rolledBack = false;
  const originalGetConnection = dbConfig.pool.getConnection;
  dbConfig.pool.getConnection = async () => ({
    beginTransaction: async () => {},
    execute: async (sql) => {
      const normalized = sql.replace(/\s+/g, ' ').trim();
      if (normalized.startsWith('SELECT id FROM users WHERE id = ?')) {
        return [[{ id: 17 }]];
      }
      if (normalized.startsWith('UPDATE reports') && normalized.includes('reporter_id = NULL')) {
        throw new Error('Simulated report update failure');
      }
      return [{ affectedRows: 1 }];
    },
    commit: async () => {},
    rollback: async () => { rolledBack = true; },
    release: () => {},
  });

  try {
    await assert.rejects(
      cleaner.purgeScheduledAccount(17),
      /Simulated report update failure/
    );
    assert.equal(rolledBack, true);
  } finally {
    dbConfig.pool.getConnection = originalGetConnection;
  }
});

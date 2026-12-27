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
dbConfig.query = async sql => {
  const normalized = sql.replace(/\s+/g, ' ').trim();
  if (normalized.startsWith('CREATE TABLE IF NOT EXISTS')) return [[]];
  throw new Error(`Unexpected deletion query: ${normalized}`);
};

const calls = [];
const scheduledAt = new Date('2026-03-05T00:00:00Z');
dbConfig.pool.getConnection = async () => ({
  beginTransaction: async () => {},
  execute: async (sql, params = []) => {
    const normalized = sql.replace(/\s+/g, ' ').trim();
    calls.push({ sql: normalized, params });
    if (normalized.startsWith('SELECT id FROM users WHERE id = ? FOR UPDATE')) {
      return [[{ id: params[0] }]];
    }
    if (normalized.startsWith('UPDATE users SET deletion_scheduled_at = COALESCE')) {
      return [{ affectedRows: 1 }];
    }
    if (normalized.startsWith('SELECT deletion_scheduled_at FROM users')) {
      return [[{ deletion_scheduled_at: scheduledAt }]];
    }
    if (normalized.startsWith('UPDATE profiles SET deletion_scheduled_at')) {
      return [{ affectedRows: 1 }];
    }
    if (normalized.startsWith('UPDATE users SET deletion_scheduled_at = NULL')) {
      return [{ affectedRows: 1 }];
    }
    throw new Error(`Unexpected deletion transaction query: ${normalized}`);
  },
  commit: async () => {},
  rollback: async () => {},
  release: () => {},
});

const profileService = require('../modules/profile/profile.service');
after(async () => {
  await dbConfig.pool.end();
});

test('deletion scheduling uses one transaction and keeps the original 72-hour deadline', async () => {
  calls.length = 0;
  await profileService.deleteUserAccount(7);

  assert.ok(calls.some(call => call.sql.includes('DATE_ADD(NOW(), INTERVAL 72 HOUR)')));
  const profileUpdate = calls.find(call => call.sql.startsWith('UPDATE profiles SET deletion_scheduled_at'));
  assert.deepEqual(profileUpdate.params, [scheduledAt, 7]);
});

test('deletion cancellation clears both user and profile deadlines transactionally', async () => {
  calls.length = 0;
  await profileService.cancelDeletion(7);

  assert.ok(calls.some(call => call.sql.startsWith('UPDATE users SET deletion_scheduled_at = NULL')));
  assert.ok(calls.some(call => call.sql.startsWith('UPDATE profiles SET deletion_scheduled_at')));
});

test('repeated deletion scheduling preserves the first 72-hour deadline', async () => {
  calls.length = 0;
  await profileService.deleteUserAccount(7);
  await profileService.deleteUserAccount(7);

  const schedulingCalls = calls.filter(call =>
    call.sql.startsWith('UPDATE users SET deletion_scheduled_at = COALESCE')
  );
  assert.equal(schedulingCalls.length, 2);
  assert.ok(schedulingCalls.every(call =>
    call.sql.includes('DATE_ADD(NOW(), INTERVAL 72 HOUR)')
  ));
});

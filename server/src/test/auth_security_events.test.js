const test = require('node:test');
const assert = require('node:assert/strict');

process.env.DB_HOST = process.env.DB_HOST || 'localhost';
process.env.DB_USER = process.env.DB_USER || 'root';
process.env.DB_NAME = process.env.DB_NAME || 'peerbridge';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
process.env.SECURITY_EVENT_HMAC_KEY = 'test-security-event-key';

const dbConfig = require('../config/db.config');
const calls = [];
dbConfig.query = async (sql, params = []) => {
  calls.push({ sql: sql.replace(/\s+/g, ' ').trim(), params });
  return [{ insertId: 1 }];
};

const authService = require('../modules/auth/auth.service');

test('failed login audit records use keyed hashes instead of email or IP addresses', async () => {
  calls.length = 0;
  await authService.recordFailedLogin(
    'Student@university.edu',
    42,
    '192.0.2.15',
    'invalid_password'
  );

  assert.equal(calls.length, 1);
  assert.match(calls[0].sql, /INSERT INTO audit_logs/);
  assert.equal(calls[0].params[0], 42);
  assert.equal(calls[0].params[1], 'FAILED_LOGIN_ATTEMPT');
  const details = JSON.parse(calls[0].params[4]);
  assert.match(details.account_key_hash, /^[a-f0-9]{64}$/);
  assert.match(details.source_key_hash, /^[a-f0-9]{64}$/);
  assert.equal(details.reason, 'invalid_password');
  assert.equal(JSON.stringify(details).includes('Student@university.edu'), false);
  assert.equal(JSON.stringify(details).includes('192.0.2.15'), false);
});

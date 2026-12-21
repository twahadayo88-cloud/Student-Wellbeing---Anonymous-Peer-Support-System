const test = require('node:test');
const assert = require('node:assert/strict');

process.env.DB_HOST = process.env.DB_HOST || 'localhost';
process.env.DB_USER = process.env.DB_USER || 'root';
process.env.DB_NAME = process.env.DB_NAME || 'peerbridge';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';

const dbConfig = require('../config/db.config');
const calls = [];
let shouldFail = false;

dbConfig.query = async (sql, params = []) => {
  const normalized = sql.replace(/\s+/g, ' ').trim();
  calls.push({ sql: normalized, params });
  if (shouldFail) throw new Error('simulated database failure');
  if (normalized.includes('FROM users u')) return [[{ total: 43 }]];
  if (normalized.includes('FROM violation_history v')) return [[{ total: 8 }]];
  if (normalized.includes('FROM peer_matches pm')) return [[{ total: 2 }]];
  if (normalized.includes('FROM conversations c')) return [[{ total: 3 }]];
  throw new Error(`Unexpected stats query: ${normalized}`);
};

const adminService = require('../modules/admin/admin.service');

test('usage stats use real accepted peer matches and consistently apply date and department filters', async () => {
  calls.length = 0;
  const stats = await adminService.getPlatformStats('Computer Science', {
    from: '2026-01-01',
    to: '2026-01-31',
  });

  assert.deepEqual(stats, {
    total_users: 43,
    active_today: 43,
    total_violations: 8,
    peer_matches: 2,
    support_sessions: 3,
  });
  assert.equal(calls.length, 5);
  assert.deepEqual(calls.map(call => call.params), [
    ['Computer Science'],
    ['2026-01-01', '2026-01-31', 'Computer Science'],
    ['2026-01-01', '2026-01-31', 'Computer Science'],
    ['2026-01-01', '2026-01-31', 'Computer Science'],
    ['2026-01-01', '2026-01-31', 'Computer Science', 'Computer Science'],
  ]);
  assert.match(calls[3].sql, /FROM peer_matches pm/);
  assert.match(calls[3].sql, /UPPER\(pm\.status\) = 'ACCEPTED'/);
  assert.doesNotMatch(calls[3].sql, /academic_requests/);
});

test('usage stats propagate database errors instead of returning success-shaped zeroes', async () => {
  shouldFail = true;
  await assert.rejects(adminService.getPlatformStats(), /simulated database failure/);
  shouldFail = false;
});

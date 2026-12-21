const test = require('node:test');
const assert = require('node:assert/strict');

process.env.DB_HOST = process.env.DB_HOST || 'localhost';
process.env.DB_USER = process.env.DB_USER || 'root';
process.env.DB_NAME = process.env.DB_NAME || 'peerbridge';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';

const dbConfig = require('../config/db.config');
const calls = [];
dbConfig.query = async (sql, params = []) => {
  calls.push({ sql: sql.replace(/\s+/g, ' ').trim(), params });
  return [[]];
};

const trustService = require('../modules/trust/trust.service');

test('leaderboard uses the requested month and returns empty instead of substituting another month', async () => {
  calls.length = 0;
  const rows = await trustService.getLeaderboard(null, '2024-02');

  assert.deepEqual(rows, []);
  assert.equal(calls.length, 2);
  assert.match(calls[0].sql, /FROM monthly_leaderboard WHERE month_year = \?/);
  assert.deepEqual(calls[0].params, ['2024-02']);
  assert.match(calls[1].sql, /DATE_FORMAT\(ar\.resolved_at, '%Y-%m'\) = \?/);
  assert.deepEqual(calls[1].params, ['2024-02', '2024-02']);
  assert.equal(calls.some(call => /ORDER BY month_year DESC/.test(call.sql)), false);
});

test('leaderboard rejects malformed month filters before querying', async () => {
  calls.length = 0;
  await assert.rejects(
    trustService.getLeaderboard(null, '2024-13'),
    error => error.statusCode === 400
  );
  assert.equal(calls.length, 0);
});

const test = require('node:test');
const assert = require('node:assert/strict');

process.env.DB_HOST = process.env.DB_HOST || 'localhost';
process.env.DB_USER = process.env.DB_USER || 'root';
process.env.DB_NAME = process.env.DB_NAME || 'peerbridge';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';

const dbConfig = require('../config/db.config');
const calls = [];
let reportInserted = false;

dbConfig.query = async (sql, params = []) => {
  const normalized = sql.replace(/\s+/g, ' ').trim();
  calls.push({ sql: normalized, params });
  if (normalized.startsWith('SELECT DATE_SUB(CURDATE()')) return [[{ review_week: '2026-03-02' }]];
  if (normalized.includes('FROM violation_history')) return [[{ total: 7 }]];
  if (normalized.includes('FROM notice_appeals')) return [[{ total: 2 }]];
  if (normalized.includes('FROM request_appeals')) return [[{ total: 3 }]];
  if (normalized.includes('FROM moderation_queue')) return [[{ submitted: 8, reviewed: 5 }]];
  if (normalized.includes('FROM audit_logs')) return [[{ total: 4 }]];
  if (normalized.startsWith('INSERT INTO policy_reviews')) {
    if (reportInserted) {
      const error = new Error('Duplicate weekly report');
      error.code = 'ER_DUP_ENTRY';
      throw error;
    }
    reportInserted = true;
    return [{ insertId: 1 }];
  }
  throw new Error(`Unexpected policy report query: ${normalized}`);
};

const adminService = require('../modules/admin/admin.service');

test('automated weekly policy reports include activity metrics and are duplicate-safe', async () => {
  const first = await adminService.generateWeeklyPolicyReview();
  const second = await adminService.generateWeeklyPolicyReview();

  assert.deepEqual(first, { created: true, reviewWeek: '2026-03-02' });
  assert.deepEqual(second, { created: false, reviewWeek: '2026-03-02' });
  const insert = calls.find(call => call.sql.startsWith('INSERT INTO policy_reviews'));
  assert.ok(insert);
  assert.match(insert.params[1], /Recorded violations: 7/);
  assert.match(insert.params[1], /Academic appeals submitted: 3/);
  assert.match(insert.params[1], /Moderation items reviewed: 5/);
  assert.match(insert.params[1], /Moderation policy changes: 4/);
  assert.equal(calls.filter(call => call.sql.startsWith('INSERT INTO policy_reviews')).length, 2);
});

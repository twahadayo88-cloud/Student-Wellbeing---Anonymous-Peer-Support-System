const test = require('node:test');
const assert = require('node:assert/strict');

process.env.DB_HOST = process.env.DB_HOST || 'localhost';
process.env.DB_USER = process.env.DB_USER || 'root';
process.env.DB_NAME = process.env.DB_NAME || 'peerbridge';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';

const dbConfig = require('../config/db.config');
const calls = [];
dbConfig.query = async (sql, params = []) => {
  const normalized = sql.replace(/\s+/g, ' ').trim();
  calls.push({ sql: normalized, params });
  if (normalized.includes('FROM users u')) return [[]];
  if (normalized.includes('FROM violation_history')) return [[{ count: 0 }]];
  if (normalized.includes('FROM users') && normalized.includes('requiring_review')) {
    return [[{ requiring_review: 0, locked_accounts: 0 }]];
  }
  if (normalized.includes("a.action IN ('AUTOMATIC_SESSION_INVALIDATION'")) return [[]];
  if (normalized.includes("a.action = 'BREACH_SIGNAL_DETECTED'")) return [[]];
  if (normalized.includes("a.action = 'FAILED_LOGIN_ATTEMPT'")
      && normalized.includes('GROUP BY JSON_UNQUOTE(JSON_EXTRACT(a.details, \'$.source_key_hash\'))')) {
    return [[{ failure_count: '12', targeted_accounts: '4', last_attempt_at: '2026-03-01 10:00:00' }]];
  }
  if (normalized.includes("a.action = 'FAILED_LOGIN_ATTEMPT'")
      && normalized.includes('GROUP BY JSON_UNQUOTE(JSON_EXTRACT(a.details, \'$.account_key_hash\'))')) {
    return [[{ failure_count: '6', source_count: '3', last_attempt_at: '2026-03-01 10:00:00' }]];
  }
  throw new Error(`Unexpected security signal query: ${normalized}`);
};

const adminService = require('../modules/admin/admin.service');

test('security signals expose thresholded login anomaly alerts without raw identifiers', async () => {
  calls.length = 0;
  const signals = await adminService.getSecuritySignals('Computer Science');

  assert.deepEqual(signals.login_anomalies.map(alert => alert.type), ['source_spray', 'targeted_account']);
  assert.deepEqual(signals.login_anomalies.map(alert => alert.failure_count), [12, 6]);
  assert.deepEqual(signals.login_detection_rules, {
    window_minutes: 15,
    failures_per_source: 10,
    distinct_accounts_per_source: 3,
    failures_per_account: 5,
    distinct_sources_per_account: 3,
  });
  assert.equal(JSON.stringify(signals.login_anomalies).includes('source_key_hash'), false);

  const anomalyQueries = calls.filter(call => call.sql.includes("a.action = 'FAILED_LOGIN_ATTEMPT'"));
  assert.equal(anomalyQueries.length, 2);
  assert.ok(anomalyQueries.every(call => call.sql.includes('p.department = ?')));
  assert.ok(anomalyQueries.every(call => call.params.includes('Computer Science')));
  assert.ok(anomalyQueries.every(call => call.sql.includes('INTERVAL 15 MINUTE')));
});

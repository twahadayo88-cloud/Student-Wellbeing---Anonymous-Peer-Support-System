const test = require('node:test');
const assert = require('node:assert/strict');

process.env.DB_HOST = process.env.DB_HOST || 'localhost';
process.env.DB_USER = process.env.DB_USER || 'root';
process.env.DB_NAME = process.env.DB_NAME || 'peerbridge';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';

const dbConfig = require('../config/db.config');
const calls = [];
let mockStoredRows = [];
let mockLiveRows = [];
const profileDepartments = new Map();
dbConfig.query = async (sql, params = []) => {
  const normalized = sql.replace(/\s+/g, ' ').trim();
  calls.push({ sql: normalized, params });
  if (normalized.startsWith('SELECT department FROM profiles WHERE user_id = ?')) {
    const department = profileDepartments.get(params[0]);
    return [department ? [{ department }] : []];
  }
  if (normalized.startsWith('SELECT * FROM monthly_leaderboard')) {
    return [mockStoredRows];
  }
  if (normalized.includes('FROM users u') && normalized.includes('JOIN profiles p')) {
    return [mockLiveRows];
  }
  return [[]];
};

const trustService = require('../modules/trust/trust.service');
const trustController = require('../modules/trust/trust.controller');

const CURRENT_MONTH = new Date().toISOString().slice(0, 7);

function callHandler(handler, req) {
  return new Promise((resolve, reject) => {
    const response = {
      statusCode: 0,
      body: null,
      status(code) { this.statusCode = code; return this; },
      json(body) { this.body = body; resolve(this); },
    };
    handler(req, response, reject);
  });
}

test('student leaderboard uses the authenticated profile department despite a spoofed query filter', async () => {
  const departments = [
    { userId: 201, department: 'Computer Science', spoofed: 'Psychology' },
    { userId: 202, department: 'Electrical Engineering', spoofed: 'Computer Science' },
    { userId: 203, department: 'Psychology', spoofed: 'Electrical Engineering' },
  ];
  mockStoredRows = [];
  mockLiveRows = [
    { user_id: 1, anonymous_id: 'CS#1', department: 'Computer Science', trust_score: 90 },
    { user_id: 2, anonymous_id: 'EE#2', department: 'Electrical Engineering', trust_score: 80 },
    { user_id: 3, anonymous_id: 'PSY#3', department: 'Psychology', trust_score: 70 },
  ];

  for (const { userId, department, spoofed } of departments) {
    calls.length = 0;
    profileDepartments.set(userId, department);
    const response = await callHandler(trustController.getLeaderboard, {
      user: { role: 'student', user_id: userId },
      query: { department: spoofed, month: CURRENT_MONTH },
    });

    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.body.data.map(row => row.department), [department]);
    assert.deepEqual(calls[0].params, [userId]);
    assert.equal(calls.find(call => call.sql.includes('FROM users u')).params.at(-1), department);
    assert.ok(response.body.data.every(row => !Object.hasOwn(row, 'user_id')));
  }
});

test('student without a department profile is denied instead of receiving all departments', async () => {
  profileDepartments.delete(299);
  await assert.rejects(
    callHandler(trustController.getLeaderboard, {
      user: { role: 'student', user_id: 299 },
      query: { department: 'All', month: CURRENT_MONTH },
    }),
    error => error.statusCode === 403
  );
});

test('faculty leaderboard department filtering remains client-selected', async () => {
  calls.length = 0;
  mockStoredRows = [];
  mockLiveRows = [
    { user_id: 1, anonymous_id: 'CS#1', department: 'Computer Science', trust_score: 90 },
    { user_id: 2, anonymous_id: 'EE#2', department: 'Electrical Engineering', trust_score: 80 },
  ];

  const response = await callHandler(trustController.getLeaderboard, {
    user: { role: 'faculty', user_id: 300 },
    query: { department: 'Electrical Engineering', month: CURRENT_MONTH },
  });

  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.body.data.map(row => row.department), ['Electrical Engineering']);
  assert.equal(calls.some(call => call.sql.startsWith('SELECT department FROM profiles')), false);
});

test('leaderboard uses the requested month and returns empty instead of substituting another month', async () => {
  calls.length = 0;
  mockStoredRows = [];
  mockLiveRows = [];
  const rows = await trustService.getLeaderboard(null, '2024-02');

  assert.deepEqual(rows, []);
  // Stored lookup happens; a historical month with no snapshot must not fall back to live data.
  assert.equal(calls.length, 1);
  assert.match(calls[0].sql, /FROM monthly_leaderboard WHERE month_year = \?/);
  assert.deepEqual(calls[0].params, ['2024-02']);
  assert.equal(calls.some(call => /ORDER BY month_year DESC/.test(call.sql)), false);
});

test('leaderboard rejects malformed month filters before querying', async () => {
  calls.length = 0;
  mockStoredRows = [];
  mockLiveRows = [];
  await assert.rejects(
    trustService.getLeaderboard(null, '2024-13'),
    error => error.statusCode === 400
  );
  assert.equal(calls.length, 0);
});

test('current-month live leaderboard ranks actual trust scores descending without inventing activity', async () => {
  calls.length = 0;
  mockStoredRows = [];
  mockLiveRows = [
    { user_id: 1, anonymous_id: 'CalmOwl#1001', department: 'Computer Science', trust_score: 85, help_count: 0, avg_rating: null },
    { user_id: 2, anonymous_id: 'BraveFox#1002', department: 'Computer Science', trust_score: 85, help_count: 0, avg_rating: null },
    { user_id: 3, anonymous_id: 'WiseWolf#1003', department: 'Computer Science', trust_score: 70, help_count: 1, avg_rating: 4.2 },
    { user_id: 4, anonymous_id: 'SwiftBear#1004', department: 'Electrical', trust_score: 95, help_count: 0, avg_rating: 0 },
  ];

  const rows = await trustService.getLeaderboard(null, CURRENT_MONTH);
  assert.equal(rows.length, 4);
  assert.equal(rows[0].anonymous_id, 'SwiftBear#1004');
  assert.equal(rows[0].trust_score, 95);
  assert.equal(rows[0].rank_position, 1);
  assert.equal(rows[1].anonymous_id, 'BraveFox#1002');
  assert.equal(rows[1].rank_position, 2);
  assert.equal(rows[2].anonymous_id, 'CalmOwl#1001');
  assert.equal(rows[2].rank_position, 2);
  assert.equal(rows[3].rank_position, 4);
  assert.equal(rows[1].help_count, 0);
  assert.equal(rows[1].avg_rating, 0);
  assert.equal(Object.hasOwn(rows[0], 'user_id'), false);
  assert.equal(rows[0].badge_tier, 'platinum');
  assert.match(calls[1].sql, /trust_score DESC/);
  assert.doesNotMatch(calls[1].sql, /HAVING help_count > 0/);
  assert.deepEqual(calls[1].params, [CURRENT_MONTH, CURRENT_MONTH, CURRENT_MONTH]);
});

test('live help count accepts closed requests that were resolved, and averages both rating sources', async () => {
  calls.length = 0;
  mockStoredRows = [];
  mockLiveRows = [];
  await trustService.getLeaderboard(null, CURRENT_MONTH);

  const liveSql = calls[1].sql;
  assert.match(liveSql, /ar\.status IN \('resolved', 'closed'\)/);
  assert.match(liveSql, /ar\.resolved_at IS NOT NULL/);
  assert.match(liveSql, /DATE_FORMAT\(ar\.resolved_at, '%Y-%m'\) = \?/);
  assert.match(liveSql, /FROM helper_feedback hf/);
  assert.match(liveSql, /FROM feedback f/);
  assert.match(liveSql, /r\.rating IS NOT NULL/);
  assert.doesNotMatch(liveSql, /COALESCE\(p\.trust_score, 50\)/);
});

test('department filtering is forwarded to live and stored leaderboard queries', async () => {
  calls.length = 0;
  mockStoredRows = [];
  mockLiveRows = [];
  await trustService.getLeaderboard('Computer Science', CURRENT_MONTH);

  assert.match(calls[0].sql, /LOWER\(TRIM\(department\)\) = LOWER\(TRIM\(\?\)\)/);
  assert.deepEqual(calls[0].params, [CURRENT_MONTH, 'Computer Science']);
  assert.match(calls[1].sql, /LOWER\(TRIM\(p\.department\)\) IN \('computer science', 'cs'\)/);
  assert.deepEqual(calls[1].params, [CURRENT_MONTH, CURRENT_MONTH, CURRENT_MONTH, 'Computer Science']);
});

test('department names are normalised for display and filtering without inventing departments', async () => {
  calls.length = 0;
  mockStoredRows = [];
  mockLiveRows = [
    { user_id: 1, anonymous_id: 'A#1', department: 'computer science', trust_score: 90, help_count: 0, avg_rating: null },
    { user_id: 2, anonymous_id: 'B#2', department: 'CS', trust_score: 80, help_count: 0, avg_rating: null },
    { user_id: 3, anonymous_id: 'C#3', department: ' COMPUTER SCIENCE ', trust_score: 70, help_count: 0, avg_rating: null },
    { user_id: 4, anonymous_id: 'D#4', department: null, trust_score: 60, help_count: 0, avg_rating: null },
    { user_id: 5, anonymous_id: 'E#5', department: 'as', trust_score: 50, help_count: 0, avg_rating: null },
  ];

  const rows = await trustService.getLeaderboard('Computer Science', CURRENT_MONTH);
  assert.deepEqual(rows.map(row => row.anonymous_id), ['A#1', 'B#2', 'C#3']);
  assert.ok(rows.every(row => row.department === 'Computer Science'));

  const all = await trustService.getLeaderboard(null, CURRENT_MONTH);
  assert.equal(all.find(row => row.anonymous_id === 'D#4').department, 'Unassigned');
  assert.equal(all.find(row => row.anonymous_id === 'E#5').department, 'as');
});

test('duplicate profile rows do not duplicate a student on the leaderboard', async () => {
  calls.length = 0;
  mockStoredRows = [];
  mockLiveRows = [
    { user_id: 2, profile_id: 2, anonymous_id: 'BraveHawk#7392', department: 'Computer Science', trust_score: 100, help_count: 0, avg_rating: null },
    { user_id: 2, profile_id: 28, anonymous_id: 'TrustHawk#1000', department: 'Computer Science', trust_score: 100, help_count: 0, avg_rating: null },
    { user_id: 3, profile_id: 3, anonymous_id: 'SilentFox#2664', department: null, trust_score: 100, help_count: 0, avg_rating: null },
  ];

  const rows = await trustService.getLeaderboard(null, CURRENT_MONTH);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows.map(row => row.anonymous_id).sort(), ['BraveHawk#7392', 'SilentFox#2664']);
});

test('a missing trust score stays null instead of being converted to 100 or 50', async () => {
  calls.length = 0;
  mockStoredRows = [];
  mockLiveRows = [
    { user_id: 1, anonymous_id: 'Unknown#1', department: 'Computer Science', trust_score: null, help_count: 0, avg_rating: null },
  ];

  const rows = await trustService.getLeaderboard(null, CURRENT_MONTH);
  assert.equal(rows[0].trust_score, null);
  assert.equal(rows[0].badge_tier, null);
  assert.ok(rows[0].rank_position >= 1);
});

test('stored leaderboard exposes public trust score and competition ranks', async () => {
  calls.length = 0;
  mockStoredRows = [
    { id: 1, user_id: 10, anonymous_id: 'CalmOwl#1001', department: 'Computer Science', trust_score: 80, help_count: 5, avg_rating: 4.9, rank_position: 99 },
    { id: 2, user_id: 11, anonymous_id: 'BraveFox#1002', department: 'Computer Science', trust_score: 80, help_count: 4, avg_rating: 4.7, rank_position: 99 },
    { id: 3, user_id: 12, anonymous_id: 'WiseWolf#1003', department: 'Computer Science', trust_score: 65, help_count: 3, avg_rating: 4.5, rank_position: 99 },
  ];

  const rows = await trustService.getLeaderboard('Computer Science', '2024-05');

  assert.equal(rows[0].rank_position, 1);
  assert.equal(rows[1].rank_position, 1);
  assert.equal(rows[2].rank_position, 3);
  assert.equal(rows[0].trust_score, 80);
  assert.equal(rows[0].badge_tier, 'platinum');
  assert.equal(Object.hasOwn(rows[0], 'user_id'), false);
});

test('monthly leaderboard update ranks eligible students by trust score with equal-score ties', async () => {
  calls.length = 0;
  mockStoredRows = [];
  mockLiveRows = [
    { user_id: 10, anonymous_id: 'CalmOwl#1001', department: 'Computer Science', trust_score: 80, help_count: 5, avg_rating: 4.9 },
    { user_id: 11, anonymous_id: 'BraveFox#1002', department: 'Computer Science', trust_score: 80, help_count: 4, avg_rating: 4.7 },
    { user_id: 12, anonymous_id: 'WiseWolf#1003', department: 'Computer Science', trust_score: 65, help_count: 3, avg_rating: 4.5 },
  ];

  await trustService.updateMonthlyLeaderboard();

  const inserts = calls.filter(call =>
    call.sql.startsWith('INSERT INTO monthly_leaderboard')
  );
  assert.equal(inserts.length, 3);
  assert.deepEqual(inserts.map(call => call.params[7]), [1, 1, 3]);
});

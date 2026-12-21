const test = require('node:test');
const assert = require('node:assert/strict');

process.env.DB_HOST = process.env.DB_HOST || 'localhost';
process.env.DB_USER = process.env.DB_USER || 'root';
process.env.DB_NAME = process.env.DB_NAME || 'peerbridge';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
delete process.env.MIN_MOOD_AGGREGATE;

const dbConfig = require('../config/db.config');
const calls = [];
const state = {
  users: [
    { id: 10, role: 'student', email: 'cs@example.edu' },
    { id: 11, role: 'student', email: 'ee@example.edu' },
  ],
  profiles: [
    { user_id: 10, department: 'CS', behavior_score: 40 },
    { user_id: 11, department: 'EE', behavior_score: 50 },
  ],
  violations: [
    { id: 1, user_id: 10, department: 'CS' },
    { id: 2, user_id: 11, department: 'EE' },
  ],
  complaints: [
    { id: 1, level: 2, status: 'escalated', department: 'CS', reporter_id: 11, reported_id: 10 },
    { id: 2, level: 2, status: 'escalated', department: 'EE', reporter_id: 10, reported_id: 11 },
  ],
  complaintHistory: [
    { id: 1, complaint_id: 1, department: 'CS' },
    { id: 2, complaint_id: 2, department: 'EE' },
  ],
  moderationQueue: [
    { id: 1, content_type: 'resource', content_id: 101, user_id: 10, status: 'pending' },
    { id: 2, content_type: 'resource', content_id: 102, user_id: 11, status: 'pending' },
    { id: 3, content_type: 'complaint', content_id: 2, user_id: 10, status: 'pending' },
  ],
  academicRequests: [
    { id: 201, user_id: 10, department: 'CS', status: 'open', ai_moderation_status: 'clean' },
    { id: 202, user_id: 11, department: 'EE', status: 'closed', ai_moderation_status: 'clean' },
  ],
  moodAggregateRows: [
    { department: 'CS', date: '2026-01-01', avg_score: 3.5, check_in_count: 7, participant_count: 7 },
    { department: 'EE', date: '2026-01-01', avg_score: 4, check_in_count: 8, participant_count: 8 },
  ],
};

function filterByDepartment(rows, sql, params) {
  const department = params.find(value => value === 'CS' || value === 'EE');
  if (!department || !/department\)?\s*=\s*\?/i.test(sql)) return rows;
  return rows.filter(row => row.department === department);
}

dbConfig.query = async (sql, params = []) => {
  const normalized = sql.replace(/\s+/g, ' ').trim();
  calls.push({ sql: normalized, params });

  if (normalized.startsWith('CREATE TABLE IF NOT EXISTS')) {
    return [{ warningStatus: 0 }];
  }
  if (normalized.startsWith('SELECT department FROM profiles WHERE user_id = ?')) {
    const profile = state.profiles.find(row => row.user_id === params[0]);
    return [profile ? [{ department: profile.department }] : []];
  }
  if (normalized.includes('FROM users u') && normalized.includes('LEFT JOIN badge_tiers')) {
    const users = state.users.map(user => ({
      id: user.id,
      role: user.role,
      department: state.profiles.find(profile => profile.user_id === user.id)?.department,
    }));
    return [filterByDepartment(users, normalized, params)];
  }
  if (normalized.includes('FROM violation_history v')) {
    return [filterByDepartment(state.violations, normalized, params)];
  }
  if (normalized.startsWith('SELECT u.id AS user_id')) return [[]];
  if (normalized.startsWith('SELECT COUNT(*) AS count FROM violation_history')) return [[{ count: 0 }]];
  if (normalized.startsWith('SELECT COUNT(*) AS requiring_review')) {
    return [[{ requiring_review: 1, locked_accounts: 1 }]];
  }
  if (normalized.includes('FROM audit_logs a')) return [[]];
  if (normalized.includes('FROM reports r') && normalized.includes("r.status = 'escalated'")) {
    return [filterByDepartment(state.complaints, normalized, params)];
  }
  if (normalized.startsWith('SELECT * FROM reports WHERE id = ?')) {
    const complaint = state.complaints.find(row => row.id === Number(params[0]));
    return [complaint ? [complaint] : []];
  }
  if (normalized.startsWith('SELECT r.id FROM reports r')) {
    const complaint = state.complaints.find(row => row.id === params[0]);
    const reportedDepartment = state.profiles.find(row => row.user_id === complaint?.reported_id)?.department?.trim();
    const reporterDepartment = state.profiles.find(row => row.user_id === complaint?.reporter_id)?.department;
    const department = reportedDepartment || reporterDepartment;
    return [department === params[1] ? [{ id: complaint.id }] : []];
  }
  if (normalized.includes('FROM complaint_history h')) {
    const department = params.find(value => value === 'CS' || value === 'EE');
    return [department
      ? state.complaintHistory.filter(row => row.department === department)
      : state.complaintHistory];
  }
  if (normalized.includes('FROM mood_entries')) {
    const minimumParticipants = Number(params[params.length - 1]);
    const department = params.length > 1 ? params[0] : null;
    return [state.moodAggregateRows.filter(row =>
      row.participant_count >= minimumParticipants
      && (!department || row.department === department)
    )];
  }
  if (normalized.includes('SELECT mq.* FROM moderation_queue')) {
    const department = params[params.length - 1];
    return [state.moderationQueue.filter(item => {
      if (item.content_type === 'complaint') {
        const complaint = state.complaints.find(row => row.id === item.content_id);
        const reportedDepartment = state.profiles.find(row => row.user_id === complaint?.reported_id)?.department?.trim();
        const reporterDepartment = state.profiles.find(row => row.user_id === complaint?.reporter_id)?.department;
        return (reportedDepartment || reporterDepartment) === department;
      }
      return state.profiles.find(profile => profile.user_id === item.user_id)?.department === department;
    })];
  }
  if (normalized.startsWith('SELECT ar.id, ar.user_id') && normalized.includes('FROM academic_requests ar')) {
    const request = state.academicRequests.find(row => row.id === Number(params[0]));
    const department = params[1];
    return [request && (!department || request.department === department) ? [{ ...request }] : []];
  }
  if (normalized.includes('FROM academic_requests ar') && normalized.includes('scoped_requester.department')) {
    const department = params[params.length - 1];
    if (normalized.startsWith('SELECT ar.id, ar.user_id')) {
      return [state.academicRequests.filter(row =>
        row.id === Number(params[0]) && row.department === department
      )];
    }
    return [state.academicRequests.filter(row => row.department === department)];
  }
  if (normalized.startsWith('SELECT * FROM moderation_queue WHERE id = ?')) {
    const item = state.moderationQueue.find(row => row.id === Number(params[0]));
    return [item ? [item] : []];
  }
  if (normalized.startsWith('SELECT user_id FROM profiles WHERE user_id = ? AND department = ?')) {
    const profile = state.profiles.find(row => row.user_id === params[0] && row.department === params[1]);
    return [profile ? [{ user_id: profile.user_id }] : []];
  }
  if (normalized.startsWith('SELECT role FROM users WHERE id = ?')) {
    const user = state.users.find(row => row.id === params[0]);
    return [user ? [{ role: user.role }] : []];
  }
  if (normalized.startsWith('SELECT user_id FROM profiles WHERE user_id = ?')) {
    const profile = state.profiles.find(row => row.user_id === params[0]);
    return [profile ? [{ user_id: profile.user_id }] : []];
  }
  if (normalized.startsWith('UPDATE profiles SET department = ?')) {
    const profile = state.profiles.find(row => row.user_id === params[1]);
    if (profile) profile.department = params[0];
    return [{ affectedRows: profile ? 1 : 0 }];
  }
  if (normalized.startsWith('UPDATE users SET role = ?')) {
    const user = state.users.find(row => row.id === params[1]);
    if (user) user.role = params[0];
    return [{ affectedRows: user ? 1 : 0 }];
  }
  if (normalized.startsWith('UPDATE moderation_queue')) return [{ affectedRows: 1 }];
  if (normalized.startsWith('UPDATE profiles SET behavior_score')) return [{ affectedRows: 1 }];
  if (normalized.startsWith('INSERT INTO audit_logs')) return [{ insertId: 1 }];
  throw new Error(`Unhandled test query: ${normalized}`);
};
dbConfig.pool.getConnection = async () => ({
  beginTransaction: async () => {},
  commit: async () => {},
  rollback: async () => {},
  release: () => {},
  query: dbConfig.query,
});

const adminService = require('../modules/admin/admin.service');
const complaintService = require('../modules/complaint/complaint.service');
const moodService = require('../modules/mood/mood.service');
const safetyController = require('../modules/safety/safety.controller');
const academicService = require('../modules/academic/academic.service');
const profileService = require('../modules/profile/profile.service');
const trustService = require('../modules/trust/trust.service');
const profileController = require('../modules/profile/profile.controller');
const trustController = require('../modules/trust/trust.controller');
const attachDepartmentScope = require('../middleware/department-scope.middleware');
const { validateProfileUpdate } = require('../modules/profile/profile.validation');

test('Department Admin data APIs constrain users, violations, and audit queries to their department', async () => {
  const users = await adminService.getAllUsers('CS');
  assert.deepEqual(users.map(row => row.id), [10]);
  assert.match(calls.at(-1).sql, /WHERE p\.department = \?/);
  assert.doesNotMatch(calls.at(-1).sql, /u\.email/);
  assert.equal(users.some(row => Object.hasOwn(row, 'email')), false);
  assert.deepEqual(calls.at(-1).params, ['CS']);

  const allUsers = await adminService.getAllUsers();
  assert.deepEqual(allUsers.map(row => row.id), [10, 11]);
  assert.doesNotMatch(calls.at(-1).sql, /WHERE p\.department = \?/);
  assert.equal(allUsers.some(row => Object.hasOwn(row, 'email')), false);

  const violations = await adminService.getViolations('CS');
  assert.deepEqual(violations.map(row => row.id), [1]);
  assert.match(calls.at(-1).sql, /p\.department = \?/);

  await adminService.getAuditLogs('CS');
  assert.match(calls.at(-1).sql, /LOWER\(a\.target_type\) = 'user' AND a\.target_id REGEXP/);
  assert.doesNotMatch(calls.at(-1).sql, /target_user_id/);
  assert.deepEqual(calls.at(-1).params, ['CS']);
});

test('Department Admin security signal aggregate counts are department-scoped', async () => {
  const start = calls.length;
  await adminService.getSecuritySignals('CS');
  const departmentCalls = calls.slice(start);
  const accountsQuery = departmentCalls.find(call => call.sql.startsWith('SELECT u.id AS user_id'));
  assert.ok(accountsQuery);
  assert.doesNotMatch(accountsQuery.sql, /u\.email/);
  assert.match(
    departmentCalls.find(call => call.sql.includes('requiring_review')).sql,
    /WHERE \(is_locked = 1 OR failed_attempts >= 3\) AND id IN \(SELECT user_id FROM profiles WHERE department = \?\)/
  );
  const incidentsQuery = departmentCalls.find(call => call.sql.includes('SECURITY_BREACH_SESSION_INVALIDATION'));
  assert.match(incidentsQuery.sql, /target_profile\.department = \?/);
  assert.deepEqual(incidentsQuery.params, ['CS']);

  const globalStart = calls.length;
  await adminService.getSecuritySignals();
  const globalCalls = calls.slice(globalStart);
  const signalQuery = globalCalls.find(call => call.sql.includes('BREACH_SIGNAL_DETECTED'));
  assert.ok(signalQuery);
  assert.doesNotMatch(signalQuery.sql, /department = \?/);
});

test('Department Admin complaint and mood queries are department-scoped', async () => {
  const complaints = await complaintService.getEscalatedComplaints('CS');
  assert.deepEqual(complaints.map(row => row.id), [1]);
  assert.match(calls.at(-1).sql, /p_reported\.department/);
  assert.deepEqual(calls.at(-1).params, ['CS']);

  const history = await complaintService.getAllComplaintHistory({ department: 'CS' });
  assert.deepEqual(history.map(row => row.complaint_id), [1]);
  assert.match(calls.at(-1).sql, /EXISTS \(/);
  const start = calls.length;
  await assert.rejects(
    complaintService.resolveComplaint(2, 50, { action: 'resolve', note: 'Resolved after review.' }, 'CS'),
    /Complaint not found/
  );
  assert.equal(calls.slice(start).some(call => call.sql.startsWith('UPDATE reports')), false);

  const mood = await moodService.getAggregatedTrendsByDepartment('CS');
  assert.deepEqual(Object.keys(mood), ['CS']);
  assert.deepEqual(calls.at(-1).params, ['CS', 5]);
  assert.match(calls.at(-1).sql, /AND department = \?/);
});

test('Mood analytics hides groups below five and returns aggregate-only data at five or more', async () => {
  const originalMinimum = process.env.MIN_MOOD_AGGREGATE;
  const originalRows = state.moodAggregateRows;
  process.env.MIN_MOOD_AGGREGATE = '1';

  try {
    state.moodAggregateRows = [
      { department: 'CS', date: '2026-01-01', avg_score: 2, check_in_count: 4, participant_count: 4 },
    ];
    const belowMinimum = await moodService.getAggregatedTrendsByDepartment('CS');
    assert.deepEqual(belowMinimum, {});
    assert.deepEqual(calls.at(-1).params, ['CS', 5]);

    state.moodAggregateRows = [
      { department: 'CS', date: '2026-01-02', avg_score: 3, check_in_count: 5, participant_count: 5 },
      { department: 'CS', date: '2026-01-03', avg_score: 4, check_in_count: 6, participant_count: 6 },
    ];
    const aggregates = await moodService.getAggregatedTrendsByDepartment('CS');
    assert.deepEqual(aggregates.CS.map(row => row.participant_count), [5, 6]);
    assert.deepEqual(Object.keys(aggregates.CS[0]).sort(), [
      'avg_score',
      'check_in_count',
      'date',
      'participant_count',
    ]);
    assert.doesNotMatch(JSON.stringify(aggregates), /mood_subject_id|user_id|anonymous_id/);
    assert.match(calls.at(-1).sql, /HAVING COUNT\(\*\) >= \?/);
    assert.deepEqual(calls.at(-1).params, ['CS', 5]);
  } finally {
    if (originalMinimum === undefined) delete process.env.MIN_MOOD_AGGREGATE;
    else process.env.MIN_MOOD_AGGREGATE = originalMinimum;
    state.moodAggregateRows = originalRows;
  }
});

test('Department Admin moderation queues are scoped and cross-department actions return 404', async () => {
  const response = {
    statusCode: 0,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
  await safetyController.getModerationQueue({
    user: { role: 'department_admin', user_id: 50 },
    departmentScope: 'CS',
    query: {},
  }, response, error => { throw error; });
  await new Promise(resolve => setImmediate(resolve));

  assert.deepEqual(response.body.data.map(row => row.id), [1]);
  assert.match(calls.at(-1).sql, /COALESCE\(NULLIF\(TRIM\(scoped_reported\.department\), ''\), scoped_reporter\.department\)/);
  assert.deepEqual(calls.at(-1).params, ['CS', 'CS', 'CS']);

  let actionError;
  await new Promise(resolve => {
    safetyController.approveContent({
      user: { role: 'department_admin', user_id: 50 },
      departmentScope: 'CS',
      params: { id: '3' },
    }, response, error => {
      actionError = error;
      resolve();
    });
  });
  assert.equal(actionError.statusCode, 404);
  assert.equal(calls.some(call => call.sql.startsWith('UPDATE moderation_queue')), false);

  const penaltyActionErrors = [];
  for (const action of [safetyController.rejectContent, safetyController.escalateContent]) {
    await new Promise(resolve => {
      action({
        user: { role: 'department_admin', user_id: 50 },
        departmentScope: 'CS',
        params: { id: '3' },
      }, response, error => {
        penaltyActionErrors.push(error);
        resolve();
      });
    });
  }
  assert.deepEqual(penaltyActionErrors.map(error => error.statusCode), [404, 404]);
  assert.equal(calls.some(call => call.sql.startsWith('UPDATE moderation_queue')), false);
});

test('Department Admin assignment is Super Admin-only and cannot be self-edited', async () => {
  await assert.rejects(
    adminService.updateUserRole(10, 'department_admin', 30, 'admin', 'CS'),
    /Only a Super Admin can assign the Department Admin role/
  );
  await adminService.updateUserRole(10, 'department_admin', 31, 'super_admin', 'CS');
  assert.equal(state.users.find(user => user.id === 10).role, 'department_admin');
  assert.equal(state.profiles.find(profile => profile.user_id === 10).department, 'CS');

  assert.throws(
    () => validateProfileUpdate({ department: 'EE' }, 'department_admin'),
    /assignments can only be changed by a Super Admin/
  );

  let scopeError;
  await attachDepartmentScope(
    { user: { role: 'department_admin', user_id: 99 } },
    {},
    error => { scopeError = error; }
  );
  assert.equal(scopeError.statusCode, 403);
});

test('Department Admin academic request lists and details are limited to assigned department', async () => {
  const requests = await academicService.getOpenRequests(null, null, 'CS');
  assert.deepEqual(requests.map(row => row.id), [201]);
  assert.match(calls.at(-1).sql, /scoped_requester\.department = \?/);
  assert.deepEqual(calls.at(-1).params, ['CS']);

  const crossDepartmentRequest = await academicService.getRequestById(202, 50, 'department_admin', 'CS');
  assert.equal(crossDepartmentRequest, null);

  const superAdminRequest = await academicService.getRequestById(202, 90, 'super_admin');
  assert.equal(superAdminRequest.id, 202);
});

test('Department Admin public profiles and trust leaderboard ignore other departments', async () => {
  const originalGetProfile = profileService.getProfileByAnonymousId;
  const originalGetLeaderboard = trustService.getLeaderboard;
  profileService.getProfileByAnonymousId = async () => ({
    anonymous_id: 'peer-ee',
    role: 'student',
    department: 'EE',
  });
  let leaderboardDepartment;
  trustService.getLeaderboard = async department => {
    leaderboardDepartment = department;
    return [];
  };

  const callHandler = (handler, req) => new Promise((resolve, reject) => {
    const response = {
      statusCode: 0,
      body: null,
      status(code) { this.statusCode = code; return this; },
      json(body) { this.body = body; resolve(this); },
    };
    handler(req, response, reject);
  });

  try {
    await assert.rejects(callHandler(profileController.getPublicProfile, {
      user: { role: 'department_admin', user_id: 50 },
      departmentScope: 'CS',
      params: { anonymous_id: 'peer-ee' },
    }), /Profile not found/);

    await callHandler(trustController.getLeaderboard, {
      user: { role: 'department_admin', user_id: 50 },
      departmentScope: 'CS',
      query: { department: 'EE' },
    });
    assert.equal(leaderboardDepartment, 'CS');
  } finally {
    profileService.getProfileByAnonymousId = originalGetProfile;
    trustService.getLeaderboard = originalGetLeaderboard;
  }
});

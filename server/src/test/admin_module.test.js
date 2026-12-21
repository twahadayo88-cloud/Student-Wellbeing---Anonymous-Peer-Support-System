const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

process.env.DB_HOST = process.env.DB_HOST || 'localhost';
process.env.DB_USER = process.env.DB_USER || 'root';
process.env.DB_NAME = process.env.DB_NAME || 'peerbridge';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';

const dbConfig = require('../config/db.config');

// ─── In-memory state ─────────────────────────────────────────────────────────
const state = {
  users: [
    { id: 10, email: 'student1@uni.edu', role: 'student', is_locked: 0, failed_attempts: 0, lock_until: null, created_at: new Date(), last_login: new Date() },
    { id: 11, email: 'student2@uni.edu', role: 'student', is_locked: 0, failed_attempts: 0, lock_until: null, created_at: new Date(), last_login: new Date() },
    { id: 20, email: 'fac1@uni.edu', role: 'faculty', is_locked: 0, failed_attempts: 0, lock_until: null, created_at: new Date(), last_login: new Date() },
    { id: 30, email: 'admin1@uni.edu', role: 'admin', is_locked: 0, failed_attempts: 0, lock_until: null, created_at: new Date(), last_login: new Date() },
    { id: 31, email: 'admin2@uni.edu', role: 'super_admin', is_locked: 0, failed_attempts: 0, lock_until: null, created_at: new Date(), last_login: new Date() },
  ],
  profiles: [
    { user_id: 10, anonymous_id: 'CalmOwl#1001', department: 'CS', behavior_score: 100 },
    { user_id: 11, anonymous_id: 'BrightFox#1002', department: 'CS', behavior_score: 100 },
    { user_id: 20, anonymous_id: 'FacultyA#2001', department: 'CS', behavior_score: 100 },
    { user_id: 30, anonymous_id: 'AdminA#3001', department: null, behavior_score: 100 },
    { user_id: 31, anonymous_id: 'SuperB#3002', department: null, behavior_score: 100 },
  ],
  reports: [],
  moderationQueue: [],
  notifications: [],
  resources: [],
  auditLogs: [],
  complaintHistory: [],
  escalationRecords: [
    { id: 1, user_id: 10, anonymous_id: 'CalmOwl#1001', level: 'warning', reason: 'First review', content_ref: 'a', created_at: new Date('2026-01-01T00:00:00Z') },
    { id: 2, user_id: 11, anonymous_id: 'BrightFox#1002', level: 'suspension', reason: 'Repeated reports', content_ref: 'b', created_at: new Date('2026-01-02T00:00:00Z') },
    { id: 3, user_id: 10, anonymous_id: 'CalmOwl#1001', level: 'identity_reveal', reason: 'Approved request', content_ref: 'c', created_at: new Date('2026-01-03T00:00:00Z') },
  ],
  nextReportId: 1,
  nextModId: 1,
  nextHistoryId: 1,
};

function handleSql(sql, params = []) {
  const normalized = sql.replace(/\s+/g, ' ').trim();
  if (normalized.startsWith('CREATE TABLE') || normalized.startsWith('ALTER TABLE')) return [[]];
  if (normalized.includes('FROM moderation_rules')) return [[]];
  if (normalized.includes('FROM badge_tiers')) return [[]];
  if (normalized.includes('FROM trust_score')) return [[]];

  if (normalized.startsWith('SELECT anonymous_id FROM profiles WHERE user_id = ?')
      || normalized.startsWith('SELECT anonymous_id, department FROM profiles WHERE user_id = ?')) {
    const profile = state.profiles.find(row => row.user_id === params[0]);
    return [profile ? [{ anonymous_id: profile.anonymous_id, department: profile.department }] : []];
  }

  if (normalized.startsWith('SELECT department FROM profiles WHERE user_id = ?')) {
    const profile = state.profiles.find(row => row.user_id === params[0]);
    return [profile ? [{ department: profile.department }] : []];
  }

  if (normalized.startsWith('SELECT u.id, p.department FROM users u')) {
    const active = state.users
      .filter(u => u.role === 'faculty' && !u.is_locked)
      .map(u => ({
        id: u.id,
        department: state.profiles.find(profile => profile.user_id === u.id)?.department || null,
      }));
    return [active];
  }

  if (normalized.startsWith('SELECT id FROM users WHERE role')) {
    const active = state.users.filter(u => u.role === 'faculty' && !u.is_locked).map(u => ({ id: u.id }));
    return [active];
  }

  if (normalized.startsWith('SELECT role FROM users WHERE id = ?')) {
    const user = state.users.find(row => row.id === params[0]);
    return [user ? [{ role: user.role }] : []];
  }

  if (normalized.startsWith('UPDATE users SET role = ? WHERE id = ?')) {
    const [role, userId] = params;
    const user = state.users.find(row => row.id === userId);
    if (user) user.role = role;
    return [{ affectedRows: user ? 1 : 0 }];
  }

  // complaints: createComplaint insert
  if (normalized.startsWith('INSERT INTO reports')) {
    const [reporter_id, reported_id, category, reason, evidence_ref, is_flagged, priority, assigned_to] = params;
    const id = state.nextReportId++;
    state.reports.push({ id, reporter_id, reported_id, category, reason, evidence_ref, is_flagged, priority, status: 'under_review', level: 1, assigned_to, faculty_note: null, resolved_at: null, created_at: new Date() });
    return [{ insertId: id }];
  }

  if (normalized.startsWith('INSERT INTO complaint_history')) {
    const [complaint_id, actor_id, action, details] = params;
    state.complaintHistory.push({ id: state.nextHistoryId++, complaint_id, actor_id, action, details: JSON.parse(details), created_at: new Date() });
    return [{ insertId: state.nextHistoryId - 1 }];
  }

  if (normalized.startsWith('SELECT r.id, r.category') && normalized.includes("WHERE r.level = 2 AND r.status = 'escalated'")) {
    return [state.reports.filter(r => r.level === 2 && r.status === 'escalated').map(r => ({
      ...r,
      reporter_anonymous_id: state.profiles.find(p => p.user_id === r.reporter_id)?.anonymous_id || null,
      reported_anonymous_id: state.profiles.find(p => p.user_id === r.reported_id)?.anonymous_id || null,
    }))];
  }

  if (normalized.includes('FROM complaint_history h') && normalized.includes('WHERE h.complaint_id = ?')) {
    const complaintId = params[0];
    return [state.complaintHistory
      .filter(h => h.complaint_id === complaintId)
      .sort((a, b) => a.created_at - b.created_at)
      .map(h => ({ ...h, actor_role: state.users.find(u => u.id === h.actor_id)?.role || null }))];
  }

  if (normalized.includes('FROM complaint_history h')) {
    return [state.complaintHistory
      .slice()
      .reverse()
      .map(h => {
        const report = state.reports.find(r => r.id === h.complaint_id);
        return { ...h, actor_role: state.users.find(u => u.id === h.actor_id)?.role || null, category: report?.category || null, current_status: report?.status || null, current_level: report?.level || null };
      })];
  }

  if (normalized.startsWith('SELECT assigned_to, COUNT(*) AS active_count FROM reports')) {
    const counts = new Map();
    for (const r of state.reports) {
      if (r.level === 1 && ['open', 'under_review'].includes(r.status) && params.includes(r.assigned_to)) {
        counts.set(r.assigned_to, (counts.get(r.assigned_to) || 0) + 1);
      }
    }
    return [[...counts.entries()].map(([assigned_to, active_count]) => ({ assigned_to, active_count }))];
  }

  if (normalized.startsWith('UPDATE reports SET status = ?, level = ?, faculty_note = ?')) {
    const [status, level, note, resolvedAt, id, facultyId] = params;
    const row = state.reports.find(r => r.id === id && r.assigned_to === facultyId && r.level === 1);
    if (row) { row.status = status; row.level = level; row.faculty_note = note; row.resolved_at = resolvedAt; }
    return [{ affectedRows: row ? 1 : 0 }];
  }

  if (normalized.startsWith('UPDATE reports SET status = ?, faculty_note = ?')) {
    const [status, note, id] = params;
    const row = state.reports.find(r => r.id === id);
    if (row) { row.status = status; row.faculty_note = note; row.resolved_at = new Date(); }
    return [{ affectedRows: row ? 1 : 0 }];
  }

  if (normalized.startsWith('SELECT * FROM reports WHERE id = ?')) {
    return [state.reports.filter(r => r.id === params[0])];
  }

  if (normalized.startsWith('INSERT INTO moderation_queue')) {
    const literalType = normalized.match(/VALUES \('([^']+)'/);
    const [content_type, content_id, content_text, user_id, anonymous_id, ai_severity, ai_reason] = literalType
      ? [literalType[1], ...params]
      : params;
    const id = state.nextModId++;
    state.moderationQueue.push({ id, content_type, content_id, content_text, user_id, anonymous_id, ai_severity, ai_reason, status: 'pending', reviewed_by: null, reviewed_at: null, created_at: new Date() });
    return [{ insertId: id }];
  }

  if (normalized.startsWith('INSERT INTO resources')) {
    const id = state.resources.length + 1;
    state.resources.push({ id, params });
    return [{ insertId: id }];
  }

  if (normalized.startsWith('INSERT INTO notifications')) {
    state.notifications.push({ id: state.notifications.length + 1, user_id: params[0], type: params[1], message: params[2], created_at: new Date() });
    return [{ insertId: state.notifications.length }];
  }

  if (normalized.startsWith("SELECT mq.* FROM moderation_queue mq WHERE mq.status = 'pending'")) {
    let rows = state.moderationQueue.filter(q => q.status === 'pending');
    if (normalized.includes("content_type <> 'complaint' OR EXISTS")) {
      rows = rows.filter(item => item.content_type !== 'complaint' || state.reports.some(report =>
        report.id === item.content_id && report.level === 2 && report.status === 'escalated'));
    }
    if (normalized.includes('content_type = ?')) {
      const source = params[0];
      rows = rows.filter(q => q.content_type === source);
    }
    if (normalized.includes('ai_severity = ?')) {
      const severity = params[params.length - 1];
      rows = rows.filter(q => q.ai_severity === severity);
    }
    return [rows];
  }

  if (normalized.startsWith('SELECT mq.content_type, COUNT(*) AS count FROM moderation_queue mq') ||
      normalized.startsWith('SELECT mq.ai_severity, COUNT(*) AS count FROM moderation_queue mq')) {
    const isSource = normalized.startsWith('SELECT mq.content_type');
    const key = isSource ? 'content_type' : 'ai_severity';
    const counts = new Map();
    for (const q of state.moderationQueue.filter(q => q.status === 'pending')) {
      counts.set(q[key], (counts.get(q[key]) || 0) + 1);
    }
    return [[...counts.entries()].map(([value, count]) => isSource
      ? { content_type: value, count }
      : { ai_severity: value, count })];
  }

  if (normalized.startsWith('SELECT COUNT(*) AS total FROM escalation_records er')) {
    let rows = state.escalationRecords;
    if (normalized.includes('p.department = ?')) {
      rows = rows.filter(record => state.profiles.some(profile =>
        profile.user_id === record.user_id && profile.department === params[0]));
    }
    if (normalized.includes("er.level <> 'identity_reveal'")) {
      rows = rows.filter(record => record.level !== 'identity_reveal');
    }
    if (normalized.includes('er.level = ?')) {
      rows = rows.filter(record => record.level === params[params.length - 1]);
    }
    return [[{ total: rows.length }]];
  }

  if (normalized.startsWith('SELECT er.* FROM escalation_records er')) {
    let rows = state.escalationRecords;
    if (normalized.includes('p.department = ?')) {
      rows = rows.filter(record => state.profiles.some(profile =>
        profile.user_id === record.user_id && profile.department === params[0]));
    }
    if (normalized.includes("er.level <> 'identity_reveal'")) {
      rows = rows.filter(record => record.level !== 'identity_reveal');
    }
    if (normalized.includes('er.level = ?')) {
      rows = rows.filter(record => record.level === params[params.length - 1]);
    }
    const pagination = normalized.match(/LIMIT (\d+) OFFSET (\d+)$/);
    const limit = Number(pagination[1]);
    const offset = Number(pagination[2]);
    rows = rows.slice().sort((a, b) => b.created_at - a.created_at).slice(offset, offset + limit);
    return [rows];
  }

  if (normalized.startsWith('SELECT user_id, anonymous_id, behavior_score FROM profiles WHERE behavior_score < 30')) {
    return [state.profiles.filter(p => p.behavior_score < 30).map(p => ({ user_id: p.user_id, anonymous_id: p.anonymous_id, behavior_score: p.behavior_score }))];
  }

  if (normalized.startsWith('SELECT COUNT(*) as total FROM users')) {
    const total = normalized.includes('role !=') ? state.users.filter(u => u.role !== 'super_admin').length : state.users.length;
    return [[{ total }]];
  }

  if (normalized.startsWith('INSERT INTO audit_logs')) {
    const [user_id, action, target_type, target_id, severity, details] = params;
    state.auditLogs.push({ user_id, action, target_type, target_id, severity, details });
    return [{ insertId: state.auditLogs.length }];
  }

  if (normalized.includes('FROM audit_logs a')) {
    state.lastAuditSql = normalized;
    let rows = state.auditLogs.map(log => {
      const targetUserId = log.target_type === 'user' && /^\d+$/.test(String(log.target_id))
        ? Number(log.target_id)
        : null;
      const scopedUserId = targetUserId || log.user_id;
      return {
        ...log,
        anonymous_id: state.profiles.find(profile => profile.user_id === scopedUserId)?.anonymous_id || null,
        actor_anonymous_id: state.profiles.find(profile => profile.user_id === log.user_id)?.anonymous_id || null,
        actor_role: state.users.find(user => user.id === log.user_id)?.role || null,
        target_anonymous_id: state.profiles.find(profile => profile.user_id === targetUserId)?.anonymous_id || null,
        target_role: state.users.find(user => user.id === targetUserId)?.role || null,
      };
    });
    if (normalized.includes('scoped_profile.department = ?')) {
      rows = rows.filter(log => {
        const targetUserId = log.target_type === 'user' && /^\d+$/.test(String(log.target_id))
          ? Number(log.target_id)
          : null;
        const scopedUserId = targetUserId || log.user_id;
        return state.profiles.find(profile => profile.user_id === scopedUserId)?.department === params[0];
      });
    }
    return [rows];
  }

  if (normalized.startsWith('SELECT u.id,') && normalized.includes('FROM users u') && normalized.includes('LEFT JOIN badge_tiers')) {
    state.lastUserListSql = normalized;
    return [[{ id: 10, role: 'student', is_locked: 0, anonymous_id: 'CalmOwl#1001', department: 'CS', behavior_score: 82 }]];
  }

  if (normalized.startsWith('SELECT COUNT(*) as total FROM violation_history')) return [[{ total: 0 }]];
  if (normalized.includes('FROM violation_history v')) return [[]];
  if (normalized.includes('FROM audit_logs')) return [[]];
  if (normalized.includes('FROM policy_reviews')) return [[]];
  if (normalized.includes('FROM notice_appeals')) return [[]];
  if (normalized.includes('COUNT(*) AS count') && normalized.includes('FROM violation_history')) return [[{ count: 0 }]];
  if (normalized.includes('requiring_review')) return [[{ requiring_review: 0, locked_accounts: 0 }]];

  throw new Error(`Unhandled mock SQL: ${normalized.slice(0, 120)}`);
}

dbConfig.query = async (sql, params) => handleSql(sql, params);
dbConfig.pool.getConnection = async () => ({
  beginTransaction: async () => { }, commit: async () => { }, rollback: async () => { }, release: () => { },
  query: async (sql, params) => handleSql(sql, params),
});

const socketConfigPath = require.resolve('../config/socket.config');
require.cache[socketConfigPath] = {
  id: socketConfigPath,
  filename: socketConfigPath,
  loaded: true,
  exports: { getIO: () => null, emitAdminEvent: () => {} },
};

// ─── Controllers under test ─────────────────────────────────────────────────
const safetyController = require('../modules/safety/safety.controller');
const complaintService = require('../modules/complaint/complaint.service');
const adminService = require('../modules/admin/admin.service');

function mockRes() {
  return {
    statusCode: 0,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

// asyncHandler runs the handler body in a later microtask; flush before asserting.
async function flush() { await new Promise(resolve => setImmediate(resolve)); }

const CLIENT_SRC = path.join(__dirname, '..', '..', '..', 'client', 'src');

test('audit logs return actor and target pseudonyms independently', async () => {
  state.auditLogs.push({
    id: 99991,
    user_id: 30,
    action: 'UPDATE_ROLE',
    target_type: 'user',
    target_id: '10',
    severity: 'LOW',
    details: null,
    created_at: new Date('2026-02-01T10:00:00Z'),
  });

  const logs = await adminService.getAuditLogs('CS');
  const log = logs.find(entry => entry.id === 99991);

  assert.ok(log);
  assert.equal(log.actor_anonymous_id, 'AdminA#3001');
  assert.equal(log.actor_role, 'admin');
  assert.equal(log.target_anonymous_id, 'CalmOwl#1001');
  assert.equal(log.target_role, 'student');
  assert.equal(log.anonymous_id, 'CalmOwl#1001');
  assert.match(state.lastAuditSql, /actor_profile\.anonymous_id AS actor_anonymous_id/);
  assert.match(state.lastAuditSql, /target_profile\.anonymous_id AS target_anonymous_id/);
  assert.match(state.lastAuditSql, /scoped_profile\.department = \?/);
});

test('Admin user records include the behavior score needed for an informed override', async () => {
  const users = await adminService.getAllUsers('CS');

  assert.equal(users[0].behavior_score, 82);
  assert.match(state.lastUserListSql, /p\.behavior_score/);
  assert.match(state.lastUserListSql, /WHERE p\.department = \?/);
});

test('Module 6: no counselor_admin anywhere in the codebase', () => {
  const serverRoot = path.join(__dirname, '..');
  const clientRoot = CLIENT_SRC;
  const offenders = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (full === __filename) continue;
      if (entry.isDirectory() && entry.name !== 'node_modules' && entry.name !== '.git') walk(full);
      else if (/\.(js|jsx|ts|tsx)$/.test(entry.name)) {
        const text = fs.readFileSync(full, 'utf8');
        if (text.includes('counselor_admin')) offenders.push(full);
      }
    }
  };
  walk(serverRoot);
  walk(clientRoot);
  assert.deepEqual(offenders, [], 'counselor_admin must be fully removed');

  const schema = fs.readFileSync(path.join(__dirname, '..', '..', 'database_schema.sql'), 'utf8');
  assert.match(schema, /`role` enum\('student','faculty','admin','department_admin','super_admin'\)/);
});

test('Module 6: no SOS remnants in server or client source', () => {
  const roots = [
    path.join(__dirname, '..'),
    path.join(__dirname, '..', '..', '..', 'client', 'src'),
  ];
  const offenders = [];
  for (const root of roots) {
    const walk = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (full === __filename) continue;
        if (entry.isDirectory() && entry.name !== 'node_modules' && entry.name !== '.git' && entry.name !== 'scratch') walk(full);
        else if (/\.(js|jsx|ts|tsx)$/.test(entry.name)) {
          const text = fs.readFileSync(full, 'utf8');
          if (/\bSOS\b|sos_button|sos_request|sos_alert/i.test(text)) offenders.push(full);
        }
      }
    };
    walk(root);
  }
  assert.deepEqual(offenders, [], 'no SOS references may remain');
});

test('Module 6: startup migration creates moderation_queue, notifications, and trust infrastructure tables', () => {
  const migration = fs.readFileSync(path.join(__dirname, '..', 'database', 'apply_migration.js'), 'utf8');
  for (const table of ['moderation_queue', 'notifications', 'moderation_rules', 'trust_score_history', 'audit_logs', 'violation_history', 'policy_reviews', 'complaint_history', 'escalation_records']) {
    assert.ok(migration.includes(`CREATE TABLE IF NOT EXISTS ${table}`), `${table} must be created by startup SQL`);
  }
  assert.ok(migration.includes("'chat_request'"), 'chat_request must be a supported moderation source');
  assert.ok(migration.includes("ENUM('helpful','interesting','important')"), 'notice reactions must support all three required values');
});

test('Module 6: unified moderation queue filters by severity', async () => {
  state.moderationQueue.push(
    { id: 1, content_type: 'message', content_id: null, content_text: 'a', user_id: 10, anonymous_id: 'CalmOwl#1001', ai_severity: 'HIGH', ai_reason: 'r', status: 'pending', created_at: new Date('2024-01-02') },
    { id: 2, content_type: 'notice_post', content_id: 5, content_text: 'b', user_id: 11, anonymous_id: 'BrightFox#1002', ai_severity: 'MEDIUM', ai_reason: 'r', status: 'pending', created_at: new Date('2024-01-03') },
    { id: 3, content_type: 'message', content_id: null, content_text: 'c', user_id: 11, anonymous_id: 'BrightFox#1002', ai_severity: 'MEDIUM', ai_reason: 'r', status: 'pending', created_at: new Date('2024-01-04') },
  );

  const req = { user: { role: 'admin', user_id: 30 }, query: { severity: 'HIGH' } };
  const res = mockRes();
  await safetyController.getModerationQueue(req, res); await flush();
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.data.length, 1);
  assert.equal(res.body.data[0].ai_severity, 'HIGH');
});

test('Module 6: unified moderation queue filters by source module', async () => {
  const req = { user: { role: 'admin', user_id: 30 }, query: { source: 'notice_post' } };
  const res = mockRes();
  await safetyController.getModerationQueue(req, res); await flush();
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.data.length, 1);
  assert.equal(res.body.data[0].content_type, 'notice_post');
});

test('Module 6: unified moderation queue without filters returns all pending', async () => {
  const req = { user: { role: 'admin', user_id: 30 }, query: {} };
  const res = mockRes();
  await safetyController.getModerationQueue(req, res); await flush();
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.data.length, 3);
});

test('Module 6: moderation facets surface source modules and severities', async () => {
  const req = { user: { role: 'admin', user_id: 30 }, query: {} };
  const res = mockRes();
  await safetyController.getModerationQueueFacets(req, res); await flush();
  assert.equal(res.statusCode, 200);
  const { sources, severities } = res.body.data;
  assert.ok(sources.some(s => s.content_type === 'message' && s.count === 2));
  assert.ok(sources.some(s => s.content_type === 'notice_post' && s.count === 1));
  assert.ok(severities.some(s => s.ai_severity === 'HIGH' && s.count === 1));
  assert.ok(severities.some(s => s.ai_severity === 'MEDIUM' && s.count === 2));
});

test('Module 6: escalation history is paginated, filterable, and department-scoped', async () => {
  const filtered = mockRes();
  await safetyController.getEscalationHistory({
    query: { page: '1', limit: '1', level: 'suspension' },
    departmentScope: null,
  }, filtered);
  await flush();
  assert.equal(filtered.body.data.records.length, 1);
  assert.equal(filtered.body.data.records[0].level, 'suspension');
  assert.deepEqual(filtered.body.data.pagination, {
    page: 1,
    limit: 1,
    totalRecords: 1,
    totalPages: 1,
  });

  const scoped = mockRes();
  await safetyController.getEscalationHistory({
    query: { page: '1', limit: '100' },
    departmentScope: 'CS',
  }, scoped);
  await flush();
  assert.equal(scoped.body.data.records.length, 2);
  assert.ok(scoped.body.data.records.every(record => record.level !== 'identity_reveal'));
});

test('Module 6: Higher Authority complaint workflow — faculty escalates, admin sees only Level 2', async () => {
  const complaintId = await complaintService.createComplaint(10, 11, 'harassment', 'Repeated harassment after blocking attempts.', null, false);
  // faculty 20 resolves directly first case
  await complaintService.reviewLevelOneComplaint(complaintId, 20, 'escalate', 'Serious pattern needs Higher Authority review.');

  const escalated = await complaintService.getEscalatedComplaints();
  assert.equal(escalated.length, 1);
  assert.equal(escalated[0].id, complaintId);
  assert.equal(escalated[0].level, 2);

  // permanent history readable and includes all three entries
  const history = await complaintService.getAllComplaintHistory({ complaintId });
  const actions = history.map(h => h.action);
  assert.ok(actions.includes('COMPLAINT_SUBMITTED'));
  assert.ok(actions.includes('COMPLAINT_ASSIGNED'));
  assert.ok(actions.includes('COMPLAINT_ESCALATED'));
});

test('Module 6: mood aggregated trends endpoint is admin-only guarded', () => {
  const moodController = require('../modules/mood/mood.controller');
  assert.equal(typeof moodController.getAggregatedTrends, 'function');
  const source = fs.readFileSync(path.join(__dirname, '..', 'modules', 'mood', 'mood.controller.js'), 'utf8');
  assert.ok(source.includes("!['admin', 'department_admin', 'super_admin'].includes(req.user.role)"), 'mood trends must double-check admin role');
});

test('Module 6: Admin Panel client shows escalated complaints + permanent history + unified queue with filters', () => {
  const panel = fs.readFileSync(path.join(CLIENT_SRC, 'pages', 'AdminPanel.jsx'), 'utf8');
  assert.ok(panel.includes("/complaints/admin/escalated"), 'Admin panel must load escalated complaints');
  assert.ok(panel.includes("/complaints/admin/history"), 'Admin panel must load permanent complaint history');
  assert.ok(panel.includes("Unified Moderation Queue"), 'Admin panel must show unified moderation queue');
  assert.ok(panel.includes("Filter moderation queue by source module"), 'queue must filter by source');
  assert.ok(panel.includes("Filter moderation queue by severity"), 'queue must filter by severity');
  assert.ok(!panel.includes("'academic'"), 'academic moderation must live in Faculty Portal, not Admin Panel');
});

test('Module 6: Faculty Portal is separate and loads faculty-only queues', () => {
  const dashboard = fs.readFileSync(path.join(CLIENT_SRC, 'components', 'dashboard', 'FacultyDashboard.jsx'), 'utf8');
  assert.ok(dashboard.includes('/complaints/faculty/mine'), 'faculty portal loads assigned complaints');
  assert.ok(dashboard.includes('/resources/faculty/pending'), 'faculty portal loads resource approvals');
  assert.ok(dashboard.includes('/notices/faculty/review'), 'faculty portal loads notice moderation queue');
  assert.ok(dashboard.includes('/academic/trends'), 'faculty portal loads academic trends');

  const sidebar = fs.readFileSync(path.join(CLIENT_SRC, 'components', 'layout', 'Sidebar.jsx'), 'utf8');
  const adminHasComplaints = sidebar.includes("{ to: '/complaint-review', label: 'Escalated', icon: AlertIcon }");
  const facultyHasComplaints = sidebar.includes("{ to: '/complaint-review', label: 'Complaints', icon: AlertIcon }");
  assert.ok(adminHasComplaints && facultyHasComplaints, 'faculty and admin views stay separated');
});

test('Communication REST routes restrict student-only conversation and block/report actions', () => {
  const routes = fs.readFileSync(path.join(__dirname, '..', 'modules', 'communication', 'communication.routes.js'), 'utf8');
  assert.match(routes, /router\.get\('\/conversations', restrictTo\('student'\), getConversations\)/);
  assert.match(routes, /router\.get\('\/conversations\/:id\/messages', restrictTo\('student'\), getMessages\)/);
  assert.match(routes, /router\.post\('\/messages', restrictTo\('student'\), sendMessage\)/);
  assert.match(routes, /router\.post\('\/block', restrictTo\('student'\), blockUser\)/);
  assert.match(routes, /router\.post\('\/report', restrictTo\('student'\), reportUser\)/);
  assert.match(routes, /router\.get\('\/broadcasts', restrictTo\('student', 'faculty', 'department_admin', 'admin', 'super_admin'\), getBroadcasts\)/);
});

test('Module 6: leaderboard shows real data or explicit empty/error state — no hard-coded fallback', () => {
  const board = fs.readFileSync(path.join(CLIENT_SRC, 'pages', 'Leaderboard.jsx'), 'utf8');
  assert.ok(board.includes("/trust/leaderboard"), 'leaderboard fetches real data');
  assert.ok(!board.includes('fallbackData'), 'no hard-coded fallback array');
  assert.ok(board.includes("No rankings available for"), 'selected-month empty state present');
  assert.ok(board.includes("Rankings are shown only for the selected month."), 'empty state identifies the requested period');
  assert.ok(board.includes("Leaderboard data is unavailable."), 'explicit error state present');
});

test('Module 6: user management cannot create Super Admins or let department admins grant Admin role', async () => {
  await assert.rejects(
    adminService.updateUserRole(10, 'super_admin', 30, 'admin'),
    /Only student, faculty, and department_admin roles/
  );
  await assert.rejects(
    adminService.updateUserRole(10, 'admin', 30, 'admin'),
    /admin accounts are provisioned outside public role management/
  );
  await assert.rejects(
    adminService.updateUserRole(31, 'faculty', 30, 'super_admin'),
    /managed by IT/
  );
  await adminService.updateUserRole(10, 'faculty', 30, 'admin');
  assert.equal(state.users.find(row => row.id === 10).role, 'faculty');
  assert.ok(state.auditLogs.some(log => log.action === 'UPDATE_ROLE' && log.user_id === 30));
});

test('Module 6: flagged resources enter the unified moderation queue', async () => {
  const resourceService = require('../modules/resources/resources.service');
  const result = await resourceService.createResource(10, {
    title: 'An abusive resource title',
    description: 'You are an idiot for refusing to share these notes.',
    category: 'notes',
    externalUrl: 'https://example.edu/resource',
  }, null);
  assert.equal(result.flagged, true);
  const queueItem = state.moderationQueue.find(item => item.content_type === 'resource' && item.content_id === result.id);
  assert.ok(queueItem);
  assert.equal(queueItem.ai_severity, 'MEDIUM');
});

test('Module 6: complaint moderation entries stay hidden until Level 2 escalation', async () => {
  state.reports.push(
    { id: 901, level: 1, status: 'under_review' },
    { id: 902, level: 2, status: 'escalated' },
  );
  state.moderationQueue.push(
    { id: 901, content_type: 'complaint', content_id: 901, ai_severity: 'HIGH', status: 'pending' },
    { id: 902, content_type: 'complaint', content_id: 902, ai_severity: 'HIGH', status: 'pending' },
  );
  const response = mockRes();
  await safetyController.getModerationQueue({ user: { role: 'admin', user_id: 30 }, query: {} }, response);
  await flush();
  assert.deepEqual(response.body.data.filter(item => item.content_type === 'complaint').map(item => item.content_id), [902]);
});

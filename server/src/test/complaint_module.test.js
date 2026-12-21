const test = require('node:test');
const assert = require('node:assert/strict');

process.env.DB_HOST = process.env.DB_HOST || 'localhost';
process.env.DB_USER = process.env.DB_USER || 'root';
process.env.DB_NAME = process.env.DB_NAME || 'peerbridge';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';

const dbConfig = require('../config/db.config');

// In-memory state simulating users, profiles, reports, complaint_history, escalation_records
const state = {
  users: [
    { id: 10, email: 'student1@uni.edu', role: 'student', is_deleted: 0, is_locked: 0, deletion_scheduled_at: null },
    { id: 11, email: 'student2@uni.edu', role: 'student', is_deleted: 0, is_locked: 0, deletion_scheduled_at: null },
    { id: 20, email: 'fac1@uni.edu', role: 'faculty', is_deleted: 0, is_locked: 0, deletion_scheduled_at: null },
    { id: 21, email: 'fac2@uni.edu', role: 'faculty', is_deleted: 0, is_locked: 0, deletion_scheduled_at: null },
    { id: 22, email: 'fac_locked@uni.edu', role: 'faculty', is_deleted: 0, is_locked: 1, deletion_scheduled_at: null },
    { id: 19, email: 'fac_other_dept@uni.edu', role: 'faculty', is_deleted: 0, is_locked: 0, deletion_scheduled_at: null },
    { id: 30, email: 'admin1@uni.edu', role: 'admin', is_deleted: 0, is_locked: 0, deletion_scheduled_at: null },
    { id: 31, email: 'admin2@uni.edu', role: 'super_admin', is_deleted: 0, is_locked: 0, deletion_scheduled_at: null },
  ],
  profiles: [
    { user_id: 10, anonymous_id: 'CalmOwl#1001', department: 'Computer Science' },
    { user_id: 11, anonymous_id: 'BrightFox#1002', department: 'Computer Science' },
    { user_id: 20, anonymous_id: 'FacultyA#2001', department: 'Computer Science' },
    { user_id: 21, anonymous_id: 'FacultyB#2002', department: 'Computer Science' },
    { user_id: 30, anonymous_id: 'AdminA#3001' },
    { user_id: 31, anonymous_id: 'SuperB#3002' },
    { user_id: 19, anonymous_id: 'FacultyC#2003', department: 'Electrical Engineering' },
  ],
  reports: [],
  moderationQueue: [],
  complaint_history: [],
  escalation_records: [],
  nextReportId: 1,
  nextHistoryId: 1,
  nextEscalationId: 1,
};

function handleSql(sql, params = []) {
  const normalized = sql.replace(/\s+/g, ' ').trim();

  if (
    normalized.startsWith('CREATE TABLE') ||
    normalized.startsWith('ALTER TABLE')
  ) {
    return [[]];
  }

  if (normalized.includes('FROM moderation_rules')) {
    return [[]];
  }

  if (normalized.includes('FROM profiles WHERE anonymous_id = ?')) {
    const [anon] = params;
    const match = state.profiles.find(p => p.anonymous_id === anon);
    return [match ? [{ user_id: match.user_id }] : []];
  }

  if (normalized.startsWith('SELECT anonymous_id FROM profiles WHERE user_id = ?')
      || normalized.startsWith('SELECT anonymous_id, department FROM profiles WHERE user_id = ?')) {
    const [userId] = params;
    const match = state.profiles.find(p => p.user_id === userId);
    return [match ? [{ anonymous_id: match.anonymous_id, department: match.department }] : []];
  }

  if (normalized.startsWith('SELECT department FROM profiles WHERE user_id = ?')) {
    const [userId] = params;
    const match = state.profiles.find(p => p.user_id === userId);
    return [match ? [{ department: match.department }] : []];
  }

  if (normalized.startsWith('SELECT role FROM users WHERE id = ?')) {
    const [id] = params;
    const match = state.users.find(u => u.id === id);
    return [match ? [{ role: match.role }] : []];
  }

  if (normalized.startsWith('SELECT u.id, p.department FROM users u')) {
    const active = state.users
      .filter(u => u.role === 'faculty' && !u.is_deleted && !u.is_locked && !u.deletion_scheduled_at)
      .map(u => ({
        id: u.id,
        department: state.profiles.find(p => p.user_id === u.id)?.department || null,
      }));
    return [active];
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

  if (normalized.startsWith('INSERT INTO reports')) {
    const [reporter_id, reported_id, category, reason, evidence_ref, is_flagged, priority, assigned_to] = params;
    const id = state.nextReportId++;
    state.reports.push({
      id,
      reporter_id,
      reported_id,
      category,
      reason,
      evidence_ref,
      is_flagged,
      priority,
      status: 'under_review',
      level: 1,
      assigned_to,
      faculty_note: null,
      resolved_at: null,
      created_at: new Date(),
    });
    return [{ insertId: id }];
  }

  if (normalized.startsWith('INSERT INTO complaint_history')) {
    const [complaint_id, actor_id, action, details] = params;
    const id = state.nextHistoryId++;
    state.complaint_history.push({
      id,
      complaint_id,
      actor_id,
      action,
      details: JSON.parse(details),
      created_at: new Date(),
    });
    return [{ insertId: id }];
  }

  if (normalized.startsWith('INSERT INTO moderation_queue')) {
    const [content_id, content_text, user_id, anonymous_id, ai_severity, ai_reason] = params;
    state.moderationQueue.push({
      id: state.moderationQueue.length + 1,
      content_type: 'complaint',
      content_id,
      content_text,
      user_id,
      anonymous_id,
      ai_severity,
      ai_reason,
      status: 'pending',
    });
    return [{ insertId: state.moderationQueue.length }];
  }

  if (normalized.includes('FROM reports r') && normalized.includes('WHERE r.assigned_to = ? AND r.level = 1')) {
    const [facultyId] = params;
    const rows = state.reports
      .filter(r => r.assigned_to === facultyId && r.level === 1 && ['under_review', 'open'].includes(r.status))
      .sort((a, b) => {
        const pDiff = (b.priority === 'high' ? 1 : 0) - (a.priority === 'high' ? 1 : 0);
        if (pDiff !== 0) return pDiff;
        const fDiff = Number(b.is_flagged) - Number(a.is_flagged);
        if (fDiff !== 0) return fDiff;
        return b.id - a.id;
      })
      .map(r => ({
        ...r,
        reporter_anonymous_id: state.profiles.find(p => p.user_id === r.reporter_id)?.anonymous_id || null,
        reported_anonymous_id: state.profiles.find(p => p.user_id === r.reported_id)?.anonymous_id || null,
      }));
    return [rows];
  }

  if (normalized.includes('FROM reports WHERE reporter_id = ?')) {
    const [reporterId] = params;
    return [state.reports.filter(r => r.reporter_id === reporterId)];
  }

  if (normalized.includes('FROM reports r') && normalized.includes("WHERE r.level = 2 AND r.status = 'escalated'")) {
    const rows = state.reports
      .filter(r => r.level === 2 && r.status === 'escalated')
      .map(r => ({
        ...r,
        reporter_anonymous_id: state.profiles.find(p => p.user_id === r.reporter_id)?.anonymous_id || null,
        reported_anonymous_id: state.profiles.find(p => p.user_id === r.reported_id)?.anonymous_id || null,
        escalated_by_faculty_id: r.assigned_to,
      }));
    return [rows];
  }

  if (normalized.startsWith('SELECT * FROM reports WHERE id = ?')) {
    const [id] = params;
    return [state.reports.filter(r => r.id === id)];
  }

  if (normalized.startsWith('UPDATE reports SET status = ?, level = ?, faculty_note = ?, resolved_at = ?')) {
    const [status, level, note, resolvedAt, id, facultyId] = params;
    const row = state.reports.find(r => r.id === id && r.assigned_to === facultyId && r.level === 1);
    if (row) {
      row.status = status;
      row.level = level;
      row.faculty_note = note;
      row.resolved_at = resolvedAt;
    }
    return [{ affectedRows: row ? 1 : 0 }];
  }

  if (normalized.startsWith('UPDATE reports SET status = ?, faculty_note = ?, resolved_at = NOW() WHERE id = ?')) {
    const [status, note, id] = params;
    const row = state.reports.find(r => r.id === id);
    if (row) {
      row.status = status;
      row.faculty_note = note;
      row.resolved_at = new Date();
    }
    return [{ affectedRows: row ? 1 : 0 }];
  }

  if (normalized.startsWith('SELECT id FROM escalation_records')) {
    const [contentRef] = params;
    return [state.escalation_records.filter(
      e => e.level === 'identity_reveal' && e.content_ref === contentRef && e.secondary_approval_by === null
    )];
  }

  if (normalized.startsWith('INSERT INTO escalation_records')) {
    const [user_id, reason, content_ref, actioned_by] = params;
    const id = state.nextEscalationId++;
    state.escalation_records.push({
      id,
      user_id,
      anonymous_id: null,
      level: 'identity_reveal',
      reason,
      content_ref,
      actioned_by,
      secondary_approval_by: null,
      created_at: new Date(),
    });
    return [{ insertId: id }];
  }

  if (normalized.includes('FROM escalation_records er') && normalized.includes('WHERE er.id = ?')) {
    const [recordId] = params;
    const rows = state.escalation_records
      .filter(er => er.id === recordId && er.level === 'identity_reveal' && er.secondary_approval_by === null)
      .map(er => {
        const report = state.reports.find(r => r.id === Number(er.content_ref));
        if (!report || report.level !== 2 || report.status !== 'escalated') return null;
        return { ...er, reported_id: report.reported_id, reporter_id: report.reporter_id };
      })
      .filter(Boolean);
    return [rows];
  }

  if (normalized.includes('FROM escalation_records er') && normalized.includes('WHERE er.level = \'identity_reveal\'')) {
    const rows = state.escalation_records
      .filter(er => er.level === 'identity_reveal' && er.secondary_approval_by === null)
      .map(er => {
        const report = state.reports.find(r => r.id === Number(er.content_ref));
        if (!report || report.level !== 2 || report.status !== 'escalated') return null;
        return {
          record_id: er.id,
          complaint_id: er.content_ref,
          justification: er.reason,
          actioned_by: er.actioned_by,
          created_at: er.created_at,
        };
      })
      .filter(Boolean);
    return [rows];
  }

  if (normalized.startsWith('UPDATE escalation_records SET secondary_approval_by = ? WHERE id = ?')) {
    const [approverId, recordId] = params;
    const row = state.escalation_records.find(er => er.id === recordId);
    if (row) row.secondary_approval_by = approverId;
    return [{ affectedRows: row ? 1 : 0 }];
  }

  if (normalized.startsWith('SELECT id, email FROM users WHERE id = ?')) {
    const [id] = params;
    const user = state.users.find(u => u.id === id);
    return [user ? [{ id: user.id, email: user.email }] : []];
  }

  if (normalized.includes('FROM complaint_history h') && normalized.includes('WHERE h.complaint_id = ?')) {
    const [complaintId] = params;
    const rows = state.complaint_history
      .filter(h => h.complaint_id === complaintId)
      .map(h => ({
        ...h,
        actor_role: state.users.find(u => u.id === h.actor_id)?.role || null,
        actor_anonymous_id: state.profiles.find(p => p.user_id === h.actor_id)?.anonymous_id || null,
      }));
    return [rows];
  }

  if (normalized.includes('FROM complaint_history h')) {
    const rows = state.complaint_history
      .slice()
      .reverse()
      .map(h => {
        const report = state.reports.find(r => r.id === h.complaint_id);
        return {
          ...h,
          actor_role: state.users.find(u => u.id === h.actor_id)?.role || null,
          actor_anonymous_id: state.profiles.find(p => p.user_id === h.actor_id)?.anonymous_id || null,
          category: report?.category || null,
          current_status: report?.status || null,
          current_level: report?.level || null,
        };
      });
    return [rows];
  }

  throw new Error(`Unhandled mock SQL: ${normalized}`);
}

dbConfig.query = async (sql, params) => handleSql(sql, params);
dbConfig.pool.getConnection = async () => ({
  beginTransaction: async () => {},
  commit: async () => {},
  rollback: async () => {},
  release: () => {},
  query: async (sql, params) => handleSql(sql, params),
});

const complaintService = require('../modules/complaint/complaint.service');
const complaintRoutes = require('../modules/complaint/complaint.routes');
const complaintController = require('../modules/complaint/complaint.controller');
const safetyRoutes = require('../modules/safety/safety.routes');
const contentSafety = require('../services/contentSafety.service');

test('Module 4: complaint categories match fixed set', () => {
  assert.deepEqual(complaintService.COMPLAINT_CATEGORIES, [
    'harassment',
    'abusive_language',
    'academic_dispute',
    'privacy_violation',
    'spam_or_scam',
    'other',
  ]);
});

test('Module 4: auto-assigns to single active faculty, prioritizes high-severity abuse flags without auto-escalating', async () => {
  // Normal complaint -> lands with faculty 20 (active count 0 vs 0, lowest id)
  const id1 = await complaintService.createComplaint(
    10,
    11,
    'academic_dispute',
    'Disagreement over shared lab assignment contribution.',
    'post:42',
    { isFlagged: false, priority: 'normal', severity: 'low', matchedTerms: [] }
  );
  assert.equal(id1, 1);

  // High-severity flagged complaint -> lands with faculty 21 (least loaded active), stays Level 1, priority='high'
  const safety = await contentSafety.analyzeContent('I will kill you if you report me');
  assert.equal(safety.isFlagged, true);
  assert.equal(safety.severity, 'high');

  const id2 = await complaintService.createComplaint(
    10,
    11,
    'harassment',
    'I will kill you if you report me',
    null,
    {
      isFlagged: safety.isFlagged,
      priority: safety.severity === 'high' ? 'high' : 'normal',
      severity: safety.severity,
      matchedTerms: safety.matchedTerms,
    }
  );
  assert.equal(id2, 2);

  // Verify same-department routing keeps complaints away from the least-ID faculty in another department.
  const fac20Queue = await complaintService.getComplaintsForFaculty(20);
  const fac21Queue = await complaintService.getComplaintsForFaculty(21);
  const fac22Queue = await complaintService.getComplaintsForFaculty(22);
  const fac19Queue = await complaintService.getComplaintsForFaculty(19);

  assert.equal(fac20Queue.length, 1);
  assert.equal(fac20Queue[0].id, id1);
  assert.equal(fac21Queue.length, 1);
  assert.equal(fac21Queue[0].id, id2);
  assert.equal(fac21Queue[0].priority, 'high');
  assert.equal(fac21Queue[0].level, 1);
  assert.equal(fac19Queue.length, 0);
  assert.equal(fac22Queue.length, 0);
  assert.equal(state.moderationQueue.length, 1);
  assert.equal(state.moderationQueue[0].content_type, 'complaint');
  assert.equal(state.moderationQueue[0].content_id, id2);
  assert.equal(state.moderationQueue[0].ai_severity, 'HIGH');
  assert.equal(fac22Queue.length, 0);

  // Higher Authority sees zero unescalated Level 1 complaints
  const escalatedBefore = await complaintService.getEscalatedComplaints();
  assert.equal(escalatedBefore.length, 0);
});

test('Module 4: faculty isolation, escalation to Level 2, resolution, permanent history, and dual-approval identity reveal', async () => {
  // Faculty 20 cannot act on complaint #2 (assigned to faculty 21)
  await assert.rejects(
    complaintService.reviewLevelOneComplaint(2, 20, 'resolve', 'Trying to hijack'),
    /Only the assigned faculty member/
  );

  // Faculty 21 cannot escalate without a 10+ char note
  await assert.rejects(
    complaintService.reviewLevelOneComplaint(2, 21, 'escalate', 'short'),
    /at least 10 characters/
  );

  // Faculty 21 escalates complaint #2 to Level 2
  await complaintService.reviewLevelOneComplaint(2, 21, 'escalate', 'Contains severe threats requiring Higher Authority review.');

  // Higher Authority now sees complaint #2 (and still NOT complaint #1)
  const escalated = await complaintService.getEscalatedComplaints();
  assert.equal(escalated.length, 1);
  assert.equal(escalated[0].id, 2);
  assert.equal(escalated[0].level, 2);

  // Dual-approval identity reveal
  const { escalation_record_id } = await complaintService.requestIdentityReveal(
    2,
    30,
    'Repeated severe harassment threat confirmed in escalated case.'
  );
  assert.ok(escalation_record_id);

  // Same admin cannot approve own request
  await assert.rejects(
    complaintService.approveIdentityReveal(escalation_record_id, 30),
    /different administrator/
  );

  // Second admin approves reveal
  const revealed = await complaintService.approveIdentityReveal(escalation_record_id, 31);
  assert.equal(revealed.email, 'student2@uni.edu');
  assert.equal(revealed.complaint_id, 2);

  // Higher Authority resolves Level 2 complaint #2
  await complaintService.resolveComplaint(2, 31, {
    action: 'resolve',
    note: 'Disciplinary warning issued by Higher Authority.',
  });

  // Escalated active queue is now empty, while permanent complaint_history retains full record
  const escalatedAfter = await complaintService.getEscalatedComplaints();
  assert.equal(escalatedAfter.length, 0);

  const caseAudit = await complaintService.getComplaintAuditTrail(2);
  assert.deepEqual(
    caseAudit.map(entry => entry.action),
    [
      'COMPLAINT_SUBMITTED',
      'COMPLAINT_ASSIGNED',
      'COMPLAINT_ESCALATED',
      'IDENTITY_REVEAL_REQUESTED',
      'IDENTITY_REVEAL_APPROVED',
      'COMPLAINT_RESOLVED',
    ]
  );

  const allHistory = await complaintService.getAllComplaintHistory();
  assert.ok(allHistory.length >= 8);
});

test('Module 4: route role guards enforce strict student/faculty/admin separation', async () => {
  const routeLayers = complaintRoutes.stack.filter(layer => layer.route);
  const routeMap = new Map(
    routeLayers.map(layer => {
      const methods = Object.keys(layer.route.methods).join(',').toUpperCase();
      return [`${methods} ${layer.route.path}`, layer.route.stack.length];
    })
  );

  assert.ok(routeMap.has('POST /'));
  assert.ok(routeMap.has('GET /my'));
  assert.ok(routeMap.has('GET /faculty/mine'));
  assert.ok(routeMap.has('PATCH /:id/review'));
  assert.ok(routeMap.has('GET /admin/escalated'));
  assert.ok(routeMap.has('GET /admin/history'));
  assert.ok(routeMap.has('GET /admin/reveal-pending'));
  assert.ok(routeMap.has('POST /:id/resolve'));
  assert.ok(routeMap.has('GET /:id/audit'));
  assert.ok(routeMap.has('POST /:id/reveal-request'));
  assert.ok(routeMap.has('POST /reveal-approve/:recordId'));

  const routeFor = path => routeLayers.find(layer => layer.route.path === path).route;
  const roleGuardAllows = (route, role) => new Promise(resolve => {
    route.stack[0].handle({ user: { role } }, {}, error => resolve(error || null));
  });
  for (const role of ['student', 'faculty', 'department_admin']) {
    assert.equal((await roleGuardAllows(routeFor('/:id/reveal-request'), role)).statusCode, 403);
    assert.equal((await roleGuardAllows(routeFor('/reveal-approve/:recordId'), role)).statusCode, 403);
  }
  for (const role of ['admin', 'super_admin']) {
    assert.equal(await roleGuardAllows(routeFor('/:id/reveal-request'), role), null);
    assert.equal(await roleGuardAllows(routeFor('/reveal-approve/:recordId'), role), null);
  }

  assert.equal(
    safetyRoutes.stack.some(layer => layer.route?.path === '/identity-reveal/:userId'),
    false
  );
  assert.equal(require('../modules/safety/safety.controller').revealIdentity, undefined);
});

test('Module 4: identity reveal requires justification and an eligible escalated complaint', async () => {
  await assert.rejects(
    complaintService.requestIdentityReveal(2, 30, undefined),
    /Justification must be between 20 and 1000 characters/
  );
  await assert.rejects(
    complaintService.requestIdentityReveal(2, 30, 'too short'),
    /Justification must be between 20 and 1000 characters/
  );
  const missingBodyError = await new Promise(resolve => {
    complaintController.requestReveal({
      params: { id: '2' },
      user: { user_id: 30, role: 'admin' },
    }, {
      status() { return this; },
      json() { return this; },
    }, resolve);
  });
  assert.equal(missingBodyError.statusCode, 400);
  await assert.rejects(
    complaintService.requestIdentityReveal(
      1,
      30,
      'A sufficiently detailed reason for this reveal request.'
    ),
    /available only for escalated complaints/
  );
});

test('Module 4: complaint & communication controllers wire abuse detection, faculty assignment, and audit trail', async () => {
  const complaintController = require('../modules/complaint/complaint.controller');
  const communicationController = require('../modules/communication/communication.controller');

  const invokeHandler = (handler, req) =>
    new Promise((resolve, reject) => {
      const res = {
        statusCode: 200,
        body: null,
        status(code) { this.statusCode = code; return this; },
        json(payload) { this.body = payload; resolve(this); return this; },
      };
      handler(req, res, err => (err ? reject(err) : resolve(res)));
    });

  // Submit complaint via controller (supports description + evidence_refs aliases)
  const submitRes = await invokeHandler(complaintController.submitComplaint, {
    user: { user_id: 10, role: 'student', anonymous_id: 'CalmOwl#1001' },
    body: {
      reported_against_anonymous_id: 'BrightFox#1002',
      category: 'abusive_language',
      description: 'You are such an idiot in chat.',
      evidence_refs: 'msg:99',
    },
  });
  assert.equal(submitRes.statusCode, 201);
  assert.equal(submitRes.body.data.is_flagged, true);
  assert.equal(submitRes.body.data.priority, 'normal');

  // Chat quick-report routes through complaintService + contentSafety
  const chatReportRes = await invokeHandler(communicationController.reportUser, {
    user: { user_id: 10, role: 'student', anonymous_id: 'CalmOwl#1001' },
    body: {
      anonymous_id: 'BrightFox#1002',
      reason: 'Sending unsolicited spam links in direct chat.',
    },
  });
  assert.equal(chatReportRes.statusCode, 201);
  assert.ok(chatReportRes.body.data.complaint_id);

  // Permanent history endpoint returns audit entries
  const histRes = await invokeHandler(complaintController.getPermanentHistory, {
    user: { user_id: 30, role: 'admin' },
    query: {},
  });
  assert.equal(histRes.statusCode, 200);
  assert.ok(histRes.body.data.length >= 10);
});

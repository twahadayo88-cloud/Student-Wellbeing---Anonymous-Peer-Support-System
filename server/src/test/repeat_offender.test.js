const test = require('node:test');
const assert = require('node:assert/strict');

process.env.DB_HOST = process.env.DB_HOST || 'localhost';
process.env.DB_USER = process.env.DB_USER || 'root';
process.env.DB_NAME = process.env.DB_NAME || 'peerbridge';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';

const dbConfig = require('../config/db.config');
const userId = 10;
const profile = {
  user_id: userId,
  anonymous_id: 'CalmOwl#1010',
  behavior_score: 100,
  department: 'CS',
};
const state = {
  queue: [101, 102, 103].map((contentId, index) => ({
    id: index + 1,
    content_type: 'resource',
    content_id: contentId,
    user_id: userId,
    ai_severity: 'HIGH',
    ai_reason: 'confirmed moderation violation',
    status: 'pending',
  })),
  violations: [],
  escalations: [],
  auditLogs: [],
};

function getRepeatOffenderRows() {
  const count = state.violations.length;
  if (count < 3) return [];
  return [{
    user_id: userId,
    anonymous_id: profile.anonymous_id,
    behavior_score: profile.behavior_score,
    violation_count: count,
    high_severity_count: state.violations.filter(row => row.severity === 'HIGH').length,
    last_violation_at: state.violations.reduce(
      (latest, row) => row.created_at > latest ? row.created_at : latest,
      new Date(0)
    ),
  }];
}

dbConfig.query = async (sql, params = []) => {
  const normalized = sql.replace(/\s+/g, ' ').trim();

  if (normalized.startsWith('CREATE TABLE')) return [[]];
  if (normalized.startsWith('SELECT * FROM moderation_queue WHERE id = ?')) {
    const item = state.queue.find(row => row.id === Number(params[0]));
    return [item ? [{ ...item }] : []];
  }
  if (normalized.startsWith("UPDATE moderation_queue SET status = 'rejected'")) {
    const item = state.queue.find(row => row.id === Number(params[1]));
    if (item) item.status = 'rejected';
    return [{ affectedRows: item ? 1 : 0 }];
  }
  if (normalized.startsWith("UPDATE resources SET status = 'rejected'")) {
    return [{ affectedRows: 1 }];
  }
  if (normalized.startsWith('SELECT anonymous_id FROM profiles WHERE user_id = ?')
      || normalized.startsWith('SELECT anonymous_id, department FROM profiles WHERE user_id = ?')) {
    return [[{ anonymous_id: profile.anonymous_id, department: profile.department }]];
  }
  if (normalized.startsWith('SELECT department FROM profiles WHERE user_id = ?')) {
    return [[{ department: profile.department }]];
  }
  if (normalized.startsWith('INSERT INTO escalation_records')) {
    state.escalations.push(params);
    return [{ insertId: state.escalations.length }];
  }
  if (normalized.startsWith('INSERT INTO notifications')) {
    return [{ insertId: 1 }];
  }
  if (normalized.startsWith('INSERT INTO violation_history')) {
    const [targetUserId, violationType, severity, messageLink, sourceKey] = params;
    if (state.violations.some(row => row.source_key === sourceKey)) {
      const error = new Error('Duplicate violation source key');
      error.code = 'ER_DUP_ENTRY';
      throw error;
    }
    state.violations.push({
      user_id: targetUserId,
      violation_type: violationType,
      severity,
      message_link: messageLink,
      source_key: sourceKey,
      created_at: new Date(),
    });
    return [{ insertId: state.violations.length }];
  }
  if (normalized.startsWith('SELECT behavior_score FROM profiles WHERE user_id = ?')) {
    return [[{ behavior_score: profile.behavior_score }]];
  }
  if (normalized.startsWith('UPDATE profiles SET behavior_score = GREATEST')) {
    profile.behavior_score = Math.max(0, Math.min(100, profile.behavior_score + params[0]));
    return [{ affectedRows: 1 }];
  }
  if (normalized.startsWith('SELECT behavior_score, anonymous_id FROM profiles WHERE user_id = ?')
      || normalized.startsWith('SELECT behavior_score, anonymous_id, department FROM profiles WHERE user_id = ?')) {
    return [[{ behavior_score: profile.behavior_score, anonymous_id: profile.anonymous_id, department: profile.department }]];
  }
  if (normalized.startsWith('INSERT INTO audit_logs')) {
    state.auditLogs.push({ action: params[1], details: params[5] });
    return [{ insertId: state.auditLogs.length }];
  }
  if (normalized.includes('FROM violation_history v')) {
    return [getRepeatOffenderRows()];
  }

  throw new Error(`Unhandled test query: ${normalized}`);
};

dbConfig.pool.getConnection = async () => ({
  beginTransaction: async () => {},
  execute: async (sql, params = []) => {
    const normalized = sql.replace(/\s+/g, ' ').trim();
    if (normalized.startsWith('SELECT id FROM moderation_queue')) {
      const item = state.queue.find(row => row.id === Number(params[0]) && row.status === 'pending');
      return [item ? [{ id: item.id }] : []];
    }
    if (normalized.startsWith('SELECT id FROM resources')) return [[{ id: params[0] }]];
    if (normalized.startsWith("UPDATE resources SET status = 'rejected'")) return [{ affectedRows: 1 }];
    if (normalized.startsWith('UPDATE moderation_queue SET status = ?')) {
      const item = state.queue.find(row => row.id === Number(params[2]));
      if (item) item.status = params[0];
      return [{ affectedRows: item ? 1 : 0 }];
    }
    if (normalized.startsWith('INSERT INTO audit_logs')) {
      state.auditLogs.push({ action: params[1], details: params[5] });
      return [{ insertId: state.auditLogs.length }];
    }
    throw new Error(`Unhandled transaction query: ${normalized}`);
  },
  commit: async () => {},
  rollback: async () => {},
  release: () => {},
});

const trustService = require('../modules/trust/trust.service');
trustService.handleTrustEvent = async () => {};
const safetyController = require('../modules/safety/safety.controller');
const adminController = require('../modules/admin/admin.controller');

function invoke(handler, req) {
  return new Promise((resolve, reject) => {
    const res = {
      status(statusCode) {
        this.statusCode = statusCode;
        return this;
      },
      json(body) {
        resolve({ statusCode: this.statusCode, body });
      },
    };
    handler(req, res, reject);
  });
}

test('confirmed moderation decisions are deduplicated and appear in Admin repeat offenders', async () => {
  for (const item of state.queue) {
    await invoke(safetyController.rejectContent, {
      params: { id: String(item.id) },
      user: { user_id: 30, role: 'admin' },
      departmentScope: null,
    });
  }

  await assert.rejects(
    invoke(safetyController.rejectContent, {
      params: { id: '1' },
      user: { user_id: 30, role: 'admin' },
      departmentScope: null,
    }),
    error => error.statusCode === 409
  );

  assert.equal(state.violations.length, 3);
  assert.equal(new Set(state.violations.map(row => row.source_key)).size, 3);

  const result = await invoke(adminController.getRepeatOffenders, {
    departmentScope: null,
  });
  assert.equal(result.statusCode, 200);
  assert.equal(result.body.data.length, 1);
  assert.equal(result.body.data[0].user_id, userId);
  assert.equal(result.body.data[0].violation_count, 3);
  assert.equal(result.body.data[0].high_severity_count, 3);
});

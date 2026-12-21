const test = require('node:test');
const assert = require('node:assert/strict');

process.env.DB_HOST = process.env.DB_HOST || 'localhost';
process.env.DB_USER = process.env.DB_USER || 'root';
process.env.DB_NAME = process.env.DB_NAME || 'peerbridge';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';

const dbConfig = require('../config/db.config');
const state = {
  queue: [
    { id: 1, content_type: 'message', content_id: 11, user_id: 7, ai_severity: 'MEDIUM', status: 'pending' },
    { id: 2, content_type: 'complaint', content_id: 21, user_id: 8, ai_severity: 'HIGH', status: 'pending' },
    { id: 3, content_type: 'resource', content_id: 31, user_id: 9, ai_severity: 'HIGH', status: 'pending' },
    { id: 4, content_type: 'notice_post', content_id: 41, user_id: 10, ai_severity: 'MEDIUM', status: 'pending' },
    { id: 5, content_type: 'academic_request', content_id: 51, user_id: 11, ai_severity: 'HIGH', status: 'pending' },
  ],
  transactionCalls: [],
  escalations: [],
  audits: [],
};

dbConfig.query = async (sql, params = []) => {
  const normalized = sql.replace(/\s+/g, ' ').trim();
  if (normalized.startsWith('CREATE TABLE IF NOT EXISTS')) return [[]];
  if (normalized.startsWith('SELECT * FROM moderation_queue WHERE id = ?')) {
    const item = state.queue.find(row => row.id === Number(params[0]));
    return [item ? [{ ...item }] : []];
  }
  if (normalized.startsWith('SELECT department FROM profiles WHERE user_id = ?')) return [[]];
  throw new Error(`Unexpected moderation query: ${normalized}`);
};

dbConfig.pool.getConnection = async () => ({
  beginTransaction: async () => {},
  execute: async (sql, params = []) => {
    const normalized = sql.replace(/\s+/g, ' ').trim();
    state.transactionCalls.push({ sql: normalized, params });
    if (normalized.startsWith('SELECT id FROM moderation_queue')) {
      const item = state.queue.find(row => row.id === Number(params[0]) && row.status === 'pending');
      return [item ? [{ id: item.id }] : []];
    }
    if (/^SELECT id FROM (chat_messages|reports|resources|notice_posts|academic_requests) WHERE id = \? FOR UPDATE$/.test(normalized)) {
      return [[{ id: params[0] }]];
    }
    if (normalized.startsWith('UPDATE moderation_queue SET status = ?')) {
      const item = state.queue.find(row => row.id === Number(params[2]));
      if (item) item.status = params[0];
      return [{ affectedRows: item ? 1 : 0 }];
    }
    if (normalized.startsWith('INSERT INTO complaint_history')) return [{ insertId: 1 }];
    if (normalized.startsWith('INSERT INTO audit_logs')) {
      state.audits.push(params);
      return [{ insertId: state.audits.length }];
    }
    if (normalized.startsWith('UPDATE chat_messages')
        || normalized.startsWith('UPDATE reports')
        || normalized.startsWith('UPDATE resources')
        || normalized.startsWith('UPDATE notice_posts')
        || normalized.startsWith('UPDATE academic_requests')
        || normalized.startsWith('UPDATE notice_appeals')) {
      return [{ affectedRows: 1 }];
    }
    throw new Error(`Unexpected moderation transaction query: ${normalized}`);
  },
  commit: async () => {},
  rollback: async () => {},
  release: () => {},
});

const safetyService = require('../modules/safety/safety.service');
safetyService.escalateUser = async (...args) => { state.escalations.push(args); };
const safetyController = require('../modules/safety/safety.controller');

function invoke(handler, id) {
  return new Promise((resolve, reject) => {
    const response = {
      statusCode: 0,
      body: null,
      status(code) { this.statusCode = code; return this; },
      json(body) { this.body = body; resolve(this); },
    };
    handler({
      params: { id: String(id) },
      user: { user_id: 30, role: 'admin' },
      departmentScope: null,
    }, response, reject);
  });
}

test('chat moderation decisions update the source message and create an audit record', async () => {
  await invoke(safetyController.approveContent, 1);
  assert.ok(state.transactionCalls.some(call => call.sql.startsWith('UPDATE chat_messages SET is_flagged = 0')));
  assert.equal(state.queue[0].status, 'approved');
  assert.ok(state.audits.some(params => params[1] === 'MODERATION_ITEM_APPROVED'));
});

test('rejecting a complaint dismisses its source without penalizing the reporter', async () => {
  await invoke(safetyController.rejectContent, 2);
  assert.ok(state.transactionCalls.some(call => call.sql.startsWith("UPDATE reports SET status = 'dismissed'")));
  assert.ok(state.transactionCalls.some(call => call.sql.startsWith('INSERT INTO complaint_history')));
  assert.equal(state.queue[1].status, 'rejected');
  assert.equal(state.escalations.length, 0);
  assert.ok(state.audits.some(params => params[1] === 'MODERATION_ITEM_REJECTED'));
});

test('rejecting a resource updates its source and continues the established penalty workflow', async () => {
  await invoke(safetyController.rejectContent, 3);
  assert.ok(state.transactionCalls.some(call => call.sql.startsWith("UPDATE resources SET status = 'rejected'")));
  assert.equal(state.queue[2].status, 'rejected');
  assert.equal(state.escalations.length, 1);
});

test('approving a notice updates its source and pending appeals', async () => {
  await invoke(safetyController.approveContent, 4);
  assert.ok(state.transactionCalls.some(call => call.sql.startsWith("UPDATE notice_posts SET status = 'published'")));
  assert.ok(state.transactionCalls.some(call => call.sql.startsWith("UPDATE notice_appeals SET status = 'reviewed'")));
  assert.equal(state.queue[3].status, 'approved');
  assert.ok(state.audits.some(params => params[1] === 'MODERATION_ITEM_APPROVED'));
});

test('approving an academic request updates moderation state and queue atomically', async () => {
  await invoke(safetyController.approveContent, 5);
  assert.ok(state.transactionCalls.some(call => call.sql.startsWith("UPDATE academic_requests SET ai_moderation_status = 'clean'")));
  assert.equal(state.queue[4].status, 'approved');
  assert.ok(state.audits.some(params => params[1] === 'MODERATION_ITEM_APPROVED'));
});

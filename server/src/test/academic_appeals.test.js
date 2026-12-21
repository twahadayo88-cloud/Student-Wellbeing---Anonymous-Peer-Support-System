const test = require('node:test');
const assert = require('node:assert/strict');

process.env.DB_HOST = process.env.DB_HOST || 'localhost';
process.env.DB_USER = process.env.DB_USER || 'root';
process.env.DB_NAME = process.env.DB_NAME || 'peerbridge';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';

const dbConfig = require('../config/db.config');
const calls = [];
let offeredRequestId = null;
let wrongDepartment = false;

dbConfig.query = async (sql, params = []) => {
  const normalized = sql.replace(/\s+/g, ' ').trim();
  calls.push({ sql: normalized, params });
  if (normalized.startsWith('SELECT a.id, a.request_id')) {
    return [[{
      id: 8,
      request_id: 77,
      appeal_reason: 'Please reconsider this academic request.',
      status: 'pending',
      anonymous_id: 'CalmOwl#1001',
    }]];
  }
  throw new Error(`Unexpected appeal query outside transaction: ${normalized}`);
};

dbConfig.pool.getConnection = async () => ({
  beginTransaction: async () => {},
  commit: async () => {},
  rollback: async () => {},
  release: () => {},
  query: async (sql, params = []) => {
    const normalized = sql.replace(/\s+/g, ' ').trim();
    calls.push({ sql: normalized, params });
    if (normalized.startsWith('SELECT a.request_id')) {
      return wrongDepartment
        ? [[]]
        : [[{ request_id: 77, user_id: 10, appeal_reason: 'Please reconsider this academic request.' }]];
    }
    if (normalized.startsWith('UPDATE request_appeals')) return [{ affectedRows: 1 }];
    if (normalized.startsWith('UPDATE academic_requests')) return [{ affectedRows: 1 }];
    if (normalized.startsWith('UPDATE moderation_queue')) return [{ affectedRows: 1 }];
    if (normalized.startsWith('INSERT INTO audit_logs')) return [{ insertId: 1 }];
    throw new Error(`Unexpected appeal transaction query: ${normalized}`);
  },
});

const academicServicePath = require.resolve('../modules/academic/academic.service');
require.cache[academicServicePath] = {
  id: academicServicePath,
  filename: academicServicePath,
  loaded: true,
  exports: {
    _offerToNextHelper: async requestId => { offeredRequestId = requestId; },
  },
};

const adminService = require('../modules/admin/admin.service');

test('academic appeals are department-scoped and approval updates the request and audit history', async () => {
  calls.length = 0;
  const pending = await adminService.getPendingAcademicAppeals('Computer Science');
  assert.equal(pending.length, 1);
  assert.match(calls[0].sql, /p\.department = \?/);
  assert.deepEqual(calls[0].params, ['Computer Science']);

  wrongDepartment = true;
  await assert.rejects(
    adminService.reviewAcademicAppeal(8, 30, 'approved', '', 'Electrical Engineering'),
    error => error.statusCode === 404
  );
  assert.equal(calls.some(call => call.sql.startsWith('UPDATE request_appeals')), false);

  wrongDepartment = false;
  await adminService.reviewAcademicAppeal(8, 30, 'approved', 'Reviewed and accepted.', 'Computer Science');
  assert.ok(calls.some(call => call.sql.startsWith('UPDATE academic_requests')));
  const audit = calls.find(call => call.sql.startsWith('INSERT INTO audit_logs'));
  assert.equal(audit.params[1], 'ACADEMIC_APPEAL_APPROVED');
  assert.equal(audit.params[2], 'academic_request');
  assert.equal(offeredRequestId, 77);
});

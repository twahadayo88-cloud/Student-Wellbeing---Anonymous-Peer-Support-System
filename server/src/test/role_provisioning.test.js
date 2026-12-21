const test = require('node:test');
const assert = require('node:assert/strict');

process.env.DB_HOST = process.env.DB_HOST || 'localhost';
process.env.DB_USER = process.env.DB_USER || 'root';
process.env.DB_NAME = process.env.DB_NAME || 'peerbridge';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';

const dbConfig = require('../config/db.config');
const state = { role: 'student', assignedRole: null, audits: [] };
dbConfig.query = async (sql, params = []) => {
  const normalized = sql.replace(/\s+/g, ' ').trim();
  if (normalized.startsWith('SELECT role FROM users WHERE id = ?')) {
    return [[{ role: state.role }]];
  }
  if (normalized.startsWith('UPDATE users SET role = ? WHERE id = ?')) {
    state.assignedRole = params[0];
    return [{ affectedRows: 1 }];
  }
  if (normalized.startsWith('INSERT INTO audit_logs')) {
    state.audits.push(params);
    return [{ insertId: state.audits.length }];
  }
  throw new Error(`Unexpected role provisioning query: ${normalized}`);
};

const adminService = require('../modules/admin/admin.service');

test('public role changes cannot create administrator accounts', async () => {
  await assert.rejects(
    adminService.updateUserRole(7, 'admin', 2, 'super_admin'),
    error => error.statusCode === 400
  );
  await assert.rejects(
    adminService.updateUserRole(7, 'super_admin', 2, 'super_admin'),
    error => error.statusCode === 400
  );
});

test('faculty promotion is available only to admins and is audited', async () => {
  await assert.rejects(
    adminService.updateUserRole(7, 'faculty', 8, 'student'),
    error => error.statusCode === 403
  );

  state.assignedRole = null;
  state.audits.length = 0;
  await adminService.updateUserRole(7, 'faculty', 2, 'admin');
  assert.equal(state.assignedRole, 'faculty');
  assert.equal(state.audits.length, 1);
});

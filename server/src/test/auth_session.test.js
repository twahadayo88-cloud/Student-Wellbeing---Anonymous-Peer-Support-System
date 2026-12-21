const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');

process.env.DB_HOST = process.env.DB_HOST || 'localhost';
process.env.DB_USER = process.env.DB_USER || 'root';
process.env.DB_NAME = process.env.DB_NAME || 'peerbridge';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';

const dbConfig = require('../config/db.config');
const env = require('../config/env.config');
const state = {
  users: [
    { id: 12, role: 'student', is_locked: 0, lock_until: null, is_deleted: 0, session_version: 0, failed_attempts: 0 },
    { id: 13, role: 'student', is_locked: 0, lock_until: null, is_deleted: 0, session_version: 0, failed_attempts: 4 },
    { id: 14, role: 'super_admin', is_locked: 0, lock_until: null, is_deleted: 0, session_version: 0, failed_attempts: 0 },
  ],
  auditLogs: [],
  escalations: [],
};

function findUser(id) {
  return state.users.find(user => user.id === Number(id));
}

dbConfig.query = async (sql, params = []) => {
  const normalized = sql.replace(/\s+/g, ' ').trim();

  if (normalized.startsWith('CREATE TABLE')) {
    return [[]];
  }
  if (normalized.startsWith('SELECT id FROM blacklisted_tokens')) {
    return [[]];
  }
  if (normalized.startsWith('SELECT role FROM users WHERE id = ?')) {
    const user = findUser(params[0]);
    return [user ? [{ role: user.role }] : []];
  }
  if (normalized.startsWith('SELECT role, is_locked')) {
    const user = findUser(params[0]);
    return [user ? [user] : []];
  }
  if (normalized.startsWith('SELECT id FROM users WHERE role IN')) {
    return [state.users.filter(user => ['student', 'faculty'].includes(user.role)).map(user => ({ id: user.id }))];
  }
  if (normalized.startsWith('SELECT anonymous_id FROM profiles WHERE user_id = ?')
      || normalized.startsWith('SELECT anonymous_id, department FROM profiles WHERE user_id = ?')) {
    return [[{ anonymous_id: `User${params[0]}#1234`, department: 'CS' }]];
  }
  if (normalized.startsWith('INSERT INTO escalation_records')) {
    state.escalations.push(params);
    return [{ insertId: state.escalations.length }];
  }
  if (normalized.startsWith('UPDATE users SET is_locked = 1, lock_until = ?')) {
    const user = findUser(params[1]);
    user.is_locked = 1;
    user.lock_until = params[0];
    return [{ affectedRows: 1 }];
  }
  if (normalized.startsWith('UPDATE users SET failed_attempts = failed_attempts + 1')) {
    findUser(params[0]).failed_attempts += 1;
    return [{ affectedRows: 1 }];
  }
  if (normalized.startsWith('SELECT failed_attempts FROM users WHERE id = ?')) {
    return [[{ failed_attempts: findUser(params[0]).failed_attempts }]];
  }
  if (normalized.startsWith('UPDATE users SET is_locked = true, lock_until = ?')) {
    const user = findUser(params[1]);
    user.is_locked = 1;
    user.lock_until = params[0];
    return [{ affectedRows: 1 }];
  }
  if (normalized.startsWith('SELECT COUNT(*) AS recent_locks')) {
    return [[{ recent_locks: 3 }]];
  }
  if (normalized.startsWith('INSERT INTO audit_logs')) {
    state.auditLogs.push({ action: params[1] || params[0], details: params[5] || params[4] });
    return [{ insertId: state.auditLogs.length }];
  }
  if (normalized.startsWith('UPDATE users SET session_version')) {
    findUser(params[0]).session_version += 1;
    return [{ affectedRows: 1 }];
  }
  if (normalized.startsWith('UPDATE users SET failed_attempts = 0')) {
    const user = findUser(params[0]);
    user.failed_attempts = 0;
    user.is_locked = 0;
    user.lock_until = null;
    return [{ affectedRows: 1 }];
  }
  if (normalized.startsWith('UPDATE users SET password_hash =')) {
    const user = findUser(params[1]);
    user.is_locked = 0;
    user.lock_until = null;
    return [{ affectedRows: 1 }];
  }

  throw new Error(`Unexpected test query: ${normalized}`);
};

dbConfig.pool.getConnection = async () => ({
  beginTransaction: async () => {},
  query: async (sql, params = []) => {
    const normalized = sql.replace(/\s+/g, ' ').trim();
    if (normalized.startsWith('UPDATE users SET session_version')) {
      const targets = state.users.filter(user => ['student', 'faculty'].includes(user.role));
      targets.forEach(user => { user.session_version += 1; });
      return [{ affectedRows: targets.length }];
    }
    if (normalized.startsWith('INSERT INTO audit_logs')) {
      state.auditLogs.push({
        user_id: params[0],
        action: params[1],
        target_type: params[2],
        severity: params[3],
        details: params[4],
      });
      return [{ insertId: state.auditLogs.length }];
    }
    throw new Error(`Unexpected transaction query: ${normalized}`);
  },
  execute: async (sql, params = []) => {
    const normalized = sql.replace(/\s+/g, ' ').trim();
    if (normalized.startsWith('SELECT role FROM users WHERE id = ? FOR UPDATE')) {
      const user = findUser(params[0]);
      return [user ? [{ role: user.role }] : []];
    }
    if (normalized.startsWith('UPDATE users SET is_locked = 1, lock_until = ?, session_version')) {
      const user = findUser(params[1]);
      user.is_locked = 1;
      user.lock_until = params[0];
      user.session_version += 1;
      return [{ affectedRows: 1 }];
    }
    if (normalized.startsWith('UPDATE users SET session_version')) {
      const user = findUser(params[0]);
      user.session_version += 1;
      return [{ affectedRows: 1 }];
    }
    if (normalized.startsWith('INSERT INTO audit_logs')) {
      state.auditLogs.push({
        user_id: null,
        action: params[0],
        target_type: params[1],
        target_id: params[2],
        severity: params[3],
        details: params[4],
      });
      return [{ insertId: state.auditLogs.length }];
    }
    throw new Error(`Unexpected transaction query: ${normalized}`);
  },
  commit: async () => {},
  rollback: async () => {},
  release: () => {},
});

const authService = require('../modules/auth/auth.service');
const safetyService = require('../modules/safety/safety.service');
const adminService = require('../modules/admin/admin.service');
const trustService = require('../modules/trust/trust.service');
const { protect } = require('../middleware/auth.middleware');
trustService.handleTrustEvent = async () => {};

function tokenFor(userId, role, sessionVersion) {
  return jwt.sign(
    { user_id: userId, role, session_version: sessionVersion },
    env.jwt.secret,
    { expiresIn: '5m' }
  );
}

async function authorize(token) {
  let nextError;
  let continued = false;
  await protect(
    { headers: { authorization: `Bearer ${token}` } },
    {},
    error => {
      nextError = error;
      continued = !error;
    }
  );
  return { nextError, continued };
}

test('confirmed safety suspension revokes stale tokens, preserves new and unrelated sessions', async () => {
  await safetyService.escalateUser(12, 'suspension', 'Confirmed safety suspension', null, true);

  assert.equal(findUser(12).session_version, 1);
  assert.equal(findUser(12).is_locked, 1);
  const invalidationLog = state.auditLogs.find(log => log.action === 'AUTOMATIC_SESSION_INVALIDATION');
  assert.ok(invalidationLog);
  assert.equal(invalidationLog.user_id, null);
  assert.equal(invalidationLog.target_type, 'user');
  assert.equal(invalidationLog.target_id, '12');
  assert.equal(invalidationLog.severity, 'HIGH');
  assert.deepEqual(JSON.parse(invalidationLog.details), {
    trigger: 'safety_moderation_suspension',
    automatic: true,
    reason: 'Confirmed safety suspension',
    suspension_hours: 24,
  });
  assert.equal(state.escalations.length, 1);

  await authService.unlockAccount(12);
  const stale = await authorize(tokenFor(12, 'student', 0));
  assert.equal(stale.nextError.statusCode, 401);

  await authService.resetUserPassword(12, 'replacement-password');
  const staleAfterPasswordReset = await authorize(tokenFor(12, 'student', 0));
  assert.equal(staleAfterPasswordReset.nextError.statusCode, 401);

  const fresh = await authorize(tokenFor(12, 'student', 1));
  assert.equal(fresh.continued, true);
  const unrelated = await authorize(tokenFor(13, 'student', 0));
  assert.equal(unrelated.continued, true);
  const superAdmin = await authorize(tokenFor(14, 'super_admin', 0));
  assert.equal(superAdmin.continued, true);
});

test('safety suspension cannot lock or invalidate a Super Admin', async () => {
  await assert.rejects(
    safetyService.escalateUser(14, 'suspension', 'Moderation escalation', null, true),
    error => error.statusCode === 403
  );
  assert.equal(findUser(14).session_version, 0);
  assert.equal(findUser(14).is_locked, 0);
  assert.equal(state.escalations.length, 1);
});

test('failed-login lockout and aggregate breach signals do not revoke sessions', async () => {
  const invalidationAuditCount = state.auditLogs.filter(
    log => log.action === 'AUTOMATIC_SESSION_INVALIDATION'
  ).length;

  assert.equal(await authService.incrementFailedAttempts(13), true);
  assert.equal(findUser(13).session_version, 0);
  assert.ok(state.auditLogs.some(log => log.action === 'BREACH_SIGNAL_DETECTED'));
  assert.equal(
    state.auditLogs.filter(log => log.action === 'AUTOMATIC_SESSION_INVALIDATION').length,
    invalidationAuditCount
  );

  await authService.unlockAccount(13);
  const token = await authorize(tokenFor(13, 'student', 0));
  assert.equal(token.continued, true);
});

test('global session invalidation still targets students and faculty only', async () => {
  const count = await adminService.invalidateNonAdminSessions(30, 'Routine security response');

  assert.equal(count, 2);
  assert.equal(findUser(12).session_version, 2);
  assert.equal(findUser(13).session_version, 1);
  assert.equal(findUser(14).session_version, 0);
  assert.ok(state.auditLogs.some(log => log.action === 'SECURITY_BREACH_SESSION_INVALIDATION'));
});

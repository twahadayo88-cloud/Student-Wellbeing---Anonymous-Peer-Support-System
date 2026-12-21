const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const { query, pool } = require('../../config/db.config');
const env = require('../../config/env.config');
const { ROLES } = require('../../utils/constants');
const AppError = require('../../utils/AppError');
const { isAllowedUniversityEmail } = require('./auth.validation');

async function findUserByEmail(email) {
  const [rows] = await query('SELECT * FROM users WHERE email = ?', [email]);
  return rows[0] || null;
}

function getPublicSignupRole() {
  return ROLES.STUDENT;
}

const ADJECTIVES = ['Silent', 'Brave', 'Clever', 'Calm', 'Swift', 'Gentle', 'Fierce', 'Noble', 'Wise', 'Bright'];
const ANIMALS = ['Falcon', 'Wolf', 'Bear', 'Owl', 'Fox', 'Stag', 'Hawk', 'Lion', 'Tiger', 'Eagle'];

function generateAdvancedAnonymousId() {
  const adj = ADJECTIVES[crypto.randomInt(0, ADJECTIVES.length)];
  const animal = ANIMALS[crypto.randomInt(0, ANIMALS.length)];
  const num = crypto.randomInt(1000, 10000); // 4 digits
  return `${adj}${animal}#${num}`;
}

async function registerUser(email, password) {
  const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
  if (env.allowedEmailDomains.length === 0) {
    throw new AppError(
      'Registration is unavailable because no university email domain is configured.',
      503,
      { code: 'REGISTRATION_DOMAIN_UNCONFIGURED' }
    );
  }
  if (!isAllowedUniversityEmail(normalizedEmail)) {
    throw AppError.forbidden('Registration is restricted to the configured university email domains.');
  }

  const passwordHash = await bcrypt.hash(password, 12);
  const role = getPublicSignupRole();

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [userResult] = await connection.execute(
      'INSERT INTO users (email, password_hash, role) VALUES (?, ?, ?)',
      [normalizedEmail, passwordHash, role]
    );
    const userId = userResult.insertId;

    let anonymousId = null;
    for (let attempt = 0; attempt < 5; attempt++) {
      const candidate = generateAdvancedAnonymousId();
      try {
        await connection.execute(
          'INSERT INTO anonymous_id_map (user_id, anonymous_id) VALUES (?, ?)',
          [userId, candidate]
        );
        await connection.execute(
          'INSERT INTO profiles (user_id, anonymous_id) VALUES (?, ?)',
          [userId, candidate]
        );
        anonymousId = candidate;
        break;
      } catch (err) {
        if (err.code !== 'ER_DUP_ENTRY' || attempt === 4) throw err;
      }
    }

    await connection.commit();
    return { id: userId, email: normalizedEmail, role, anonymous_id: anonymousId };
  } catch (err) {
    await connection.rollback();
    throw err;
  } finally {
    connection.release();
  }
}

async function verifyPassword(plainPassword, hashedPassword) {
  return bcrypt.compare(plainPassword, hashedPassword);
}

async function incrementFailedAttempts(userId) {
  // Use atomic increment to prevent race conditions on brute force
  await query('UPDATE users SET failed_attempts = failed_attempts + 1 WHERE id = ?', [userId]);
  
  const [rows] = await query('SELECT failed_attempts FROM users WHERE id = ?', [userId]);
  const attempts = rows[0]?.failed_attempts || 0;

  if (attempts >= 5) {
    const lockUntil = new Date(Date.now() + 30 * 60 * 1000); // 30 mins
    await query(
      'UPDATE users SET is_locked = true, lock_until = ? WHERE id = ?',
      [lockUntil, userId]
    );
    try {
      const [[lockedStats]] = await query(
        'SELECT COUNT(*) AS recent_locks FROM users WHERE is_locked = 1 AND lock_until > NOW()'
      );
      if (Number(lockedStats?.recent_locks || 0) >= 3) {
        await query(
          'INSERT INTO audit_logs (user_id, action, target_type, target_id, severity, details) VALUES (?, ?, ?, ?, ?, ?)',
          [userId, 'BREACH_SIGNAL_DETECTED', 'security', String(userId), 'HIGH', JSON.stringify({ recent_locks: lockedStats.recent_locks })]
        );
        const { getIO } = require('../../config/socket.config');
        const io = getIO();
        if (io) {
          io.to('admin_room').emit('safety:alert', {
            content_type: 'breach_signal',
            severity: 'HIGH',
            recent_locks: lockedStats.recent_locks,
            timestamp: new Date(),
          });
        }
      }
    } catch {
      // Non-fatal
    }
    return true; // Account just got locked
  }
  
  return false;
}

async function recordFailedLogin(email, userId, ipAddress, reason) {
  const hashIdentifier = (kind, value) => {
    if (typeof value !== 'string' || value.trim() === '') return null;
    return crypto
      .createHmac('sha256', env.securityEventHmacKey)
      .update(`${kind}:${value.trim().toLowerCase()}`)
      .digest('hex');
  };
  const details = {
    account_key_hash: hashIdentifier('account', email),
    source_key_hash: hashIdentifier('source', ipAddress),
    reason,
  };
  await query(
    'INSERT INTO audit_logs (user_id, action, target_type, target_id, severity, details) VALUES (?, ?, ?, NULL, ?, ?)',
    [userId || null, 'FAILED_LOGIN_ATTEMPT', 'security', 'LOW', JSON.stringify(details)]
  );
}

async function resetFailedAttempts(userId) {
  await query(
    'UPDATE users SET failed_attempts = 0, is_locked = false, lock_until = NULL WHERE id = ?',
    [userId]
  );
}

async function updateLastLogin(userId) {
  await query('UPDATE users SET last_login = NOW() WHERE id = ?', [userId]);
}

async function unlockAccount(userId) {
  await query(
    'UPDATE users SET failed_attempts = 0, is_locked = false, lock_until = NULL WHERE id = ?',
    [userId]
  );
}

function generateAccessToken(payload) {
  // Enforce stateless session via standardized token timeout mapping
  return jwt.sign(payload, env.jwt.secret, { expiresIn: env.jwt.expiresIn });
}

async function setOTP(userId, otp) {
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000); // 15 mins
  await query(
    'UPDATE users SET otp_code = ?, otp_expires_at = ?, otp_failed_attempts = 0 WHERE id = ?',
    [otp, expiresAt, userId]
  );
}

async function verifyOTP(userId, otp) {
  const [rows] = await query(
    'SELECT otp_code, otp_expires_at, otp_failed_attempts, is_locked, lock_until FROM users WHERE id = ?',
    [userId]
  );
  
  const user = rows[0];
  if (user && user.is_locked && user.lock_until && new Date(user.lock_until) > new Date()) {
    return { valid: false, locked: true };
  }

  const isOtpFormat = typeof user?.otp_code === 'string' && /^\d{6}$/.test(user.otp_code);
  if (!user || !isOtpFormat || user.otp_code !== otp || new Date(user.otp_expires_at) < new Date()) {
    // Increment failed attempts for OTP brute force protection
    await query('UPDATE users SET otp_failed_attempts = otp_failed_attempts + 1 WHERE id = ?', [userId]);
    
    if (user && user.otp_failed_attempts + 1 >= 3) {
      const lockUntil = new Date(Date.now() + 15 * 60 * 1000); // 15 min lock
      await query('UPDATE users SET is_locked = true, lock_until = ? WHERE id = ?', [lockUntil, userId]);
      return { valid: false, locked: true };
    }
    return { valid: false, locked: false };
  }

  // OTP is valid. Mark verified for a 10-minute reset window (one-time use)
  const verifiedWindow = new Date(Date.now() + 10 * 60 * 1000);
  await query(
    "UPDATE users SET otp_code = 'VERIFIED', otp_expires_at = ?, otp_failed_attempts = 0 WHERE id = ?",
    [verifiedWindow, userId]
  );
  return { valid: true, locked: false };
}

async function resetUserPassword(userId, newPassword) {
  const passwordHash = await bcrypt.hash(newPassword, 12);
  await query(
    'UPDATE users SET password_hash = ?, otp_code = NULL, otp_expires_at = NULL, otp_failed_attempts = 0, failed_attempts = 0, is_locked = false, lock_until = NULL WHERE id = ?',
    [passwordHash, userId]
  );
}

async function blacklistToken(token) {
  await query('INSERT INTO blacklisted_tokens (token) VALUES (?)', [token]);
}

async function suspendAndRevokeSessions(userId, hours, reason) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [users] = await connection.execute(
      'SELECT role FROM users WHERE id = ? FOR UPDATE',
      [userId]
    );
    const user = users[0];
    if (!user) {
      throw AppError.notFound('User not found while invalidating sessions');
    }
    if (user.role === ROLES.SUPER_ADMIN) {
      throw AppError.forbidden('Safety moderation cannot invalidate a Super Admin session');
    }

    const lockUntil = new Date(Date.now() + hours * 60 * 60 * 1000);
    await connection.execute(
      'UPDATE users SET is_locked = 1, lock_until = ?, session_version = COALESCE(session_version, 0) + 1 WHERE id = ?',
      [lockUntil, userId]
    );
    await connection.execute(
      'INSERT INTO audit_logs (user_id, action, target_type, target_id, severity, details) VALUES (NULL, ?, ?, ?, ?, ?)',
      [
        'AUTOMATIC_SESSION_INVALIDATION',
        'user',
        String(userId),
        'HIGH',
        JSON.stringify({
          trigger: 'safety_moderation_suspension',
          automatic: true,
          reason,
          suspension_hours: hours,
        }),
      ]
    );
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function suspendUserAndInvalidateSessions(userId, hours, reason) {
  return suspendAndRevokeSessions(userId, hours, reason);
}

async function isTokenBlacklisted(token) {
  const [rows] = await query('SELECT id FROM blacklisted_tokens WHERE token = ?', [token]);
  return rows.length > 0;
}

async function isUserBlacklisted(userId) {
  // Check if this user's sessions have been invalidated
  const [rows] = await query('SELECT id FROM blacklisted_tokens WHERE user_id = ?', [userId]);
  return rows.length > 0;
}

module.exports = {
  findUserByEmail,
  registerUser,
  getPublicSignupRole,
  verifyPassword,
  incrementFailedAttempts,
  recordFailedLogin,
  resetFailedAttempts,
  unlockAccount,
  generateAccessToken,
  setOTP,
  verifyOTP,
  resetUserPassword,
  blacklistToken,
  suspendUserAndInvalidateSessions,
  isTokenBlacklisted,
  isUserBlacklisted,
  updateLastLogin,
};

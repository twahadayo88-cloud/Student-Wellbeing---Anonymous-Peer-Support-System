const jwt = require('jsonwebtoken');
const env = require('../config/env.config');
const AppError = require('../utils/AppError');
const authService = require('../modules/auth/auth.service');
const { query } = require('../config/db.config');

async function authenticate(req, res, next, allowScheduledDeletion) {
  let token;

  if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
    token = req.headers.authorization.split(' ')[1];
  }

  if (!token) {
    next(AppError.unauthorized('Not authorized to access this route'));
    return;
  }

  try {
    // Check if token is blacklisted
    const isBlacklisted = await authService.isTokenBlacklisted(token);
    if (isBlacklisted) {
      next(AppError.unauthorized('Token is no longer valid. Please login again.'));
      return;
    }

    const decoded = jwt.verify(token, env.jwt.secret);
    req.user = decoded;

    // Check if user is blacklisted (suspended)
    const isUserBlacklisted = await authService.isUserBlacklisted(decoded.user_id);
    if (isUserBlacklisted) {
      next(AppError.unauthorized('Your account has been suspended for 24 hours'));
      return;
    }

    // Check account lock / soft-delete status
    const [userRows] = await query(
      'SELECT role, is_locked, lock_until, is_deleted, session_version, deletion_scheduled_at FROM users WHERE id = ?',
      [decoded.user_id]
    );
    const account = userRows[0];
    if (!account || account.is_deleted) {
      next(AppError.unauthorized('Account is no longer active'));
      return;
    }
    if (account.deletion_scheduled_at && !allowScheduledDeletion) {
      next(AppError.unauthorized('Account access is suspended while deletion is pending.'));
      return;
    }
    const tokenSessionVersion = Number(decoded.session_version || 0);
    const currentSessionVersion = Number(account.session_version || 0);
    if (tokenSessionVersion !== currentSessionVersion) {
      next(AppError.unauthorized('Session has been invalidated. Please login again.'));
      return;
    }
    if (account.is_locked && (!account.lock_until || new Date(account.lock_until) > new Date())) {
      next(AppError.unauthorized('Your account is currently locked'));
      return;
    }

    req.user = { ...decoded, role: account.role };
    next();
  } catch (error) {
    next(AppError.unauthorized('Token is invalid or expired'));
  }
}

function protect(req, res, next) {
  return authenticate(req, res, next, false);
}

function protectDeletionCancellation(req, res, next) {
  return authenticate(req, res, next, true);
}

/**
 * restrictTo — role-based authorisation middleware.
 * @param {string[]} roles — allowed roles.
 */
function restrictTo(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) {
      next(AppError.forbidden('You do not have permission to perform this action'));
      return;
    }
    next();
  };
}

module.exports = { protect, protectDeletionCancellation, restrictTo };

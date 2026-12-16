const jwt = require('jsonwebtoken');
const env = require('../config/env.config');
const AppError = require('../utils/AppError');
const authService = require('../modules/auth/auth.service');
const { query } = require('../config/db.config');

async function protect(req, res, next) {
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
      'SELECT is_locked, lock_until, is_deleted FROM users WHERE id = ?',
      [decoded.user_id]
    );
    const account = userRows[0];
    if (!account || account.is_deleted) {
      next(AppError.unauthorized('Account is no longer active'));
      return;
    }
    if (account.is_locked && (!account.lock_until || new Date(account.lock_until) > new Date())) {
      next(AppError.unauthorized('Your account is currently locked'));
      return;
    }

    next();
  } catch (error) {
    next(AppError.unauthorized('Token is invalid or expired'));
  }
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

module.exports = { protect, restrictTo };

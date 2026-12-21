const env = require('../../config/env.config');

function isAllowedUniversityEmail(email, allowedDomains = env.allowedEmailDomains) {
  if (typeof email !== 'string' || !Array.isArray(allowedDomains)) return false;
  const normalizedEmail = email.trim().toLowerCase();
  const parts = normalizedEmail.split('@');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)
      || parts.length !== 2
      || !parts[0]
      || !parts[1]) return false;
  const configuredDomains = allowedDomains
    .filter(domain => typeof domain === 'string')
    .map(domain => domain.trim().toLowerCase().replace(/^@/, '').replace(/\.$/, ''))
    .filter(Boolean);
  return configuredDomains.includes(parts[1]);
}

function validateRegister(body, allowedDomains = env.allowedEmailDomains) {
  const errors = [];

  if (!body.email || typeof body.email !== 'string') {
    errors.push('Email is required');
  } else {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const sanitizedEmail = body.email.trim().toLowerCase();

    if (!emailRegex.test(sanitizedEmail)) {
      errors.push('Invalid email format');
    } else if (!Array.isArray(allowedDomains) || allowedDomains.length === 0) {
      errors.push('Registration is unavailable because no university email domain is configured');
    } else if (!isAllowedUniversityEmail(sanitizedEmail, allowedDomains)) {
      const domains = allowedDomains.filter(domain => typeof domain === 'string' && domain.trim());
      errors.push(`Registration is restricted to the configured university domain${domains.length === 1 ? '' : 's'} (${domains.join(', ')})`);
    }
  }

  if (!body.password || typeof body.password !== 'string') {
    errors.push('Password is required');
  } else {
    const passwordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,}$/;
    if (!passwordRegex.test(body.password)) {
      errors.push('Password must be at least 8 characters and include uppercase, lowercase, number, and special character');
    }
  }

  return { isValid: errors.length === 0, errors };
}

function validateLogin(body) {
  const errors = [];

  if (!body.email || typeof body.email !== 'string') {
    errors.push('Email is required');
  } else {
     const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
     if (!emailRegex.test(body.email)) {
       errors.push('Invalid email format');
     }
  }

  if (!body.password || typeof body.password !== 'string') {
    errors.push('Password is required');
  }

  return { isValid: errors.length === 0, errors };
}

function validateForgotPassword(body) {
  const errors = [];
  if (!body.email || typeof body.email !== 'string') {
    errors.push('Email is required');
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email.trim())) {
    errors.push('Invalid email format');
  }
  return { isValid: errors.length === 0, errors };
}

function validateVerifyOTP(body) {
  const errors = [];
  if (!body.email || typeof body.email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email.trim())) {
    errors.push('Valid email is required');
  }
  if (!body.otp || typeof body.otp !== 'string' || !/^\d{6}$/.test(body.otp.trim())) {
    errors.push('A valid 6-digit verification code is required');
  }
  return { isValid: errors.length === 0, errors };
}

function validateResetPassword(body) {
  const errors = [];
  if (!body.email || typeof body.email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email.trim())) {
    errors.push('Valid email is required');
  }
  if (!body.newPassword || typeof body.newPassword !== 'string') {
    errors.push('New password is required');
  } else {
    const passwordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,}$/;
    if (!passwordRegex.test(body.newPassword)) {
      errors.push('Password must be at least 8 characters and include uppercase, lowercase, number, and special character');
    }
  }
  return { isValid: errors.length === 0, errors };
}

module.exports = {
  isAllowedUniversityEmail,
  validateRegister,
  validateLogin,
  validateForgotPassword,
  validateVerifyOTP,
  validateResetPassword,
};

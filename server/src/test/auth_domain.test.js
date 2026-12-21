const test = require('node:test');
const assert = require('node:assert/strict');

process.env.DB_HOST = process.env.DB_HOST || 'localhost';
process.env.DB_USER = process.env.DB_USER || 'root';
process.env.DB_NAME = process.env.DB_NAME || 'peerbridge';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';

const { isAllowedUniversityEmail, validateRegister } = require('../modules/auth/auth.validation');
const { getPublicSignupRole } = require('../modules/auth/auth.service');

const validPassword = 'StrongPass1!';

test('registration accepts only exact configured university email domains', () => {
  assert.equal(isAllowedUniversityEmail('Student@university.edu', ['university.edu']), true);
  assert.equal(isAllowedUniversityEmail('student@sub.university.edu', ['university.edu']), false);
  assert.equal(isAllowedUniversityEmail('student@university.edu.attacker.test', ['university.edu']), false);
  assert.equal(isAllowedUniversityEmail('student@gmail.com', ['university.edu']), false);
});

test('registration fails closed when no domain is configured', () => {
  const result = validateRegister(
    { email: 'student@university.edu', password: validPassword },
    []
  );
  assert.equal(result.isValid, false);
  assert.match(result.errors.join(' '), /no university email domain is configured/i);
});

test('public signup never provisions privileged roles from email text', () => {
  for (const email of [
    'faculty@university.edu',
    'staff@university.edu',
    'admin@university.edu',
    'root@university.edu',
  ]) {
    assert.equal(getPublicSignupRole(email), 'student');
  }
});

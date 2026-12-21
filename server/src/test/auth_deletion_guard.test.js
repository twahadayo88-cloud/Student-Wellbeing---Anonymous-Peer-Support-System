const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');

process.env.DB_HOST = process.env.DB_HOST || 'localhost';
process.env.DB_USER = process.env.DB_USER || 'root';
process.env.DB_NAME = process.env.DB_NAME || 'peerbridge';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';

const dbConfig = require('../config/db.config');
const env = require('../config/env.config');
dbConfig.query = async sql => {
  const normalized = sql.replace(/\s+/g, ' ').trim();
  if (normalized.startsWith('SELECT role, is_locked')) {
    return [[{
      role: 'student',
      is_locked: 0,
      lock_until: null,
      is_deleted: 0,
      session_version: 0,
      deletion_scheduled_at: new Date('2026-03-01T00:00:00Z'),
    }]];
  }
  throw new Error(`Unexpected auth query: ${normalized}`);
};

const authService = require('../modules/auth/auth.service');
authService.isTokenBlacklisted = async () => false;
authService.isUserBlacklisted = async () => false;
const { protect, protectDeletionCancellation } = require('../middleware/auth.middleware');
const token = jwt.sign({ user_id: 7, session_version: 0 }, env.jwt.secret);

function runMiddleware(middleware) {
  return new Promise(resolve => {
    middleware(
      { headers: { authorization: `Bearer ${token}` } },
      {},
      error => resolve(error || null)
    );
  });
}

test('scheduled-deletion accounts lose protected API access but may cancel deletion', async () => {
  const denied = await runMiddleware(protect);
  assert.equal(denied.statusCode, 401);
  assert.match(denied.message, /deletion is pending/i);
  assert.equal(await runMiddleware(protectDeletionCancellation), null);
});

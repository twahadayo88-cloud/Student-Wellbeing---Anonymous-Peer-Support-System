const { after, test } = require('node:test');
const assert = require('node:assert/strict');

process.env.DB_HOST = process.env.DB_HOST || 'localhost';
process.env.DB_USER = process.env.DB_USER || 'root';
process.env.DB_NAME = process.env.DB_NAME || 'peerbridge';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';

const dbConfig = require('../config/db.config');
dbConfig.query = async sql => {
  const normalized = sql.replace(/\s+/g, ' ').trim();
  if (normalized.startsWith('CREATE TABLE IF NOT EXISTS')) {
    return [[]];
  }
  throw new Error(`Unexpected non-transactional query: ${normalized}`);
};

const safetyService = require('../modules/safety/safety.service');
const communicationService = require('../modules/communication/communication.service');
const academicService = require('../modules/academic/academic.service');

let state;
let lockQueue;
let moderationSeverity = 'MEDIUM';

after(async () => {
  await dbConfig.pool.end();
});

function installTransactionalDatabase() {
  state = { count: 0, requests: [] };
  lockQueue = Promise.resolve();
  dbConfig.pool.getConnection = async () => {
    let releaseLock;
    return {
      beginTransaction: async () => {
        const previous = lockQueue;
        lockQueue = new Promise(resolve => { releaseLock = resolve; });
        await previous;
      },
      execute: async (sql, params = []) => {
        const normalized = sql.replace(/\s+/g, ' ').trim();
        if (normalized.startsWith('INSERT INTO daily_post_tracker')) {
          return [{ affectedRows: 1 }];
        }
        if (normalized.startsWith('SELECT post_count FROM daily_post_tracker')) {
          return [[{ post_count: state.count }]];
        }
        if (normalized.startsWith('INSERT INTO academic_requests')) {
          const id = state.requests.length + 1;
          state.requests.push({ id, status: params[6] });
          return [{ insertId: id }];
        }
        if (normalized.startsWith('UPDATE daily_post_tracker SET post_count')) {
          state.count += 1;
          return [{ affectedRows: 1 }];
        }
        throw new Error(`Unexpected quota query: ${normalized}`);
      },
      commit: async () => { releaseLock(); },
      rollback: async () => { releaseLock(); },
      release: () => {},
    };
  };
}

safetyService.monitorContent = async () => ({
  severity: moderationSeverity,
  reason: 'test moderation result',
});
safetyService.addToModerationQueue = async () => {};
safetyService.addViolationRecord = async () => {};
communicationService.getAnonymousIdByUserId = async userId => `Peer${userId}#1234`;

function helpRequest(index) {
  return academicService.createHelpRequest(7, {
    subject: 'Mathematics',
    urgency: 'normal',
    title: `Help request ${index}`,
    description: 'Please explain this topic.',
  });
}

test('concurrent accepted requests cannot exceed the daily quota', async () => {
  installTransactionalDatabase();
  moderationSeverity = 'MEDIUM';

  const results = await Promise.allSettled(
    Array.from({ length: 8 }, (_, index) => helpRequest(index))
  );
  const accepted = results.filter(result => result.status === 'fulfilled');
  const rejected = results.filter(result => result.status === 'rejected');

  assert.equal(accepted.length, 5);
  assert.equal(rejected.length, 3);
  assert.ok(rejected.every(result => result.reason.statusCode === 429));
  assert.equal(state.count, 5);
  assert.equal(state.requests.length, 5);
});

test('moderation-rejected posts are persisted without consuming quota', async () => {
  installTransactionalDatabase();
  moderationSeverity = 'HIGH';

  const result = await helpRequest(1);

  assert.equal(result.moderation.status, 'rejected');
  assert.equal(state.requests.length, 1);
  assert.equal(state.requests[0].status, 'rejected');
  assert.equal(state.count, 0);

  moderationSeverity = 'MEDIUM';
  await helpRequest(2);
  assert.equal(state.count, 1);
});

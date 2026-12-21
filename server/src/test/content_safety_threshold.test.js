const test = require('node:test');
const assert = require('node:assert/strict');

process.env.DB_HOST = process.env.DB_HOST || 'localhost';
process.env.DB_USER = process.env.DB_USER || 'root';
process.env.DB_NAME = process.env.DB_NAME || 'peerbridge';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';

const dbConfig = require('../config/db.config');
let threshold = 0.7;
let probability = 0.69;

dbConfig.query = async sql => {
  if (sql.includes('FROM moderation_rules')) return [[]];
  if (sql.includes('FROM moderation_settings')) return [[{ setting_value: threshold }]];
  throw new Error(`Unexpected moderation query: ${sql}`);
};

const originalFetch = global.fetch;
global.fetch = async () => ({
  ok: true,
  json: async () => ({ abusive_probability: probability }),
});

const contentSafety = require('../services/contentSafety.service');

test('configured AI threshold controls content flags and activates at the boundary', async () => {
  contentSafety.invalidateModerationRulesCache();
  let result = await contentSafety.analyzeContent('neutral sample text', { useAi: true });
  assert.equal(result.isFlagged, false);

  threshold = 0.65;
  probability = 0.65;
  contentSafety.invalidateModerationRulesCache();
  result = await contentSafety.analyzeContent('neutral sample text', { useAi: true });
  assert.equal(result.isFlagged, true);
  assert.equal(result.severity, 'medium');
  assert.ok(result.matchedTerms.includes('ai_flag_sklearn'));
});

test.after(() => {
  global.fetch = originalFetch;
  contentSafety.invalidateModerationRulesCache();
});

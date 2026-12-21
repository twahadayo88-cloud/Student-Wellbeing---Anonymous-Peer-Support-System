const { after, test } = require('node:test');
const assert = require('node:assert/strict');

process.env.DB_HOST = process.env.DB_HOST || 'localhost';
process.env.DB_USER = process.env.DB_USER || 'root';
process.env.DB_NAME = process.env.DB_NAME || 'peerbridge';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';

const originalFetch = global.fetch;
const dbConfig = require('../config/db.config');
let queryImplementation = async sql => {
  const normalized = sql.replace(/\s+/g, ' ').trim();
  if (normalized.startsWith('SELECT term, severity FROM moderation_rules')) return [[]];
  if (normalized.includes('FROM moderation_settings')) return [[{ setting_value: 0.7 }]];
  if (normalized.startsWith('INSERT INTO audit_logs')) return [{ insertId: 1 }];
  throw new Error(`Unexpected moderation provenance query: ${normalized}`);
};
dbConfig.query = (...args) => queryImplementation(...args);

const contentSafety = require('../services/contentSafety.service');
const safetyService = require('../modules/safety/safety.service');
const originalAnalyzeContent = contentSafety.analyzeContent;

after(() => {
  global.fetch = originalFetch;
  contentSafety.analyzeContent = originalAnalyzeContent;
});

test('AI moderation provenance is reported when the model responds', async () => {
  global.fetch = async () => ({
    ok: true,
    json: async () => ({ is_flagged: false, abusive_probability: 0.1 }),
  });
  contentSafety.invalidateModerationRulesCache();

  const result = await contentSafety.analyzeContent('A neutral academic message', { useAi: true });

  assert.equal(result.moderation_source, 'ai');
  assert.equal(result.ai_fallback, false);
  assert.equal(result.ai_fallback_reason, null);
});

test('AI outages are identified as keyword fallback', async () => {
  global.fetch = async () => { throw new Error('test model outage'); };

  const result = await contentSafety.analyzeContent('A neutral academic message', { useAi: true });

  assert.equal(result.moderation_source, 'keyword_fallback');
  assert.equal(result.ai_fallback, true);
  assert.match(result.ai_fallback_reason, /unavailable/);
});

test('keyword fallback is persisted as an audit signal even for unflagged content', async () => {
  const calls = [];
  queryImplementation = async (sql, params = []) => {
    calls.push({ sql: sql.replace(/\s+/g, ' ').trim(), params });
    return [{ insertId: 1 }];
  };
  contentSafety.analyzeContent = async () => ({
    isFlagged: false,
    severity: 'low',
    matchedTerms: [],
    sentimentScore: 0,
    moderation_source: 'keyword_fallback',
    ai_fallback: true,
    ai_fallback_reason: 'model unavailable',
  });

  const result = await safetyService.monitorContent(
    'Neutral text',
    'academic_request',
    17,
    99,
    { useAi: true }
  );

  assert.equal(result.aiFallback, true);
  assert.equal(calls.length, 1);
  assert.match(calls[0].sql, /INSERT INTO audit_logs/);
  assert.equal(calls[0].params[1], 'MODERATION_AI_FALLBACK');
  assert.equal(JSON.parse(calls[0].params[5]).source, 'keyword_fallback');
});

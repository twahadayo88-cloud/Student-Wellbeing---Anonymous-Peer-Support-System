const logger = require('../utils/logger');
const { query } = require('../config/db.config');

const AI_MODEL_URL = process.env.AI_MODEL_URL || 'http://127.0.0.1:8000/predict';
const AI_MODEL_TIMEOUT_MS = 3000;
let aiServiceHealthy = true;
let aiServiceRetryAt = 0;
const AI_SERVICE_RETRY_MS = 60000;
const DEFAULT_AI_ABUSE_THRESHOLD = 0.7;
let moderationRulesCache = [];
let moderationRulesLoadedAt = 0;
let aiAbuseThresholdCache = DEFAULT_AI_ABUSE_THRESHOLD;
let aiAbuseThresholdLoadedAt = 0;
const MODERATION_RULES_CACHE_MS = 15000;

const abusiveKeywords = [
  // English Profanity & Abuse
  'fuck', 'shit', 'bitch', 'asshole', 'cunt', 'dick', 'pussy', 'bastard', 'slut', 'whore',
  'faggot', 'nigger', 'retard',
  'stupid', 'idiot', 'dumb', 'loser', 'pathetic', 'shut up', 'hate you', 'worthless',
  'useless', 'moron', 'fool', 'trash', 'garbage', 'disgusting', 'you suck', 'go to hell',
  'freak', 'creep',
  // Threats & Self Harm
  'suicide', 'kill myself', 'end my life', 'want to die', 'hurt myself', 'self harm',
  'murder', 'kill you', 'find you', 'hunt you down', 'hurt you', 'beat you', 'destroy you',

  // Roman Urdu Profanity & Abuse
  'chutiya', 'madarchod', 'bhenchod', 'gandu', 'bhosdike', 'raand', 'kamina', 'kameena',
  'harami', 'bakwaas', 'ullu', 'pagal', 'baigharat', 'ganda', 'badtameez', 'jhootha',
  'jhoothi', 'besharam', 'beghairat', 'kutta', 'suar', 'donkey', 'nalayak', 'nikamma',
  'ghatiya', 'bekar', 'lanat', 'chup kar', 'teri aukat nahi', 'akal nahi hai',
  // Roman Urdu Threats & Self Harm
  'khud ko maar lunga', 'marna chahta hoon', 'jeena nahi chahta', 'mar jana chahta hoon',
  'maar dunga', 'khatam kar dunga', 'dekh lunga', 'nahi chodunga', 'barbad kar dunga',
  'thok dunga', 'jan se maar dunga', 'khoon kar dunga'
];

const highSeverityKeywords = [
  'suicide', 'kill myself', 'end my life', 'want to die', 'hurt myself', 'self harm',
  'cutting myself', 'overdose', 'no reason to live', 'better off dead', 'end it all',
  'khud ko maar lunga', 'khud ko khatam kar lunga', 'marna chahta hoon',
  'marna chahti hoon', 'jeena nahi chahta', 'jeena nahi chahti',
  'zindagi khatam karna chahta hoon', 'apni jaan dena chahta hoon',
  'mar jana chahta hoon', 'khud ko hurt karunga', 'zindagi se tang aa gaya hoon',
  'jina nahi chahta', 'خود کو مارنا', 'مرنا چاہتا ہوں', 'زندگی ختم کرنا',
  'جینا نہیں چاہتا', 'خود کو نقصان',
  'murder', 'kill you', 'find you', 'hunt you down', 'hurt you', 'beat you',
  'destroy you', 'end you', 'come for you', 'make you pay', 'you will regret',
  'i will get you', 'watch your back',
  'maar dunga', 'maar dungi', 'khatam kar dunga', 'khatam kar dungi',
  'dekh lunga', 'dekh lungi', 'nahi chodunga', 'nahi chodungi', 'barbad kar dunga',
  'barbad kar dungi', 'thok dunga', 'utha lunga', 'ghar aa jaunga',
  'address pata hai mujhe', 'chhod nahi dunga', 'tang karunga', 'laat marunga',
  'pitai karunga', 'jan se maar dunga', 'khoon kar dunga', 'dekh lena',
  'bura hoga tera', 'مار دوں گا', 'ختم کر دوں گا', 'دیکھ لوں گا',
  'نہیں چھوڑوں گا', 'برباد کر دوں گا',
  'i know where you live', 'i will follow you', 'send me pictures',
  'meet me alone', 'dont tell anyone', 'keep it secret', 'you owe me',
  'do what i say', 'address bata', 'ghar bata', 'akele milna',
  'kisi ko mat batana', 'photo bhejo', 'tasveer bhejo', 'meri baat mano',
  'kuch nahi kahunga', 'tera pata hai mere paas', 'main jaanta hoon tujhe',
  'chup rehna warna', 'kisi ko bataya toh', 'گھر بتاؤ', 'اکیلے ملنا',
  'کسی کو مت بتانا', 'تصویر بھیجو', 'چپ رہنا'
];
const detectableKeywords = [...new Set([...abusiveKeywords, ...highSeverityKeywords])];

async function getCustomModerationRules() {
  if (Date.now() - moderationRulesLoadedAt < MODERATION_RULES_CACHE_MS) return moderationRulesCache;
  try {
    const [rows] = await query('SELECT term, severity FROM moderation_rules WHERE enabled = 1');
    moderationRulesCache = rows.map(rule => ({ term: rule.term.toLowerCase(), severity: rule.severity.toLowerCase() }));
    moderationRulesLoadedAt = Date.now();
  } catch (err) {
    logger.warn('Custom moderation rules unavailable; using built-in rules', { error: err.message });
    moderationRulesCache = [];
    moderationRulesLoadedAt = Date.now();
  }
  return moderationRulesCache;
}

async function getAiAbuseThreshold() {
  if (Date.now() - aiAbuseThresholdLoadedAt < MODERATION_RULES_CACHE_MS) {
    return aiAbuseThresholdCache;
  }
  try {
    const [rows] = await query(
      "SELECT setting_value FROM moderation_settings WHERE setting_key = 'ai_abuse_threshold'"
    );
    const threshold = Number(rows[0]?.setting_value ?? DEFAULT_AI_ABUSE_THRESHOLD);
    if (!Number.isFinite(threshold) || threshold < 0.5 || threshold > 0.99) {
      throw new Error('Stored AI abuse threshold is outside the supported range.');
    }
    aiAbuseThresholdCache = threshold;
    aiAbuseThresholdLoadedAt = Date.now();
  } catch (err) {
    logger.error('AI abuse threshold unavailable; using built-in default', { error: err.message });
    aiAbuseThresholdCache = DEFAULT_AI_ABUSE_THRESHOLD;
    aiAbuseThresholdLoadedAt = Date.now();
  }
  return aiAbuseThresholdCache;
}

function invalidateModerationRulesCache() {
  moderationRulesLoadedAt = 0;
  aiAbuseThresholdLoadedAt = 0;
}

async function queryAiModel(text) {
  // Skip calls while the AI service is known to be down (retry once per cooldown window).
  if (!aiServiceHealthy && Date.now() < aiServiceRetryAt) return null;
  let timer;
  try {
    const controller = new AbortController();
    timer = setTimeout(() => controller.abort(), AI_MODEL_TIMEOUT_MS);
    const res = await fetch(AI_MODEL_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`AI model responded ${res.status}`);
    const data = await res.json();
    aiServiceHealthy = true;
    return data;
  } catch (err) {
    if (aiServiceHealthy) logger.warn('AI model service unavailable; falling back to keywords', { error: err.message });
    aiServiceHealthy = false;
    aiServiceRetryAt = Date.now() + AI_SERVICE_RETRY_MS;
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Checks text against abusive keywords and optionally the local sklearn AI model service.
 * AI model is used strictly when options.useAi is explicitly set to true.
 * @param {string} text
 * @param {{ useAi?: boolean }} [options]
 * @returns {Promise<{isFlagged: boolean, severity: 'low'|'medium'|'high', matchedTerms: string[], sentimentScore: number}>}
 */
async function analyzeContent(text, options = { useAi: false }) {
  const content = typeof text === 'string' ? text : '';
  if (!content.trim()) {
    return {
      isFlagged: false,
      severity: 'low',
      matchedTerms: [],
      sentimentScore: 0,
      moderation_source: 'keyword',
      ai_fallback: false,
    };
  }

  const lowerText = content.toLowerCase();
  const matchedTerms = [];
  const customRules = await getCustomModerationRules();
  let aiAbuseThreshold = DEFAULT_AI_ABUSE_THRESHOLD;
  let customHighSeverityMatch = false;
  let customMediumSeverityMatch = false;

  for (const word of detectableKeywords) {
    if (lowerText.includes(word)) {
      matchedTerms.push(word);
    }
  }
  for (const rule of customRules) {
    if (lowerText.includes(rule.term)) {
      if (!matchedTerms.includes(rule.term)) matchedTerms.push(rule.term);
      if (rule.severity === 'high') customHighSeverityMatch = true;
      else customMediumSeverityMatch = true;
    }
  }

  let isFlagged = matchedTerms.length > 0;
  let severity = 'low';
  let sentimentScore = 0;
  let aiAvailable = false;
  let aiFallback = false;

  // AI model is only queried if explicitly enabled (e.g. for student chat requests, messages, academic board)
  if (options && options.useAi === true) {
    const aiResult = await queryAiModel(content);
    if (aiResult) {
      aiAvailable = true;
      aiAbuseThreshold = await getAiAbuseThreshold();
      // Extract probability score correctly from API
      sentimentScore = typeof aiResult.abusive_probability === 'number'
        ? aiResult.abusive_probability
        : (typeof aiResult.probability === 'number' ? aiResult.probability : 0);

      // AI Flag condition checking all possible fields
      const isAiFlagged = aiResult.is_flagged === true ||
        aiResult.is_abusive === true ||
        aiResult.category === 0 ||
        sentimentScore >= aiAbuseThreshold;

      if (isAiFlagged) {
        isFlagged = true;
        if (!matchedTerms.includes('ai_flag_sklearn')) {
          matchedTerms.push('ai_flag_sklearn');
        }
      }
    } else {
      aiFallback = true;
    }
  }

  const matchedKeywordTerms = matchedTerms.filter(term => !term.startsWith('ai_flag_'));
  const hasHighSeverityKeyword = matchedKeywordTerms.some(term =>
    highSeverityKeywords.includes(term)
  );

  if (hasHighSeverityKeyword || customHighSeverityMatch) {
    severity = 'high';
  } else if (matchedKeywordTerms.length > 0 || customMediumSeverityMatch) {
    severity = 'medium';
  } else if (matchedTerms.includes('ai_flag_sklearn') && sentimentScore >= 0.85) {
    severity = 'high';
  } else if (matchedTerms.includes('ai_flag_sklearn')) {
    severity = 'medium';
  }

  return {
    isFlagged,
    severity,
    matchedTerms,
    sentimentScore,
    moderation_source: aiFallback
      ? 'keyword_fallback'
      : aiAvailable
        ? (matchedKeywordTerms.length > 0 ? 'ai_and_keyword' : 'ai')
        : 'keyword',
    ai_fallback: aiFallback,
    ai_fallback_reason: aiFallback ? 'AI moderation service unavailable or retry cooldown active' : null,
  };
}

module.exports = {
  analyzeContent,
  invalidateModerationRulesCache,
  getAiAbuseThreshold,
};
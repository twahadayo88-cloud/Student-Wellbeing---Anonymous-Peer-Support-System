const test = require('node:test');
const assert = require('node:assert/strict');

process.env.DB_HOST = process.env.DB_HOST || 'localhost';
process.env.DB_USER = process.env.DB_USER || 'root';
process.env.DB_NAME = process.env.DB_NAME || 'peerbridge';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';

const dbConfig = require('../config/db.config');

// ─── In-memory state ─────────────────────────────────────────────────────────
const state = {
  users: [
    { id: 10, email: 'student1@uni.edu', role: 'student' },
    { id: 11, email: 'student2@uni.edu', role: 'student' },
    { id: 12, email: 'student3@uni.edu', role: 'student' },
    { id: 20, email: 'fac1@uni.edu', role: 'faculty' },
    { id: 21, email: 'fac2@uni.edu', role: 'faculty' },
  ],
  profiles: [
    { user_id: 10, anonymous_id: 'CalmOwl#1001', department: 'CS' },
    { user_id: 11, anonymous_id: 'BrightFox#1002', department: 'CS' },
    { user_id: 12, anonymous_id: 'QuietDeer#1003', department: 'CS' },
    { user_id: 20, anonymous_id: 'FacultyA#2001', department: 'CS' },
    { user_id: 21, anonymous_id: 'FacultyB#2002', department: 'CS' },
  ],
  noticePosts: [],
  noticeReports: [],
  noticeReactions: [],
  noticeSaves: [],
  noticeAppeals: [],
  moderationQueue: [],
  notifications: [],
  violations: [],
  nextPostId: 1,
  nextReportId: 1,
  nextModId: 1,
  nextNotifId: 1,
};
let lastListPostsQuery = '';
let lastListPostsParams = [];

function handleSql(sql, params = []) {
  const normalized = sql.replace(/\s+/g, ' ').trim();

  if (normalized.startsWith('CREATE TABLE') || normalized.startsWith('ALTER TABLE')) return [[]];
  if (normalized.includes('FROM moderation_rules')) return [[]];

  if (normalized.includes('FROM profiles WHERE user_id = ?')) {
    const [[userId]] = [params];
    const match = state.profiles.find(p => p.user_id === userId);
    return [match ? [match] : []];
  }

  if (normalized.startsWith('INSERT INTO notice_posts')) {
    const [user_id, department, category, title, body, location_name, latitude, longitude,
      is_official, status, is_flagged, severity, appeal_available, expires_at] = params;
    const id = state.nextPostId++;
    state.noticePosts.push({
      id, user_id, department, category, title, body, location_name, latitude, longitude,
      is_official, status, is_flagged, severity, appeal_available,
      reports_count: 0, views_count: 0, trending_score: 0,
      extension_count: 0, expiry_notified_at: null,
      expires_at, review_note: null, reviewed_by: null, reviewed_at: null,
      created_at: new Date(),
    });
    return [{ insertId: id }];
  }

  if (normalized.startsWith('INSERT INTO moderation_queue')) {
    const [content_id, content_text, user_id, anonymous_id, ai_severity, ai_reason] = params;
    const id = state.nextModId++;
    state.moderationQueue.push({
      id, content_type: 'notice_post', content_id, content_text, user_id, anonymous_id,
      ai_severity, ai_reason, status: 'pending', reviewed_by: null, reviewed_at: null,
      created_at: new Date(),
    });
    return [{ insertId: id }];
  }

  if (normalized.startsWith('INSERT INTO violation_history')) {
    const [user_id, violation_type, severity, message_link, source_key] = params;
    if (state.violations.some(row => row.source_key === source_key)) {
      const error = new Error('Duplicate violation source key');
      error.code = 'ER_DUP_ENTRY';
      throw error;
    }
    state.violations.push({ user_id, violation_type, severity, message_link, source_key });
    return [{ insertId: state.violations.length }];
  }

  if (normalized.startsWith('INSERT INTO notifications') && normalized.includes('SELECT')) {
    // department broadcast: INSERT INTO notifications (user_id, type, message) SELECT ...
    const [message, department, excludeId] = params;
    let count = 0;
    for (const user of state.users.filter(u => u.role === 'student' && u.id !== excludeId)) {
      const profile = state.profiles.find(p => p.user_id === user.id);
      if (profile?.department === department) {
        state.notifications.push({ id: state.nextNotifId++, user_id: user.id, type: 'OFFICIAL_ANNOUNCEMENT', message, created_at: new Date() });
        count += 1;
      }
    }
    return [{ affectedRows: count }];
  }

  if (normalized.startsWith('INSERT INTO notifications (user_id, type, message) VALUES')) {
    const [user_id, type, message] = params;
    state.notifications.push({ id: state.nextNotifId++, user_id, type, message, created_at: new Date() });
    return [{ insertId: state.nextNotifId - 1 }];
  }

  if (normalized.startsWith('INSERT IGNORE INTO notice_post_reports')) {
    const [post_id, reporter_id, reason] = params;
    if (state.noticeReports.some(r => r.post_id === post_id && r.reporter_id === reporter_id)) {
      return [{ affectedRows: 0 }];
    }
    state.noticeReports.push({ id: state.nextReportId++, post_id, reporter_id, reason, created_at: new Date() });
    return [{ affectedRows: 1 }];
  }

  if (normalized.startsWith('SELECT user_id FROM notice_posts WHERE id = ? AND status =')) {
    const [postId] = params;
    const rows = state.noticePosts
      .filter(p => p.id === postId && p.status === 'published')
      .map(p => ({ user_id: p.user_id }));
    return [rows];
  }

  if (normalized.startsWith('SELECT COUNT(*) AS report_count FROM notice_post_reports')) {
    const [postId] = params;
    return [[{ report_count: state.noticeReports.filter(r => r.post_id === postId).length }]];
  }

  if (normalized.startsWith('UPDATE notice_posts SET reports_count = ?')) {
    const [count, postId] = params;
    const post = state.noticePosts.find(p => p.id === postId);
    if (post) post.reports_count = count;
    return [{ affectedRows: post ? 1 : 0 }];
  }

  if (normalized.startsWith("UPDATE notice_posts SET status = 'held' WHERE id = ? AND status = 'published'")) {
    const [postId] = params;
    const post = state.noticePosts.find(p => p.id === postId && p.status === 'published');
    if (post) post.status = 'held';
    return [{ affectedRows: post ? 1 : 0 }];
  }

  if (normalized.startsWith('SELECT user_id, title, body, severity FROM notice_posts WHERE id = ?')) {
    const [postId] = params;
    const post = state.noticePosts.find(p => p.id === postId);
    return [post ? [{ user_id: post.user_id, title: post.title, body: post.body, severity: post.severity }] : []];
  }

  if (normalized.startsWith('INSERT INTO notice_reactions')) {
    const [postId, userId, reaction] = params;
    const existing = state.noticeReactions.find(r => r.post_id === postId && r.user_id === userId);
    if (existing) existing.reaction = reaction;
    else state.noticeReactions.push({ id: state.noticeReactions.length + 1, post_id: postId, user_id: userId, reaction, created_at: new Date() });
    return [{ affectedRows: 1 }];
  }

  if (normalized.startsWith('DELETE FROM notice_reactions')) {
    const [postId, userId] = params;
    const before = state.noticeReactions.length;
    state.noticeReactions = state.noticeReactions.filter(r => !(r.post_id === postId && r.user_id === userId));
    return [{ affectedRows: before - state.noticeReactions.length }];
  }

  if (normalized.startsWith('INSERT IGNORE INTO notice_saves')) {
    const [postId, userId] = params;
    if (state.noticeSaves.some(s => s.post_id === postId && s.user_id === userId)) return [{ affectedRows: 0 }];
    state.noticeSaves.push({ post_id: postId, user_id: userId, created_at: new Date() });
    return [{ affectedRows: 1 }];
  }

  if (normalized.startsWith('DELETE FROM notice_saves')) {
    const [postId, userId] = params;
    const before = state.noticeSaves.length;
    state.noticeSaves = state.noticeSaves.filter(s => !(s.post_id === postId && s.user_id === userId));
    return [{ affectedRows: before - state.noticeSaves.length }];
  }

  if (normalized.startsWith('SELECT id FROM notice_posts WHERE id = ? AND status =')) {
    const [postId] = params;
    return [state.noticePosts.filter(p => p.id === postId && p.status === 'published').map(p => ({ id: p.id }))];
  }

  if (normalized.startsWith('INSERT INTO notice_appeals')) {
    const [postId, userId, reason] = params;
    state.noticeAppeals.push({ id: state.noticeAppeals.length + 1, post_id: postId, user_id: userId, reason, status: 'pending', created_at: new Date() });
    return [{ insertId: state.noticeAppeals.length }];
  }

  if (normalized.startsWith('SELECT id FROM notice_posts WHERE id = ? AND user_id = ?')) {
    const [postId, userId] = params;
    return [state.noticePosts
      .filter(p => p.id === postId && p.user_id === userId && p.status === 'rejected' && p.appeal_available === 1)
      .map(p => ({ id: p.id }))];
  }

  if (normalized.startsWith("UPDATE notice_posts SET status = 'held' WHERE id = ?")) {
    const [postId] = params;
    const post = state.noticePosts.find(p => p.id === postId);
    if (post) post.status = 'held';
    return [{ affectedRows: post ? 1 : 0 }];
  }

  if (normalized.startsWith("SELECT id FROM moderation_queue WHERE content_type = 'notice_post'")) {
    const [postId] = params;
    return [state.moderationQueue
      .filter(q => q.content_type === 'notice_post' && q.content_id === postId && q.status === 'pending')
      .slice(0, 1)];
  }

  if (normalized.startsWith('UPDATE moderation_queue SET ai_reason = ?')) {
    const [reason, id] = params;
    const item = state.moderationQueue.find(q => q.id === id);
    if (item) item.ai_reason = reason;
    return [{ affectedRows: item ? 1 : 0 }];
  }

  if (normalized.startsWith('UPDATE moderation_queue SET status = ?')) {
    const [status, reviewedBy, postId] = params;
    let count = 0;
    for (const item of state.moderationQueue) {
      if (item.content_type === 'notice_post' && item.content_id === postId && item.status === 'pending') {
        item.status = status;
        item.reviewed_by = reviewedBy;
        item.reviewed_at = new Date();
        count += 1;
      }
    }
    return [{ affectedRows: count }];
  }

  if (normalized.startsWith('SELECT * FROM notice_posts WHERE id = ? AND status IN')) {
    const [postId] = params;
    return [state.noticePosts.filter(p => p.id === postId && ['held', 'rejected'].includes(p.status))];
  }

  if (normalized.startsWith('UPDATE notice_posts SET status = ?, appeal_available = 0')) {
    const [status, note, facultyId, postId] = params;
    const post = state.noticePosts.find(p => p.id === postId);
    if (post) {
      post.status = status;
      post.appeal_available = 0;
      post.review_note = note;
      post.reviewed_by = facultyId;
      post.reviewed_at = new Date();
    }
    return [{ affectedRows: post ? 1 : 0 }];
  }

  if (normalized.startsWith("UPDATE notice_appeals SET status = 'reviewed'")) {
    const [postId] = params;
    let count = 0;
    for (const appeal of state.noticeAppeals) {
      if (appeal.post_id === postId && appeal.status === 'pending') {
        appeal.status = 'reviewed';
        count += 1;
      }
    }
    return [{ affectedRows: count }];
  }

  if (normalized.startsWith('SELECT department FROM profiles WHERE user_id = ?')) {
    const [userId] = params;
    const profile = state.profiles.find(p => p.user_id === userId);
    return [profile ? [{ department: profile.department }] : []];
  }

  // getFacultyQueue
  if (normalized.startsWith('SELECT p.id, p.user_id, p.category, p.title')) {
    const rows = state.noticePosts
      .filter(p => p.status === 'held')
      .map(p => {
        const modItem = state.moderationQueue.find(q => q.content_type === 'notice_post' && q.content_id === p.id && q.status === 'pending');
        const appeal = state.noticeAppeals.find(a => a.post_id === p.id && a.status === 'pending');
        return {
          ...p,
          ai_reason: modItem?.ai_reason || null,
          appeal_reason: appeal?.reason || null,
          author_anonymous_id: state.profiles.find(pr => pr.user_id === p.user_id)?.anonymous_id || null,
        };
      });
    return [rows];
  }

  if (normalized.startsWith('SELECT id, category, title, body, status')) {
    const [userId] = params;
    return [state.noticePosts.filter(p => p.user_id === userId)];
  }

  // listPosts
  if (normalized.startsWith('SELECT p.id, p.user_id, p.department')) {
    lastListPostsQuery = normalized;
    lastListPostsParams = params;
    const excludeAnnouncements = normalized.includes('p.category != "announcements"');
    // category param is last in params when filtering by category
    const categoryFilter = normalized.includes('p.category = ?')
      ? params[params.length - 1]
      : null;
    const rows = state.noticePosts
      .filter(p => p.status === 'published')
      .filter(p => (excludeAnnouncements ? p.category !== 'announcements' : true))
      .filter(p => (categoryFilter ? p.category === categoryFilter : true))
      .map(p => ({
        ...p,
        author_role: state.users.find(u => u.id === p.user_id)?.role || null,
        author_anonymous_id: state.profiles.find(pr => pr.user_id === p.user_id)?.anonymous_id || null,
        reaction_count: state.noticeReactions.filter(r => r.post_id === p.id).length,
        save_count: state.noticeSaves.filter(s => s.post_id === p.id).length,
        my_reaction: state.noticeReactions.find(r => r.post_id === p.id && r.user_id === params[0])?.reaction || null,
        saved_by_me: state.noticeSaves.some(s => s.post_id === p.id && s.user_id === params[0]),
        distance_km: null,
      }));
    return [rows];
  }

  if (normalized.startsWith('UPDATE notice_posts SET views_count = views_count + 1')) {
    const postIds = params;
    let count = 0;
    for (const post of state.noticePosts) {
      if (postIds.includes(post.id)) {
        post.views_count += 1;
        count += 1;
      }
    }
    return [{ affectedRows: count }];
  }

  // trending recalc
  if (normalized.startsWith('UPDATE notice_posts p SET p.trending_score')) {
    for (const post of state.noticePosts.filter(p => p.status === 'published')) {
      const reactions = state.noticeReactions.filter(r => r.post_id === post.id).length;
      const saves = state.noticeSaves.filter(s => s.post_id === post.id).length;
      post.trending_score = post.views_count * 0.1 + reactions * 2 + saves * 1.5;
    }
    return [{ affectedRows: state.noticePosts.filter(p => p.status === 'published').length }];
  }

  // expiry cron
  if (normalized.startsWith("UPDATE notice_posts SET status = 'expired'")) {
    let count = 0;
    for (const post of state.noticePosts) {
      if (post.status === 'published' && new Date(post.expires_at) <= new Date()) {
        post.status = 'expired';
        count += 1;
      }
    }
    return [{ affectedRows: count }];
  }

  if (normalized.includes('FROM notice_posts p JOIN profiles pr ON pr.user_id = p.user_id')) {
    const due = state.noticePosts
      .filter(p => p.status === 'published' && !p.expiry_notified_at &&
        new Date(p.expires_at) > new Date() && new Date(p.expires_at) <= new Date(Date.now() + 24 * 3600 * 1000))
      .map(p => ({ id: p.id, user_id: p.user_id, title: p.title, anonymous_id: state.profiles.find(pr => pr.user_id === p.user_id)?.anonymous_id }));
    return [due];
  }

  if (normalized.startsWith('UPDATE notice_posts SET expiry_notified_at = NOW()')) {
    const [postId] = params;
    const post = state.noticePosts.find(p => p.id === postId);
    if (post) post.expiry_notified_at = new Date();
    return [{ affectedRows: post ? 1 : 0 }];
  }

  if (normalized.startsWith('UPDATE notice_posts SET expires_at = DATE_ADD')) {
    const [postId, userId] = params;
    const post = state.noticePosts.find(p => p.id === postId && p.user_id === userId && p.status === 'published' && p.extension_count < 1);
    if (post) {
      post.expires_at = new Date(Math.max(new Date(post.expires_at).getTime(), Date.now()) + 30 * 24 * 3600 * 1000);
      post.extension_count += 1;
      post.expiry_notified_at = null;
      return [{ affectedRows: 1 }];
    }
    return [{ affectedRows: 0 }];
  }

  throw new Error(`Unhandled mock SQL: ${normalized}`);
}

dbConfig.query = async (sql, params) => handleSql(sql, params);
dbConfig.pool.getConnection = async () => ({
  beginTransaction: async () => { },
  commit: async () => { },
  rollback: async () => { },
  release: () => { },
  query: async (sql, params) => handleSql(sql, params),
});

// getIO is not used in the tested paths (no official announcements), but stub it anyway.
const socketConfigPath = require.resolve('../config/socket.config');
require.cache[socketConfigPath] = {
  id: socketConfigPath,
  filename: socketConfigPath,
  loaded: true,
  exports: { getIO: () => null, emitAdminEvent: () => {} },
};

const noticesService = require('../modules/notices/notices.service');
const noticesRoutes = require('../modules/notices/notices.routes');
const contentSafety = require('../services/contentSafety.service');

const studentUser = { user_id: 10, role: 'student', anonymous_id: 'CalmOwl#1001' };
const student2 = { user_id: 11, role: 'student' };
const student3 = { user_id: 12, role: 'student' };
const facultyUser = { user_id: 20, role: 'faculty' };

test('Module 5: notice categories match the enforced fixed set', () => {
  assert.deepEqual(noticesService.NOTICE_CATEGORIES, [
    'study_groups',
    'lost_found',
    'events',
    'announcements',
  ]);
});

test('Module 5: category is required and validated at post creation', async () => {
  await assert.rejects(
    noticesService.createPost(studentUser, { title: 'Valid title', body: 'This is the post body.', category: 'random' }),
    /Category must be one of/,
  );
  await assert.rejects(
    noticesService.createPost(studentUser, { title: 'Valid title', body: 'This is the post body.', category: undefined }),
    /Category must be one of/,
  );
});

test('Module 5: students cannot publish official announcements', async () => {
  await assert.rejects(
    noticesService.createPost(studentUser, { title: 'Fake announcement', body: 'This is the announcement body.', category: 'announcements' }),
    /Only Faculty or Higher Authority/,
  );
});

test('Module 5: official announcements are still scanned before publication', async () => {
  const result = await noticesService.createPost(facultyUser, {
    title: 'I will kill you',
    body: 'This harmful announcement must not bypass moderation checks.',
    category: 'announcements',
  });
  assert.equal(result.status, 'rejected');
  assert.equal(state.moderationQueue.at(-1).content_type, 'notice_post');
});

test('Module 5: sensitive-info blocking rejects phone numbers and payment requests', async () => {
  await assert.rejects(
    noticesService.createPost(studentUser, { title: 'Call me', body: 'Contact me at 0300 1234567 for details.', category: 'study_groups' }),
    /Phone numbers and payment requests/,
  );
  await assert.rejects(
    noticesService.createPost(studentUser, { title: 'Send money', body: 'Please send money via easypaisa for the trip.', category: 'events' }),
    /Phone numbers and payment requests/,
  );
});

test('Module 5: abuse pipeline — clean publishes, medium holds, high rejects with appeal', async () => {
  // Clean post → live immediately
  const clean = await noticesService.createPost(studentUser, {
    title: 'Calculus study group',
    body: 'Meeting every Tuesday in the library to study calculus.',
    category: 'study_groups',
  });
  assert.equal(clean.status, 'published');
  assert.equal(clean.appeal_available, false);
  const cleanRow = state.noticePosts.find(p => p.id === clean.id);
  assert.equal(cleanRow.status, 'published');
  assert.equal(cleanRow.is_official, 0);

  // Medium-severity post → held for faculty review
  const medium = await noticesService.createPost(student2, {
    title: 'You are such an idiot',
    body: 'Group project is a disaster because some idiot never shows up.',
    category: 'other' in noticesService ? 'other' : 'lost_found',
  });
  assert.equal(medium.status, 'held');
  const heldMod = state.moderationQueue.find(q => q.content_type === 'notice_post' && q.content_id === medium.id);
  assert.ok(heldMod);
  assert.equal(heldMod.ai_severity, 'MEDIUM');

  // High-severity post → rejected with appeal option
  const high = await noticesService.createPost(student2, {
    title: 'Threatening post',
    body: 'I will kill you if you keep ignoring the group chat.',
    category: 'events',
  });
  assert.equal(high.status, 'rejected');
  assert.equal(high.appeal_available, true);
});

test('Module 5: 3 reports auto-hold and route into the faculty review queue', async () => {
  const post = await noticesService.createPost(student2, {
    title: 'Sketchy event',
    body: 'Come to my event and bring all your friends please.',
    category: 'events',
  });
  assert.equal(post.status, 'published');

  const first = await noticesService.reportPost(post.id, studentUser.user_id, 'Suspicious event details.');
  assert.equal(first.held, false);

  await noticesService.reportPost(post.id, student3.user_id, 'This looks like a scam to me.');
  const third = await noticesService.reportPost(post.id, facultyUser.user_id, 'Reported as spam content.');
  assert.equal(third.reportCount, 3);
  assert.equal(third.held, true);

  const heldRow = state.noticePosts.find(p => p.id === post.id);
  assert.equal(heldRow.status, 'held');

  // Held post appears in the same faculty review queue
  const queue = await noticesService.getFacultyQueue();
  const queued = queue.find(q => q.id === post.id);
  assert.ok(queued);
  assert.equal(queued.status, 'held');
  assert.match(queued.ai_reason, /three reports/);

  // Faculty can then publish it
  await noticesService.reviewPost(post.id, facultyUser.user_id, 'publish', 'Reviewed — event looks legitimate.');
  assert.equal(state.noticePosts.find(p => p.id === post.id).status, 'published');
  assert.equal(state.moderationQueue.find(q => q.content_id === post.id).status, 'approved');
});

test('Module 5: duplicate reports and self-reports rejected', async () => {
  const post = await noticesService.createPost(student2, {
    title: 'Second event',
    body: 'Another event for the community to attend together.',
    category: 'events',
  });
  await assert.rejects(
    noticesService.reportPost(post.id, student2.user_id, 'Reporting my own post.'),
    /You cannot report your own post/,
  );
  await noticesService.reportPost(post.id, studentUser.user_id, 'First report on this post.');
  await assert.rejects(
    noticesService.reportPost(post.id, studentUser.user_id, 'Trying to report again.'),
    /already reported/,
  );
});

test('Module 5: reactions, saves, expiry extension, trending recalculation', async () => {
  const created = await noticesService.createPost(student2, {
    title: 'Trending test post',
    body: 'This post will accumulate engagement for trending test.',
    category: 'study_groups',
  });
  const postId = created.id;

  await noticesService.setReaction(postId, studentUser.user_id, 'helpful');
  await noticesService.setReaction(postId, student3.user_id, 'important');
  await assert.rejects(noticesService.setReaction(postId, studentUser.user_id, 'like'), /Unsupported reaction/);
  await noticesService.setReaction(postId, studentUser.user_id, null);
  await noticesService.setReaction(postId, studentUser.user_id, 'helpful');
  await noticesService.savePost(postId, studentUser.user_id, true);
  await noticesService.savePost(postId, student3.user_id, false); // unsaves

  await noticesService.recalculateTrending();
  const row = state.noticePosts.find(p => p.id === postId);
  // 2 reactions * 2 + 1 save * 1.5 = 5.5 (views 0)
  assert.equal(Number(row.trending_score), 5.5);

  await noticesService.extendPost(postId, student2.user_id);
  assert.equal(row.extension_count, 1);
  await assert.rejects(
    noticesService.extendPost(postId, student2.user_id),
    /Post cannot be extended/,
  );
});

test('Module 5: appeal flow moves a rejected post back to held for review', async () => {
  const post = await noticesService.createPost(studentUser, {
    title: 'Appeal target',
    body: 'I will beat you at the quiz tournament this weekend friends.',
    category: 'events',
  });
  assert.equal(post.status, 'rejected');

  await noticesService.appealPost(post.id, studentUser.user_id, 'This was clearly a figure of speech, not a threat.');
  const row = state.noticePosts.find(p => p.id === post.id);
  assert.equal(row.status, 'held');

  const queue = await noticesService.getFacultyQueue();
  const queued = queue.find(q => q.id === post.id);
  assert.ok(queued);
  assert.match(queued.appeal_reason, /figure of speech/);
});

test('Module 5: list filters by enforced category and excludes announcements from the community feed', async () => {
  const feed = await noticesService.listPosts(studentUser, { exclude_announcements: true });
  assert.ok(feed.every(p => p.category !== 'announcements'));

  const events = await noticesService.listPosts(studentUser, { category: 'events' });
  assert.ok(events.every(p => p.category === 'events'));

  const studyGroups = await noticesService.listPosts(studentUser, { category: 'study_groups' });
  assert.ok(studyGroups.every(p => p.category === 'study_groups'));
});

test('Module 5: date filters are parameterized and include the full end date', async () => {
  await noticesService.listPosts(studentUser, {
    dateFrom: '2026-11-01',
    dateTo: '2026-11-30',
  });
  assert.match(lastListPostsQuery, /p\.created_at >= \?/);
  assert.match(lastListPostsQuery, /p\.created_at < DATE_ADD\(\?, INTERVAL 1 DAY\)/);
  assert.ok(lastListPostsParams.includes('2026-11-01'));
  assert.ok(lastListPostsParams.includes('2026-11-30'));
});

test('Module 5: route role guards keep faculty review separate from student posting', () => {
  const routeLayers = noticesRoutes.stack.filter(layer => layer.route);
  const routeMap = new Map(
    routeLayers.map(layer => [`${Object.keys(layer.route.methods)[0].toUpperCase()} ${layer.route.path}`, layer]),
  );

  assert.ok(routeMap.has('POST /'));
  assert.ok(routeMap.has('GET /faculty/review'));
  assert.ok(routeMap.has('PATCH /faculty/:id/review'));
  assert.ok(routeMap.has('POST /:id/report'));

  const facultyOnly = ['GET /faculty/review', 'PATCH /faculty/:id/review'];
  for (const path of facultyOnly) {
    const handlers = routeMap.get(path).route.stack.map(l => l.handle);
    assert.ok(handlers.length >= 2, `${path} should be guarded`);
  }
});

test('Module 5: shared abuse-detection service classifies sample texts as expected', async () => {
  const clean = await contentSafety.analyzeContent('Library meetup for calculus revision this Friday.');
  assert.equal(clean.isFlagged, false);

  const medium = await contentSafety.analyzeContent('You are such an idiot for missing the deadline.');
  assert.ok(['low', 'medium'].includes(medium.severity));

  const high = await contentSafety.analyzeContent('I will kill you if you report me again.');
  assert.equal(high.severity, 'high');
});

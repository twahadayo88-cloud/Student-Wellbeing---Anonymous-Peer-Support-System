# PeerBridge Phase 2 Module Audit

**Audit date:** 2026-12-01  
**Scope:** All 12 modules, with implementation fixes focused on Community Notice Board, Complaint & Escalation, and Admin Panel.

## Executive Summary

The three requested modules have working backend routes and frontend screens, but each had integration gaps. Those are fixed below. The remaining project is not fully acceptance-ready: there are critical Socket.io enforcement defects, an unresolved existing-database role migration, incomplete moderation actions, and several plan items that are only partially implemented.

The 34 automated tests pass, but the available module tests use in-memory SQL mocks. The client production build passes. Browser QA verified the Notice Board with mocked API data. No database migration or live data change was run, and no authenticated end-to-end workflow was run against real user credentials.

## Changes Completed

- Community Board date-range filtering is validated server-side and visible in the client. Notice reactions now support Helpful, Interesting, and Important, including reaction removal. Official announcements also pass through content analysis. Announcement text limits now match the API.
- Flagged complaints and resources now create entries in the shared moderation queue. Admin queue results and facets hide complaint entries until the case is Level 2 and escalated, preserving the complaint access boundary.
- Admin role changes now validate target IDs and assignable roles. A department Admin cannot grant Admin, Super Admin cannot be created through the role editor, and existing Super Admin accounts are not editable there. The UI follows the same policy.
- The canonical schema now uses only `student`, `faculty`, `admin`, and `super_admin`. The startup moderation enum includes `chat_request`.

Changed code is in [notices.service.js](server/src/modules/notices/notices.service.js), [notices.controller.js](server/src/modules/notices/notices.controller.js), [complaint.service.js](server/src/modules/complaint/complaint.service.js), [resources.service.js](server/src/modules/resources/resources.service.js), [safety.controller.js](server/src/modules/safety/safety.controller.js), [admin.service.js](server/src/modules/admin/admin.service.js), [admin.controller.js](server/src/modules/admin/admin.controller.js), [apply_migration.js](server/src/database/apply_migration.js), [database_schema.sql](server/database_schema.sql), [NoticeBoard.jsx](client/src/pages/NoticeBoard.jsx), [Announcements.jsx](client/src/pages/Announcements.jsx), and [AdminPanel.jsx](client/src/pages/AdminPanel.jsx). Regression coverage was extended in the three files under [server/src/test](server/src/test).

## Priority Modules

### Community Notice Board

**Covered:** Required categories and API validation; nearby search and rounded coordinates; expiry, reminder and one-time extension; student-only chat requests; sensitive phone/payment blocking; three-report auto-hold; faculty review; appeals; trending calculation; official department announcements; and community search/category/location filters.

**Fixed:** Date filters were missing. The API now validates real `YYYY-MM-DD` dates, rejects reversed ranges, and includes the whole end date. The two existing reactions were replaced by three required reactions across community posts and announcements. Official posts previously bypassed content scanning; they are now scanned too.

**Still incomplete:** Scanning is keyword/custom-rule based for these calls, not the TensorFlow.js model described in the plan. The admin-wide moderation action endpoints do not consistently update the underlying source record; see the Admin Panel findings below. Persistent announcement notifications are written to the database and socket-broadcast, but there is no notification inbox/read API in the client.

### Complaint & Escalation

**Covered:** Student submission and fixed categories; single least-loaded active faculty assignment; faculty sees only assigned Level 1 cases; resolve/reject/escalate actions; Admin/Super Admin sees only Level 2 escalations; abuse priority does not auto-escalate; audit entries are append-only; identity reveal requires justification and a different second administrator. Complaint data is stored in `reports`, with the permanent audit table named `complaint_history`.

**Fixed:** Abuse-flagged complaints were not entering the unified moderation queue. They now do, but are hidden from Higher Authority until the complaint itself is escalated.

**Still incomplete:** The client’s permanent history view requests only the default 100 rows; API calls cap a response at 500 and provide no offset/cursor pagination. Consequently, older history cannot be traversed from the current UI. Generic moderation queue buttons should not be used to resolve complaint cases; the audited complaint workflow is the authoritative path.

### Admin Panel and Faculty Portal

**Covered:** Client routes restrict `/admin` to Admin/Super Admin. The Admin Panel loads escalated complaints, complaint history, admin-only aggregated mood trends, users, violations, appeals, moderation rules, repeat offenders, security signals, policy reviews, and usage counts. The separate Faculty Dashboard loads assigned complaints, pending resources, notice review, and academic trends. The known tables `moderation_queue`, `notifications`, and `trust_score_components` are created by startup migration code.

**Fixed:** The role editor previously allowed arbitrary roles and could create `super_admin`. The service and UI now prevent that. The schema snapshot’s role enum was stale and has been corrected. The startup moderation enum now includes the `chat_request` source used by the chat safety pipeline. Flagged resources and complaints now feed the unified queue, and non-escalated complaints are filtered out.

**Still incomplete:** Existing databases may still have the old role enum. Startup code contains no role-enum migration, and existing `counselor_admin`/`dept_admin` accounts need an explicit, reviewed mapping. I did not alter existing accounts or run a migration because that could change privileges. Historical scratch schema dumps also remain snapshots and are not runtime schema sources.

The current security signals report failed-login/locked accounts and recent high-severity violations; no data-breach detector or automatic breach-triggered session invalidation was found. Platform stats currently cover users, active-today users, and violations, not peer matches or support sessions. Moderation queue approve/reject/escalate actions primarily change the queue row and/or user penalty; they do not reliably complete the source module’s state transition (for example, clearing a notice hold or resource flag). Faculty queues also use `Promise.allSettled` without showing per-queue failures, so an API failure can look like an empty queue.

## Twelve-Module Coverage

| # | Module | Status | Gaps / Notes |
|---|---|---|---|
| 1 | Authentication & Role Engine | Partial | Register/login, university-domain restriction, bcrypt, 5-attempt lockout, JWT expiry, blacklist logout, and public login/register entry exist. Automatic faculty detection checks substrings such as `faculty`/`staff` in the email rather than a configurable role/domain mapping. Canonical schema is fixed, but existing database role cleanup is pending. |
| 2 | Smart User Profile System | Partial | Role-specific profile output, pseudonymous IDs, consent, hidden behavior score, onboarding, and 72-hour scheduled deletion exist. The real-user/anonymous-ID separation is a backend mapping, not cryptographic separation/encryption. Hard deletion relies on the cron and has not been live-verified. |
| 3 | Communication Hub | Critical defect | Socket chat, typing, receipts, block/report, chat modes, and 30-day non-flagged message cleanup exist. `send_message` emits authorization errors without returning, and HIGH-severity content is still stored and relayed after the “held” error. Broadcast validation also emits errors without consistently stopping execution. Encryption is server-side AES-CBC with a server-held key, so it is not end-to-end encryption. |
| 4 | Academic Support Board | Partial | Request lifecycle, helper listings, faculty trends, daily limit, moderation, and chat handoff exist. Daily-limit read/increment is not atomic and happens before moderation/insertion, so concurrent or rejected attempts can consume/exceed the limit. |
| 5 | Intelligent Peer Matching Engine | Mostly covered | Weighted subject/semester/trust/activity scoring, live trust filtering, feedback adjustment, accept/decline expiry/cascade, and read-only 24-hour faculty signal are present. Required support tables are in `database_migration.sql`; no dedicated automated module test or real two-account acceptance run was available. |
| 6 | Safety & Harassment Monitor | Partial | Shared keyword/rules pipeline and human review queue exist. The implementation’s optional model integration is a local Python/sklearn service, not the plan’s TensorFlow.js model, and several modules call analysis with AI disabled. Medium profile updates can be enqueued twice because both `monitorContent` and the profile service add a moderation row. |
| 7 | Mood & Wellbeing Tracker | Mostly covered | Student-only check-in/history/trend/reminder, consent, profanity filtering, anonymized department trends, minimum cohort size, and Admin-only access exist. No mood-triggered notification path was found, consistent with the confirmed removal of crisis alerts. Live DB privacy/retention was not exercised. |
| 8 | Complaint & Escalation System | Mostly covered | Two-level workflow and identity approval are covered by focused tests. Remaining UI pagination and generic moderation action concerns are listed above. |
| 9 | Resource & Study Library | Mostly covered | Upload, file/link validation, search, reviews, bookmarks, faculty approval, and low-rating return-to-review exist. Flagged abuse content is now included in the unified queue. No separate end-to-end resource test is in the repository; current integration is mock-verified. |
| 10 | Community Notice Board | Mostly covered | Requirements and fixes are detailed above. Browser verified the feed, date controls, required category form, and selected state of all three reactions with mocked API data. |
| 11 | Admin Panel | Partial | Role separation and the separate Faculty Dashboard are wired. Remaining gaps: existing DB enum cleanup, incomplete usage metrics, no breach detection/session invalidation, generic queue actions not fully source-aware, and no queue-specific failure state. |
| 12 | Reputation & Trust Score | Mostly covered | Daily recalculation, event adjustments, badges, monthly leaderboard storage, and score-hidden leaderboard responses exist. When the monthly leaderboard table is empty, the live fallback aggregates all-time matches/feedback rather than the current month, so that fallback is not truly monthly. |

## Cross-Module Findings

1. **P1: Socket enforcement can be bypassed.** In [socket.config.js](server/src/config/socket.config.js), missing receiver, non-student role, unaccepted conversation, block, and HIGH-severity checks emit errors but do not return before message persistence/relay. This breaks student-only chat and high-severity hold requirements. Broadcast authorization/hold handling has the same stop-flow issue.
2. **P1: Existing role schema remains uncertain.** The canonical schema is corrected, but `database_schema.sql` is not the server startup migration. The existing database’s role enum and any legacy account rows were not inspected or changed. A reviewed mapping is required before altering live roles.
3. **P1: Unified moderation actions are not source-aware.** Queue decisions do not reliably transition the underlying notice/resource/complaint state. The display is connected; the action lifecycle is not consistently connected.
4. **P1: Abuse-model plan mismatch.** Current `contentSafety.service.js` uses keyword/custom rules and optional Python/sklearn calls. Notices, complaints, resources, and mood text use the non-AI default. This is not equivalent to the planned shared TensorFlow.js analysis.
5. **P2: Role detection is heuristic.** Email-domain restriction and role inference are separate. A substring in an email local part can classify a user as faculty; no explicit university role mapping is configured.
6. **P2: Retention cleanup includes a nonexistent `library_uploads` table.** The cron catches and logs the SQL error every run. Remove it or point it at the actual resource table after confirming retention policy.
7. **P2: Admin history and portal observability.** Complaint history lacks pagination, and Faculty Dashboard suppresses queue-specific failures into empty-looking lists.
8. **P2: Automated coverage is narrow.** The repository has only three focused `node:test` files, covering Modules 4–6 with in-memory SQL mocks. Modules 1–3 and 7–12 have no comparable automated integration suite.

## Backend / Frontend Wiring

The inspected frontend paths match mounted backend routes for complaints, resources, notices, mood, trust, academic trends, and admin data. `server/src/app.js` mounts those routers. Faculty Dashboard paths match the server routes. The Notice Board browser pass used the configured `http://localhost:5173` origin and mocked API responses; opening the Vite app at `127.0.0.1:5173` causes CORS rejection because the configured origin is `localhost`.

The startup migration creates the three reported tables, but the migration runner and `applyMigrations` are best-effort: failures are logged and swallowed, so a successful server start does not prove every table exists. No live schema inspection was performed.

## Verification

- `node --test` for all available module tests: **34 passed, 0 failed**.
- `npm run build` in `client`: **passed**. Existing warnings: stale Browserslist data and a JavaScript chunk over 500 kB.
- Browser QA: Notice Board rendered with two date inputs, required category form, and Helpful/Interesting/Important controls; selected reaction state rendered correctly using mocked API data.
- No destructive SQL or live database migration was run.
- The fake browser token intentionally caused a Socket.io authentication error; this was test setup, not an authenticated socket acceptance test.
const { Router } = require('express');
const { protect, restrictTo } = require('../../middleware/auth.middleware');
const {
  getConversations,
  getMessages,
  sendMessage,
  blockUser,
  reportUser,
  getBroadcasts
} = require('./communication.controller');

const router = Router();

router.use(protect);

router.get('/conversations', restrictTo('student'), getConversations);
router.get('/conversations/:id/messages', restrictTo('student'), getMessages);
// ARCHITECTURE NOTE (Prompt 1, Task 2):
// All chat messages must be sent via Socket.io `send_message` — this REST endpoint
// is intentionally a rejecting stub (returns HTTP 400) to surface misconfigured clients.
// No client code calls this endpoint. Do not implement REST message-sending here.
router.post('/messages', restrictTo('student'), sendMessage);
router.post('/block', restrictTo('student'), blockUser);
router.post('/report', restrictTo('student'), reportUser);
router.get('/broadcasts', restrictTo('student', 'faculty', 'department_admin', 'admin', 'super_admin'), getBroadcasts);

module.exports = router;

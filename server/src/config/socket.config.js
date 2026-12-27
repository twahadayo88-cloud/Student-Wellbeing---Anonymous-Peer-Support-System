const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const env = require('./env.config');
const logger = require('../utils/logger');
const { query } = require('./db.config');
const communicationService = require('../modules/communication/communication.service');
const profileService = require('../modules/profile/profile.service');
const matchService = require('../modules/match/match.service');
const adminService = require('../modules/admin/admin.service');
const { AUDIT_ACTIONS, ROLES } = require('../utils/constants');

let io = null;

// Map to track active connections: anonymousId -> socket.id
const userSockets = new Map();

function initSocket(httpServer) {
  io = new Server(httpServer, {
    cors: {
      origin: env.clientUrl,
      methods: ['GET', 'POST'],
      credentials: true,
    },
    pingTimeout: 60000,
    pingInterval: 25000,
  });

  // Authentication Middleware for Socket.io
  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth.token || socket.handshake.headers.authorization?.split(' ')[1];
      if (!token) {
        next(new Error('Authentication error: Token missing'));
        return;
      }

      const authService = require('../modules/auth/auth.service');
      if (await authService.isTokenBlacklisted(token)) {
        next(new Error('Authentication error: Token is no longer valid'));
        return;
      }

      const decoded = jwt.verify(token, env.jwt.secret);
      if (await authService.isUserBlacklisted(decoded.user_id)) {
        next(new Error('Authentication error: Account suspended'));
        return;
      }

      const [[account]] = await query(
        'SELECT role, is_locked, lock_until, is_deleted, session_version, deletion_scheduled_at FROM users WHERE id = ?',
        [decoded.user_id]
      );
      if (!account || account.is_deleted || account.deletion_scheduled_at) {
        next(new Error('Authentication error: Account inactive'));
        return;
      }
      if (Number(decoded.session_version || 0) !== Number(account.session_version || 0)) {
        next(new Error('Authentication error: Session has been invalidated'));
        return;
      }
      if (account.is_locked && (!account.lock_until || new Date(account.lock_until) > new Date())) {
        next(new Error('Authentication error: Account locked'));
        return;
      }

      socket.userId = decoded.user_id;
      socket.role = account.role;

      const anonymousId = await communicationService.getAnonymousIdByUserId(decoded.user_id);
      if (!anonymousId) {
        next(new Error('Authentication error: Profile not found'));
        return;
      }

      socket.anonymousId = anonymousId;
      next();
    } catch (err) {
      next(new Error('Authentication error: Invalid token'));
    }
  });

  io.on('connection', (socket) => {
    logger.info('Socket connected', { socketId: socket.id, anonymousId: socket.anonymousId });

    // Register user to the online map
    userSockets.set(socket.anonymousId, socket.id);

    // Join Personal Room for reliable relay (Multi-tab support)
    socket.join(socket.anonymousId);
    logger.info(`User joined personal room: ${socket.anonymousId}`, { socketId: socket.id });

    // Join Admin Room for real-time alerts
    if (socket.role === ROLES.ADMIN || socket.role === ROLES.SUPER_ADMIN) {
      socket.join('admin_room');
      logger.info(`Admin joined admin_room: ${socket.anonymousId}`);
    }

    // Join Department Room for Broadcasts
    const joinDeptRoom = async () => {
      try {
        // BUG-002 FIX: query() returns [rows, fields] — must destructure [[firstRow]]
        const [[profile]] = await query('SELECT department FROM profiles WHERE user_id = ?', [socket.userId]);
        if (profile && profile.department) {
          socket.department = profile.department;
          const deptRoom = `dept_${profile.department.toLowerCase()}`;
          socket.join(deptRoom);
          if (socket.role === ROLES.DEPARTMENT_ADMIN) {
            socket.join(getAdminDepartmentRoom(profile.department));
          }
          logger.info(`User joined department room: ${deptRoom}`, { anonymousId: socket.anonymousId });
        }
      } catch (err) {
        logger.error('Failed to join department room', { error: err.message });
      }
    };
    joinDeptRoom();

    // ─── NEW REAL-TIME EVENTS ───────────────────────────────────────────────

    // dashboard:init — send full dashboard data when user connects
    socket.on('dashboard:init', async () => {
      try {
        const [profile, conversations, pendingRequests, recommendations] = await Promise.all([
          profileService.getProfileByUserId(socket.userId),
          communicationService.getUserConversations(socket.userId),
          matchService.getPendingRequests(socket.userId),
          matchService.getRecommendations(socket.userId),
        ]);

        socket.emit('dashboard:data', {
          stats: {
            active_conversations: conversations.length,
            matching_peers: recommendations.length,
            pending_requests: pendingRequests.incoming.length,
          },
          pending_requests: pendingRequests,
          active_chats: conversations,
          recommended_peers: recommendations,
          anonymous_id: profile?.anonymous_id,
          onboarding_required: profile?.is_first_login ?? false,
          badge_tier: profile?.badge_tier,
        });
      } catch (err) {
        logger.error('dashboard:init error', { error: err.message });
        socket.emit('dashboard:error', { message: 'Failed to load dashboard data' });
      }
    });

    // profile:get — send full profile to requesting user
    socket.on('profile:get', async () => {
      try {
        const profile = await profileService.getProfileByUserId(socket.userId);
        if (!profile) {
          socket.emit('profile:error', { message: 'Profile not found' });
          return;
        }
        const publicProfile = { ...profile };
        delete publicProfile.trust_score;
        socket.emit('profile:data', publicProfile);
      } catch (err) {
        logger.error('profile:get error', { error: err.message });
        socket.emit('profile:error', { message: 'Failed to load profile' });
      }
    });

    // profile:update — save profile changes via socket and broadcast back
    socket.on('profile:update', async (updates) => {
      try {
        const { validateProfileUpdate } = require('../modules/profile/profile.validation');
        validateProfileUpdate(updates || {}, socket.role);

        await profileService.updateProfile(socket.userId, updates, socket.role);

        if (updates?.department && typeof updates.department === 'string') {
          if (socket.department) {
            socket.leave(`dept_${socket.department.toLowerCase()}`);
          }
          socket.department = updates.department.trim();
          if (socket.department) {
            socket.join(`dept_${socket.department.toLowerCase()}`);
          }
        }

        const updatedProfile = await profileService.getProfileByUserId(socket.userId);
        const publicProfile = { ...updatedProfile };
        delete publicProfile.trust_score;
        socket.emit('profile:data', publicProfile);
      } catch (err) {
        logger.error('profile:update error', { error: err.message });
        socket.emit('profile:error', { message: err.message || 'Failed to update profile' });
      }
    });

    // admin:init — send dashboard data to administrator
    socket.on('admin:init', async () => {
      try {
        if (![ROLES.ADMIN, ROLES.SUPER_ADMIN, ROLES.DEPARTMENT_ADMIN].includes(socket.role)) return;
        let department = null;
        if (socket.role === ROLES.DEPARTMENT_ADMIN) {
          const [[profile]] = await query('SELECT department FROM profiles WHERE user_id = ?', [socket.userId]);
          department = typeof profile?.department === 'string' ? profile.department.trim() : '';
          if (!department) {
            socket.emit('admin:error', { message: 'A department assignment is required.' });
            return;
          }
          socket.department = department;
          socket.join(getAdminDepartmentRoom(department));
        }

        const stats = await adminService.getPlatformStats(department || null);

        socket.emit('admin:stats', stats);
      } catch (err) {
        logger.error('admin:init error', { error: err.message });
        socket.emit('admin:error', { message: 'Failed to load admin data' });
      }
    });

    // ─── END NEW REAL-TIME EVENTS ───────────────────────────────────────────

    // 1. Typing Indicator
    socket.on('typing_start', async (data) => {
      const { receiver_anonymous_id } = data || {};
      const receiverId = await communicationService.getUserIdByAnonymousId(receiver_anonymous_id);
      const chatService = require('../modules/chat/chat.service');
      if (!receiverId || !await chatService.isAcceptedStudentConversation(socket.userId, receiverId)) return;
      if (await communicationService.checkIfBlocked(socket.userId, receiverId)) return;
      io.to(receiver_anonymous_id).emit('peer_typing_start', { sender_anonymous_id: socket.anonymousId });
    });

    socket.on('typing_stop', async (data) => {
      const { receiver_anonymous_id } = data || {};
      const receiverId = await communicationService.getUserIdByAnonymousId(receiver_anonymous_id);
      const chatService = require('../modules/chat/chat.service');
      if (!receiverId || !await chatService.isAcceptedStudentConversation(socket.userId, receiverId)) return;
      if (await communicationService.checkIfBlocked(socket.userId, receiverId)) return;
      io.to(receiver_anonymous_id).emit('peer_typing_stop', { sender_anonymous_id: socket.anonymousId });
    });

    // 2. Read Receipts
    socket.on('message_seen', async (data) => {
      const { message_id } = data;
      try {
        const senderAnonymousId = await communicationService.markMessageSeen(message_id, socket.userId);
        if (senderAnonymousId) {
          io.to(senderAnonymousId).emit('message_read', { message_id, seen_at: new Date() });
        }
      } catch (err) {
        logger.error('Failed to mark message seen', { error: err.message });
      }
    });

    // 3. Send Message
    socket.on('send_message', async (data) => {
      try {
        const { receiver_anonymous_id, message, chat_mode = 'chat_only' } = data;

        if (!message || message.trim() === '') {
          socket.emit('message_error', { error: 'Message cannot be empty' });
          return;
        }

        const receiverId = await communicationService.getUserIdByAnonymousId(receiver_anonymous_id);
        if (!receiverId) {
          socket.emit('message_error', { error: 'Receiver not found' });
          return;
        }

        const receiverRole = await communicationService.getUserRoleById(receiverId);
        if (socket.role !== ROLES.STUDENT || receiverRole !== ROLES.STUDENT) {
          socket.emit('message_error', { error: 'Direct chat is available only between students.' });
          return;
        }

        const chatService = require('../modules/chat/chat.service');
        if (!await chatService.isAcceptedStudentConversation(socket.userId, receiverId)) {
          socket.emit('message_error', { error: 'An accepted student chat request is required.' });
          return;
        }

        // Block & Report System enforcement
        const isBlocked = await communicationService.checkIfBlocked(socket.userId, receiverId);
        if (isBlocked) {
          socket.emit('message_error', { error: 'Message blocked by recipient.' });
          return;
        }

        // AI Moderation & Pipeline Monitoring (Touchpoint 2: Student Chat Messages)
        const safetyService = require('../modules/safety/safety.service');
        const moderationResult = await safetyService.monitorContent(
          message,
          'message',
          socket.userId,
          null,
          { useAi: true }
        );

        if (moderationResult.severity === 'HIGH') {
          logger.audit(AUDIT_ACTIONS.MESSAGE_FLAGGED, {
            action: 'MESSAGE_HELD_FOR_REVIEW',
            sender: socket.anonymousId,
            message: '[ENCRYPTED_PAYLOAD_MASKED]',
            severity: 'HIGH'
          });
          socket.emit('message_error', { error: 'Message held for moderation.' });
          return;
        }

        if (moderationResult.severity === 'MEDIUM') {
          logger.audit(AUDIT_ACTIONS.MESSAGE_FLAGGED, {
            action: 'WARNING_LOGGED',
            sender: socket.anonymousId,
            severity: 'MEDIUM'
          });
        }

        // End-to-End Encryption Storage
        const messageId = await communicationService.storeMessage(
          socket.userId,
          receiverId,
          message,
          moderationResult.severity !== 'LOW', // is_flagged
          chat_mode
        );

        // Insert MEDIUM severity messages into moderation queue for admin review
        if (moderationResult.severity === 'MEDIUM') {
          await safetyService.addToModerationQueue(
            'message',
            messageId,
            message,
            socket.userId,
            'MEDIUM',
            moderationResult.reason || 'Flagged chat message'
          );
        }

        logger.audit(AUDIT_ACTIONS.MESSAGE_SENT, { sender: socket.anonymousId, receiver: receiver_anonymous_id, mode: chat_mode });

        const formattedMessage = {
          id: messageId,
          sender_anonymous_id: socket.anonymousId,
          receiver_anonymous_id,
          message, // Decrypted purely in memory for immediate socket relay payload
          chat_mode,
          timestamp: new Date()
        };

        // Emit to receiver (Room-based relay for multi-tab support)
        io.to(receiver_anonymous_id).emit('receive_message', formattedMessage);

        // Acknowledge sending to sender
        socket.emit('message_sent', formattedMessage);

      } catch (err) {
        logger.error('Socket send_message error', { error: err.message });
        socket.emit('message_error', { error: 'Message could not be sent.' });
      }
    });

    // 5. Faculty Broadcast Messaging (Department Restricted)
    socket.on('broadcast_message', async (data) => {
      try {
        const { message, department } = data || {};
        const isFaculty = socket.role === ROLES.FACULTY;
        const isGlobalAdmin = socket.role === ROLES.ADMIN ||
          socket.role === ROLES.SUPER_ADMIN;
        const requestedDepartment = typeof department === 'string' ? department.trim() : '';
        const targetDept = isFaculty
          ? (typeof socket.department === 'string' ? socket.department.trim() : '')
          : (requestedDepartment || socket.department);

        if (!message || !message.trim()) {
          socket.emit('message_error', { error: 'Announcement cannot be empty.' });
          return;
        }

        if (!targetDept) {
          socket.emit('message_error', { error: 'Department target missing for broadcast.' });
          return;
        }

        if (!isFaculty && !isGlobalAdmin) {
          socket.emit('message_error', { error: 'Unauthorized to broadcast messages.' });
          return;
        }

        if (
          isFaculty &&
          requestedDepartment &&
          requestedDepartment.toLowerCase() !== targetDept.toLowerCase()
        ) {
          socket.emit('message_error', { error: 'Faculty may only broadcast to their assigned department.' });
          return;
        }

        const safetyService = require('../modules/safety/safety.service');
        const moderationResult = await safetyService.monitorContent(message, 'broadcast', socket.userId);
        if (moderationResult.severity === 'HIGH') {
          logger.audit(AUDIT_ACTIONS.MESSAGE_FLAGGED, {
            action: 'BROADCAST_HELD_FOR_REVIEW',
            sender: socket.anonymousId,
            severity: 'HIGH',
          });
          socket.emit('message_error', { error: 'Announcement held for moderation.' });
          return;
        }
        if (moderationResult.severity === 'MEDIUM') {
          socket.emit('message_error', { error: 'Announcement held for review.' });
          return;
        }

        logger.audit(AUDIT_ACTIONS.MESSAGE_SENT, {
          sender: socket.anonymousId,
          action: 'FACULTY_BROADCAST',
          department: targetDept
        });

        await communicationService.storeBroadcast(socket.userId, targetDept, message, socket.role);

        io.to(`dept_${targetDept.toLowerCase()}`).emit('system_broadcast', {
          sender_anonymous_id: socket.anonymousId,
          sender_role: socket.role,
          message,
          timestamp: new Date()
        });
      } catch (err) {
        logger.error('Socket broadcast_message error', { error: err.message });
        socket.emit('message_error', { error: 'Broadcast could not be sent.' });
      }
    });

    // 8. Academic Board Events
    socket.on('academic:offer_help', async (data) => {
      try {
        const { request_id } = data;
        const academicService = require('../modules/academic/academic.service');
        await academicService.initiateHelperChat(request_id, socket.userId);
        logger.info(`Academic help offered by ${socket.anonymousId} for request ${request_id}`);
      } catch (err) {
        logger.error('academic:offer_help error', { error: err.message });
        socket.emit('academic:error', { message: err.message });
      }
    });

    socket.on('academic:resolve_request', async (data) => {
      try {
        const { request_id, rating } = data;
        const academicService = require('../modules/academic/academic.service');
        await academicService.resolveRequest(request_id, rating, socket.userId);
        logger.info(`Academic request ${request_id} resolved with rating ${rating}`);
      } catch (err) {
        logger.error('academic:resolve_request error', { error: err.message });
        socket.emit('academic:error', { message: err.message });
      }
    });

    // ─── Trust & Badge Events ──────────────────────────────────────────
    socket.on('trust:get_badge', async () => {
      try {
        const trustService = require('../modules/trust/trust.service');
        const badge = await trustService.getUserBadge(socket.userId);
        socket.emit('trust:badge_data', badge);
      } catch (err) {
        logger.error('trust:get_badge error', { error: err.message });
      }
    });

    socket.on('trust:get_history', async () => {
      try {
        const trustService = require('../modules/trust/trust.service');
        const history = await trustService.getTrustHistory(socket.userId);
        socket.emit('trust:history_data', history);
      } catch (err) {
        logger.error('trust:get_history error', { error: err.message });
      }
    });

    socket.on('disconnect', (reason) => {
      logger.info('Socket disconnected', { socketId: socket.id, reason });
      userSockets.delete(socket.anonymousId);
    });
  });

  logger.info('✓ Socket.io initialised with Security, E2E placeholder, and Moderation Pipelines');
  return io;
}

function getIO() {
  if (!io) {
    logger.warn('Socket.io not initialised — call initSocket() first');
  }
  return io;
}

function getAdminDepartmentRoom(department) {
  return `admin_dept_${String(department).trim().toLowerCase()}`;
}

function emitAdminEvent(event, payload, department = null) {
  if (!io) return;
  io.to('admin_room').emit(event, payload);
  if (typeof department === 'string' && department.trim()) {
    io.to(getAdminDepartmentRoom(department)).emit(event, payload);
  }
}

function disconnectUserSockets(userId) {
  if (!io) return 0;
  let disconnected = 0;
  for (const socket of io.sockets.sockets.values()) {
    if (Number(socket.userId) === Number(userId)) {
      socket.disconnect(true);
      disconnected += 1;
    }
  }
  return disconnected;
}

/** Allow other modules to resolve a socket id from an anonymous_id */
function getUserSockets() {
  return userSockets;
}

module.exports = {
  initSocket,
  getIO,
  getUserSockets,
  getAdminDepartmentRoom,
  emitAdminEvent,
  disconnectUserSockets,
};

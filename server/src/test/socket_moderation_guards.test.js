const { after, test } = require('node:test');
const assert = require('node:assert/strict');

process.env.DB_HOST = process.env.DB_HOST || 'localhost';
process.env.DB_USER = process.env.DB_USER || 'root';
process.env.DB_NAME = process.env.DB_NAME || 'peerbridge';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';

const dbConfig = require('../config/db.config');
dbConfig.query = async sql => {
  const normalized = sql.replace(/\s+/g, ' ').trim();
  if (normalized.startsWith('CREATE TABLE IF NOT EXISTS')) return [[]];
  if (normalized.startsWith('SELECT department FROM profiles WHERE user_id = ?')) {
    return [[{ department: 'CS' }]];
  }
  throw new Error(`Unexpected socket test query: ${normalized}`);
};

const socketIoModuleId = require.resolve('socket.io');
const originalSocketIo = require(socketIoModuleId);
const originalSocketIoExports = require.cache[socketIoModuleId].exports;
let fakeServer;

class FakeServer {
  constructor() {
    this.handlers = {};
    this.middleware = [];
    this.relays = [];
    this.sockets = { sockets: new Map() };
    fakeServer = this;
  }
  use(handler) { this.middleware.push(handler); }
  on(event, handler) { this.handlers[event] = handler; }
  to(room) {
    return {
      emit: (event, payload) => this.relays.push({ room, event, payload }),
    };
  }
  emit(event, payload) { this.relays.push({ room: null, event, payload }); }
}

require.cache[socketIoModuleId].exports = { ...originalSocketIo, Server: FakeServer };

const communicationService = require('../modules/communication/communication.service');
const chatService = require('../modules/chat/chat.service');
const safetyService = require('../modules/safety/safety.service');
communicationService.getUserIdByAnonymousId = async () => null;
communicationService.getUserRoleById = async () => 'student';
communicationService.checkIfBlocked = async () => false;
communicationService.storeMessage = async () => { counters.storedMessages += 1; return 100; };
communicationService.storeBroadcast = async () => { counters.storedBroadcasts += 1; };
chatService.isAcceptedStudentConversation = async () => true;
safetyService.monitorContent = async () => ({ severity: 'LOW' });

const counters = { storedMessages: 0, storedBroadcasts: 0 };
const { initSocket } = require('../config/socket.config');
initSocket({});
const socket = {
  userId: 7,
  role: 'student',
  anonymousId: 'Peer#1007',
  department: 'CS',
  handlers: {},
  emitted: [],
  on(event, handler) { this.handlers[event] = handler; },
  join() {},
  emit(event, payload) { this.emitted.push({ event, payload }); },
};
fakeServer.handlers.connection(socket);

after(() => {
  require.cache[socketIoModuleId].exports = originalSocketIoExports;
});

async function attemptMessage() {
  await socket.handlers.send_message({
    receiver_anonymous_id: 'Peer#2001',
    message: 'A valid academic message',
  });
}

test('invalid receiver, role, request, and blocked states stop before persistence or relay', async () => {
  counters.storedMessages = 0;
  communicationService.getUserIdByAnonymousId = async () => null;
  await attemptMessage();

  communicationService.getUserIdByAnonymousId = async () => 20;
  communicationService.getUserRoleById = async () => 'faculty';
  await attemptMessage();

  communicationService.getUserRoleById = async () => 'student';
  chatService.isAcceptedStudentConversation = async () => false;
  await attemptMessage();

  chatService.isAcceptedStudentConversation = async () => true;
  communicationService.checkIfBlocked = async () => true;
  await attemptMessage();

  assert.equal(counters.storedMessages, 0);
  assert.equal(fakeServer.relays.filter(event => event.event === 'receive_message').length, 0);
  assert.equal(socket.emitted.filter(event => event.event === 'message_error').length, 4);
});

test('invalid broadcast states stop before persistence or department relay', async () => {
  counters.storedBroadcasts = 0;
  const relaysBefore = fakeServer.relays.length;

  socket.role = 'faculty';
  await socket.handlers.broadcast_message({ message: '   ', department: 'CS' });
  socket.role = 'student';
  await socket.handlers.broadcast_message({ message: 'Announcement', department: 'CS' });
  socket.role = 'faculty';
  socket.department = '';
  await socket.handlers.broadcast_message({ message: 'Announcement', department: '' });

  assert.equal(counters.storedBroadcasts, 0);
  assert.equal(fakeServer.relays.length, relaysBefore);
  assert.equal(socket.emitted.filter(event => event.event === 'message_error').length, 7);
});

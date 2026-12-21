const test = require('node:test');
const assert = require('node:assert/strict');

process.env.DB_HOST = process.env.DB_HOST || 'localhost';
process.env.DB_USER = process.env.DB_USER || 'root';
process.env.DB_NAME = process.env.DB_NAME || 'peerbridge';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';

const dbConfig = require('../config/db.config');
const calls = [];
dbConfig.query = async (sql, params = []) => {
  calls.push({ sql: sql.replace(/\s+/g, ' ').trim(), params });
  return [[{ id: 1 }]];
};

const complaintService = require('../modules/complaint/complaint.service');

test('complaint history applies bounded limit/offset and department scope', async () => {
  calls.length = 0;
  const rows = await complaintService.getAllComplaintHistory({
    complaintId: 12,
    action: 'resolved',
    limit: 2.8,
    offset: 3.9,
    department: 'Computer Science',
  });

  assert.deepEqual(rows, [{ id: 1 }]);
  assert.equal(calls.length, 1);
  assert.match(calls[0].sql, /LIMIT 2 OFFSET 3$/);
  assert.match(calls[0].sql, /scoped_reporter\.department/);
  assert.deepEqual(calls[0].params, [12, 'resolved', 'Computer Science']);
});

test('complaint history pagination clamps oversized and negative inputs', async () => {
  calls.length = 0;
  await complaintService.getAllComplaintHistory({ limit: 900, offset: -5 });

  assert.match(calls[0].sql, /LIMIT 500 OFFSET 0$/);
});

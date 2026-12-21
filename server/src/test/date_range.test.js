const test = require('node:test');
const assert = require('node:assert/strict');
const { parseDateRange } = require('../utils/dateRange');

test('date range parser accepts complete ISO date ranges and rejects invalid or unbounded filters', () => {
  assert.deepEqual(parseDateRange({ from: '2026-01-01', to: '2026-01-31' }), {
    from: '2026-01-01',
    to: '2026-01-31',
  });
  assert.equal(parseDateRange({}), null);
  assert.throws(() => parseDateRange({ from: '2026-01-01' }), /Both from and to/);
  assert.throws(() => parseDateRange({ from: '2026-02-01', to: '2026-01-01' }), /invalid/);
});

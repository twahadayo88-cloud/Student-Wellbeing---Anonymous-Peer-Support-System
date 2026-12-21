const AppError = require('./AppError');

const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 24 * 60 * 60 * 1000;

function parseDateRange(query, maxDays = 366) {
  const { from, to } = query || {};
  if (from === undefined && to === undefined) return null;
  if (typeof from !== 'string' || typeof to !== 'string'
      || !DATE_ONLY_PATTERN.test(from) || !DATE_ONLY_PATTERN.test(to)) {
    throw AppError.badRequest('Both from and to must be valid dates in YYYY-MM-DD format.');
  }

  const start = new Date(`${from}T00:00:00.000Z`);
  const end = new Date(`${to}T00:00:00.000Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())
      || start.toISOString().slice(0, 10) !== from
      || end.toISOString().slice(0, 10) !== to
      || end < start) {
    throw AppError.badRequest('The date range is invalid.');
  }
  if ((end.getTime() - start.getTime()) / DAY_MS + 1 > maxDays) {
    throw AppError.badRequest(`The date range cannot exceed ${maxDays} days.`);
  }

  return { from, to };
}

module.exports = { parseDateRange };

const trustService = require('./trust.service');
const asyncHandler = require('../../utils/asyncHandler');
const { query } = require('../../config/db.config');
const AppError = require('../../utils/AppError');

/**
 * Get Monthly Leaderboard
 */
const getLeaderboard = asyncHandler(async (req, res) => {
  let department;
  if (req.user.role === 'student') {
    const [profiles] = await query(
      `SELECT department
       FROM profiles
       WHERE user_id = ?
       ORDER BY (department IS NULL OR TRIM(department) = '') ASC, id ASC
       LIMIT 1`,
      [req.user.user_id]
    );
    department = typeof profiles[0]?.department === 'string'
      ? profiles[0].department.trim()
      : '';
    if (!department) {
      throw AppError.forbidden('Your profile must have an assigned department to view the leaderboard.');
    }
  } else if (req.user.role === 'department_admin') {
    department = req.departmentScope;
  } else {
    department = req.query.department;
  }

  const requestedMonth = req.query.month === undefined
    ? null
    : String(req.query.month).trim();
  const data = await trustService.getLeaderboard(department, requestedMonth);
  res.status(200).json({
    success: true,
    data,
    period: requestedMonth || new Date().toISOString().slice(0, 7),
  });
});

/**
 * Get User's Current Badge Info
 */
const getMyBadge = asyncHandler(async (req, res) => {
  const userId = req.user.user_id;
  const data = await trustService.getUserBadge(userId);
  res.status(200).json({ success: true, data });
});

module.exports = {
  getLeaderboard,
  getMyBadge,
};

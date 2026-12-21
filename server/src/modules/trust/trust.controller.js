const trustService = require('./trust.service');
const asyncHandler = require('../../utils/asyncHandler');

/**
 * Get Monthly Leaderboard
 */
const getLeaderboard = asyncHandler(async (req, res) => {
  const department = req.user.role === 'department_admin'
    ? req.departmentScope
    : req.query.department;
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

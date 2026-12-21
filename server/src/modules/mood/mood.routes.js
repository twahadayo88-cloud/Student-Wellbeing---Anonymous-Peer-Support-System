const express = require('express');
const router = express.Router();
const moodController = require('./mood.controller');
const { protect, restrictTo } = require('../../middleware/auth.middleware');
const { ROLES } = require('../../utils/constants');
const attachDepartmentScope = require('../../middleware/department-scope.middleware');

router.use(protect);

// Personal mood data is student-only.
router.post('/', restrictTo('student'), moodController.submitCheckIn);
router.get('/history', restrictTo('student'), moodController.getHistory);
router.get('/trend', restrictTo('student'), moodController.getTrendSummary);
router.get('/reminder', restrictTo('student'), moodController.getReminderStatus);
router.get('/recommendation-context', restrictTo('student'), moodController.getRecommendationContext);

// Admin-only route — faculty is explicitly excluded by restrictTo and controller double-check
router.get(
  '/aggregated',
  restrictTo(ROLES.ADMIN, ROLES.DEPARTMENT_ADMIN, ROLES.SUPER_ADMIN),
  attachDepartmentScope,
  moodController.getAggregatedTrends
);

module.exports = router;

const express = require('express');
const router = express.Router();
const safetyController = require('./safety.controller');
const { protect, restrictTo } = require('../../middleware/auth.middleware');
const { ROLES } = require('../../utils/constants');
const attachDepartmentScope = require('../../middleware/department-scope.middleware');

// Department Admin moderation operations are constrained to their assigned department.
router.use(protect);
router.use(restrictTo(ROLES.ADMIN, ROLES.DEPARTMENT_ADMIN, ROLES.SUPER_ADMIN));
router.use(attachDepartmentScope);

// Moderation Queue
router.get('/moderation/queue', safetyController.getModerationQueue);
router.get('/moderation/facets', safetyController.getModerationQueueFacets);
router.post('/moderation/:id/approve', safetyController.approveContent);
router.post('/moderation/:id/reject', safetyController.rejectContent);
router.post('/moderation/:id/escalate', safetyController.escalateContent);

// Safety & Escalations
router.get('/escalations', safetyController.getEscalationHistory);
router.get('/low-scores', safetyController.getLowScoreUsers);

module.exports = router;

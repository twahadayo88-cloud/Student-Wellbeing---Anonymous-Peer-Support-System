const express = require('express');
const adminController = require('./admin.controller');
const safetyRoutes = require('../safety/safety.routes');
const { protect, restrictTo } = require('../../middleware/auth.middleware');
const { ROLES } = require('../../utils/constants');
const attachDepartmentScope = require('../../middleware/department-scope.middleware');

const router = express.Router();

// All admin routes are protected; Department Admin responses are server-scoped.
router.use(protect);
router.use(restrictTo(ROLES.ADMIN, ROLES.DEPARTMENT_ADMIN, ROLES.SUPER_ADMIN));
router.use(attachDepartmentScope);

/**
 * @route   GET /api/admin/stats
 * @desc    Get platform usage statistics
 */
router.get('/stats', adminController.getStats);

/**
 * @route   GET /api/admin/users
 * @desc    Get all users and profiles
 */
router.get('/users', adminController.getUsers);

/**
 * @route   GET /api/admin/violations
 * @desc    Get all violation history
 */
router.get('/violations', adminController.getViolations);

/**
 * @route   GET /api/admin/audit-logs
 * @desc    Get all audit logs
 */
router.get('/audit-logs', adminController.getAuditLogs);
router.get('/repeat-offenders', adminController.getRepeatOffenders);
router.get('/security/signals', adminController.getSecuritySignals);
router.post('/security/invalidate-sessions', restrictTo(ROLES.ADMIN, ROLES.SUPER_ADMIN), adminController.invalidateAllSessions);
router.get('/appeals', adminController.getPendingAppeals);
router.patch('/appeals/:id', adminController.reviewAppeal);
router.get('/academic-appeals', adminController.getPendingAcademicAppeals);
router.patch('/academic-appeals/:id', adminController.reviewAcademicAppeal);
router.get('/moderation/rules', restrictTo(ROLES.ADMIN, ROLES.SUPER_ADMIN), adminController.getModerationRules);
router.post('/moderation/rules', restrictTo(ROLES.ADMIN, ROLES.SUPER_ADMIN), adminController.createModerationRule);
router.patch('/moderation/rules/:id', restrictTo(ROLES.ADMIN, ROLES.SUPER_ADMIN), adminController.updateModerationRule);
router.delete('/moderation/rules/:id', restrictTo(ROLES.ADMIN, ROLES.SUPER_ADMIN), adminController.deleteModerationRule);
router.get('/moderation/settings', restrictTo(ROLES.ADMIN, ROLES.SUPER_ADMIN), adminController.getModerationSettings);
router.patch('/moderation/settings', restrictTo(ROLES.ADMIN, ROLES.SUPER_ADMIN), adminController.updateModerationThreshold);
router.get('/policy-reviews', restrictTo(ROLES.ADMIN, ROLES.SUPER_ADMIN), adminController.getPolicyReviews);
router.post('/policy-reviews', restrictTo(ROLES.ADMIN, ROLES.SUPER_ADMIN), adminController.recordPolicyReview);

/**
 * @route   PATCH /api/admin/users/:id/role
 * @desc    Update user role
 */
router.patch('/users/:id/role', restrictTo(ROLES.ADMIN, ROLES.SUPER_ADMIN), adminController.updateRole);

/**
 * @route   PATCH /api/admin/users/:id/behavior-score
 * @desc    Manual behavior score override with justification logging
 */
router.patch('/users/:id/behavior-score', adminController.overrideBehaviorScore);

/**
 * @route   PATCH /api/admin/users/:id/unlock
 * @desc    Unlock a locked or suspended user account
 */
router.patch('/users/:id/unlock', adminController.unlockUser);

// Safety & Moderation Module
router.use('/', safetyRoutes);

module.exports = router;

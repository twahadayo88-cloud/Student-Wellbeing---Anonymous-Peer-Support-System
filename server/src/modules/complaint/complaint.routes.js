const { Router } = require('express');
const { protect, restrictTo } = require('../../middleware/auth.middleware');
const { ROLES } = require('../../utils/constants');
const attachDepartmentScope = require('../../middleware/department-scope.middleware');
const c = require('./complaint.controller');

const router = Router();
router.use(protect);
router.use(attachDepartmentScope);

// ── Student ────────────────────────────────────────────────
router.post('/', restrictTo('student'), c.submitComplaint);
router.get('/my', restrictTo('student'), c.getMyComplaints);

// ── Faculty ────────────────────────────────────────────────
router.get('/faculty/mine', restrictTo('faculty'), c.getFacultyMine);
router.patch('/:id/review', restrictTo('faculty'), c.reviewLevelOne);

// ── Admin / Super Admin ────────────────────────────────────
router.get('/admin/escalated', restrictTo(ROLES.ADMIN, ROLES.DEPARTMENT_ADMIN, ROLES.SUPER_ADMIN), c.getEscalated);
router.get('/admin/history', restrictTo(ROLES.ADMIN, ROLES.DEPARTMENT_ADMIN, ROLES.SUPER_ADMIN), c.getPermanentHistory);
router.get('/admin/reveal-pending', restrictTo(ROLES.ADMIN, ROLES.SUPER_ADMIN), c.getPendingReveals);
router.post('/:id/resolve', restrictTo(ROLES.ADMIN, ROLES.DEPARTMENT_ADMIN, ROLES.SUPER_ADMIN), c.resolveComplaint);
router.get('/:id/audit', restrictTo(ROLES.ADMIN, ROLES.DEPARTMENT_ADMIN, ROLES.SUPER_ADMIN), c.getAuditTrail);
router.post('/:id/reveal-request', restrictTo(ROLES.ADMIN, ROLES.SUPER_ADMIN), c.requestReveal);
router.post('/reveal-approve/:recordId', restrictTo(ROLES.ADMIN, ROLES.SUPER_ADMIN), c.approveReveal);

module.exports = router;

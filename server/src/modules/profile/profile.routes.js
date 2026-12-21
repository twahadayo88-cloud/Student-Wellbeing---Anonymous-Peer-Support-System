/**
 * PeerBridge — Profile Routes
 * ============================
 * All routes require authentication (protect middleware).
 *
 * Endpoints:
 *   GET    /api/profile/me       → Fetch authenticated user's profile
 *   PUT    /api/profile/update   → Update profile fields
 *   PATCH  /api/profile/consent  → Toggle mood tracking consent
 *   DELETE /api/profile/delete   → Schedule GDPR account deletion
 */

const { Router } = require('express');
const { getProfile, getPublicProfile, updateProfile, updateConsent, deleteAccount, completeOnboarding, cancelDeletion } = require('./profile.controller');
const { protect, protectDeletionCancellation } = require('../../middleware/auth.middleware');
const attachDepartmentScope = require('../../middleware/department-scope.middleware');

const router = Router();

router.put('/cancel-deletion', protectDeletionCancellation, cancelDeletion);

// All profile routes require authentication
router.use(protect);
router.use(attachDepartmentScope);

router.get('/me', getProfile);
router.get('/:anonymous_id', getPublicProfile);
router.put('/update', updateProfile);
router.post('/complete-onboarding', completeOnboarding);
router.patch('/consent', updateConsent);
router.delete('/delete', deleteAccount);

module.exports = router;

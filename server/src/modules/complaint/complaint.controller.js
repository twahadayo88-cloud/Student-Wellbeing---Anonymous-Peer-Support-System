const asyncHandler = require('../../utils/asyncHandler');
const AppError = require('../../utils/AppError');
const logger = require('../../utils/logger');
const { AUDIT_ACTIONS } = require('../../utils/constants');
const complaintService = require('./complaint.service');
const communicationService = require('../communication/communication.service');
const contentSafety = require('../../services/contentSafety.service');

function parsePositiveId(value, label = 'ID') {
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1) {
    throw AppError.badRequest(`Invalid ${label}.`);
  }
  return parsed;
}

/**
 * POST /api/complaints
 * Student submits a complaint against another student or content.
 */
const submitComplaint = asyncHandler(async (req, res) => {
  const reporterId = req.user.user_id;
  const rawAnon = req.body.anonymous_id ?? req.body.reported_against_anonymous_id;
  const anonymousId = typeof rawAnon === 'string' ? rawAnon.trim() : '';
  const category = req.body.category;
  const rawReason = req.body.reason ?? req.body.description;
  const reason = typeof rawReason === 'string' ? rawReason.trim() : '';
  const rawEvidence = req.body.evidence_ref ?? req.body.evidence_refs;
  const evidenceRef = typeof rawEvidence === 'string' ? rawEvidence.trim() : '';

  if (!category || !reason || (!anonymousId && !evidenceRef)) {
    throw AppError.badRequest('Category, description, and either a peer ID or evidence reference are required.');
  }
  if (!complaintService.COMPLAINT_CATEGORIES.includes(category)) {
    throw AppError.badRequest(
      `Invalid category. Must be one of: ${complaintService.COMPLAINT_CATEGORIES.join(', ')}.`
    );
  }
  if (reason.length < 10 || reason.length > 1000) {
    throw AppError.badRequest('Description must be between 10 and 1000 characters.');
  }
  if (evidenceRef.length > 255) {
    throw AppError.badRequest('Evidence reference must be 255 characters or fewer.');
  }

  let reportedId = null;
  if (anonymousId) {
    reportedId = await communicationService.getUserIdByAnonymousId(anonymousId);
    if (!reportedId || await communicationService.getUserRoleById(reportedId) !== 'student') {
      throw AppError.notFound('Reported student not found.');
    }
    if (reportedId === reporterId) throw AppError.badRequest('You cannot report yourself.');
  }

  // Abuse-detection on complaint text — high severity raises priority in faculty queue, never auto-escalates
  const safetyResult = await contentSafety.analyzeContent(reason, { useAi: true });
  const isFlagged = Boolean(safetyResult.isFlagged);
  const priority = safetyResult.severity === 'high' ? 'high' : 'normal';

  const complaintId = await complaintService.createComplaint(
    reporterId,
    reportedId,
    category,
    reason,
    evidenceRef || null,
    {
      isFlagged,
      priority,
      severity: safetyResult.severity,
      matchedTerms: safetyResult.matchedTerms,
    }
  );

  logger.audit(AUDIT_ACTIONS.MESSAGE_FLAGGED, {
    action: 'COMPLAINT_SUBMITTED',
    reporter: req.user.anonymous_id,
    category,
    is_flagged: isFlagged,
    priority,
  });

  return res.status(201).json({
    success: true,
    message: 'Complaint submitted. It will be reviewed by the appropriate team.',
    data: { complaint_id: complaintId, is_flagged: isFlagged, priority },
  });
});

/**
 * GET /api/complaints/my
 * Student sees complaints they filed (status updates only — no peer identity exposed).
 */
const getMyComplaints = asyncHandler(async (req, res) => {
  const rows = await complaintService.getMyComplaints(req.user.user_id);
  return res.status(200).json({ success: true, data: rows });
});

/**
 * GET /api/complaints/faculty/mine
 * Faculty sees complaints assigned to them.
 */
const getFacultyMine = asyncHandler(async (req, res) => {
  const rows = await complaintService.getComplaintsForFaculty(req.user.user_id);
  return res.status(200).json({ success: true, data: rows });
});

/** Faculty acts only on their own Level-1 assignment. */
const reviewLevelOne = asyncHandler(async (req, res) => {
  const complaintId = parsePositiveId(req.params.id, 'complaint ID');
  const { action, note } = req.body;
  await complaintService.reviewLevelOneComplaint(
    complaintId, req.user.user_id, action, note
  );
  const pastTense = { resolve: 'resolved', reject: 'rejected', escalate: 'escalated' }[action];
  return res.status(200).json({ success: true, message: `Complaint ${pastTense}.` });
});

/**
 * GET /api/complaints/admin/escalated
 * Admin/Super Admin sees all Level-2 (escalated) complaints.
 */
const getEscalated = asyncHandler(async (req, res) => {
  const rows = await complaintService.getEscalatedComplaints(req.departmentScope);
  return res.status(200).json({ success: true, data: rows });
});

/**
 * POST /api/complaints/:id/resolve
 * Admin/Super Admin resolves or dismisses a Level-2 complaint.
 */
const resolveComplaint = asyncHandler(async (req, res) => {
  const complaintId = parsePositiveId(req.params.id, 'complaint ID');
  const { action, note } = req.body;
  if (!['resolve', 'reject'].includes(action)) {
    throw AppError.badRequest("action must be 'resolve' or 'reject'.");
  }
  await complaintService.resolveComplaint(
    complaintId, req.user.user_id, { action, note }, req.departmentScope
  );
  const pastTense = action === 'reject' ? 'rejected' : 'resolved';
  return res.status(200).json({ success: true, message: `Complaint ${pastTense}.` });
});

/**
 * GET /api/complaints/:id/audit
 * Admin/Super Admin only — full append-only audit trail for a complaint.
 */
const getAuditTrail = asyncHandler(async (req, res) => {
  const complaintId = parsePositiveId(req.params.id, 'complaint ID');
  const rows = await complaintService.getComplaintAuditTrail(complaintId, req.departmentScope);
  return res.status(200).json({ success: true, data: rows });
});

/**
 * GET /api/complaints/admin/history
 * Admin/Super Admin only — permanent queryable complaint_history log across all cases.
 */
const getPermanentHistory = asyncHandler(async (req, res) => {
  const rawComplaintId = req.query.complaint_id;
  const complaintId = rawComplaintId ? parsePositiveId(rawComplaintId, 'complaint ID') : null;
  const action = typeof req.query.action === 'string' && req.query.action.trim()
    ? req.query.action.trim()
    : null;
  const parsedLimit = req.query.limit === undefined ? 100 : Math.trunc(Number(req.query.limit));
  const parsedOffset = req.query.offset === undefined ? 0 : Math.trunc(Number(req.query.offset));
  const limit = Number.isFinite(parsedLimit)
    ? Math.min(Math.max(parsedLimit || 100, 1), 500)
    : 100;
  const offset = Number.isFinite(parsedOffset) ? Math.max(parsedOffset || 0, 0) : 0;
  const rows = await complaintService.getAllComplaintHistory({
    complaintId, action, limit, offset, department: req.departmentScope
  });
  return res.status(200).json({
    success: true,
    data: rows,
    pagination: { limit, offset, has_more: rows.length === limit },
  });
});

const getPendingReveals = asyncHandler(async (req, res) => {
  const rows = await complaintService.getPendingIdentityReveals();
  return res.status(200).json({ success: true, data: rows });
});

/**
 * POST /api/complaints/:id/reveal-request
 * Admin/Super Admin initiates identity-reveal. Requires justification.
 */
const requestReveal = asyncHandler(async (req, res) => {
  const complaintId = parsePositiveId(req.params.id, 'complaint ID');
  const justification = req.body?.justification;
  const result = await complaintService.requestIdentityReveal(
    complaintId, req.user.user_id, justification
  );
  return res.status(201).json({
    success: true,
    message: 'Identity reveal request created. Awaiting secondary approval.',
    data: result,
  });
});

/**
 * POST /api/complaints/reveal-approve/:recordId
 * A second Admin/Super Admin approves the reveal. Returns real identity.
 */
const approveReveal = asyncHandler(async (req, res) => {
  const recordId = parsePositiveId(req.params.recordId, 'reveal record ID');
  const identity = await complaintService.approveIdentityReveal(
    recordId, req.user.user_id
  );
  return res.status(200).json({
    success: true,
    message: 'Identity reveal approved.',
    data: identity,
  });
});

module.exports = {
  submitComplaint,
  getMyComplaints,
  getFacultyMine,
  reviewLevelOne,
  getEscalated,
  resolveComplaint,
  getAuditTrail,
  getPermanentHistory,
  getPendingReveals,
  requestReveal,
  approveReveal,
};

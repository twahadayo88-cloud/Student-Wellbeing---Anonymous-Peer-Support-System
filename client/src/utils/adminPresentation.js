const LABELS = {
  action: {
    COMPLAINT_SUBMITTED: 'Complaint Submitted',
    COMPLAINT_ASSIGNED: 'Complaint Assigned',
    COMPLAINT_RESOLVED: 'Complaint Resolved',
    COMPLAINT_REJECTED: 'Complaint Rejected',
    COMPLAINT_ESCALATED: 'Complaint Escalated',
    IDENTITY_REVEAL_REQUESTED: 'Identity Reveal Requested',
    IDENTITY_REVEAL_APPROVED: 'Identity Reveal Approved',
    UPDATE_ROLE: 'Role Updated',
    BEHAVIOR_SCORE_OVERRIDE: 'Behavior Score Updated',
    AUTOMATIC_SESSION_INVALIDATION: 'Automatic Session Invalidation',
    MODERATION_RULE_CREATED: 'Moderation Rule Created',
    MODERATION_RULE_UPDATED: 'Moderation Rule Updated',
    MODERATION_RULE_DELETED: 'Moderation Rule Deleted',
    MODERATION_THRESHOLD_UPDATED: 'Moderation Threshold Updated',
    SAFETY_WARNING: 'Safety Warning',
  },
  role: {
    student: 'Student',
    faculty: 'Faculty',
    admin: 'Admin',
    department_admin: 'Department Admin',
    super_admin: 'Super Admin',
    system: 'System',
  },
  category: {
    harassment: 'Harassment',
    abusive_language: 'Abusive Language',
    academic_dispute: 'Academic Dispute',
    privacy_violation: 'Privacy Violation',
    spam_or_scam: 'Spam or Scam',
    spam: 'Spam',
    scam: 'Scam',
    other: 'Other',
  },
  status: {
    pending: 'Pending Review',
    under_review: 'Under Review',
    escalated: 'Escalated',
    resolved: 'Resolved',
    rejected: 'Rejected',
    approved: 'Approved',
    published: 'Published',
    active: 'Active',
    inactive: 'Inactive',
    locked: 'Locked',
    suspended: 'Suspended',
    clean: 'Cleared',
  },
  severity: {
    critical: 'Critical',
    high: 'High',
    medium: 'Medium',
    low: 'Low',
  },
  priority: {
    urgent: 'Urgent',
    high: 'High Priority',
    medium: 'Medium Priority',
    low: 'Low Priority',
  },
  assignment: {
    least_active_reviewer: 'Least Active Reviewer',
  },
};

const KEY_LABELS = {
  action: 'Action',
  actor_role: 'Actor Role',
  assignment: 'Assignment Method',
  category: 'Category',
  complaint_id: 'Complaint Reference',
  created_at: 'Created',
  decision: 'Decision',
  faculty_id: 'Assigned Faculty Reference',
  high_severity_count: 'High-Severity Violations',
  is_flagged: 'Flagged for Review',
  level: 'Assignment Level',
  new_score: 'New Behavior Score',
  old_score: 'Previous Behavior Score',
  priority: 'Priority',
  reason: 'Reason',
  reported_anonymous_id: 'Reported Student',
  reporter_anonymous_id: 'Reporting Student',
  resolved_at: 'Resolved',
  severity: 'Severity',
  status: 'Status',
  updated_at: 'Updated',
  violation_count: 'Recorded Violations',
};

const SENSITIVE_KEY_PATTERN =
  /(?:^|_)(?:password|passwd|token|secret|email|phone|mobile|address|location|ip|credential|name|username|avatar|photo|real_name|full_name|first_name|last_name|date_of_birth|ssn)(?:$|_)/i;
const PRIVATE_ID_KEYS = new Set([
  'actor_id',
  'id',
  'reported_id',
  'reporter_id',
  'target_id',
  'target_user_id',
  'user_id',
]);
const ENUM_KEY_PATTERN = /(?:action|assignment|category|level|priority|role|severity|status|type)$/i;

function titleCase(value) {
  return String(value)
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map(word => `${word.charAt(0).toUpperCase()}${word.slice(1).toLowerCase()}`)
    .join(' ');
}

export function formatAdminLabel(value, kind = 'enum') {
  if (value === null || value === undefined || value === '') return 'Not provided';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'object') return 'Structured detail';

  const raw = String(value).trim();
  if (!raw) return 'Not provided';
  const labels = LABELS[kind];
  if (labels) {
    const key = kind === 'action' ? raw.toUpperCase() : raw.toLowerCase();
    if (labels[key]) return labels[key];
  }
  return titleCase(raw) || 'Not provided';
}

export function formatAdminDetailKey(key) {
  const normalized = String(key || '').trim().toLowerCase();
  return KEY_LABELS[normalized] || titleCase(normalized) || 'Detail';
}

export function isSensitiveAdminDetail(key) {
  const normalized = String(key || '').replace(/([a-z0-9])([A-Z])/g, '$1_$2').trim();
  return SENSITIVE_KEY_PATTERN.test(normalized) || PRIVATE_ID_KEYS.has(normalized.toLowerCase());
}

export function formatAdminDetailValue(key, value) {
  if (isSensitiveAdminDetail(key)) return 'Hidden to protect privacy';
  if (value === null || value === undefined || value === '') return 'Not provided';

  const normalizedKey = String(key || '').toLowerCase();
  if (normalizedKey === 'faculty_id') return `Reference #${value}`;
  if (normalizedKey === 'complaint_id') return `Case #${value}`;
  if (normalizedKey === 'request_id') return `Request #${value}`;
  if (normalizedKey === 'post_id') return `Post #${value}`;
  if (normalizedKey === 'level' && typeof value === 'number') return `Level ${value}`;
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'number') return new Intl.NumberFormat().format(value);
  if (typeof value === 'object') return 'Structured detail';
  if (typeof value === 'string' && ENUM_KEY_PATTERN.test(normalizedKey)) {
    return formatAdminLabel(value, normalizedKey === 'type' ? 'enum' : normalizedKey);
  }
  if (typeof value === 'string' && value.trim() === '[object Object]') {
    return 'Structured detail unavailable';
  }
  return String(value);
}

export function formatAdminDateValue(value, dateOnly = false) {
  let date;
  if (value instanceof Date) {
    date = value;
  } else if (typeof value === 'string' && dateOnly) {
    const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    date = match
      ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
      : new Date(value);
  } else if (typeof value === 'string' || typeof value === 'number') {
    date = new Date(value);
  }
  if (!date || Number.isNaN(date.getTime())) return 'Date unavailable';

  const options = dateOnly
    ? { year: 'numeric', month: 'short', day: 'numeric' }
    : { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' };
  return new Intl.DateTimeFormat(undefined, options).format(date);
}

export function sanitizeAdminText(value) {
  return String(value)
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, 'Hidden email')
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, 'Hidden network address');
}

import React from 'react';
import { formatAdminLabel } from '../../utils/adminPresentation';

const TONE_CLASSES = {
  danger: 'border-soot-300 bg-soot-100 text-soot-800 dark:border-soot-700 dark:bg-soot-500/15 dark:text-soot-200',
  warning: 'border-mist-300 bg-mist-100 text-mist-800 dark:border-mist-700 dark:bg-mist-500/15 dark:text-mist-200',
  success: 'border-eucalyptus-300 bg-eucalyptus-100 text-eucalyptus-800 dark:border-eucalyptus-700 dark:bg-eucalyptus-500/15 dark:text-eucalyptus-200',
  neutral: 'border-surface-300 bg-surface-100 text-surface-700 dark:border-surface-700 dark:bg-surface-800 dark:text-surface-200',
  primary: 'border-primary-300 bg-primary-100 text-primary-800 dark:border-primary-700 dark:bg-primary-500/15 dark:text-primary-200',
};

function toneFor(value, kind) {
  const normalized = String(value || '').toLowerCase();
  if (kind === 'severity' || kind === 'priority') {
    if (['critical', 'high', 'urgent'].includes(normalized)) return 'danger';
    if (normalized === 'medium') return 'warning';
    if (normalized === 'low') return 'success';
  }
  if (['rejected', 'locked', 'suspended', 'inactive'].includes(normalized)) return 'danger';
  if (['pending', 'under_review', 'escalated'].includes(normalized)) return 'warning';
  if (['resolved', 'approved', 'published', 'active', 'clean'].includes(normalized)) return 'success';
  if (kind === 'role' || kind === 'badge') return 'primary';
  return 'neutral';
}

export default function AdminStatusBadge({ value, kind = 'status', label, className = '' }) {
  const display = label || formatAdminLabel(value, kind);
  const tone = toneFor(value, kind);
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-semibold ${TONE_CLASSES[tone]} ${className}`}>
      {display}
    </span>
  );
}

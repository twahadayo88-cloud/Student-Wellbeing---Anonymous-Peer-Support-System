import React from 'react';
import AdminStatusBadge from './AdminStatusBadge';

export default function AdminUserSummary({
  anonymousId,
  role,
  department,
  referenceId,
  fallback = 'Identity unavailable',
  compact = false,
}) {
  const referenceTitle = referenceId === null || referenceId === undefined
    ? undefined
    : `Internal reference #${referenceId}`;

  return (
    <div className={`flex min-w-0 flex-wrap items-center gap-2 ${compact ? 'text-xs' : 'text-sm'}`}>
      <span className="min-w-0 break-all font-semibold text-surface-900 dark:text-surface-100" title={referenceTitle}>
        {anonymousId || fallback}
      </span>
      {role && <AdminStatusBadge value={role} kind="role" />}
      {department && (
        <span className="rounded-full bg-surface-100 px-2 py-1 text-xs text-surface-600 dark:bg-surface-800 dark:text-surface-300">
          {department}
        </span>
      )}
      {referenceTitle && (
        <span className="sr-only" title={referenceTitle}>Reference available</span>
      )}
    </div>
  );
}

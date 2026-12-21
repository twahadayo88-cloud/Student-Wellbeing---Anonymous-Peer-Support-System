import React from 'react';
import AdminRecordDetails from './AdminRecordDetails';
import { formatAdminLabel } from '../../utils/adminPresentation';

function toDisplayText(value) {
  if (value === null || value === undefined || value === '') return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return formatAdminLabel(value);
  return '';
}

export default function AdminTextPreview({
  value,
  label = 'Show full text',
  maxLength = 280,
  fallback = 'Not provided',
  className = '',
}) {
  if (value !== null && typeof value === 'object') {
    return <AdminRecordDetails value={value} label={label} className={className} />;
  }
  const text = toDisplayText(value);
  if (!text.trim()) return <span className={`text-surface-500 ${className}`}>{fallback}</span>;
  if (text.trim() === '[object Object]') {
    return <span className={`text-surface-500 ${className}`}>Structured detail unavailable</span>;
  }
  if (text.length <= maxLength) {
    return <span className={`whitespace-pre-wrap break-words ${className}`}>{text}</span>;
  }

  return (
    <details className={`min-w-0 ${className}`}>
      <summary className="cursor-pointer break-words text-surface-700 hover:text-primary-700 dark:text-surface-300 dark:hover:text-primary-300">
        <span className="line-clamp-3">{text.slice(0, maxLength).trimEnd()}…</span>
        <span className="mt-1 block text-xs font-semibold text-primary-700 dark:text-primary-300">{label}</span>
      </summary>
      <p className="mt-2 whitespace-pre-wrap break-words border-l-2 border-surface-200 pl-3 text-surface-700 dark:border-surface-700 dark:text-surface-300">
        {text}
      </p>
    </details>
  );
}

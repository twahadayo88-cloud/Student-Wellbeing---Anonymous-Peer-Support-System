import React from 'react';
import AdminDateTime from './AdminDateTime';
import { formatAdminDetailKey, formatAdminDetailValue, formatAdminLabel, isSensitiveAdminDetail, sanitizeAdminText } from '../../utils/adminPresentation';

function looksLikeJson(value) {
  const trimmed = value.trim();
  return trimmed.startsWith('{')
    || trimmed.startsWith('[')
    || trimmed.startsWith('"')
    || /^(?:null|true|false|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)$/i.test(trimmed);
}

function parseDetails(value) {
  if (typeof value !== 'string') return { value, invalidJson: false };
  const trimmed = value.trim();
  if (!trimmed) return { value: null, invalidJson: false };
  if (!looksLikeJson(trimmed)) {
    return { value: trimmed, invalidJson: false };
  }
  try {
    return { value: JSON.parse(trimmed), invalidJson: false };
  } catch {
    return { value: null, invalidJson: true };
  }
}

function renderValue(key, value, depth = 0) {
  if (isSensitiveAdminDetail(key)) return <span className="text-surface-500">Hidden to protect privacy</span>;
  if (depth > 4) return <span className="text-surface-500">Additional structured details</span>;
  if (value === null || value === undefined || value === '') {
    return <span className="text-surface-500">Not provided</span>;
  }
  if (typeof value === 'boolean' || typeof value === 'number' || typeof value === 'string') {
    if (typeof value === 'string' && looksLikeJson(value)) {
      try {
        return renderValue(key, JSON.parse(value), depth + 1);
      } catch {
        return <span className="text-surface-500">Details could not be interpreted safely</span>;
      }
    }
    if (typeof value === 'string' && /(?:^|_)(?:created_at|updated_at|resolved_at|timestamp)(?:$|_)/i.test(key)) {
      return <AdminDateTime value={value} />;
    }
    if (typeof value === 'string' && /^[A-Z0-9]+(?:_[A-Z0-9]+)+$/.test(value)) {
      return <span className="break-words">{formatAdminLabel(value, 'action')}</span>;
    }
    return <span className="break-words">{sanitizeAdminText(formatAdminDetailValue(key, value))}</span>;
  }
  if (Array.isArray(value)) {
    if (!value.length) return <span className="text-surface-500">No items</span>;
    return (
      <ul className="list-inside list-disc space-y-1">
        {value.map((item, index) => (
          <li key={`${key}-${index}`}>{renderValue(String(index + 1), item, depth + 1)}</li>
        ))}
      </ul>
    );
  }
  if (typeof value === 'object') {
    return (
      <dl className="grid gap-x-4 gap-y-2 sm:grid-cols-[minmax(8rem,auto)_1fr]">
        {Object.entries(value).map(([childKey, childValue]) => (
          <React.Fragment key={childKey}>
            <dt className="font-medium text-surface-500">{formatAdminDetailKey(childKey)}</dt>
            <dd className="min-w-0 text-surface-800 dark:text-surface-200">
              {renderValue(childKey, childValue, depth + 1)}
            </dd>
          </React.Fragment>
        ))}
      </dl>
    );
  }
  return <span className="text-surface-500">Detail unavailable</span>;
}

export default function AdminRecordDetails({ value, label = 'Additional details', primaryCount = 3, className = '' }) {
  const parsed = parseDetails(value);
  const details = parsed.value;

  if (parsed.invalidJson) {
    return <p className={`text-xs text-surface-500 ${className}`}>Details could not be interpreted safely.</p>;
  }
  if (details === null || details === undefined || details === '') {
    return <span className={`text-surface-500 ${className}`}>No additional details</span>;
  }
  if (typeof details !== 'object') {
    if (typeof details === 'string' && details.trim() === '[object Object]') {
      return <span className={`text-surface-500 ${className}`}>Structured detail unavailable</span>;
    }
    return <div className={`whitespace-pre-wrap break-words ${className}`}>{renderValue('details', details)}</div>;
  }

  const entries = Array.isArray(details)
    ? details.map((item, index) => [`Item ${index + 1}`, item])
    : Object.entries(details);
  if (!entries.length) return <span className={`text-surface-500 ${className}`}>No additional details</span>;

  const visibleEntries = entries.slice(0, Math.max(1, primaryCount));
  const remainingEntries = entries.slice(visibleEntries.length);
  const renderEntries = items => (
    <dl className="grid min-w-0 gap-x-4 gap-y-2 sm:grid-cols-[minmax(8rem,auto)_1fr]">
      {items.map(([key, item]) => (
        <React.Fragment key={key}>
          <dt className="font-medium text-surface-500">{formatAdminDetailKey(key)}</dt>
          <dd className="min-w-0 text-surface-800 dark:text-surface-200">{renderValue(key, item)}</dd>
        </React.Fragment>
      ))}
    </dl>
  );

  return (
    <div className={`min-w-0 space-y-2 ${className}`} aria-label={label}>
      {renderEntries(visibleEntries)}
      {remainingEntries.length > 0 && (
        <details className="group">
          <summary className="cursor-pointer text-xs font-semibold text-primary-700 hover:underline dark:text-primary-300">
            Show {remainingEntries.length} more detail{remainingEntries.length === 1 ? '' : 's'}
          </summary>
          <div className="mt-2 border-l-2 border-surface-200 pl-3 dark:border-surface-700">
            {renderEntries(remainingEntries)}
          </div>
        </details>
      )}
    </div>
  );
}

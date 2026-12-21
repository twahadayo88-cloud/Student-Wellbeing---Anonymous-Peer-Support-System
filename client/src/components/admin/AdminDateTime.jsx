import React from 'react';
import { formatAdminDateValue } from '../../utils/adminPresentation';

export default function AdminDateTime({ value, dateOnly = false, fallback = 'Date unavailable', className = '' }) {
  const formatted = formatAdminDateValue(value, dateOnly);
  if (formatted === 'Date unavailable') return <span className={className}>{fallback}</span>;
  const dateOnlyMatch = dateOnly && typeof value === 'string'
    ? value.match(/^(\d{4})-(\d{2})-(\d{2})$/)
    : null;
  const date = value instanceof Date
    ? value
    : dateOnlyMatch
      ? new Date(Number(dateOnlyMatch[1]), Number(dateOnlyMatch[2]) - 1, Number(dateOnlyMatch[3]))
      : new Date(value);
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;

  return (
    <time className={className} dateTime={date.toISOString()} title={`Local time (${zone || 'system time zone'})`}>
      {formatted}
    </time>
  );
}

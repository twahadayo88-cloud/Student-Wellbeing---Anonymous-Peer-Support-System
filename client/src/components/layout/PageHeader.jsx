import { ShieldCheck } from 'lucide-react';

/**
 * PageHeader — standardized global page header across all student screens.
 * Ensures consistent width, height, margin, and padding. Wrap it inside
 * a `max-w-5xl mx-auto w-full` container along with the page content.
 *
 * Props:
 *  - title: main heading text (node)
 *  - subtitle: optional small text under the title
 *  - myId: live anonymous_id of the logged-in user (renders "MY ID" badge)
 *  - actions: optional right-side control nodes (buttons, toggles...)
 */
export default function PageHeader({ title, subtitle, myId, actions, tone = 'light' }) {
  const isDark = tone === 'dark';
  return (
    <header className="mb-6 flex flex-col gap-3 pt-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
      <div className="min-w-0 flex-1">
        <h1 className={`truncate text-2xl font-extrabold tracking-tight sm:text-3xl ${isDark ? 'text-white' : 'text-slate-900 dark:text-white'}`}>
          {title}
        </h1>
        <p className={`mt-1 flex items-center gap-1.5 text-sm ${isDark ? 'text-gray-400' : 'text-slate-600 dark:text-slate-300'}`}>
          <ShieldCheck className="h-4 w-4 shrink-0 text-eucalyptus-600 dark:text-eucalyptus-400" />
          {subtitle || 'Trust-Based Secure Dashboard'}
        </p>
      </div>

      {/* Right Controls */}
      <div className="flex min-w-0 flex-wrap items-center gap-2 sm:flex-shrink-0 sm:justify-end">
        {actions}
        {myId && (
          <span className="max-w-full break-all rounded-xl border border-primary-700/40 bg-slate-900 px-3.5 py-1.5 font-mono text-xs text-primary-300 shadow-md sm:whitespace-nowrap">
            MY ID: {myId}
          </span>
        )}
      </div>
    </header>
  );
}

import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Clock3, Inbox, Send, X } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';

const STATUS_FILTERS = ['All', 'Pending', 'Accepted', 'Declined', 'Expired'];

const avatarUrl = (seed) =>
  `https://api.dicebear.com/7.x/notionists/svg?seed=${encodeURIComponent(seed || 'peer')}&backgroundColor=transparent`;

const statusClass = {
  pending: 'border-mist-500/30 bg-mist-500/10 text-mist-700 dark:text-mist-300',
  accepted: 'border-eucalyptus-500/30 bg-eucalyptus-500/10 text-eucalyptus-700 dark:text-eucalyptus-300',
  expired: 'border-slate-400/30 bg-slate-400/10 text-slate-500 dark:text-slate-300',
  declined: 'border-soot-500/30 bg-soot-500/10 text-soot-700 dark:text-soot-300',
};

export default function ChatRequestsCenter({ requests, onRespond, respondingRequestId }) {
  const shouldReduceMotion = useReducedMotion();
  const [activeDirection, setActiveDirection] = useState('incoming');
  const [activeFilter, setActiveFilter] = useState('Pending');
  const filterRequests = (items) => items
    .filter((request) => {
      const status = String(request.status || '').trim().toLowerCase();
      return activeFilter === 'All' || status === activeFilter.toLowerCase();
    })
    .sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));

  const activeRequests = filterRequests(requests[activeDirection]);
  const pendingIncomingCount = requests.incoming.filter((request) => (
    String(request.status || '').trim().toLowerCase() === 'pending'
  )).length;
  const pendingSentCount = requests.sent.filter((request) => (
    String(request.status || '').trim().toLowerCase() === 'pending'
  )).length;
  const isIncoming = activeDirection === 'incoming';

  const renderRequests = (items, direction) => items.map((request) => {
    const requestId = request.id || request.request_id;
    const requestStatus = String(request.status || '').trim().toLowerCase();
    const peerId = isIncoming
      ? request.sender_anonymous_id || request.anonymous_id
      : request.receiver_anonymous_id;
    const isResponding = respondingRequestId === requestId;

    return (
      <motion.article
        key={`${direction}-${requestId}`}
        layout={!shouldReduceMotion}
        initial={shouldReduceMotion ? false : { opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        exit={shouldReduceMotion ? undefined : { opacity: 0, y: -6 }}
        transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.2 }}
        className="glass-card p-5 sm:p-6"
      >
        <div className="flex items-start gap-4">
          <div className="h-12 w-12 shrink-0 overflow-hidden rounded-full bg-gradient-to-br from-primary-200 to-primary-600 ring-2 ring-white dark:ring-slate-800">
            <img
              src={avatarUrl(peerId)}
              alt={`${peerId || 'Peer'} avatar`}
              className="h-full w-full object-cover"
              onError={(event) => { event.currentTarget.style.display = 'none'; }}
            />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="truncate font-mono text-sm font-bold text-slate-900 dark:text-white">
                {peerId || 'Anonymous peer'}
              </h3>
              <span className={`rounded-full border px-2.5 py-1 text-xs font-bold uppercase tracking-wider ${statusClass[requestStatus] || statusClass.expired}`}>
                {requestStatus || 'Unknown'}
              </span>
            </div>
            <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
              <Clock3 size={12} />
              {request.created_at && (
                <time dateTime={request.created_at}>{new Date(request.created_at).toLocaleDateString()}</time>
              )}
              {request.created_at && <span aria-hidden="true">·</span>}
              {direction === 'received' && requestStatus === 'pending'
                ? 'Needs your response'
                : direction === 'sent' && requestStatus === 'pending'
                  ? 'Waiting for their response'
                  : direction === 'received'
                    ? 'Received from this peer'
                    : 'Sent to this peer'}
            </p>
          </div>
        </div>

        <div className="mt-4 rounded-xl border border-slate-200/70 bg-slate-50/80 p-4 dark:border-white/5 dark:bg-white/[0.03]">
          <p className="mb-1 text-xs font-bold uppercase tracking-widest text-slate-400">About this request</p>
          <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
            {request.subject_context || 'No subject details provided.'}
          </p>
        </div>

        {direction === 'received' && requestStatus === 'pending' && (
          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={() => onRespond(requestId, 'accepted')}
              disabled={isResponding}
              className="btn-primary min-h-11 flex-1 py-2.5 text-sm disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Check size={14} />
              {isResponding ? 'Updating...' : 'Accept request'}
            </button>
            <button
              type="button"
              onClick={() => onRespond(requestId, 'declined')}
              disabled={isResponding}
              className="btn-secondary min-h-11 flex-1 py-2.5 text-sm disabled:cursor-not-allowed disabled:opacity-60"
            >
              <X size={14} />
              Decline request
            </button>
          </div>
        )}
        {direction === 'sent' && requestStatus === 'accepted' && (
          <div className="mt-4 flex justify-end">
            <Link
              to="/chat"
              className="btn-primary min-h-11 inline-flex items-center gap-2 px-4 py-2.5 text-sm"
            >
              Open conversation
            </Link>
          </div>
        )}
      </motion.article>
    );
  });

  return (
    <section aria-labelledby="chat-requests-heading">
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="mb-2 text-xs font-bold uppercase tracking-[0.2em] text-primary-600 dark:text-primary-300">Your connections</p>
          <h2 id="chat-requests-heading" className="text-2xl font-black text-slate-900 dark:text-white sm:text-3xl">
            Chat Requests
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Decide who can start a private peer conversation with you.
          </p>
        </div>
      </div>

      <div
        className="mb-5 grid grid-cols-2 gap-2 rounded-2xl border border-slate-200 bg-slate-100/80 p-1.5 dark:border-white/10 dark:bg-white/[0.03]"
        role="group"
        aria-label="Chat request direction"
      >
        <button
          id="received-requests-tab"
          type="button"
          aria-pressed={isIncoming}
          aria-controls="chat-requests-panel"
          onClick={() => {
            setActiveDirection('incoming');
            setActiveFilter('Pending');
          }}
          className={`relative flex min-h-12 items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-bold transition-colors ${
            isIncoming
              ? 'text-slate-900 dark:text-white'
              : 'text-slate-600 hover:bg-white/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/5 dark:hover:text-white'
          }`}
        >
          {isIncoming && (
            <motion.span
              layoutId="chat-request-direction-indicator"
              aria-hidden="true"
              transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.18, ease: 'easeOut' }}
              className="absolute inset-0 rounded-xl bg-white shadow-sm dark:bg-slate-800"
            />
          )}
          <Inbox size={16} className="relative z-10" />
          <span className="relative z-10">Received</span>
          <span className={`relative z-10 rounded-full px-2 py-0.5 text-xs ${isIncoming ? 'bg-primary-100 text-primary-800 dark:bg-primary-500/15 dark:text-primary-200' : 'bg-slate-200 text-slate-700 dark:bg-white/10 dark:text-slate-300'}`}>
            {pendingIncomingCount}
          </span>
          {pendingIncomingCount > 0 && (
            <span className="sr-only">{pendingIncomingCount} need your response</span>
          )}
        </button>
        <button
          id="sent-requests-tab"
          type="button"
          aria-pressed={!isIncoming}
          aria-controls="chat-requests-panel"
          onClick={() => {
            setActiveDirection('sent');
            setActiveFilter('Pending');
          }}
          className={`relative flex min-h-12 items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-bold transition-colors ${
            !isIncoming
              ? 'text-slate-900 dark:text-white'
              : 'text-slate-600 hover:bg-white/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/5 dark:hover:text-white'
          }`}
        >
          {!isIncoming && (
            <motion.span
              layoutId="chat-request-direction-indicator"
              aria-hidden="true"
              transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.18, ease: 'easeOut' }}
              className="absolute inset-0 rounded-xl bg-white shadow-sm dark:bg-slate-800"
            />
          )}
          <Send size={16} className="relative z-10" />
          <span className="relative z-10">Sent</span>
          <span className={`relative z-10 rounded-full px-2 py-0.5 text-xs ${!isIncoming ? 'bg-primary-100 text-primary-800 dark:bg-primary-500/15 dark:text-primary-200' : 'bg-slate-200 text-slate-700 dark:bg-white/10 dark:text-slate-300'}`}>
            {pendingSentCount}
          </span>
        </button>
      </div>

      <div className="mb-5 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
          {isIncoming ? 'Requests you received' : 'Requests you sent'}
        </p>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filter chat requests by status">
          {STATUS_FILTERS.map((filter) => (
            <button
              key={filter}
              type="button"
              aria-pressed={activeFilter === filter}
              onClick={() => setActiveFilter(filter)}
              className={`relative overflow-hidden rounded-full border px-4 py-2 text-xs font-bold transition-colors ${
                activeFilter === filter
                  ? 'border-primary-700 text-white shadow-sm shadow-primary-700/20'
                  : 'border-slate-200 text-slate-600 hover:border-primary-300 dark:border-white/10 dark:text-slate-300 dark:hover:border-primary-500/50'
              }`}
            >
              {activeFilter === filter && (
                <motion.span
                  layoutId="chat-request-filter-indicator"
                  aria-hidden="true"
                  transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.16, ease: 'easeOut' }}
                  className="absolute inset-0 rounded-full bg-gradient-to-r from-primary-500 to-primary-700"
                />
              )}
              <span className="relative z-10">{filter}</span>
            </button>
          ))}
        </div>
      </div>

      <div
        id="chat-requests-panel"
        aria-live="polite"
      >
      <AnimatePresence mode="wait" initial={false}>
      {activeRequests.length === 0 ? (
        <motion.div
          key={`empty-${activeDirection}-${activeFilter}`}
          initial={shouldReduceMotion ? false : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={shouldReduceMotion ? undefined : { opacity: 0, y: -4 }}
          transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.16 }}
          className="glass-card flex flex-col items-center rounded-2xl px-6 py-12 text-center sm:py-16"
        >
          <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary-500/10 text-primary-600 dark:text-primary-300">
            {isIncoming ? <Inbox size={26} /> : <Send size={26} />}
          </div>
          <h3 className="font-bold text-slate-900 dark:text-white">
            {requests[activeDirection].length === 0
              ? isIncoming ? 'No requests received yet' : 'You have not sent any requests yet'
              : `No ${activeFilter.toLowerCase()} ${isIncoming ? 'received' : 'sent'} requests`}
          </h3>
          <p className="mt-1 max-w-sm text-sm text-slate-500 dark:text-slate-400">
            {requests[activeDirection].length === 0
              ? isIncoming
                ? 'When another student sends you a chat request, it will appear here.'
                : 'Requests you send to other students will appear here with their reply status.'
              : `There are no ${activeFilter.toLowerCase()} requests in this list.`}
          </p>
        </motion.div>
      ) : (
        <motion.div
          key={`requests-${activeDirection}-${activeFilter}`}
          initial={shouldReduceMotion ? false : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={shouldReduceMotion ? undefined : { opacity: 0, y: -4 }}
          transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.16 }}
          className="grid gap-4 xl:grid-cols-2"
        >
          {renderRequests(activeRequests, isIncoming ? 'received' : 'sent')}
        </motion.div>
      )}
      </AnimatePresence>
      </div>
    </section>
  );
}

import { useEffect, useState } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { ShieldCheck, X } from 'lucide-react';
import api from '../../services/api';

export default function ChatRequestModal({ isOpen, onClose, peer, onSuccess }) {
  const shouldReduceMotion = useReducedMotion();
  const [subject, setSubject] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');

  const targetId = peer?.anonymous_id || peer?.anonymousId;

  useEffect(() => {
    setSubject('');
    setError('');
    setIsSubmitting(false);
  }, [isOpen, targetId]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!subject.trim() || !targetId) return;

    setIsSubmitting(true);
    setError('');

    try {
      await api.post('/chat/request', {
        receiver_anonymous_id: targetId,
        subject_context: subject.trim()
      });
      onSuccess();
      onClose();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to send chat request');
    } finally {
      setIsSubmitting(false);
    }
  };

  const dicebearUrl = targetId
    ? `https://api.dicebear.com/7.x/notionists/svg?seed=${encodeURIComponent(targetId)}&backgroundColor=transparent`
    : null;

  return (
    <AnimatePresence initial={false}>
      {isOpen && (
        <motion.div
          key="chat-request-modal"
          initial={shouldReduceMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={shouldReduceMotion ? undefined : { opacity: 0 }}
          transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.16 }}
          className="modal-overlay flex items-center justify-center p-4"
        >
        <motion.div
          initial={shouldReduceMotion ? false : { scale: 0.98, opacity: 0, y: 8 }}
          animate={{ scale: 1, opacity: 1, y: 0 }}
          exit={shouldReduceMotion ? undefined : { scale: 0.99, opacity: 0, y: 4 }}
          transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.18, ease: 'easeOut' }}
          className="glass-card-brand relative max-h-[calc(100vh-2rem)] w-full max-w-md overflow-y-auto rounded-2xl border border-surface-200 p-5 shadow-2xl sm:p-6 dark:border-surface-700"
        >
        <button
          type="button"
          onClick={onClose}
          disabled={isSubmitting}
          aria-label="Close chat request"
          className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-xl border border-surface-200 bg-white/80 text-surface-600 transition-colors hover:border-eucalyptus-400 hover:text-surface-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-eucalyptus-500 disabled:opacity-50 dark:border-surface-700 dark:bg-surface-800 dark:text-surface-300 dark:hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
        <div className="mb-5 flex items-center gap-3 pr-10">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-eucalyptus-400/30 bg-eucalyptus-100 dark:border-eucalyptus-400/20 dark:bg-eucalyptus-500/10">
            {dicebearUrl ? (
              <img src={dicebearUrl} alt={targetId} className="w-full h-full object-cover" />
            ) : (
              <span className="font-mono text-xs font-bold text-eucalyptus-700 dark:text-eucalyptus-200">ID</span>
            )}
          </div>
          <div className="min-w-0">
            <h2 className="font-display text-lg font-bold text-surface-900 dark:text-white">
              Request Chat Session
            </h2>
            <p className="text-xs font-medium text-surface-500 dark:text-surface-400">
              Start anonymous peer discussion
            </p>
          </div>
        </div>

        <div className="mb-5 rounded-xl border border-eucalyptus-400/25 bg-eucalyptus-50/70 p-3 text-xs leading-relaxed text-surface-700 dark:border-eucalyptus-400/15 dark:bg-eucalyptus-500/10 dark:text-surface-300">
          <div className="flex items-start gap-2">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-eucalyptus-700 dark:text-eucalyptus-300" />
            <span>
              Connecting with <span className="font-mono font-bold text-eucalyptus-800 dark:text-eucalyptus-200">{targetId || '...'}</span>. Both identities remain completely anonymous.
            </span>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-surface-700 dark:text-surface-300">
              Subject Context
            </label>
            <input
              type="text"
              required
              placeholder="e.g. Help with CS101 assignment or midterm review"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="input-field w-full text-sm"
              maxLength={100}
            />
            {Array.isArray(peer?.subjects) && peer.subjects.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-2" aria-label="Suggested subjects">
                {peer.subjects.slice(0, 4).map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => setSubject(item)}
                    className="rounded-lg border border-mist-300/60 bg-mist-100/70 px-2.5 py-1.5 text-xs font-medium text-mist-800 transition-colors hover:border-mist-500/50 hover:bg-mist-200/70 dark:border-mist-700/50 dark:bg-mist-500/10 dark:text-mist-200"
                  >
                    {item}
                  </button>
                ))}
              </div>
            )}
            <p className="mt-1 text-right font-mono text-[11px] text-surface-500 dark:text-surface-400">
              {subject.length}/100
            </p>
          </div>

          {error && (
            <p role="alert" className="rounded-xl border border-soot-300/60 bg-soot-100/70 p-3 text-xs font-medium text-soot-700 dark:border-soot-700/50 dark:bg-soot-500/10 dark:text-soot-300">
              {error}
            </p>
          )}

          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="btn-secondary flex-1 py-2.5 text-xs font-bold"
              disabled={isSubmitting}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn-primary flex-1 py-2.5 text-xs font-bold"
              disabled={isSubmitting || !subject.trim()}
            >
              {isSubmitting ? 'Sending...' : 'Send Request'}
            </button>
          </div>
        </form>
        </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

import React, { useState } from 'react';
import PropTypes from 'prop-types';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { X, Send, ShieldCheck } from 'lucide-react';

const PostRequestModal = ({ isOpen, onClose, onSubmit }) => {
  const shouldReduceMotion = useReducedMotion();
  const [formData, setFormData] = useState({
    title: '',
    subject: '',
    urgency: 'medium',
    description: ''
  });
  const [isSubmitting, setIsSubmitting] = useState(false);

  const subjects = [
    'Computer Science', 'Mathematics', 'Physics', 'Biology', 
    'Chemistry', 'Economics', 'Psychology', 'Literature', 'History'
  ];

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      await onSubmit(formData);
      onClose();
      setFormData({ title: '', subject: '', urgency: 'medium', description: '' });
    } catch (err) {
      console.error(err);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AnimatePresence initial={false}>
    {isOpen && (
    <motion.div
      initial={shouldReduceMotion ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={shouldReduceMotion ? undefined : { opacity: 0 }}
      transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.16 }}
      className="modal-overlay flex items-center justify-center p-4"
    >
      <motion.div
        initial={shouldReduceMotion ? false : { opacity: 0, scale: 0.985, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={shouldReduceMotion ? undefined : { opacity: 0, scale: 0.99, y: 4 }}
        transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.18, ease: 'easeOut' }}
        className="max-h-[calc(100vh-2rem)] w-full max-w-lg overflow-y-auto rounded-3xl border border-eucalyptus-400/30 bg-[#FAF8F2]/98 shadow-2xl dark:border-eucalyptus-400/20 dark:bg-surface-900/98"
      >
        <div
          className="flex items-center justify-between border-b border-eucalyptus-400/20 bg-eucalyptus-100/70 p-5 text-surface-900 dark:border-eucalyptus-400/15 dark:bg-eucalyptus-500/10 dark:text-white"
        >
          <div>
            <h2 className="font-display text-lg font-bold tracking-tight">Post Academic Request</h2>
            <p className="text-xs font-medium text-surface-600 dark:text-surface-400">Connect anonymously with peer helpers</p>
          </div>
          <button onClick={onClose} aria-label="Close post request" className="flex h-9 w-9 items-center justify-center rounded-xl border border-eucalyptus-400/30 bg-white/70 text-surface-600 transition-colors hover:border-eucalyptus-500 hover:text-surface-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-eucalyptus-500 dark:border-eucalyptus-400/20 dark:bg-surface-800 dark:text-surface-300 dark:hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wider mb-1.5">
              Request Title
            </label>
            <input
              required
              type="text"
              placeholder="e.g. Help understanding dynamic programming memoization"
              className="input-field w-full text-sm"
              value={formData.title}
              onChange={(e) => setFormData({ ...formData, title: e.target.value })}
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wider mb-1.5">
                Subject
              </label>
              <select
                required
                className="input-field w-full text-sm"
                value={formData.subject}
                onChange={(e) => setFormData({ ...formData, subject: e.target.value })}
              >
                <option value="">Select Subject</option>
                {subjects.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wider mb-1.5">
                Urgency
              </label>
              <select
                className="input-field w-full text-sm"
                value={formData.urgency}
                onChange={(e) => setFormData({ ...formData, urgency: e.target.value })}
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="critical">Critical</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wider mb-1.5">
              Description & Details
            </label>
            <textarea
              required
              rows={4}
              placeholder="Provide context on your question or problem. The more detail, the faster an expert peer can assist."
              className="input-field w-full text-sm resize-none"
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
            />
          </div>

          <div className="flex items-start space-x-3 rounded-xl border border-eucalyptus-400/30 bg-eucalyptus-50/70 p-3.5 dark:border-eucalyptus-400/20 dark:bg-eucalyptus-500/10">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-eucalyptus-700 dark:text-eucalyptus-300" />
            <div className="text-xs text-[var(--text-primary)] leading-relaxed">
              <span className="font-bold text-moss-700 dark:text-eucalyptus-300">AI Safety Check:</span> All posts are scanned for safety. Academic integrity is strictly upheld.
            </div>
          </div>

          <div className="pt-2 flex space-x-3">
            <button
              type="button"
              onClick={onClose}
              className="btn-secondary flex-1 py-2.5 text-xs font-bold"
            >
              Cancel
            </button>
            <button
              disabled={isSubmitting}
              type="submit"
              className="btn-primary flex-1 py-2.5 text-xs font-bold flex items-center justify-center space-x-2 disabled:opacity-50"
            >
              {isSubmitting ? (
                <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              ) : (
                <>
                  <Send className="w-3.5 h-3.5" />
                  <span>Post Request</span>
                </>
              )}
            </button>
          </div>
        </form>
      </motion.div>
    </motion.div>
    )}
    </AnimatePresence>
  );
};

PostRequestModal.propTypes = {
  isOpen: PropTypes.bool,
  onClose: PropTypes.func.isRequired,
  onSubmit: PropTypes.func.isRequired,
};

export default PostRequestModal;

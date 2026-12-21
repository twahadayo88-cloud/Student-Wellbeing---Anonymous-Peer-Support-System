import PropTypes from 'prop-types';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { AlertTriangle, X } from 'lucide-react';

export default function ActionDialog({
  isOpen,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  danger = false,
  busy = false,
  reasonLabel,
  reasonPlaceholder,
  reasonValue = '',
  onReasonChange,
  reasonError = '',
  onConfirm,
  onCancel,
}) {
  const shouldReduceMotion = useReducedMotion();

  return (
    <AnimatePresence initial={false}>
      {isOpen && (
        <motion.div
          initial={shouldReduceMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={shouldReduceMotion ? undefined : { opacity: 0 }}
          className="modal-overlay z-[90] flex items-center justify-center p-4"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !busy) onCancel();
          }}
        >
          <motion.div
            initial={shouldReduceMotion ? false : { opacity: 0, scale: 0.98, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={shouldReduceMotion ? undefined : { opacity: 0, scale: 0.99, y: 4 }}
            role="dialog"
            aria-modal="true"
            aria-labelledby="action-dialog-title"
            className="glass-card max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto rounded-2xl border border-eucalyptus-400/30 p-5 shadow-2xl dark:border-eucalyptus-400/20 sm:p-6"
          >
            <div className="flex items-start justify-between gap-4">
              <div className="flex min-w-0 items-start gap-3">
                <div className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${danger ? 'border-soot-300/60 bg-soot-100 text-soot-700 dark:border-soot-700/50 dark:bg-soot-500/10 dark:text-soot-200' : 'border-eucalyptus-400/30 bg-eucalyptus-100 text-eucalyptus-700 dark:border-eucalyptus-400/20 dark:bg-eucalyptus-500/10 dark:text-eucalyptus-200'}`}>
                  <AlertTriangle className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h2 id="action-dialog-title" className="font-display text-lg font-bold text-surface-900 dark:text-white">
                    {title}
                  </h2>
                  {description && (
                    <p className="mt-1 text-sm leading-relaxed text-surface-600 dark:text-surface-300">
                      {description}
                    </p>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={onCancel}
                disabled={busy}
                aria-label="Close dialog"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-surface-200 text-surface-600 transition-colors hover:border-eucalyptus-400 hover:text-surface-900 disabled:opacity-50 dark:border-surface-700 dark:text-surface-300 dark:hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {reasonLabel && (
              <label className="mt-5 block text-sm font-semibold text-surface-700 dark:text-surface-200">
                {reasonLabel}
                <textarea
                  rows={4}
                  maxLength={1000}
                  value={reasonValue}
                  onChange={(event) => onReasonChange?.(event.target.value)}
                  placeholder={reasonPlaceholder}
                  className="input-field mt-2 w-full resize-y"
                />
              </label>
            )}
            {reasonError && (
              <p role="alert" className="mt-3 rounded-xl border border-soot-300/50 bg-soot-100/70 px-3 py-2 text-xs font-semibold text-soot-800 dark:border-soot-700/50 dark:bg-soot-500/10 dark:text-soot-200">
                {reasonError}
              </p>
            )}

            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button type="button" onClick={onCancel} disabled={busy} className="btn-secondary min-h-11 px-4 py-2.5 text-sm">
                {cancelLabel}
              </button>
              <button
                type="button"
                onClick={onConfirm}
                disabled={busy}
                className={`${danger ? 'btn-danger' : 'btn-primary'} min-h-11 px-4 py-2.5 text-sm disabled:cursor-not-allowed disabled:opacity-50`}
              >
                {busy ? 'Please wait...' : confirmLabel}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

ActionDialog.propTypes = {
  isOpen: PropTypes.bool,
  title: PropTypes.string.isRequired,
  description: PropTypes.string,
  confirmLabel: PropTypes.string,
  cancelLabel: PropTypes.string,
  danger: PropTypes.bool,
  busy: PropTypes.bool,
  reasonLabel: PropTypes.string,
  reasonPlaceholder: PropTypes.string,
  reasonValue: PropTypes.string,
  onReasonChange: PropTypes.func,
  reasonError: PropTypes.string,
  onConfirm: PropTypes.func.isRequired,
  onCancel: PropTypes.func.isRequired,
};

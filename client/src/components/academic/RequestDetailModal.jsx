import React from 'react';
import PropTypes from 'prop-types';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { X, Clock, Book, AlertCircle, MessageSquare, Shield, GraduationCap } from 'lucide-react';
import BadgeDisplay from '../trust/BadgeDisplay';

const RequestDetailModal = ({ isOpen, onClose, request, onOfferHelp, isHelper, role }) => {
  const shouldReduceMotion = useReducedMotion();
  if (!request) return null;

  const dicebearUrl = request?.anonymous_id
    ? `https://api.dicebear.com/7.x/notionists/svg?seed=${encodeURIComponent(request.anonymous_id)}&backgroundColor=transparent`
    : null;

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
            initial={shouldReduceMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={shouldReduceMotion ? undefined : { opacity: 0 }}
            transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.16 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/60 backdrop-blur-md"
          />
          
          <motion.div
            initial={shouldReduceMotion ? false : { opacity: 0, scale: 0.985, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={shouldReduceMotion ? undefined : { opacity: 0, scale: 0.99, y: 4 }}
            transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.18, ease: 'easeOut' }}
            className="relative z-10 max-h-[calc(100vh-2rem)] w-full max-w-lg overflow-y-auto rounded-3xl border border-eucalyptus-400/30 bg-[#FAF8F2]/98 shadow-2xl dark:border-eucalyptus-400/20 dark:bg-surface-900/98"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header Banner with Brand Gradient */}
            <div className="relative overflow-hidden border-b border-eucalyptus-400/20 bg-eucalyptus-100/70 p-5 text-surface-900 dark:border-eucalyptus-400/15 dark:bg-eucalyptus-500/10 dark:text-white sm:p-6">
              <div className="absolute top-4 right-4">
                <button 
                  onClick={onClose}
                  className="flex h-9 w-9 items-center justify-center rounded-xl border border-eucalyptus-400/30 bg-white/70 text-surface-600 transition-colors hover:border-eucalyptus-500 hover:text-surface-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-eucalyptus-500 dark:border-eucalyptus-400/20 dark:bg-surface-800 dark:text-surface-300 dark:hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="flex items-center space-x-3.5 pr-8">
                <div className="p-3 bg-white/20 rounded-2xl backdrop-blur-md shrink-0 shadow-sm">
                  <Book className="w-6 h-6 text-white" />
                </div>
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-eucalyptus-700 dark:text-eucalyptus-300">
                    {request.subject}
                  </div>
                  <h2 className="text-xl sm:text-2xl font-extrabold line-clamp-1 tracking-tight">
                    {request.title}
                  </h2>
                </div>
              </div>
            </div>

            <div className="p-6 sm:p-8">
              <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-surface-200 pb-6 dark:border-surface-700">
                <div className="flex items-center space-x-3.5">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-eucalyptus-400/30 bg-eucalyptus-100 shadow-sm dark:border-eucalyptus-400/20 dark:bg-eucalyptus-500/10">
                    {dicebearUrl ? (
                      <img src={dicebearUrl} alt={request.anonymous_id} className="w-full h-full object-cover" />
                    ) : (
                      <GraduationCap className="h-6 w-6 text-eucalyptus-700 dark:text-eucalyptus-300" />
                    )}
                  </div>
                  <div>
                    <div className="text-xs text-slate-400 font-semibold uppercase tracking-wider">Requested by</div>
                    <div className="flex items-center space-x-2">
                      <span className="font-mono text-sm font-bold text-slate-900 dark:text-white">@{request.anonymous_id}</span>
                      {request.badge_tier && <BadgeDisplay tier={request.badge_tier} size="sm" showLabel={false} />}
                    </div>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-xs text-slate-400 font-semibold uppercase tracking-wider mb-1">Status</div>
                  <div className="flex items-center justify-end text-xs font-bold uppercase tracking-wider text-eucalyptus-700 dark:text-eucalyptus-300">
                    <span className="mr-1.5 h-2 w-2 animate-pulse rounded-full bg-eucalyptus-500" />
                    {request.status.replace('_', ' ')}
                  </div>
                </div>
              </div>

              <div className="space-y-5">
                <div>
                  <h3 className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-2 flex items-center">
                    <AlertCircle className="mr-1.5 h-3.5 w-3.5 text-mist-700 dark:text-mist-300" />
                    Description & Context
                  </h3>
                  <div className="rounded-2xl border border-surface-200/80 bg-eucalyptus-50/50 p-4 dark:border-surface-700 dark:bg-surface-800/40">
                    <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                      {request.description}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs text-slate-400 bg-slate-100/60 dark:bg-white/[0.02] p-3 rounded-xl border border-slate-200/40 dark:border-white/5">
                  <div className="flex items-center font-medium">
                    <Clock className="w-3.5 h-3.5 mr-1.5 text-slate-400" />
                    Posted {new Date(request.created_at).toLocaleDateString()}
                  </div>
                  <div className="flex items-center font-bold text-eucalyptus-600">
                    <Shield className="w-3.5 h-3.5 mr-1" />
                    Verified Peer Request
                  </div>
                </div>
              </div>

              <div className="mt-7">
                {isHelper && (
                  <button
                    onClick={() => {
                      onOfferHelp(request.id);
                      onClose();
                    }}
                    disabled={request.status !== 'open'}
                    className={`w-full flex items-center justify-center space-x-2.5 py-3.5 rounded-xl font-bold text-sm transition-all ${
                      request.status === 'open'
                        ? 'btn-primary'
                        : 'bg-slate-200/50 dark:bg-white/5 text-slate-400 cursor-not-allowed'
                    }`}
                  >
                    <MessageSquare className="w-4 h-4" />
                    <span>{request.status === 'open' ? 'Offer Peer Assistance' : 'Already Matched'}</span>
                  </button>
                )}
                {!isHelper && (
                  <div className="text-center p-3.5 bg-mist-500/10 rounded-xl border border-mist-500/20">
                    <p className="text-xs text-mist-700 dark:text-mist-300 font-semibold">
                      {role === 'faculty'
                        ? 'Faculty members review academic requests and trends. Student-to-student helper operations are not available to Faculty.'
                        : 'Only registered student helpers can offer help. Register as a helper on your dashboard!'}
                    </p>
                  </div>
                )}
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

RequestDetailModal.propTypes = {
  isOpen: PropTypes.bool,
  onClose: PropTypes.func.isRequired,
  onOfferHelp: PropTypes.func.isRequired,
  isHelper: PropTypes.bool,
  role: PropTypes.string,
  request: PropTypes.shape({
    id: PropTypes.oneOfType([PropTypes.number, PropTypes.string]),
    title: PropTypes.string,
    subject: PropTypes.string,
    description: PropTypes.string,
    status: PropTypes.string,
    created_at: PropTypes.string,
    anonymous_id: PropTypes.string,
    badge_tier: PropTypes.string,
  }),
};

export default RequestDetailModal;

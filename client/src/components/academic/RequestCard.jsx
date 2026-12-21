import React from 'react';
import PropTypes from 'prop-types';
import { motion, useReducedMotion } from 'framer-motion';
import { Clock, Book, CheckCircle, MessageSquare } from 'lucide-react';
import BadgeDisplay from '../trust/BadgeDisplay';

const RequestCard = ({ request, onOfferHelp, onViewDetail, isHelper }) => {
  const shouldReduceMotion = useReducedMotion();
  const urgencyBadges = {
    low: 'border-eucalyptus-300 bg-eucalyptus-100 text-eucalyptus-800 dark:border-eucalyptus-700 dark:bg-eucalyptus-500/15 dark:text-eucalyptus-200',
    medium: 'border-mist-300 bg-mist-100 text-mist-800 dark:border-mist-700 dark:bg-mist-500/15 dark:text-mist-200',
    high: 'border-mist-400 bg-mist-200 text-mist-900 dark:border-mist-700 dark:bg-mist-500/20 dark:text-mist-100',
    critical: 'border-soot-300 bg-soot-100 text-soot-800 dark:border-soot-700 dark:bg-soot-500/15 dark:text-soot-200'
  };

  const statusColors = {
    open: 'text-eucalyptus-600',
    matched: 'text-mist-600',
    in_progress: 'text-mist-500',
    resolved: 'text-eucalyptus-500',
    closed: 'text-slate-500'
  };

  const dicebearUrl = request?.anonymous_id
    ? `https://api.dicebear.com/7.x/notionists/svg?seed=${encodeURIComponent(request.anonymous_id)}&backgroundColor=transparent`
    : null;

  return (
    <motion.div
      initial={shouldReduceMotion ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      whileHover={shouldReduceMotion ? undefined : { y: -2 }}
      transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.2, ease: 'easeOut' }}
      onClick={() => onViewDetail(request)}
      className="glass-card group flex min-w-0 cursor-pointer flex-col justify-between rounded-2xl border border-eucalyptus-400/25 p-5 shadow-sm transition-all hover:-translate-y-0.5 hover:border-eucalyptus-500/50 hover:shadow-md dark:border-eucalyptus-400/15 sm:p-6"
    >
      <div>
        <div className="flex justify-between items-start mb-3.5">
          <div className="flex items-center space-x-2">
            <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider ${urgencyBadges[request.urgency] || urgencyBadges.low}`}>
              {request.urgency}
            </span>
            <span className="text-xs text-slate-400 flex items-center font-medium">
              <Clock className="w-3 h-3 mr-1 text-slate-400" />
              {new Date(request.created_at).toLocaleDateString()}
            </span>
          </div>
          <div className={`flex items-center text-xs font-bold uppercase tracking-wider ${statusColors[request.status]}`}>
            <span className="w-1.5 h-1.5 rounded-full bg-current mr-1.5"></span>
            {request.status.replace('_', ' ')}
          </div>
        </div>

        <h3 className="mb-1.5 line-clamp-2 font-display text-base font-bold text-surface-900 transition-colors group-hover:text-eucalyptus-700 dark:text-white dark:group-hover:text-eucalyptus-300 sm:text-lg">
          {request.title}
        </h3>
        
        <div className="mb-3 flex items-center text-xs font-semibold text-eucalyptus-700 dark:text-eucalyptus-300">
          <Book className="w-3.5 h-3.5 mr-1.5 shrink-0" />
          <span>{request.subject}</span>
        </div>

        <p className="mb-5 line-clamp-3 text-xs leading-relaxed text-surface-600 dark:text-surface-300 sm:text-sm">
          {request.description}
        </p>
      </div>

      <div className="flex flex-col items-stretch gap-3 border-t border-surface-200 pt-4 dark:border-surface-700">
        <div className="flex min-w-0 items-center space-x-2 text-xs">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-eucalyptus-400/30 bg-eucalyptus-100 dark:border-eucalyptus-400/20 dark:bg-eucalyptus-500/10">
            {dicebearUrl ? (
              <img src={dicebearUrl} alt={request.anonymous_id} className="w-full h-full object-cover" />
            ) : (
              <span className="font-mono text-xs text-eucalyptus-700 dark:text-eucalyptus-200">PB</span>
            )}
          </div>
          <span className="min-w-0 truncate font-mono text-slate-700 dark:text-slate-300 font-semibold text-xs">
            @{request.anonymous_id}
          </span>
          {request.badge_tier && (
            <BadgeDisplay tier={request.badge_tier} size="sm" showLabel={false} />
          )}
        </div>

        {isHelper && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              onOfferHelp(request.id);
            }}
            disabled={request.status !== 'open'}
            className={`flex w-full items-center justify-center space-x-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-all ${
              request.status === 'open' 
                ? 'btn-primary' 
                : 'bg-slate-200/50 text-slate-400 cursor-not-allowed dark:bg-white/5'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>{request.status === 'open' ? 'Offer Help' : 'Matched'}</span>
          </button>
        )}

        {request.status === 'resolved' && (
          <div className="flex items-center text-eucalyptus-600 text-xs font-bold">
            <CheckCircle className="w-3.5 h-3.5 mr-1" />
            Resolved
          </div>
        )}
      </div>
    </motion.div>
  );
};

RequestCard.propTypes = {
  request: PropTypes.shape({
    id: PropTypes.oneOfType([PropTypes.number, PropTypes.string]).isRequired,
    title: PropTypes.string,
    subject: PropTypes.string,
    description: PropTypes.string,
    urgency: PropTypes.string,
    status: PropTypes.string,
    created_at: PropTypes.string,
    anonymous_id: PropTypes.string,
    badge_tier: PropTypes.string,
  }).isRequired,
  onOfferHelp: PropTypes.func.isRequired,
  onViewDetail: PropTypes.func.isRequired,
  isHelper: PropTypes.bool,
};

export default RequestCard;

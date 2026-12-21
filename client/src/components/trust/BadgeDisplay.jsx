import React from 'react';
import { Star, Trophy, Crown, Medal } from 'lucide-react';
import { motion, useReducedMotion } from 'framer-motion';

const BADGE_CONFIG = {
  platinum: {
    icon: Crown,
    color: 'text-mist-400 dark:text-mist-300',
    bg: 'bg-mist-500/10 dark:bg-mist-500/15',
    border: 'border-mist-500/30 dark:border-mist-500/40',
    shadow: 'shadow-mist-500/20',
    label: 'Platinum Helper',
    description: 'Top 1% Elite contributor'
  },
  gold: {
    icon: Trophy,
    color: 'text-mist-600 dark:text-mist-300',
    bg: 'bg-mist-500/10 dark:bg-mist-500/15',
    border: 'border-mist-500/30 dark:border-mist-500/40',
    shadow: 'shadow-mist-500/20',
    label: 'Gold Helper',
    description: 'Reliable & highly trusted'
  },
  silver: {
    icon: Star,
    color: 'text-slate-500 dark:text-slate-300',
    bg: 'bg-slate-400/10 dark:bg-slate-400/15',
    border: 'border-slate-400/30 dark:border-slate-400/40',
    shadow: 'shadow-slate-500/10',
    label: 'Silver Helper',
    description: 'Frequent & helpful peer'
  },
  bronze: {
    icon: Medal,
    color: 'text-eucalyptus-700 dark:text-eucalyptus-300',
    bg: 'bg-eucalyptus-500/10 dark:bg-eucalyptus-500/15',
    border: 'border-eucalyptus-500/30 dark:border-eucalyptus-500/40',
    shadow: 'shadow-eucalyptus-500/10',
    label: 'Bronze Member',
    description: 'New community helper'
  }
};

const BadgeDisplay = ({ tier = 'bronze', showLabel = true, size = 'md' }) => {
  const shouldReduceMotion = useReducedMotion();
  const normalizedTier = (tier || 'bronze').toLowerCase();
  const config = BADGE_CONFIG[normalizedTier] || BADGE_CONFIG.bronze;
  const Icon = config.icon;

  const sizeClasses = {
    sm: 'px-2 py-0.5 text-xs font-mono',
    md: 'px-2.5 py-1 text-xs font-medium',
    lg: 'px-3.5 py-1.5 text-sm font-medium'
  };

  const iconSizes = {
    sm: 12,
    md: 15,
    lg: 20
  };

  return (
    <motion.div 
      initial={shouldReduceMotion ? false : { scale: 0.96, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.18, ease: 'easeOut' }}
      whileHover={shouldReduceMotion ? undefined : { y: -1 }}
      className={`inline-flex items-center gap-1.5 rounded-full border backdrop-blur-md shadow-sm ${config.bg} ${config.border} ${config.shadow} ${sizeClasses[size]} transition-all cursor-help group relative`}
    >
      <Icon size={iconSizes[size]} className={`${config.color} shrink-0`} />
      {showLabel && (
        <span className={`${config.color} capitalize tracking-wide font-semibold`}>
          {normalizedTier}
        </span>
      )}

      {/* Tooltip */}
      <div className="pointer-events-none absolute bottom-full left-1/2 z-50 mb-2 hidden w-48 -translate-x-1/2 rounded-xl border border-surface-200 bg-[#FAF8F2]/98 p-2.5 text-xs text-surface-700 shadow-2xl backdrop-blur-md group-hover:block dark:border-surface-700 dark:bg-surface-900/98 dark:text-surface-200">
        <p className="mb-0.5 flex items-center gap-1 font-bold text-surface-900 dark:text-white">
          <span className="h-1.5 w-1.5 rounded-full bg-eucalyptus-600 dark:bg-eucalyptus-300"></span>
          {config.label}
        </p>
        <p className="text-xs leading-relaxed text-surface-600 dark:text-surface-400">{config.description}</p>
        <div className="absolute left-1/2 top-full h-0 w-0 -translate-x-1/2 border-l-4 border-r-4 border-t-4 border-transparent border-t-[#FAF8F2] dark:border-t-[#2D3536]"></div>
      </div>
    </motion.div>
  );
};

export default BadgeDisplay;

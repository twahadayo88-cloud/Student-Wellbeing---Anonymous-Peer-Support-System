import React, { useState, useEffect, useCallback } from 'react';
import PropTypes from 'prop-types';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  BarChart, Bar, ReferenceLine, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer
} from 'recharts';
import { Meh, AlertCircle, CheckCircle2, Bell } from 'lucide-react';
import api from '../services/api';
import { toast } from 'react-hot-toast';
import useAuth from '../hooks/useAuth';
import AppShell from '../components/layout/AppShell';
import PageHeader from '../components/layout/PageHeader';
import ActionDialog from '../components/modals/ActionDialog';

const MOOD_OPTIONS = [
  { score: 1, emoji: '😞', label: 'Very Low',    color: '#2D3536', bg: 'bg-soot-50 dark:bg-soot-900/20',     ring: 'ring-soot-400'    },
  { score: 2, emoji: '😔', label: 'Low',          color: '#47574E', bg: 'bg-soot-100 dark:bg-soot-900/20', ring: 'ring-soot-300' },
  { score: 3, emoji: '😐', label: 'Neutral',      color: '#697C70', bg: 'bg-eucalyptus-50 dark:bg-eucalyptus-900/20', ring: 'ring-eucalyptus-400' },
  { score: 4, emoji: '🙂', label: 'Good',         color: '#98AA9D', bg: 'bg-mist-50 dark:bg-mist-900/20',  ring: 'ring-mist-400'  },
  { score: 5, emoji: '😄', label: 'Excellent',    color: '#B3C9D6', bg: 'bg-mist-100 dark:bg-mist-900/20', ring: 'ring-mist-300' },
];

const formatMoodDate = (value, options = { month: 'short', day: 'numeric' }) => {
  const dateParts = String(value).match(/^(\d{4})-(\d{2})-(\d{2})/);
  const date = dateParts
    ? new Date(Number(dateParts[1]), Number(dateParts[2]) - 1, Number(dateParts[3]), 12)
    : new Date(value);

  return Number.isNaN(date.getTime())
    ? String(value)
    : new Intl.DateTimeFormat(undefined, options).format(date);
};

const CustomTooltip = ({ active, payload, label }) => {
  if (active && payload && payload.length) {
    const score = Number(payload[0].value).toFixed(1);
    const option = MOOD_OPTIONS[Math.round(score) - 1] || MOOD_OPTIONS[2];
    return (
      <div className="rounded-2xl border border-surface-200 bg-[#FAF8F2]/98 px-4 py-3 shadow-xl shadow-surface-900/10 dark:border-surface-700 dark:bg-surface-900/98">
        <p className="mb-1 text-xs font-medium text-surface-600 dark:text-surface-400">{formatMoodDate(payload[0].payload.fullDate || label, { weekday: 'long', month: 'long', day: 'numeric' })}</p>
        <p className="flex items-center gap-2 text-lg font-bold text-surface-900 dark:text-white">
          <span aria-hidden="true">{option.emoji}</span>
          {option.label}
        </p>
        <p className="mt-0.5 text-xs text-surface-600 dark:text-surface-400">Average score: {score} / 5</p>
      </div>
    );
  }
  return null;
};

CustomTooltip.propTypes = {
  active: PropTypes.bool,
  payload: PropTypes.arrayOf(PropTypes.shape({
    value: PropTypes.number,
    payload: PropTypes.shape({
      fullDate: PropTypes.string,
    }),
  })),
  label: PropTypes.string,
};

const MoodTracker = () => {
  const { user } = useAuth();
  const shouldReduceMotion = useReducedMotion();
  const [selected, setSelected] = useState(null);
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [checkedInToday, setCheckedInToday] = useState(false);
  const [trendData, setTrendData] = useState([]);
  const [reminder, setReminder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [moodConsent, setMoodConsent] = useState(null);
  const [updatingConsent, setUpdatingConsent] = useState(false);
  const [withdrawDialogOpen, setWithdrawDialogOpen] = useState(false);

  const isStudent = user?.role === 'student';
  const [consecutiveLowEntries, setConsecutiveLowEntries] = useState(0);
  const chartData = trendData.map((entry) => ({
    ...entry,
    dateLabel: formatMoodDate(entry.date),
    fullDate: entry.date,
    avg_score: Number(entry.avg_score),
  }));
  const averageMood = chartData.length
    ? chartData.reduce((total, entry) => total + entry.avg_score, 0) / chartData.length
    : null;
  const averageMoodOption = averageMood === null
    ? null
    : MOOD_OPTIONS[Math.max(0, Math.min(4, Math.round(averageMood) - 1))];

  const fetchData = useCallback(async (overrideConsent = null) => {
    if (!isStudent) return;
    setLoading(true);
    try {
      const profileRes = await api.get('/profile/me');
      const hasConsent = overrideConsent !== null
        ? overrideConsent
        : Boolean(profileRes.data.data?.consent_mood_tracking);
      setMoodConsent(hasConsent);
      if (!hasConsent) {
        setTrendData([]);
        setReminder(null);
        setCheckedInToday(false);
        setConsecutiveLowEntries(0);
        return;
      }

      const [trendRes, reminderRes, fullHistoryRes] = await Promise.all([
        api.get('/mood/trend'),
        api.get('/mood/reminder'),
        api.get('/mood/history?days=30'),
      ]);
      setTrendData(trendRes.data.data || []);
      setReminder(reminderRes.data.data);
      setCheckedInToday(Boolean(reminderRes.data.data?.checkedInToday));

      // Pattern detection: count consecutive low entries at end of personal history.
      // This is a self-visible insight only — no alert, no notification to anyone.
      const fullHistory = fullHistoryRes.data.data || [];
      if (fullHistory.length > 0) {
        const lastEntry = fullHistory[fullHistory.length - 1];
        setConsecutiveLowEntries(lastEntry.consecutive_low_count || 0);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Unable to load your mood tracker.');
    } finally {
      setLoading(false);
    }
  }, [isStudent]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleSubmit = async () => {
    if (!selected) {
      toast.error('Please pick a mood before submitting.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.post('/mood', {
        mood_score: selected,
        note: note.trim() || undefined,
      });
      if (res.data.data?.alreadyCheckedIn) {
        toast('You already checked in today! See you tomorrow 👋', { icon: '📅' });
        setCheckedInToday(true);
      } else {
        toast.success('Mood logged! Keep it up 🎉');
        setCheckedInToday(true);
        fetchData();
      }
      setNote('');
      setSelected(null);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not save check-in.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConsent = async (enabled) => {
    if (!enabled) {
      setWithdrawDialogOpen(true);
      return;
    }
    await applyConsent(enabled);
  };

  const applyConsent = async (enabled) => {
    setUpdatingConsent(true);
    try {
      await api.patch('/profile/consent', { consent_mood_tracking: enabled });
      setMoodConsent(enabled);
      if (enabled) {
        toast.success('Mood tracking enabled. Your check-ins are stored pseudonymously.');
        await fetchData(true);
      } else {
        setWithdrawDialogOpen(false);
        setTrendData([]);
        setReminder(null);
        setCheckedInToday(false);
        setConsecutiveLowEntries(0);
        setNote('');
        setSelected(null);
        toast.success('Consent withdrawn and your mood check-ins were deleted.');
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not update mood-tracking consent.');
    } finally {
      setUpdatingConsent(false);
    }
  };

  if (!isStudent) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas">
        <div className="glass-card mx-auto max-w-sm rounded-2xl p-10 text-center">
          <AlertCircle className="mx-auto mb-4 h-12 w-12 text-surface-400" />
          <p className="text-surface-600 dark:text-surface-300">Mood Tracker is available for students only.</p>
        </div>
      </div>
    );
  }

  return (
    <>
    <ActionDialog
      isOpen={withdrawDialogOpen}
      title="Withdraw mood-tracking consent?"
      description="This will permanently delete your mood check-ins. This action cannot be undone."
      confirmLabel="Withdraw and delete"
      cancelLabel="Keep consent"
      danger
      busy={updatingConsent}
      onCancel={() => setWithdrawDialogOpen(false)}
      onConfirm={() => applyConsent(false)}
    />
    <AppShell variant="sidebar" maxWidth="max-w-2xl" contentClassName="space-y-7">
        <div className="relative z-10 space-y-7">

          {/* PAGE HEADER (standardized) */}
          <PageHeader
            tone="light"
            title={<span className="flex items-center gap-3"><span className="text-2xl">🌱</span> Mood &amp; Wellbeing</span>}
            subtitle="Your private wellbeing check-ins"
          />

          <AnimatePresence mode="wait" initial={false}>
          {moodConsent === false && (
            <motion.section
              key="mood-consent"
              initial={shouldReduceMotion ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={shouldReduceMotion ? undefined : { opacity: 0, y: -8 }}
              transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.22 }}
              className="glass-card space-y-4 rounded-3xl border border-eucalyptus-400/30 p-6 shadow-xl dark:border-eucalyptus-400/20 sm:p-7"
            >
              <h2 className="font-display text-lg font-bold text-surface-900 dark:text-white">Mood tracking is optional</h2>
              <p className="text-sm leading-relaxed text-surface-600 dark:text-surface-300">
                If you opt in, your check-ins are stored under a keyed pseudonymous identifier, not your account ID.
                This lets you view your own history and receive mood-based resource recommendations. The service can
                associate your entries with your account to provide those personal features. Faculty cannot see
                individual entries; department aggregates with fewer than five participants are hidden.
              </p>
              <button
                type="button"
                onClick={() => handleConsent(true)}
                disabled={updatingConsent}
                className="btn-primary px-5 py-3 rounded-xl font-semibold disabled:opacity-50"
              >
                {updatingConsent ? 'Saving…' : 'I consent and want to enable mood tracking'}
              </button>
            </motion.section>
          )}

          {loading && moodConsent === null && (
            <motion.div
              key="mood-loading"
              initial={shouldReduceMotion ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.18 }}
              className="glass-card rounded-3xl p-8 text-center text-slate-500"
            >
              Loading mood settings…
            </motion.div>
          )}

          {moodConsent && (
            <motion.div
              key="mood-dashboard"
              initial={shouldReduceMotion ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={shouldReduceMotion ? undefined : { opacity: 0, y: -8 }}
              transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.24 }}
              className="space-y-7"
            >
          {/* Reminder nudge */}
          {reminder?.needsReminder && !checkedInToday && (
            <div role="status" aria-live="polite" className="flex items-center gap-3 rounded-2xl border border-mist-400/30 bg-mist-100/70 px-5 py-4 dark:border-mist-700/40 dark:bg-mist-500/10">
              <Bell className="h-5 w-5 shrink-0 text-mist-700 dark:text-mist-300" />
              <p className="text-xs font-medium text-mist-800 dark:text-mist-300 sm:text-sm">
                {reminder.missedDays
                  ? `You haven't checked in for ${reminder.missedDays} day${reminder.missedDays > 1 ? 's' : ''}. How are you feeling today?`
                  : "Welcome to your first private daily check-in! 🎉"}
              </p>
            </div>
          )}

          {/* Personal pattern insight */}
          {consecutiveLowEntries >= 3 && (
            <div className="flex items-start gap-3 rounded-2xl border border-mist-400/30 bg-mist-100/70 px-5 py-4 dark:border-mist-700/40 dark:bg-mist-500/10">
              <span className="shrink-0 text-xl" aria-hidden="true">💙</span>
              <div>
                <p className="text-xs font-bold text-mist-800 dark:text-mist-300 sm:text-sm">
                  You&apos;ve logged {consecutiveLowEntries} consecutive low-mood check-ins.
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  It&apos;s okay to have hard days. Check out our anonymous peer support channels — you&apos;re not alone.
                </p>
              </div>
            </div>
          )}

          {/* Check-in card */}
          <motion.section
            initial={shouldReduceMotion ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.3 }}
            className="glass-card relative overflow-hidden rounded-3xl border border-eucalyptus-400/30 p-5 shadow-xl shadow-surface-900/5 dark:border-eucalyptus-400/20 sm:p-8"
          >
            <div className="pointer-events-none absolute -right-16 -top-20 h-48 w-48 rounded-full bg-eucalyptus-100/70 blur-3xl dark:bg-eucalyptus-500/10" />
            <div className="relative space-y-7">
            {checkedInToday ? (
              <div className="flex flex-col items-center gap-3 py-8 text-center">
                <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-eucalyptus-400/30 bg-eucalyptus-100 text-eucalyptus-700 shadow-md shadow-eucalyptus-500/20 dark:border-eucalyptus-400/20 dark:bg-eucalyptus-500/10 dark:text-eucalyptus-200">
                  <CheckCircle2 className="w-9 h-9" />
                </div>
                <p className="text-lg font-extrabold text-slate-900 dark:text-white">Checked in today!</p>
                <p className="text-sm text-slate-500 dark:text-slate-400 font-medium">Thank you for caring for your mental wellbeing. See you tomorrow 👋</p>
              </div>
            ) : (
              <>
                <div>
                  <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-2 rounded-full border border-eucalyptus-400/30 bg-eucalyptus-100 px-3 py-1 text-xs font-bold uppercase tracking-wider text-eucalyptus-800 dark:border-eucalyptus-400/20 dark:bg-eucalyptus-500/10 dark:text-eucalyptus-200">
                      <span className="h-2 w-2 rounded-full bg-eucalyptus-600 dark:bg-eucalyptus-300" />
                      Daily check-in
                    </span>
                    <span className="text-xs font-medium text-slate-400 dark:text-slate-500">Private · Just for you</span>
                  </div>
                  <h2 className="mb-2 text-xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-2xl">
                    How are you feeling right now?
                  </h2>
                  <p className="mb-5 text-sm text-slate-500 dark:text-slate-400">Choose the mood that best reflects how you feel today.</p>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                    {MOOD_OPTIONS.map(opt => (
                      <button
                        type="button"
                        key={opt.score}
                        onClick={() => setSelected(opt.score)}
                        aria-pressed={selected === opt.score}
                        className={`flex min-h-24 flex-col items-center justify-center gap-2 rounded-2xl border p-3 ${shouldReduceMotion ? 'transition-none' : 'transition-all duration-200'} focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-eucalyptus-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-surface-900 last:col-span-2 sm:last:col-span-1
                          ${selected === opt.score
                            ? `${shouldReduceMotion ? '' : 'scale-[1.03]'} border-eucalyptus-500 bg-eucalyptus-100 shadow-md shadow-eucalyptus-500/10 ring-2 ring-eucalyptus-400/20 dark:border-eucalyptus-400 dark:bg-eucalyptus-500/15`
                            : `border-surface-200 bg-white/80 ${shouldReduceMotion ? '' : 'hover:-translate-y-0.5'} hover:border-eucalyptus-400 hover:bg-eucalyptus-50/70 dark:border-surface-700 dark:bg-surface-800/50 dark:hover:border-eucalyptus-400/60 dark:hover:bg-eucalyptus-500/10`
                          }`}
                      >
                        <span className="text-3xl leading-none" aria-hidden="true">{opt.emoji}</span>
                        <span className={`text-sm font-semibold ${selected === opt.score ? 'text-eucalyptus-800 dark:text-eucalyptus-200' : 'text-surface-600 dark:text-surface-300'}`}>{opt.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label htmlFor="mood-note" className="mb-2 block text-sm font-semibold text-slate-700 dark:text-slate-300">
                    Add a note <span className="font-normal text-slate-400">(optional)</span>
                  </label>
                  <textarea
                    id="mood-note"
                    rows={3}
                    maxLength={500}
                    className="input-field w-full resize-none text-sm sm:text-base"
                    placeholder="Anything on your mind? Write a private reflection..."
                    value={note}
                    onChange={e => setNote(e.target.value)}
                  />
                  <p className="mt-1 text-right font-mono text-xs text-slate-400">{note.length}/500</p>
                </div>

                <button
                  onClick={handleSubmit}
                  disabled={submitting || !selected}
                  className="btn-primary w-full rounded-2xl py-4 text-base font-bold disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {submitting ? 'Saving entry…' : 'Submit Check-in'}
                </button>
              </>
            )}
            </div>
          </motion.section>

          {/* 7-day Trend Chart */}
          <motion.div
            initial={shouldReduceMotion ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.3, delay: 0.08 }}
            className="glass-card rounded-3xl border border-eucalyptus-400/30 p-5 shadow-lg shadow-surface-900/5 dark:border-eucalyptus-400/20 sm:p-7"
          >
            <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
                  Your 7-day mood trend
                </h2>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  Each point shows your average mood for that day.
                </p>
              </div>
              <span className="rounded-full border border-eucalyptus-400/30 bg-eucalyptus-100 px-3 py-1 text-xs font-semibold text-eucalyptus-800 dark:border-eucalyptus-400/20 dark:bg-eucalyptus-500/10 dark:text-eucalyptus-200">
                {trendData.length} {trendData.length === 1 ? 'check-in day' : 'check-in days'}
              </span>
            </div>
            {averageMood !== null && averageMoodOption && (
              <div className="mb-4 flex items-center gap-3 rounded-2xl border border-eucalyptus-400/25 bg-eucalyptus-50/70 px-4 py-3 dark:border-eucalyptus-400/15 dark:bg-eucalyptus-500/10">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-eucalyptus-400/20 bg-white text-2xl shadow-sm dark:border-eucalyptus-400/15 dark:bg-surface-800" aria-hidden="true">
                  {averageMoodOption.emoji}
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">7-day average mood</p>
                  <p className="font-bold text-slate-900 dark:text-white">
                    {averageMoodOption.label}
                    <span className="ml-2 text-sm font-medium text-slate-500 dark:text-slate-400">
                      {averageMood.toFixed(1)} / 5
                    </span>
                  </p>
                </div>
              </div>
            )}
            {loading ? (
              <div className="flex h-60 items-center justify-center">
                <div className="h-8 w-8 animate-spin rounded-full border-2 border-eucalyptus-600 border-t-transparent dark:border-eucalyptus-300" />
              </div>
            ) : trendData.length === 0 ? (
              <div className="flex h-60 flex-col items-center justify-center gap-2 rounded-2xl border border-surface-200/70 bg-eucalyptus-50/40 dark:border-surface-700 dark:bg-surface-800/40">
                <Meh className="h-10 w-10 text-eucalyptus-500 dark:text-eucalyptus-300" />
                <p className="text-sm font-semibold text-surface-700 dark:text-surface-300">No check-ins this week yet</p>
                <p className="text-xs text-surface-500 dark:text-surface-400">Your mood trend will appear here after a check-in.</p>
              </div>
            ) : (
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 12, right: 16, left: 0, bottom: 4 }}>
                    <defs>
                      <linearGradient id="mood-bar-fill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#697C70" />
                        <stop offset="100%" stopColor="#98AA9D" stopOpacity={0.85} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="4 5" vertical={false} stroke="rgba(152,170,157,0.25)" />
                    <ReferenceLine y={3} stroke="rgba(179,201,214,0.55)" strokeDasharray="3 3" />
                    <XAxis
                      dataKey="dateLabel"
                      axisLine={false}
                      tickLine={false}
                      tick={{ fontSize: 12, fill: '#697C70' }}
                      tickMargin={10}
                    />
                    <YAxis
                      domain={[0, 5]}
                      ticks={[1, 2, 3, 4, 5]}
                      axisLine={false}
                      tickLine={false}
                      tick={{ fontSize: 12, fill: '#697C70', fontWeight: 600 }}
                      width={32}
                    />
                    <Tooltip content={<CustomTooltip />} cursor={{ fill: 'rgba(152,170,157,0.12)' }} />
                    <Bar
                      dataKey="avg_score"
                      fill="url(#mood-bar-fill)"
                      radius={[8, 8, 0, 0]}
                      barSize={36}
                      isAnimationActive={!shouldReduceMotion}
                      animationDuration={shouldReduceMotion ? 0 : 800}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}

            <div className="mt-4 grid grid-cols-5 gap-1 border-t border-surface-200 pt-4 dark:border-surface-700 sm:gap-2">
              {MOOD_OPTIONS.map(opt => (
                <div key={opt.score} className="flex min-w-0 flex-col items-center gap-1 text-center">
                  <span className="text-lg leading-none" aria-hidden="true">{opt.emoji}</span>
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">{opt.label}</span>
                </div>
              ))}
            </div>
          </motion.div>

          {/* Privacy note */}
          <div className="space-y-3 pb-4 text-center">
            <p className="rounded-2xl border border-surface-200/70 bg-eucalyptus-50/40 px-4 py-3 text-xs text-surface-600 dark:border-surface-700 dark:bg-surface-800/40 dark:text-surface-400">
              Mood entries use a keyed pseudonymous identifier so your personal history and recommendations work.
              Faculty cannot access individual logs. Admin aggregates hide department/day groups with fewer than five participants.
            </p>
            <button
              type="button"
              onClick={() => setWithdrawDialogOpen(true)}
              disabled={updatingConsent}
              className="text-xs font-semibold text-soot-600 hover:text-soot-600 disabled:opacity-50"
            >
              Withdraw consent and delete my mood data
            </button>
          </div>
            </motion.div>
          )}
          </AnimatePresence>
        </div>
    </AppShell>
    </>
  );
};

export default MoodTracker;

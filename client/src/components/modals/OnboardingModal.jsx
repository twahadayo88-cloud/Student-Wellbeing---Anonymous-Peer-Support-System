import { useState, useEffect } from 'react';
import PropTypes from 'prop-types';
import { X, ShieldCheck, AlertTriangle, HeartHandshake, Check, ArrowRight, Sparkles } from 'lucide-react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import api from '../../services/api';

/**
 * 3-Step Smart Onboarding Flow
 * Strictly enforced on first login to ensure maximum anonymity compliance.
 */
export default function OnboardingModal({ isOpen, onClose, anonymousId }) {
  const shouldReduceMotion = useReducedMotion();
  const [agreed, setAgreed] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [step, setStep] = useState(1);
  const [department, setDepartment] = useState('');
  const [semester, setSemester] = useState('');
  const [subjects, setSubjects] = useState([]);
  const [subjectInput, setSubjectInput] = useState('');
  const [consentMood, setConsentMood] = useState(false);
  const [consentAnalytics, setConsentAnalytics] = useState(false);
  const [error, setError] = useState('');

  // Reset state if reopened
  useEffect(() => {
    if (isOpen) {
      setStep(1);
      setAgreed(false);
      setError('');
    }
  }, [isOpen]);

  const handleComplete = async () => {
    const trimmedDepartment = department.trim();
    const parsedSemester = Number(semester);
    if (!trimmedDepartment) {
      setError('Enter your department to continue.');
      setStep(2);
      return;
    }
    if (!Number.isInteger(parsedSemester) || parsedSemester < 1 || parsedSemester > 12) {
      setError('Enter a valid semester between 1 and 12.');
      setStep(2);
      return;
    }

    try {
      setIsSubmitting(true);
      setError('');

      const formData = {
        department: trimmedDepartment,
        semester: parsedSemester,
        subjects,
        consent_data_collection: consentAnalytics,
        consent_mood_tracking: consentMood,
        consent_ai_analysis: consentAnalytics
      };

      await api.post('/profile/complete-onboarding', formData);
      onClose(); // Hide modal, update parent context
    } catch (err) {
      console.error('Failed to complete onboarding:', err);
      setError(err.response?.data?.message || 'Could not save your profile. Please try again.');
      setStep(3);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleAddSubject = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const val = subjectInput.trim();
      if (val && !subjects.includes(val) && subjects.length < 5) {
        setSubjects([...subjects, val]);
        setSubjectInput('');
      }
    }
  };

  const dicebearUrl = anonymousId
    ? `https://api.dicebear.com/7.x/notionists/svg?seed=${encodeURIComponent(anonymousId)}&backgroundColor=transparent`
    : null;

  const renderStep = () => {
    switch (step) {
      case 1:
        return (
          <motion.div
            key="step1"
            initial={shouldReduceMotion ? false : { opacity: 0, x: 16 }}
            animate={{ opacity: 1, x: 0 }}
            exit={shouldReduceMotion ? undefined : { opacity: 0, x: -12 }}
            transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.18 }}
            className="flex flex-col items-center space-y-4 text-center"
          >
            <div className="relative">
              <div className="flex h-20 w-20 items-center justify-center rounded-2xl border border-eucalyptus-400/35 bg-eucalyptus-100/70 p-2 shadow-lg shadow-eucalyptus-500/15 dark:bg-eucalyptus-500/10">
                {dicebearUrl ? (
                  <img src={dicebearUrl} alt={anonymousId} className="w-full h-full object-cover rounded-xl" />
                ) : (
                  <span className="font-mono text-moss-600 dark:text-eucalyptus-400 font-bold text-lg">PB</span>
                )}
              </div>
              <span className="absolute -bottom-2 left-1/2 inline-flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-full border border-eucalyptus-400/30 bg-eucalyptus-700 px-2.5 py-0.5 text-[10px] font-semibold text-white shadow-sm dark:bg-eucalyptus-600">
                <Sparkles className="w-2.5 h-2.5" />
                Anonymous ID
              </span>
            </div>

            <div className="pt-1">
              <h2 className="font-display text-xl font-bold tracking-tight text-surface-900 dark:text-white sm:text-2xl">
                Anonymity & Safety
              </h2>
              <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-surface-600 dark:text-surface-300 sm:text-sm">
                PeerBridge uses strict identity decoupling. Other peers will only see your handle:{' '}
                <span className="inline-block font-mono font-bold text-moss-700 dark:text-eucalyptus-300 bg-eucalyptus-500/15 dark:bg-eucalyptus-500/20 px-2 py-0.5 rounded-md border border-eucalyptus-500/30 mt-1 sm:mt-0">
                  {anonymousId}
                </span>
              </p>
            </div>

            <div className="w-full space-y-2.5 rounded-2xl border border-surface-200 bg-eucalyptus-50/50 p-4 text-left text-xs text-surface-700 dark:border-surface-700 dark:bg-surface-800/50 dark:text-surface-200">
              <div className="flex items-start gap-3">
                <div className="w-6 h-6 rounded-lg bg-eucalyptus-500/20 text-moss-700 dark:text-eucalyptus-300 flex items-center justify-center shrink-0 mt-0.5">
                  <ShieldCheck className="w-3.5 h-3.5" />
                </div>
                <span className="leading-relaxed">No real names, emails, or personal identifiers in chats.</span>
              </div>
              <div className="flex items-start gap-3">
                <div className="w-6 h-6 rounded-lg bg-soot-500/15 text-soot-600 dark:text-mist-300 flex items-center justify-center shrink-0 mt-0.5">
                  <AlertTriangle className="w-3.5 h-3.5" />
                </div>
                <span className="leading-relaxed">Report harmful content immediately through the platform review flow.</span>
              </div>
              <div className="flex items-start gap-3">
                <div className="w-6 h-6 rounded-lg bg-mist-500/20 text-moss-700 dark:text-mist-300 flex items-center justify-center shrink-0 mt-0.5">
                  <HeartHandshake className="w-3.5 h-3.5" />
                </div>
                <span className="leading-relaxed">Be supportive, constructive, and empathetic to fellow students.</span>
              </div>
            </div>

            <label
              className={`flex w-full cursor-pointer items-center gap-3 rounded-xl border p-3 transition-all ${
                agreed
                  ? 'border-eucalyptus-400/60 bg-eucalyptus-100/80 dark:border-eucalyptus-400/30 dark:bg-eucalyptus-500/10'
                  : 'border-surface-200 bg-white/60 hover:border-eucalyptus-400/60 dark:border-surface-700 dark:bg-surface-800/40'
              }`}
            >
              <input
                type="checkbox"
                checked={agreed}
                onChange={e => setAgreed(e.target.checked)}
                className="sr-only"
              />
              <div
                className={`w-5 h-5 rounded-md flex items-center justify-center border transition-colors shrink-0 ${
                  agreed
                    ? 'bg-moss-600 dark:bg-eucalyptus-600 border-moss-600 dark:border-eucalyptus-600 text-white'
                    : 'bg-white dark:bg-soot-800 border-moss-500/40 dark:border-white/20'
                }`}
              >
                {agreed && <Check className="w-3.5 h-3.5 stroke-[3]" />}
              </div>
              <span className="text-xs font-semibold text-[var(--text-primary)] text-left">
                I agree to the anonymity and safety charter.
              </span>
            </label>

            <button
              disabled={!agreed}
              onClick={() => { setError(''); setStep(2); }}
              className="btn-primary w-full py-3 text-xs sm:text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-45 disabled:cursor-not-allowed shadow-md shadow-moss-900/10"
            >
              <span>Next: Academic Setup</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </motion.div>
        );
      case 2:
        return (
          <motion.div
            key="step2"
            initial={shouldReduceMotion ? false : { opacity: 0, x: 16 }}
            animate={{ opacity: 1, x: 0 }}
            exit={shouldReduceMotion ? undefined : { opacity: 0, x: -12 }}
            transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.18 }}
            className="flex flex-col space-y-4"
          >
            <div className="text-center">
              <h2 className="font-display text-xl font-bold tracking-tight text-surface-900 dark:text-white sm:text-2xl">
                Academic Profile
              </h2>
              <p className="mt-1 text-xs text-surface-600 dark:text-surface-400">
                Used strictly to match relevant study peers
              </p>
            </div>
            {error && <p role="alert" className="rounded-lg border-soot-500/20 bg-soot-500/10 p-2.5 text-xs font-medium text-soot-600">{error}</p>}
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5">
                Department
              </label>
              <input
                type="text"
                value={department}
                onChange={e => { setDepartment(e.target.value); setError(''); }}
                className="input-field w-full text-sm"
                placeholder="e.g. Computer Science & Engineering"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5">
                Current Semester
              </label>
              <input
                type="number"
                min="1"
                max="12"
                value={semester}
                onChange={e => { setSemester(e.target.value); setError(''); }}
                className="input-field w-full text-sm font-mono"
                placeholder="1-8"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5">
                Subjects / Topics (Max 5)
              </label>
              <input
                type="text"
                value={subjectInput}
                onChange={e => setSubjectInput(e.target.value)}
                onKeyDown={handleAddSubject}
                className="input-field w-full text-sm"
                placeholder="Type topic and press Enter"
              />
              <div className="flex flex-wrap gap-1.5 mt-2.5">
                {subjects.map(s => (
                  <span
                    key={s}
                    className="flex items-center gap-1.5 rounded-lg border border-mist-300/60 bg-mist-100/70 px-2.5 py-1 text-xs font-medium text-mist-800 dark:border-mist-700/50 dark:bg-mist-500/10 dark:text-mist-200"
                  >
                    {s}
                    <button type="button" onClick={() => setSubjects(subjects.filter(x => x !== s))}
                             className="text-pink-500 hover:text-soot-600 transition-colors"
                           >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </span>
                ))}
              </div>
            </div>
            {error && <p role="alert" className="rounded-lg border-soot-500/20 bg-soot-500/10 p-2.5 text-xs font-medium text-soot-600">{error}</p>}
            <div className="flex gap-3 pt-3">
              <button onClick={() => { setError(''); setStep(1); }} className="btn-secondary flex-1 py-2.5 text-xs font-bold">
                Back
              </button>
              <button
                disabled={!department.trim() || !semester || Number(semester) < 1 || Number(semester) > 12 || !Number.isInteger(Number(semester))}
                onClick={() => { setError(''); setStep(3); }}
                className="btn-primary flex-1 py-2.5 text-xs font-bold disabled:opacity-50"
              >
                Next: Privacy
              </button>
            </div>
          </motion.div>
        );
      case 3:
        return (
          <motion.div
            key="step3"
            initial={shouldReduceMotion ? false : { opacity: 0, x: 16 }}
            animate={{ opacity: 1, x: 0 }}
            exit={shouldReduceMotion ? undefined : { opacity: 0, x: -12 }}
            transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.18 }}
            className="flex flex-col space-y-5"
          >
            <div className="text-center">
              <h2 className="font-display text-xl font-bold tracking-tight text-surface-900 dark:text-white sm:text-2xl">
                Privacy Consent
              </h2>
              <p className="mt-1 text-xs text-surface-600 dark:text-surface-400">
                Granular control over your anonymous insights
              </p>
            </div>
            <div className="space-y-3">
              <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-surface-200 p-3.5 transition-colors hover:border-eucalyptus-400/60 hover:bg-eucalyptus-50/50 dark:border-surface-700 dark:hover:bg-surface-800/50">
                <input
                  type="checkbox"
                  checked={consentMood}
                  onChange={e => setConsentMood(e.target.checked)}
                  className="mt-1 w-4 h-4 rounded text-pink-500 focus:ring-pink-500/30 accent-pink-500"
                />
                <div>
                  <h4 className="text-xs font-bold text-slate-900 dark:text-white">Mood Data Contribution</h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                    Allow aggregated mood scores to be used for campus-wide wellbeing trends.
                  </p>
                </div>
              </label>
              <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-surface-200 p-3.5 transition-colors hover:border-eucalyptus-400/60 hover:bg-eucalyptus-50/50 dark:border-surface-700 dark:hover:bg-surface-800/50">
                <input
                  type="checkbox"
                  checked={consentAnalytics}
                  onChange={e => setConsentAnalytics(e.target.checked)}
                  className="mt-1 w-4 h-4 rounded text-pink-500 focus:ring-pink-500/30 accent-pink-500"
                />
                <div>
                  <h4 className="text-xs font-bold text-slate-900 dark:text-white">System Analytics</h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                    Allow anonymous system usage telemetry for platform optimization.
                  </p>
                </div>
              </label>
            </div>
            <p className="text-xs text-slate-400 dark:text-slate-500 text-center italic">
              You can modify these preferences anytime from your profile.
            </p>
            {error && <p role="alert" className="rounded-lg border-soot-500/20 bg-soot-500/10 p-2.5 text-xs font-medium text-soot-600">{error}</p>}
            <div className="flex gap-3 pt-2">
              <button onClick={() => { setError(''); setStep(2); }} className="btn-secondary flex-1 py-2.5 text-xs font-bold" disabled={isSubmitting}>
                Back
              </button>
              <button
                onClick={handleComplete}
                disabled={isSubmitting}
                className="btn-primary flex-1 py-2.5 text-xs font-bold"
              >
                {isSubmitting ? 'Finalizing...' : 'Complete Entry'}
              </button>
            </div>
          </motion.div>
        );
      default:
        return null;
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
        initial={shouldReduceMotion ? false : { scale: 0.98, opacity: 0, y: 8 }}
        animate={{ scale: 1, opacity: 1, y: 0 }}
        exit={shouldReduceMotion ? undefined : { scale: 0.99, opacity: 0, y: 4 }}
        transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.18, ease: 'easeOut' }}
        className="relative max-h-[calc(100vh-2rem)] w-full max-w-md overflow-y-auto rounded-3xl border border-surface-200 bg-[#FAF8F2]/98 p-5 shadow-2xl sm:p-7 dark:border-surface-700 dark:bg-surface-900/98"
      >
        {/* Top Accent Strip */}
        <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-eucalyptus-700 via-eucalyptus-500 to-mist-500" />

        {/* Progress Header */}
        <div className="mb-6">
          <div className="mb-2 flex items-center justify-between text-[11px] font-semibold text-surface-600 dark:text-surface-400">
            <span>Step {step} of 3</span>
            <span className="text-eucalyptus-700 dark:text-eucalyptus-300">
              {step === 1 ? 'Anonymity & Safety' : step === 2 ? 'Academic Profile' : 'Privacy Consent'}
            </span>
          </div>
          <div className="flex gap-2">
            {[1, 2, 3].map(i => (
              <div
                key={i}
                className={`h-1.5 flex-1 rounded-full transition-all duration-300 ${
                  i <= step
                    ? 'bg-gradient-to-r from-eucalyptus-700 to-eucalyptus-500 shadow-sm shadow-eucalyptus-500/20'
                    : 'bg-surface-200 dark:bg-surface-700'
                }`}
              />
            ))}
          </div>
        </div>

        <AnimatePresence mode="wait" initial={false}>
          {renderStep()}
        </AnimatePresence>
      </motion.div>
    </motion.div>
    )}
    </AnimatePresence>
  );
}

OnboardingModal.propTypes = {
  isOpen: PropTypes.bool,
  onClose: PropTypes.func.isRequired,
  anonymousId: PropTypes.string,
};

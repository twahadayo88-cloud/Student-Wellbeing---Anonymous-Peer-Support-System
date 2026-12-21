import React, { useState, useEffect, useCallback, useRef } from 'react';
import PropTypes from 'prop-types';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { AlertTriangle, ShieldAlert, ChevronDown } from 'lucide-react';
import api from '../services/api';
import { toast } from 'react-hot-toast';
import useAuth from '../hooks/useAuth';
import AppShell from '../components/layout/AppShell';
import PageHeader from '../components/layout/PageHeader';

const CATEGORIES = [
  { value: 'harassment',       label: 'Harassment' },
  { value: 'abusive_language', label: 'Abusive Language' },
  { value: 'academic_dispute', label: 'Academic Dispute' },
  { value: 'privacy_violation',label: 'Privacy Violation' },
  { value: 'spam_or_scam',     label: 'Spam / Scam' },
  { value: 'other',            label: 'Other' },
];

const STATUS_BADGE = {
  open:         { label: 'Open',          cls: 'bg-mist-500/10 text-mist-700 dark:text-mist-300 border border-mist-500/20' },
  under_review: { label: 'Under Review',  cls: 'bg-eucalyptus-500/10 text-eucalyptus-600 dark:text-eucalyptus-300 border border-eucalyptus-500/20' },
  escalated:    { label: 'Escalated',     cls: 'bg-soot-500/10 text-soot-600 dark:text-soot-300 border border-soot-500/20' },
  resolved:     { label: 'Resolved',      cls: 'bg-eucalyptus-500/10 text-eucalyptus-600 dark:text-eucalyptus-300 border border-eucalyptus-500/20' },
  rejected:     { label: 'Rejected',      cls: 'bg-surface-500/10 text-surface-400 border border-surface-500/20' },
  dismissed:    { label: 'Dismissed',     cls: 'bg-surface-500/10 text-surface-400 border border-surface-500/20' },
};

const StatusBadge = ({ status }) => {
  const s = STATUS_BADGE[status] || STATUS_BADGE.open;
  return (
    <span className={`inline-block text-xs font-mono font-semibold px-2.5 py-0.5 rounded-full ${s.cls}`}>
      {s.label}
    </span>
  );
};
StatusBadge.propTypes = { status: PropTypes.string.isRequired };

// ─── Student: Submit Form ─────────────────────────────────────────────────────
const SubmitForm = ({ onSubmitted }) => {
  const [anonymousId, setAnonymousId] = useState('');
  const [evidenceRef, setEvidenceRef] = useState('');
  const [category, setCategory]       = useState('');
  const [reason, setReason]           = useState('');
  const [submitting, setSubmitting]   = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if ((!anonymousId.trim() && !evidenceRef.trim()) || !category || reason.trim().length < 10) {
      toast.error('Select a category, describe the issue, and provide a peer ID or evidence reference.');
      return;
    }
    setSubmitting(true);
    try {
      await api.post('/complaints', {
        anonymous_id: anonymousId.trim(),
        evidence_ref: evidenceRef.trim() || undefined,
        category,
        reason: reason.trim(),
      });
      toast.success('Complaint submitted successfully.');
      setAnonymousId(''); setEvidenceRef(''); setCategory(''); setReason('');
      onSubmitted();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Submission failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div>
        <label className="block text-xs font-semibold uppercase tracking-wider text-surface-700 dark:text-surface-300 mb-1.5">
          Peer Anonymous ID <span className="text-slate-400 dark:text-surface-400 font-normal lowercase">(optional when reporting content)</span>
        </label>
        <input
          type="text"
          className="input-field font-mono"
          placeholder="e.g. PEER-9A3F2"
          value={anonymousId}
          onChange={e => setAnonymousId(e.target.value)}
        />
        <p className="text-xs text-surface-500 mt-1">Find this in the peer&apos;s profile or chat header.</p>
      </div>

      <div>
        <label className="block text-xs font-semibold uppercase tracking-wider text-surface-700 dark:text-surface-300 mb-1.5">
          Evidence Reference <span className="text-slate-400 dark:text-surface-400 font-normal lowercase">(optional; required if no peer ID)</span>
        </label>
        <input
          type="text"
          maxLength={255}
          className="input-field"
          placeholder="Message or post reference URL/ID"
          value={evidenceRef}
          onChange={e => setEvidenceRef(e.target.value)}
        />
      </div>

      <div>
        <label className="block text-xs font-semibold uppercase tracking-wider text-surface-700 dark:text-surface-300 mb-1.5">
          Category <span className="text-eucalyptus-600 dark:text-eucalyptus-300">*</span>
        </label>
        <div className="relative">
          <select
            className="input-field appearance-none"
            value={category}
            onChange={e => setCategory(e.target.value)}
          >
            <option value="">Select a category…</option>
            {CATEGORIES.map(c => (
              <option key={c.value} value={c.value}>{c.label}</option>
            ))}
          </select>
          <ChevronDown className="absolute right-3.5 top-3 w-4 h-4 text-slate-400 dark:text-surface-400 pointer-events-none" />
        </div>
      </div>

      <div>
        <label className="block text-xs font-semibold uppercase tracking-wider text-surface-700 dark:text-surface-300 mb-1.5">
          Incident Details <span className="text-eucalyptus-600 dark:text-eucalyptus-300">*</span>
          <span className="text-slate-400 dark:text-surface-500 font-normal lowercase ml-1">(min 10 characters)</span>
        </label>
        <textarea
          rows={4}
          maxLength={1000}
          className="input-field resize-none leading-relaxed"
          placeholder="Describe the incident clearly and factually…"
          value={reason}
          onChange={e => setReason(e.target.value)}
        />
        <p className="text-xs font-mono text-slate-500 dark:text-surface-500 text-right mt-1">{reason.length}/1000</p>
      </div>

      <button
        type="submit"
        disabled={submitting}
        className="btn-primary w-full py-3 rounded-2xl text-xs uppercase tracking-wider font-bold transition active:scale-95 disabled:opacity-50"
      >
        {submitting ? 'Submitting…' : 'Submit Confidential Report'}
      </button>
    </form>
  );
};
SubmitForm.propTypes = { onSubmitted: PropTypes.func.isRequired };

// ─── Student: My Complaints ───────────────────────────────────────────────────
const MyComplaints = ({ refresh }) => {
  const shouldReduceMotion = useReducedMotion();
  const [complaints, setComplaints] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retrying, setRetrying] = useState(false);
  const requestRef = useRef(false);

  const loadComplaints = useCallback(async () => {
    if (requestRef.current) return;
    requestRef.current = true;
    setLoading(true);
    setRetrying(true);
    setError('');
    try {
      const response = await api.get('/complaints/my');
      setComplaints(response.data.data || []);
    } catch (err) {
      setError(err.response?.data?.message || 'Could not load your complaint history.');
    } finally {
      setLoading(false);
      setRetrying(false);
      requestRef.current = false;
    }
  }, []);

  useEffect(() => {
    loadComplaints();
  }, [refresh, loadComplaints]);

  if (loading) return <div className="py-10 text-center text-slate-500 dark:text-surface-400 text-sm">Loading reports…</div>;
  if (error) return (
    <div className="rounded-2xl border border-soot-300/40 bg-soot-100/70 p-6 text-center dark:border-soot-700/40 dark:bg-soot-500/10">
      <p className="text-sm font-semibold text-soot-800 dark:text-soot-200">{error}</p>
      <button type="button" onClick={loadComplaints} disabled={retrying} className="btn-secondary mt-4 min-h-10 px-4 py-2 text-xs">
        {retrying ? 'Retrying...' : 'Retry'}
      </button>
    </div>
  );
  if (!complaints.length) return (
    <div className="py-10 text-center text-slate-500 dark:text-surface-400 text-sm">No complaints filed yet.</div>
  );

  return (
    <ul className="space-y-3">
      {complaints.map(c => (
        <motion.li
          key={c.id}
          initial={shouldReduceMotion ? false : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.16 }}
          className="rounded-2xl p-4 bg-white dark:bg-[#111118] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white space-y-2"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono font-bold text-slate-500 dark:text-surface-400">#{c.id}</span>
              <span className="text-sm font-bold text-surface-900 dark:text-white capitalize">
                {c.category?.replace(/_/g, ' ')}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-block text-xs font-mono px-2 py-0.5 rounded-full bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-surface-300 border border-slate-200 dark:border-white/10">
                {Number(c.level) === 2 ? 'Level 2 · Higher Authority' : 'Level 1 · Faculty'}
              </span>
              {c.priority === 'high' && (
                <span className="inline-block text-xs font-semibold px-2 py-0.5 rounded-full bg-soot-600/10 text-soot-600 border border-soot-500/20">
                  High Priority
                </span>
              )}
              <StatusBadge status={c.status} />
            </div>
          </div>
          <p className="text-xs text-slate-600 dark:text-surface-300 leading-relaxed">{c.reason}</p>
          {c.evidence_ref && (
            <p className="text-xs font-mono text-slate-500 dark:text-surface-400">
              Evidence: {c.evidence_ref}
            </p>
          )}
          {c.faculty_note && (
            <div className="rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 px-3 py-2 text-xs text-slate-700 dark:text-surface-300">
              <span className="font-semibold">Review note:</span> {c.faculty_note}
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-slate-400 dark:text-surface-400 pt-1">
            <span>Filed {new Date(c.created_at).toLocaleDateString()}</span>
            {c.resolved_at && <span>Closed {new Date(c.resolved_at).toLocaleDateString()}</span>}
          </div>
        </motion.li>
      ))}
    </ul>
  );
};
MyComplaints.propTypes = { refresh: PropTypes.number.isRequired };

// ─── Main Page ────────────────────────────────────────────────────────────────
const Complaints = () => {
  const shouldReduceMotion = useReducedMotion();
  const { user } = useAuth();
  const [tab, setTab]       = useState('submit');
  const [refresh, setRefresh] = useState(0);
  const isStudent = user?.role === 'student';

  const handleSubmitted = useCallback(() => {
    setRefresh(r => r + 1);
    setTab('mine');
  }, []);

  if (!isStudent) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-warm-plaster-50 dark:bg-soot-900">
        <div className="mx-auto max-w-md border border-surface-200 bg-white p-10 text-center glass-card dark:border-surface-700 dark:bg-surface-900">
          <AlertTriangle className="mx-auto mb-4 h-12 w-12 text-mist-700 dark:text-mist-300" />
          <h2 className="text-lg font-bold text-slate-900 dark:text-white mb-2">Faculty &amp; Admin Review</h2>
          <p className="text-slate-500 dark:text-surface-400 text-xs leading-relaxed">
            The student complaint intake portal is restricted to students. Faculty and administrators can resolve reports in the Review Portal.
          </p>
        </div>
      </div>
    );
  }

  return (
    <AppShell variant="sidebar" maxWidth="max-w-2xl" contentClassName="space-y-7">
        {/* PAGE HEADER (standardized) */}
        <PageHeader
          title={<>Trust &amp; Safety <span className="brand-text">Complaints</span></>}
          subtitle="Trust-Based Secure Dashboard"
        />

        <div className="flex items-start gap-3 bg-soot-50 dark:bg-soot-950/30 border border-soot-300 dark:border-soot-800/50 rounded-2xl px-5 py-4">
          <ShieldAlert className="w-5 h-5 text-soot-600 dark:text-soot-400 shrink-0 mt-0.5" />
          <p className="text-xs text-soot-800 dark:text-soot-300 leading-relaxed">
            <strong>Genuine emergencies:</strong> PeerBridge does not provide emergency response or crisis dispatch. If someone is in immediate danger, contact local emergency services (e.g., 15 / 1122 / 911) or university campus security right away.
          </p>
        </div>

        {/* Tabs */}
        <div className="glass-card flex gap-2 rounded-2xl border border-eucalyptus-400/25 p-1.5 shadow-sm dark:border-eucalyptus-400/15">
          {[
            { key: 'submit', label: 'New Complaint' },
            { key: 'mine',   label: 'My Complaints' },
          ].map(t => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={`relative isolate flex-1 py-2.5 rounded-xl text-xs font-bold transition-colors
                ${tab === t.key
                  ? 'text-white'
                  : 'text-slate-600 dark:text-surface-400 hover:text-slate-900 dark:hover:text-white'
                }`}
            >
              {tab === t.key && (
                <motion.span
                  layoutId="complaints-tab-indicator"
                  aria-hidden="true"
                  transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.18, ease: 'easeOut' }}
                  className="absolute inset-0 -z-10 rounded-xl bg-gradient-to-r from-eucalyptus-600 to-soot-700 shadow-sm"
                />
              )}
              {t.label}
            </button>
          ))}
        </div>

        {/* Content */}
        <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={tab}
          initial={shouldReduceMotion ? false : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={shouldReduceMotion ? undefined : { opacity: 0, y: -4 }}
          transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.16 }}
          className="glass-card-brand rounded-3xl border border-eucalyptus-400/25 p-5 text-surface-900 shadow-lg dark:border-eucalyptus-400/15 dark:text-surface-100 sm:p-8"
        >
          {tab === 'submit' ? (
            <SubmitForm onSubmitted={handleSubmitted} />
          ) : (
            <MyComplaints refresh={refresh} />
          )}
        </motion.div>
        </AnimatePresence>

        {/* Footer note */}
        <p className="text-center text-xs text-slate-500 dark:text-surface-500 pb-4">
          Complaints are reviewed by designated faculty (Level 1) and escalated to Higher Authority (Level 2) if unresolved.
        </p>
    </AppShell>
  );
};
export default Complaints;

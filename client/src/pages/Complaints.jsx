import React, { useState, useEffect, useCallback } from 'react';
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
        <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-gray-400 mb-1.5">
          Peer Anonymous ID <span className="text-slate-400 dark:text-surface-400 font-normal lowercase">(optional when reporting content)</span>
        </label>
        <input
          type="text"
          className="w-full rounded-xl border border-slate-300 dark:border-slate-800 bg-white dark:bg-[#09090e] text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-gray-500 px-4 py-2.5 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-pink-500"
          placeholder="e.g. PEER-9A3F2"
          value={anonymousId}
          onChange={e => setAnonymousId(e.target.value)}
        />
        <p className="text-xs text-surface-500 mt-1">Find this in the peer&apos;s profile or chat header.</p>
      </div>

      <div>
        <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-gray-400 mb-1.5">
          Evidence Reference <span className="text-slate-400 dark:text-surface-400 font-normal lowercase">(optional; required if no peer ID)</span>
        </label>
        <input
          type="text"
          maxLength={255}
          className="w-full rounded-xl border border-slate-300 dark:border-slate-800 bg-white dark:bg-[#09090e] text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-gray-500 px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-pink-500"
          placeholder="Message or post reference URL/ID"
          value={evidenceRef}
          onChange={e => setEvidenceRef(e.target.value)}
        />
      </div>

      <div>
        <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-gray-400 mb-1.5">
          Category <span className="text-pink-500">*</span>
        </label>
        <div className="relative">
          <select
            className="w-full rounded-xl border border-slate-300 dark:border-slate-800 bg-white dark:bg-[#09090e] text-slate-900 dark:text-white px-4 py-2.5 text-sm appearance-none focus:outline-none focus:ring-2 focus:ring-pink-500"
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
        <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-gray-400 mb-1.5">
          Incident Details <span className="text-pink-500">*</span>
          <span className="text-slate-400 dark:text-surface-500 font-normal lowercase ml-1">(min 10 characters)</span>
        </label>
        <textarea
          rows={4}
          maxLength={1000}
          className="w-full rounded-xl border border-slate-300 dark:border-slate-800 bg-white dark:bg-[#09090e] text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-gray-500 px-4 py-3 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-pink-500 leading-relaxed"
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

  useEffect(() => {
    api.get('/complaints/my')
      .then(r => setComplaints(r.data.data || []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [refresh]);

  if (loading) return <div className="py-10 text-center text-slate-500 dark:text-surface-400 text-sm">Loading reports…</div>;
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
      <div className="flex items-center justify-center min-h-screen bg-slate-50 dark:bg-[#09090e]">
        <div className="text-center p-10 glass-card max-w-md mx-auto bg-white dark:bg-[#111118] border border-slate-200 dark:border-slate-800">
          <AlertTriangle className="w-12 h-12 text-pink-500 mx-auto mb-4" />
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
          myId={user?.anonymous_id}
        />

        <div className="flex items-start gap-3 bg-soot-50 dark:bg-soot-950/30 border border-soot-300 dark:border-soot-800/50 rounded-2xl px-5 py-4">
          <ShieldAlert className="w-5 h-5 text-soot-600 dark:text-soot-400 shrink-0 mt-0.5" />
          <p className="text-xs text-soot-800 dark:text-soot-300 leading-relaxed">
            <strong>Genuine emergencies:</strong> PeerBridge does not provide emergency response or crisis dispatch. If someone is in immediate danger, contact local emergency services (e.g., 15 / 1122 / 911) or university campus security right away.
          </p>
        </div>

        {/* Tabs */}
        <div className="flex gap-2 bg-slate-100 dark:bg-[#111118] border border-slate-200 dark:border-slate-800 rounded-2xl p-1.5">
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
                  className="absolute inset-0 -z-10 rounded-xl bg-gradient-to-r from-primary-500 to-primary-700 shadow-sm"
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
          className="glass-card-brand rounded-3xl p-6 sm:p-8 bg-white dark:bg-[#111118] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white"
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

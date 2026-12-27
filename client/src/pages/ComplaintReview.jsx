import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowUpRight, Check, Eye, History, RefreshCw, ShieldCheck, X } from 'lucide-react';
import { toast } from 'react-hot-toast';
import api from '../services/api';
import useAuth from '../hooks/useAuth';
import Sidebar from '../components/layout/Sidebar';
import Navbar from '../components/layout/Navbar';
import Footer from '../components/layout/Footer';

const HISTORY_ACTIONS = [
  'COMPLAINT_SUBMITTED',
  'COMPLAINT_ASSIGNED',
  'COMPLAINT_RESOLVED',
  'COMPLAINT_REJECTED',
  'COMPLAINT_ESCALATED',
  'IDENTITY_REVEAL_REQUESTED',
  'IDENTITY_REVEAL_APPROVED',
];

function formatActor(entry) {
  const role = entry.actor_role ? entry.actor_role.replace(/_/g, ' ') : 'system';
  if (entry.actor_anonymous_id) {
    return `${entry.actor_anonymous_id} (${role})`;
  }
  return entry.actor_id ? `${role} #${entry.actor_id}` : 'Deleted / System';
}

function formatDetails(details) {
  if (!details) return '';
  let parsed = details;
  if (typeof details === 'string') {
    try {
      parsed = JSON.parse(details);
    } catch {
      return details;
    }
  }
  if (typeof parsed !== 'object') return String(parsed);
  if (parsed.note) return parsed.note;
  if (parsed.justification) return `Justification: ${parsed.justification}`;
  if (parsed.faculty_id) return `Assigned to faculty #${parsed.faculty_id}`;
  if (parsed.revealed_user_id) return `Revealed user #${parsed.revealed_user_id}`;
  if (parsed.category) {
    return `Category: ${String(parsed.category).replace(/_/g, ' ')} · Priority: ${parsed.priority || 'normal'}`;
  }
  return JSON.stringify(parsed);
}

export default function ComplaintReview() {
  const { user } = useAuth();
  const shouldReduceMotion = useReducedMotion();
  const isFaculty = user?.role === 'faculty';
  const isDepartmentAdmin = user?.role === 'department_admin';
  const isHigherAuthority = user?.role === 'admin' || isDepartmentAdmin || user?.role === 'super_admin';
  const canManageIdentityReveal = user?.role === 'admin' || user?.role === 'super_admin';

  const [complaints, setComplaints] = useState([]);
  const [pendingReveals, setPendingReveals] = useState([]);
  const [revealedIdentity, setRevealedIdentity] = useState(null);
  const [notes, setNotes] = useState({});
  const [justifications, setJustifications] = useState({});
  const [audits, setAudits] = useState({});
  const [historyRows, setHistoryRows] = useState([]);
  const [historyComplaintId, setHistoryComplaintId] = useState('');
  const [historyActionFilter, setHistoryActionFilter] = useState('ALL');
  const [historyHasMore, setHistoryHasMore] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadHistory = useCallback(async (complaintIdVal = historyComplaintId, actionVal = historyActionFilter, append = false) => {
    if (!isHigherAuthority) return;
    setHistoryLoading(true);
    try {
      const params = { limit: 50, offset: append ? historyRows.length : 0 };
      if (complaintIdVal && /^\d+$/.test(String(complaintIdVal).trim())) {
        params.complaint_id = String(complaintIdVal).trim();
      }
      if (actionVal && actionVal !== 'ALL') {
        params.action = actionVal;
      }
      const response = await api.get('/complaints/admin/history', { params });
      const rows = response.data.data || [];
      setHistoryRows(prev => (append ? [...prev, ...rows] : rows));
      setHistoryHasMore(rows.length === 50);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not load permanent complaint history.');
    } finally {
      setHistoryLoading(false);
    }
  }, [isHigherAuthority, historyComplaintId, historyActionFilter, historyRows.length]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      if (isFaculty) {
        const response = await api.get('/complaints/faculty/mine');
        setComplaints(response.data.data || []);
      } else if (isHigherAuthority) {
        const [complaintResponse, revealResponse, historyResponse] = await Promise.all([
          api.get('/complaints/admin/escalated'),
          canManageIdentityReveal
            ? api.get('/complaints/admin/reveal-pending')
            : Promise.resolve({ data: { data: [] } }),
          api.get('/complaints/admin/history'),
        ]);
        setComplaints(complaintResponse.data.data || []);
        setPendingReveals(revealResponse.data.data || []);
        setHistoryRows(historyResponse.data.data || []);
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Could not load the complaint queue.');
    } finally {
      setLoading(false);
    }
  }, [isFaculty, isHigherAuthority, canManageIdentityReveal]);

  useEffect(() => {
    load();
  }, [load]);

  const review = async (complaintId, action) => {
    const note = (notes[complaintId] || '').trim();
    if (action !== 'resolve' && note.length < 10) {
      toast.error('Please enter a note of at least 10 characters to reject or escalate.');
      return;
    }
    try {
      await api.patch(`/complaints/${complaintId}/review`, { action, note });
      toast.success(`Complaint ${{ resolve: 'resolved', reject: 'rejected', escalate: 'escalated' }[action]}.`);
      setNotes(current => ({ ...current, [complaintId]: '' }));
      await load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not update complaint.');
    }
  };

  const resolve = async (complaintId, action) => {
    const note = (notes[complaintId] || '').trim();
    if (note.length < 10) {
      toast.error('Please enter a resolution or rejection note of at least 10 characters.');
      return;
    }
    try {
      await api.post(`/complaints/${complaintId}/resolve`, { action, note });
      toast.success(`Complaint ${action === 'reject' ? 'rejected' : 'resolved'}.`);
      setNotes(current => ({ ...current, [complaintId]: '' }));
      await load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not update complaint.');
    }
  };

  const toggleAudit = async (complaintId) => {
    if (audits[complaintId]) {
      setAudits(current => ({ ...current, [complaintId]: null }));
      return;
    }
    try {
      const response = await api.get(`/complaints/${complaintId}/audit`);
      setAudits(current => ({ ...current, [complaintId]: response.data.data || [] }));
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not load audit history.');
    }
  };

  const requestReveal = async (complaintId) => {
    try {
      await api.post(`/complaints/${complaintId}/reveal-request`, {
        justification: justifications[complaintId] || '',
      });
      toast.success('Reveal request recorded; another administrator must approve it.');
      setJustifications(current => ({ ...current, [complaintId]: '' }));
      await load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not request identity reveal.');
    }
  };

  const approveReveal = async (recordId) => {
    try {
      const response = await api.post(`/complaints/reveal-approve/${recordId}`);
      const revealed = response.data.data;
      setRevealedIdentity(revealed || { email: 'Account no longer exists' });
      toast.success(`Identity revealed: ${revealed?.email || 'user no longer exists'}`);
      await load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not approve reveal. A different administrator must approve it.');
    }
  };

  if (!isFaculty && !isHigherAuthority) {
    return <div className="p-8 text-center text-surface-500">This review portal is not available for your role.</div>;
  }

  const title = isFaculty ? 'Assigned Complaints' : 'Escalated Complaints';
  const revealMotion = {
    initial: { opacity: shouldReduceMotion ? 1 : 0, y: shouldReduceMotion ? 0 : 8 },
    animate: { opacity: 1, y: 0 },
    exit: { opacity: shouldReduceMotion ? 1 : 0, y: 0 },
    transition: { duration: shouldReduceMotion ? 0 : 0.2 }
  };

  return (
    <>
      {isFaculty ? <Sidebar /> : <Navbar />}
      <main className={`min-h-screen bg-canvas px-4 pb-12 transition-colors sm:px-6 lg:px-8 ${isFaculty ? 'ml-14 pt-16 sm:ml-60' : 'pt-24'}`}>
        <div className="mx-auto max-w-6xl space-y-7">
          <motion.header {...revealMotion} className="glass-card flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-eucalyptus-400/25 p-5 shadow-sm dark:border-eucalyptus-400/15 sm:p-6">
            <div>
              <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-eucalyptus-400/30 bg-eucalyptus-100/80 px-3 py-1 text-xs font-bold uppercase tracking-wider text-eucalyptus-800 dark:border-eucalyptus-400/20 dark:bg-eucalyptus-500/10 dark:text-eucalyptus-200">
                <History className="w-3.5 h-3.5" />
                {isFaculty ? 'Faculty Portal · Level 1 Review' : 'Higher Authority · Level 2 Review'}
              </div>
              <h1 className="font-display text-3xl font-bold tracking-tight text-surface-900 dark:text-white">
                {title.replace('Complaints', '')} <span className="brand-text">Complaints</span>
              </h1>
              <p className="mt-1 text-sm text-slate-600 dark:text-surface-400">
                {isFaculty
                  ? 'Only complaints assigned to your account are shown here. Escalate cases only when Level 2 intervention is required.'
                  : 'Escalated safety cases under Level 2 administration. Identity reveal requires dual-party validation.'}
              </p>
            </div>
            <button type="button" onClick={load} disabled={loading} className="btn-secondary text-xs inline-flex items-center gap-2">
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
            </button>
          </motion.header>

          <AnimatePresence initial={false}>
          {error && (
            <motion.div key="review-error" {...revealMotion} role="alert" className="rounded-xl border border-soot-500/20 bg-soot-500/10 p-4 text-sm text-soot-600 dark:text-soot-400">
              {error}
            </motion.div>
          )}

          {canManageIdentityReveal && revealedIdentity && (
            <motion.div key="revealed-identity" {...revealMotion} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-mist-500/30 bg-mist-500/10 p-4 text-sm text-mist-900 dark:text-mist-200">
              <div>
                <p className="font-bold">Approved Identity Reveal{revealedIdentity.complaint_id ? ` · Case #${revealedIdentity.complaint_id}` : ''}</p>
                <p className="mt-0.5 font-mono text-xs">Real Account Email: {revealedIdentity.email || 'Account unavailable'}</p>
              </div>
              <button type="button" onClick={() => setRevealedIdentity(null)} className="btn-secondary text-xs">
                Dismiss
              </button>
            </motion.div>
          )}
          </AnimatePresence>

          {canManageIdentityReveal && pendingReveals.length > 0 && (
            <motion.section {...revealMotion} className="space-y-3">
              <h2 className="text-sm font-bold uppercase tracking-wider text-mist-700 dark:text-mist-300">Pending Identity Approvals</h2>
              {pendingReveals.map(item => (
                <div key={item.record_id} className="glass-card flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-[#111118]">
                  <div>
                    <p className="text-sm font-mono font-bold text-slate-900 dark:text-white">
                      Complaint #{item.complaint_id}
                      {item.reported_anonymous_id ? ` · Target ${item.reported_anonymous_id}` : ''}
                    </p>
                    {item.requested_by_anonymous_id && (
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-surface-400">
                        Requested by: {item.requested_by_anonymous_id}
                      </p>
                    )}
                    <p className="mt-1 text-xs text-slate-700 dark:text-surface-300">Justification: {item.justification}</p>
                  </div>
                  <button type="button" onClick={() => approveReveal(item.record_id)} className="btn-primary text-xs inline-flex items-center gap-2">
                    <Eye className="h-4 w-4" /> Approve Reveal
                  </button>
                </div>
              ))}
            </motion.section>
          )}

          {loading ? (
            <div className="glass-card flex min-h-52 items-center justify-center rounded-2xl border border-eucalyptus-400/25 p-10 text-center dark:border-eucalyptus-400/15">
              <div>
                <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-eucalyptus-600 border-t-transparent dark:border-eucalyptus-300" />
                <p className="mt-3 text-sm font-semibold text-surface-500 dark:text-surface-400">Loading review queue...</p>
              </div>
            </div>
          ) : complaints.length === 0 ? (
            <div className="glass-card rounded-2xl border border-eucalyptus-400/25 p-10 text-center text-surface-500 shadow-sm dark:border-eucalyptus-400/15 dark:text-surface-400">
              <ShieldCheck className="mx-auto mb-3 h-10 w-10 text-eucalyptus-600 opacity-80 dark:text-eucalyptus-300" />
              <p className="font-semibold text-surface-800 dark:text-white">
                {isFaculty ? 'No complaints currently assigned to you.' : 'No escalated complaints in the Level 2 queue.'}
              </p>
              <p className="text-xs mt-1">
                {isFaculty
                  ? 'New student complaints assigned to you will appear here automatically.'
                  : 'Cases appear here only when a faculty reviewer escalates them to Higher Authority.'}
              </p>
            </div>
          ) : (
            <div className="space-y-4">
            {complaints.map((item, index) => (
              <motion.article
                key={item.id}
                {...revealMotion}
                transition={{ duration: shouldReduceMotion ? 0 : 0.2, delay: shouldReduceMotion ? 0 : Math.min(index * 0.025, 0.1) }}
                className="glass-card space-y-4 rounded-2xl border border-surface-200/80 border-l-4 border-l-mist-500 p-5 shadow-sm transition-colors hover:border-eucalyptus-400/50 dark:border-surface-700 dark:border-l-mist-400 sm:p-6"
              >
                  <header className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-base font-bold capitalize text-slate-900 dark:text-white">
                        {String(item.category || 'other').replace(/_/g, ' ')}
                      </p>
                      <p className="mt-1 text-xs font-mono text-slate-500 dark:text-surface-400">
                        Case #{item.id} · Reporter <span className="text-pink-600 dark:text-pink-400">{item.reporter_anonymous_id || 'anonymous'}</span> · Reported <span className="text-mist-700 dark:text-mist-300">{item.reported_anonymous_id || 'content'}</span>
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {item.priority === 'high' && (
                        <span className="rounded-full border border-soot-400/30 bg-soot-100 px-2.5 py-1 text-xs font-bold text-soot-800 dark:border-soot-700/50 dark:bg-soot-500/10 dark:text-soot-200">
                          High Priority
                        </span>
                      )}
                      {item.is_flagged && item.priority !== 'high' ? (
                        <span className="rounded-full bg-mist-500/10 border border-mist-500/20 px-2.5 py-1 text-xs font-bold text-mist-700 dark:text-mist-300">
                          Abuse Flag
                        </span>
                      ) : null}
                      <span className="rounded-full bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 px-2.5 py-1 text-xs font-mono font-semibold capitalize text-slate-700 dark:text-surface-300">
                        {String(item.status || 'open').replace(/_/g, ' ')}
                      </span>
                    </div>
                  </header>

                  <p className="whitespace-pre-wrap text-sm text-slate-700 dark:text-surface-200 leading-relaxed">{item.reason}</p>
                  {item.evidence_ref && <p className="text-xs font-mono text-slate-500 dark:text-surface-400">Evidence reference: {item.evidence_ref}</p>}
                  {item.faculty_note && (
                    <p className="rounded-xl bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/5 p-3 text-xs text-slate-700 dark:text-surface-300">
                      Faculty note: {item.faculty_note}
                    </p>
                  )}

                  <textarea
                    rows={2}
                    maxLength={1000}
                    value={notes[item.id] || ''}
                    onChange={event => setNotes(current => ({ ...current, [item.id]: event.target.value }))}
                    placeholder={
                      isFaculty
                        ? 'Review note (10+ characters required for Reject or Escalate; optional for Resolve)'
                        : 'Resolution or rejection note (at least 10 characters required)'
                    }
                    className="input-field resize-y leading-relaxed"
                  />

                  <div className="flex flex-wrap gap-2 pt-1">
                    {isFaculty ? (
                      <>
                        <button type="button" onClick={() => review(item.id, 'resolve')} className="btn-secondary text-xs inline-flex items-center gap-2">
                          <Check className="h-3.5 w-3.5 text-eucalyptus-600" /> Resolve
                        </button>
                        <button type="button" onClick={() => review(item.id, 'reject')} className="btn-secondary text-xs inline-flex items-center gap-2">
                          <X className="h-3.5 w-3.5 text-soot-600" /> Reject
                        </button>
                        <button type="button" onClick={() => review(item.id, 'escalate')} className="btn-primary text-xs inline-flex items-center gap-2">
                          <ArrowUpRight className="h-3.5 w-3.5" /> Escalate to Level 2
                        </button>
                      </>
                    ) : (
                      <>
                        <button type="button" onClick={() => resolve(item.id, 'resolve')} className="btn-secondary text-xs inline-flex items-center gap-2">
                          <Check className="h-3.5 w-3.5 text-eucalyptus-600" /> Resolve
                        </button>
                        <button type="button" onClick={() => resolve(item.id, 'reject')} className="btn-secondary text-xs inline-flex items-center gap-2">
                          <X className="h-3.5 w-3.5 text-soot-600" /> Reject
                        </button>
                        {canManageIdentityReveal && item.reported_anonymous_id && (
                          <button
                            type="button"
                            onClick={() => requestReveal(item.id)}
                            disabled={(justifications[item.id] || '').trim().length < 20}
                            className="btn-secondary text-xs inline-flex items-center gap-2 disabled:opacity-50"
                          >
                            <Eye className="h-3.5 w-3.5 text-pink-500" /> Request Identity Reveal
                          </button>
                        )}
                        <button type="button" onClick={() => toggleAudit(item.id)} className="btn-secondary text-xs inline-flex items-center gap-2">
                          <History className="h-3.5 w-3.5" /> {audits[item.id] ? 'Hide History' : 'View Audit Trail'}
                        </button>
                      </>
                    )}
                  </div>

                  {canManageIdentityReveal && item.reported_anonymous_id && (
                    <textarea
                      rows={2}
                      maxLength={1000}
                      value={justifications[item.id] || ''}
                      onChange={event => setJustifications(current => ({ ...current, [item.id]: event.target.value }))}
                      placeholder="Identity reveal justification (at least 20 characters required; needs secondary admin approval)"
                      className="w-full rounded-xl border border-slate-300 dark:border-white/10 bg-white dark:bg-[#09090e] p-3 text-sm text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-pink-500"
                    />
                  )}

                  {audits[item.id] && (
                    <ol className="space-y-2 border-t border-slate-200 dark:border-white/10 pt-4">
                      {audits[item.id].map(entry => (
                        <li key={entry.id} className="text-xs text-slate-600 dark:text-surface-400 font-mono">
                          <span className="font-bold text-pink-600 dark:text-pink-400">{entry.action}</span>
                          {' · '}{formatActor(entry)}
                          {' · '}{new Date(entry.created_at).toLocaleString()}
                          {formatDetails(entry.details) ? ` · ${formatDetails(entry.details)}` : ''}
                        </li>
                      ))}
                    </ol>
                  )}
                </motion.article>
              ))}
            </div>
          )}

          {isHigherAuthority && (
            <motion.section {...revealMotion} className="glass-card space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-[#111118] sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <History className="w-5 h-5 text-pink-500" /> Permanent Complaint Audit Trail
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-surface-400 mt-0.5">
                    Append-only permanent record of every submission, assignment, escalation, resolution, and identity reveal. Higher Authority access only.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={historyComplaintId}
                    onChange={event => setHistoryComplaintId(event.target.value)}
                    placeholder="Case #ID"
                    className="w-28 rounded-xl border border-slate-300 dark:border-white/10 bg-white dark:bg-[#09090e] px-3 py-1.5 text-xs text-slate-900 dark:text-white"
                    aria-label="Filter permanent history by complaint ID"
                  />
                  <select
                    value={historyActionFilter}
                    onChange={event => setHistoryActionFilter(event.target.value)}
                    className="rounded-xl border border-slate-300 dark:border-white/10 bg-white dark:bg-[#09090e] px-3 py-1.5 text-xs text-slate-900 dark:text-white"
                    aria-label="Filter permanent history by action"
                  >
                    <option value="ALL">All actions</option>
                    {HISTORY_ACTIONS.map(action => (
                      <option key={action} value={action}>{action}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => loadHistory(historyComplaintId, historyActionFilter)}
                    disabled={historyLoading}
                    className="btn-secondary text-xs"
                  >
                    {historyLoading ? 'Loading…' : 'Query'}
                  </button>
                </div>
              </div>

              {historyRows.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-surface-400 py-4 text-center">No audit history entries match this filter.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[680px] text-left text-xs">
                    <thead className="border-b border-slate-200 dark:border-white/10 text-slate-500 dark:text-surface-400 uppercase font-mono">
                      <tr>
                        <th className="py-2 pr-3">Case</th>
                        <th className="py-2 pr-3">Action</th>
                        <th className="py-2 pr-3">Who</th>
                        <th className="py-2 pr-3">Details</th>
                        <th className="py-2">When</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-white/5 font-mono">
                      {historyRows.map(entry => (
                        <tr key={entry.id}>
                          <td className="py-2.5 pr-3 font-bold text-slate-900 dark:text-white">#{entry.complaint_id}</td>
                          <td className="py-2.5 pr-3 text-pink-600 dark:text-pink-400 font-semibold">{entry.action}</td>
                          <td className="py-2.5 pr-3 text-slate-700 dark:text-surface-300">{formatActor(entry)}</td>
                          <td className="py-2.5 pr-3 text-slate-600 dark:text-surface-400 font-sans">{formatDetails(entry.details)}</td>
                          <td className="py-2.5 text-slate-500 dark:text-surface-400 whitespace-nowrap">{new Date(entry.created_at).toLocaleString()}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {historyHasMore && (
                    <div className="pt-3 text-center">
                      <button
                        type="button"
                        onClick={() => loadHistory(historyComplaintId, historyActionFilter, true)}
                        disabled={historyLoading}
                        className="btn-secondary text-xs"
                      >
                        {historyLoading ? 'Loading…' : 'Load More History'}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </motion.section>
          )}
        </div>
      </main>
      <div className={isFaculty ? 'ml-14 w-[calc(100%-3.5rem)] sm:ml-60 sm:w-[calc(100%-15rem)]' : ''}>
        <Footer />
      </div>
    </>
  );
}

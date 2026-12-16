import { useState, useEffect } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  ArrowUpCircle,
  Check,
  Clock3,
  Eye,
  FileText,
  HeartPulse,
  History,
  RefreshCw,
  Shield,
  Users,
  Zap,
  X,
} from 'lucide-react';
import { Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import Navbar from '../components/layout/Navbar';
import Footer from '../components/layout/Footer';
import useAuth from '../hooks/useAuth';
import api from '../services/api';
import { useSocket } from '../context/SocketContext';
import BadgeDisplay from '../components/trust/BadgeDisplay';

const BADGE_TIERS = ['bronze', 'silver', 'gold', 'platinum'];
const getBadgeTier = (value) => {
  const normalizedTier = String(value || '').trim().toLowerCase();
  return BADGE_TIERS.includes(normalizedTier) ? normalizedTier : 'bronze';
};

const dedupeEscalationRecords = (records) => {
  const seen = new Set();
  return records.filter((record) => {
    const signature = JSON.stringify([
      record.user_id,
      record.anonymous_id,
      record.level,
      record.reason,
      record.content_ref,
      record.created_at,
    ]);
    if (seen.has(signature)) return false;
    seen.add(signature);
    return true;
  });
};

/**
 * AdminPanel â€” central command for PeerBridge administrators.
 * Real-time monitoring of platform stats, moderation, and violations.
 */
export default function AdminPanel() {
  const { user } = useAuth();
  const { socket, isConnected } = useSocket();
  const shouldReduceMotion = useReducedMotion();

  const [stats, setStats] = useState({
    total_users: 0,
    active_today: 0,
    total_violations: 0,
    peer_matches: 0,
    support_sessions: 0,
  });

  const [users, setUsers] = useState([]);
  const [violations, setViolations] = useState([]);
  const [moderationQueue, setModerationQueue] = useState([]);
  const [escalations, setEscalations] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [lowScoreUsers, setLowScoreUsers] = useState([]);
  const [moodTrends, setMoodTrends] = useState({});
  const [moodLoading, setMoodLoading] = useState(false);
  const [moodError, setMoodError] = useState('');
  const [escalatedComplaints, setEscalatedComplaints] = useState([]);
  const [pendingComplaintReveals, setPendingComplaintReveals] = useState([]);
  const [complaintAudits, setComplaintAudits] = useState({});
  const [complaintNotes, setComplaintNotes] = useState({});
  const [complaintJustifications, setComplaintJustifications] = useState({});
  const [revealedComplaintIdentity, setRevealedComplaintIdentity] = useState(null);
  const [permanentComplaintHistory, setPermanentComplaintHistory] = useState([]);
  const [historyHasMore, setHistoryHasMore] = useState(false);
  const [historyCaseIdFilter, setHistoryCaseIdFilter] = useState('');
  const [historyActionFilter, setHistoryActionFilter] = useState('ALL');
  const [noticeAppeals, setNoticeAppeals] = useState([]);
  const [appealNotes, setAppealNotes] = useState({});
  const [repeatOffenders, setRepeatOffenders] = useState([]);
  const [securitySignals, setSecuritySignals] = useState(null);
  const [moderationRules, setModerationRules] = useState([]);
  const [newRuleTerm, setNewRuleTerm] = useState('');
  const [newRuleSeverity, setNewRuleSeverity] = useState('MEDIUM');
  const [policyReviews, setPolicyReviews] = useState([]);
  const [policySummary, setPolicySummary] = useState('');
  const [adminSectionLoading, setAdminSectionLoading] = useState(false);
  const [adminSectionError, setAdminSectionError] = useState('');
  const [severityFilter, setSeverityFilter] = useState('ALL');
  const [sourceFilter, setSourceFilter] = useState('ALL');
  const [moderationFacets, setModerationFacets] = useState({ sources: [], severities: [] });
  const [violationsSeverityFilter, setViolationsSeverityFilter] = useState('ALL');
  const [badgeTierFilter, setBadgeTierFilter] = useState('ALL');
  const [escalationLevelFilter, setEscalationLevelFilter] = useState('ALL');
  const [complaintCategoryFilter, setComplaintCategoryFilter] = useState('ALL');
  const [activeTab, setActiveTab] = useState('overview');
  const [searchQuery, setSearchQuery] = useState('');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const canViewMoodTrends = user?.role === 'admin' || user?.role === 'super_admin';

  const fetchMoodTrends = async () => {
    setMoodLoading(true);
    setMoodError('');
    try {
      const res = await api.get('/mood/aggregated');
      setMoodTrends(res.data.data || {});
    } catch (err) {
      setMoodError(err.response?.data?.message || 'Could not load wellbeing trends.');
    } finally {
      setMoodLoading(false);
    }
  };

  const loadAdminSection = async (section) => {
    setAdminSectionLoading(true);
    setAdminSectionError('');
    try {
      if (section === 'complaints') {
        const [cases, reveals, history] = await Promise.all([
          api.get('/complaints/admin/escalated'),
          api.get('/complaints/admin/reveal-pending'),
          api.get('/complaints/admin/history'),
        ]);
        setEscalatedComplaints(cases.data.data || []);
        setPendingComplaintReveals(reveals.data.data || []);
        setPermanentComplaintHistory(history.data.data || []);
      } else if (section === 'appeals') {
        const response = await api.get('/admin/appeals');
        setNoticeAppeals(response.data.data || []);
      } else if (section === 'repeat-offenders') {
        const response = await api.get('/admin/repeat-offenders');
        setRepeatOffenders(response.data.data || []);
      } else if (section === 'security') {
        const response = await api.get('/admin/security/signals');
        setSecuritySignals(response.data.data || null);
      } else if (section === 'rules') {
        const response = await api.get('/admin/moderation/rules');
        setModerationRules(response.data.data || []);
      } else if (section === 'policy-review') {
        const response = await api.get('/admin/policy-reviews');
        setPolicyReviews(response.data.data || []);
      }
    } catch (err) {
      setAdminSectionError(err.response?.data?.message || 'Could not load this admin view.');
    } finally {
      setAdminSectionLoading(false);
    }
  };

  const loadComplaintAudit = async (complaintId) => {
    try {
      const response = await api.get(`/complaints/${complaintId}/audit`);
      setComplaintAudits(current => ({ ...current, [complaintId]: response.data.data || [] }));
    } catch (err) {
      setAdminSectionError(err.response?.data?.message || 'Could not load complaint history.');
    }
  };

  const resolveEscalatedComplaint = async (complaintId, action) => {
    const note = complaintNotes[complaintId] || '';
    if (note.trim().length < 10) {
      setAdminSectionError('Resolution or rejection note must be at least 10 characters.');
      return;
    }
    try {
      await api.post(`/complaints/${complaintId}/resolve`, { action, note });
      await loadAdminSection('complaints');
    } catch (err) {
      setAdminSectionError(err.response?.data?.message || 'Could not resolve complaint.');
    }
  };

  const loadPermanentComplaintHistory = async (caseIdVal = historyCaseIdFilter, actionVal = historyActionFilter, append = false) => {
    try {
      const params = { limit: 50, offset: append ? permanentComplaintHistory.length : 0 };
      if (caseIdVal && /^\d+$/.test(String(caseIdVal).trim())) {
        params.complaint_id = String(caseIdVal).trim();
      }
      if (actionVal && actionVal !== 'ALL') {
        params.action = actionVal;
      }
      const response = await api.get('/complaints/admin/history', { params });
      const rows = response.data.data || [];
      setPermanentComplaintHistory(prev => (append ? [...prev, ...rows] : rows));
      setHistoryHasMore(rows.length === 50);
    } catch (err) {
      setAdminSectionError(err.response?.data?.message || 'Could not load permanent complaint history.');
    }
  };

  const requestComplaintReveal = async (complaintId) => {
    const justification = (complaintJustifications[complaintId] || '').trim();
    if (justification.length < 20) {
      setAdminSectionError('Identity reveal justification must be at least 20 characters.');
      return;
    }
    try {
      await api.post(`/complaints/${complaintId}/reveal-request`, { justification });
      setComplaintJustifications(current => ({ ...current, [complaintId]: '' }));
      await loadAdminSection('complaints');
    } catch (err) {
      setAdminSectionError(err.response?.data?.message || 'Could not request identity reveal.');
    }
  };

  const approveComplaintReveal = async (recordId) => {
    try {
      const response = await api.post(`/complaints/reveal-approve/${recordId}`);
      setRevealedComplaintIdentity(response.data.data || { email: 'user no longer exists' });
      await loadAdminSection('complaints');
    } catch (err) {
      setAdminSectionError(err.response?.data?.message || 'A different administrator must approve this request.');
    }
  };

  const reviewNoticeAppeal = async (appealId, decision) => {
    try {
      await api.patch(`/admin/appeals/${appealId}`, { decision, note: appealNotes[appealId] || '' });
      await loadAdminSection('appeals');
    } catch (err) {
      setAdminSectionError(err.response?.data?.message || 'Could not review appeal.');
    }
  };

  const addModerationRule = async (event) => {
    event.preventDefault();
    try {
      await api.post('/admin/moderation/rules', { term: newRuleTerm, severity: newRuleSeverity });
      setNewRuleTerm('');
      await loadAdminSection('rules');
    } catch (err) {
      setAdminSectionError(err.response?.data?.message || 'Could not add moderation rule.');
    }
  };

  const updateModerationRule = async (ruleId, updates) => {
    try {
      await api.patch(`/admin/moderation/rules/${ruleId}`, updates);
      await loadAdminSection('rules');
    } catch (err) {
      setAdminSectionError(err.response?.data?.message || 'Could not update moderation rule.');
    }
  };

  const removeModerationRule = async (ruleId) => {
    try {
      await api.delete(`/admin/moderation/rules/${ruleId}`);
      await loadAdminSection('rules');
    } catch (err) {
      setAdminSectionError(err.response?.data?.message || 'Could not delete moderation rule.');
    }
  };

  const savePolicyReview = async (event) => {
    event.preventDefault();
    try {
      await api.post('/admin/policy-reviews', { summary: policySummary });
      setPolicySummary('');
      await loadAdminSection('policy-review');
    } catch (err) {
      setAdminSectionError(err.response?.data?.message || 'Could not record weekly review.');
    }
  };

  // â”€â”€â”€ Data Fetching & Sync â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  useEffect(() => {
    // Stagger API calls to avoid overwhelming the server
    const loadData = async () => {
      await fetchStats();
      await fetchInitialTables();
      await fetchModerationData();
    };
    loadData();

    // 3. Socket Real-time Updates
    if (!socket || !isConnected) return;

    socket.emit('admin:init');

    const onAdminStats = (data) => setStats(data);
    const onNewViolation = (violation) => {
      setViolations(prev => {
        if (prev.some(v => v.id === violation.id)) return prev;
        return [violation, ...prev].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
      });
      setStats(prev => ({ ...prev, total_violations: (prev.total_violations || 0) + 1 }));
    };

    const onNewModeration = (newItem) => {
      setModerationQueue(prev => {
        if (prev.some(item => item.id === newItem.id)) return prev;
        return [newItem, ...prev].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
      });
    };

    const onTrustUpdated = (data) => {
      setUsers(prev => prev.map(user =>
        user.id === data.user_id ? { ...user, badge_tier: data.badge_tier } : user
      ));
    };

    const onSafetyAlert = () => {
      fetchModerationData();
      fetchStats();
    };

    socket.on('admin:stats', onAdminStats);
    socket.on('admin:new_violation', onNewViolation);
    socket.on('admin:new_moderation', onNewModeration);
    socket.on('trust:score_updated', onTrustUpdated);
    socket.on('safety:alert', onSafetyAlert);
    socket.on('safety:low_score', onSafetyAlert);

    return () => {
      socket.off('admin:stats', onAdminStats);
      socket.off('admin:new_violation', onNewViolation);
      socket.off('admin:new_moderation', onNewModeration);
      socket.off('trust:score_updated', onTrustUpdated);
      socket.off('safety:alert', onSafetyAlert);
      socket.off('safety:low_score', onSafetyAlert);
    };
  }, [socket, isConnected]);

  const fetchStats = async () => {
    try {
      const res = await api.get('/admin/stats');
      setStats(res.data.data);
    } catch (err) {
      console.error('Failed to fetch stats via HTTP', err);
    }
  };

  const fetchInitialTables = async () => {
    try {
      const [usersRes, violationsRes] = await Promise.all([
        api.get('/admin/users'),
        api.get('/admin/violations')
      ]);
      setUsers(usersRes.data.data);
      setViolations(violationsRes.data.data);
    } catch (err) {
      console.error('Failed to fetch admin tables', err);
    }
  };

  const fetchModerationData = async () => {
    try {
      const queueParams = {};
      if (severityFilter !== 'ALL') queueParams.severity = severityFilter;
      if (sourceFilter !== 'ALL') queueParams.source = sourceFilter;
      const [queueRes, escalationsRes, lowScoresRes, auditLogsRes, facetsRes] = await Promise.all([
        api.get('/admin/moderation/queue', { params: queueParams }),
        api.get('/admin/escalations'),
        api.get('/admin/low-scores'),
        api.get('/admin/audit-logs'),
        api.get('/admin/moderation/facets'),
      ]);
      setModerationQueue(queueRes.data.data);
      setEscalations(dedupeEscalationRecords(escalationsRes.data.data || []));
      setLowScoreUsers(lowScoresRes.data.data);
      setAuditLogs(auditLogsRes.data.data);
      setModerationFacets(facetsRes.data.data || { sources: [], severities: [] });
    } catch (err) {
      console.error('Failed to fetch moderation data', err);
    }
  };

  const handleModerationAction = async (id, action) => {
    try {
      await api.post(`/admin/moderation/${id}/${action}`);
      setModerationQueue(prev => prev.filter(item => item.id !== id));
      // Refresh related data
      fetchModerationData();
    } catch (err) {
      alert(`Failed to ${action} content`);
    }
  };

  const handleRevealIdentity = async (userId) => {
    const justification = window.prompt('Provide a justification (at least 20 characters) for this identity-reveal request:');
    if (!justification || justification.trim().length < 20) return;
    try {
      const res = await api.post(`/admin/identity-reveal/${userId}`, { justification: justification.trim() });
      if (res.data.data?.email) {
        alert(`Real Identity revealed: ${res.data.data.email}`);
      } else {
        alert(res.data.message);
      }
      fetchModerationData();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to request identity reveal');
    }
  };

  const handleUpdateRole = async (userId, newRole) => {
    try {
      await api.patch(`/admin/users/${userId}/role`, { role: newRole });
      setUsers(prev => prev.map(u => u.id === userId ? { ...u, role: newRole } : u));
    } catch (err) {
      alert('Failed to update role');
    }
  };

  const handleUnlockUser = async (userId) => {
    try {
      await api.patch(`/admin/users/${userId}/unlock`);
      setUsers(prev => prev.map(u => u.id === userId ? { ...u, is_locked: false } : u));
      alert('Account unlocked successfully');
    } catch (err) {
      alert('Failed to unlock account');
    }
  };

  const handleOverrideBehaviorScore = async (userId) => {
    const rawScore = window.prompt('Enter new behavior score (0–100):');
    if (rawScore === null) return;
    const score = Number(rawScore);
    if (!Number.isInteger(score) || score < 0 || score > 100) {
      alert('Score must be an integer between 0 and 100.');
      return;
    }
    const justification = window.prompt('Provide justification (at least 10 characters):');
    if (!justification || justification.trim().length < 10) {
      alert('Justification must be at least 10 characters.');
      return;
    }
    try {
      await api.patch(`/admin/users/${userId}/behavior-score`, {
        score,
        justification: justification.trim(),
      });
      alert('Behavior score overridden and logged.');
      fetchModerationData();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to override behavior score');
    }
  };

  const refreshDashboard = async () => {
    setIsRefreshing(true);
    try {
      await Promise.all([fetchStats(), fetchInitialTables(), fetchModerationData()]);
    } finally {
      setIsRefreshing(false);
    }
  };

  const selectTab = (tab) => {
    setActiveTab(tab);
    if (tab === 'wellbeing' && canViewMoodTrends) fetchMoodTrends();
    if (
      ['complaints', 'appeals', 'repeat-offenders', 'security', 'rules', 'policy-review'].includes(
        tab
      )
    ) {
      loadAdminSection(tab);
    }
  };

  const filteredModerationQueue = moderationQueue;

  const filteredViolations = violations.filter((violation) => (
    violationsSeverityFilter === 'ALL' ||
    String(violation.severity || '').toUpperCase() === violationsSeverityFilter
  ));
  const studentBadgeUsers = users.filter((account) => account.role === 'student');
  const filteredBadgeUsers = studentBadgeUsers.filter((account) => (
    badgeTierFilter === 'ALL' ||
    getBadgeTier(account.badge_tier) === badgeTierFilter.toLowerCase()
  ));
  const escalationLevels = [...new Set([
    'warning',
    'removal',
    'suspension',
    'identity_reveal',
    ...escalations.map((record) => String(record.level || '').toLowerCase()).filter(Boolean),
  ])];
  const filteredEscalations = escalations.filter((record) => (
    escalationLevelFilter === 'ALL' ||
    String(record.level || '').toLowerCase() === escalationLevelFilter.toLowerCase()
  ));
  const complaintCategories = [
    'harassment',
    'abusive_language',
    'academic_dispute',
    'privacy_violation',
    'spam_or_scam',
    'other',
  ];
  const filteredEscalatedComplaints = escalatedComplaints.filter((complaint) => (
    complaintCategoryFilter === 'ALL' ||
    String(complaint.category || '').toLowerCase() === complaintCategoryFilter.toLowerCase()
  ));

  const filteredUsers = users.filter(u => {
    const anonId = u.anonymous_id || '';
    const email = u.email || '';
    const query = searchQuery.toLowerCase();
    return anonId.toLowerCase().includes(query) || email.toLowerCase().includes(query);
  });

  const statCards = [
    {
      label: 'Total Users',
      value: stats.total_users,
      detail: 'Registered community members',
      gradient: 'from-primary-500 to-primary-700',
      icon: Users,
      tab: 'users',
    },
    {
      label: 'Active Today',
      value: stats.active_today,
      detail: 'Members active in the last 24 hours',
      gradient: 'from-eucalyptus-400 to-mist-500',
      icon: Zap,
      tab: 'users',
    },
    {
      label: 'Violations',
      value: stats.total_violations,
      detail: 'Recorded safety and policy events',
      gradient: 'from-mist-500 to-soot-700',
      icon: AlertTriangle,
      tab: 'violations',
    },
    {
      label: 'Peer Matches',
      value: stats.peer_matches ?? 0,
      detail: 'Matched academic support requests',
      gradient: 'from-mist-600 to-soot-600',
      icon: Activity,
      tab: 'overview',
    },
    {
      label: 'Support Sessions',
      value: stats.support_sessions ?? 0,
      detail: 'Active peer chat conversations',
      gradient: 'from-mist-500 to-soot-600',
      icon: Shield,
      tab: 'overview',
    },
  ];

  const reviewCards = [
    {
      label: 'Moderation queue',
      value: moderationQueue.length,
      description: 'Content waiting for review',
      icon: Shield,
      color: 'text-primary-600 dark:text-primary-300',
      tab: 'moderation',
    },
    {
      label: 'Escalations',
      value: escalations.length,
      description: 'Cases needing closer attention',
      icon: ArrowUpCircle,
      color: 'text-mist-600',
      tab: 'escalations',
    },
    {
      label: 'Low behavior scores',
      value: lowScoreUsers.length,
      description: 'Accounts flagged by behavior signals',
      icon: Activity,
      color: 'text-soot-600',
      tab: 'moderation',
    },
  ];

  const dashboardTabs = [
    'overview',
    'users',
    'violations',
    'moderation',
    'trust',
    'escalations',
    'complaints',
    'appeals',
    'repeat-offenders',
    'security',
    'rules',
    'policy-review',
    'audit-logs',
    ...(canViewMoodTrends ? ['wellbeing'] : []),
  ];

  const fadeUp = {
    initial: { opacity: shouldReduceMotion ? 1 : 0, y: shouldReduceMotion ? 0 : 10 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: shouldReduceMotion ? 0 : 0.3 }
  };

  return (
    <>
      <Navbar />
      <main className="admin-console min-h-screen bg-slate-50 px-4 pb-16 pt-24 dark:bg-[#09090e] sm:px-6 lg:px-8">
        <div className="mx-auto max-w-7xl">
          <motion.header
            {...fadeUp}
            className="relative isolate mb-7 overflow-hidden rounded-3xl border border-primary-200 bg-gradient-to-br from-white via-primary-50 to-primary-100/70 p-6 shadow-sm dark:border-white/10 dark:from-slate-900 dark:via-slate-900 dark:to-primary-950/60 sm:p-8"
          >
            <div className="pointer-events-none absolute -right-16 -top-24 h-72 w-72 rounded-full bg-primary-500/10 blur-3xl dark:bg-primary-500/15" />
            <div className="pointer-events-none absolute -bottom-36 right-1/3 h-64 w-64 rounded-full bg-primary-700/10 blur-3xl" />
            <div className="relative flex flex-col justify-between gap-7 lg:flex-row lg:items-center">
              <div className="max-w-3xl">
                <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-primary-500/25 bg-primary-500/10 px-3 py-1 text-xs font-bold uppercase tracking-wider text-primary-800 dark:text-primary-200">
                  <Shield className="h-3.5 w-3.5" />
                  Security &amp; Moderation Core
                  <span
                    className={`ml-1 h-2 w-2 rounded-full ${isConnected ? 'bg-eucalyptus-500' : 'bg-mist-500'}`}
                  />
                  {isConnected ? 'Live' : 'Reconnecting'}
                </div>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500 dark:text-slate-400">
                  {user?.name ? `Welcome back, ${user.name}` : 'Platform oversight workspace'}
                </p>
                <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-slate-950 dark:text-white sm:text-4xl">
                  Admin <span className="brand-text">Command Center</span>
                </h1>
                <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  Real-time platform oversight, pseudonymized moderation, and compliance tracking â€”
                  all in one workspace.
                </p>
                <div className="mt-5 flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    onClick={() => selectTab('moderation')}
                    className="btn-primary inline-flex items-center gap-2 px-4 py-2 text-xs text-white hover:text-white"
                  >
                    <Shield className="h-4 w-4" /> Review moderation
                    {moderationQueue.length > 0 && (
                      <span className="rounded-full bg-white/20 px-1.5 py-0.5 text-xs">
                        {moderationQueue.length}
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => selectTab('complaints')}
                    className="btn-secondary inline-flex items-center gap-2 px-4 py-2 text-xs text-slate-800 hover:bg-slate-50 hover:text-slate-950 dark:text-slate-200 dark:hover:bg-white/10 dark:hover:text-white"
                  >
                    <FileText className="h-4 w-4 text-primary-600 dark:text-primary-300" /> Complaint center
                  </button>
                  <button
                    type="button"
                    onClick={refreshDashboard}
                    disabled={isRefreshing}
                    className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white/70 px-4 py-2 text-xs font-semibold text-slate-700 transition hover:border-primary-300 hover:text-primary-700 disabled:cursor-not-allowed disabled:opacity-60 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:border-primary-400/40 dark:hover:text-primary-200"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
                    Refresh data
                  </button>
                </div>
              </div>
              <div className="grid w-full grid-cols-2 gap-3 lg:max-w-xs">
                <div className="rounded-2xl border border-slate-200/80 bg-white/70 p-4 dark:border-white/10 dark:bg-white/5">
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Open reviews
                  </p>
                  <p className="mt-1 text-2xl font-extrabold text-slate-900 dark:text-white">
                    {moderationQueue.length}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Moderation queue
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-200/80 bg-white/70 p-4 dark:border-white/10 dark:bg-white/5">
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Audit events
                  </p>
                  <p className="mt-1 text-2xl font-extrabold text-slate-900 dark:text-white">
                    {auditLogs.length}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Recent records loaded
                  </p>
                </div>
              </div>
            </div>
          </motion.header>

          {/* Stats Grid */}
          <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {statCards.map((card, idx) => (
              <motion.button
                type="button"
                key={card.label}
                onClick={() => selectTab(card.tab)}
                initial={{ opacity: shouldReduceMotion ? 1 : 0, y: shouldReduceMotion ? 0 : 10 }}
                animate={{ opacity: 1, y: 0 }}
                whileHover={shouldReduceMotion ? undefined : { y: -2, scale: 1.01 }}
                transition={{ duration: shouldReduceMotion ? 0 : 0.22, delay: shouldReduceMotion ? 0 : idx * 0.04 }}
                className="glass-card group rounded-xl border border-[#98AA9D]/30 p-3.5 text-left transition-all hover:border-[#697C70]/50 hover:shadow-md dark:border-[#98AA9D]/20 dark:hover:border-[#B3C9D6]/40"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-[11px] font-bold uppercase tracking-wider text-[#697C70] dark:text-[#B3C9D6]">
                      {card.label}
                    </p>
                    <p
                      className={`mt-1 bg-gradient-to-r ${card.gradient} bg-clip-text font-mono text-xl font-extrabold text-transparent`}
                    >
                      {card.value ?? '—'}
                    </p>
                  </div>
                  <div className="shrink-0 rounded-lg border border-[#98AA9D]/30 bg-[#98AA9D]/15 p-2 transition-colors group-hover:bg-[#697C70]/20 dark:border-[#B3C9D6]/20 dark:bg-[#697C70]/25">
                    <card.icon className="h-4 w-4 text-[#697C70] dark:text-[#B3C9D6]" />
                  </div>
                </div>
                <p className="mt-1.5 truncate text-[11px] text-[#697C70]/90 dark:text-[#98AA9D]">
                  {card.detail}
                </p>
                <div className="mt-2 flex items-center gap-1 text-[11px] font-semibold text-[#697C70] opacity-0 transition-opacity group-hover:opacity-100 dark:text-[#B3C9D6]">
                  Open report <ArrowRight className="h-3 w-3" />
                </div>
              </motion.button>
            ))}
          </div>

          {/* Navigation Tabs */}
          <nav
            aria-label="Admin dashboard sections"
            className="mb-7 rounded-2xl border border-slate-200 bg-white/80 p-2 shadow-sm dark:border-white/10 dark:bg-white/[0.03]"
          >
            <div className="flex gap-1.5 overflow-x-auto pb-1 no-scrollbar">
              {dashboardTabs.map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => selectTab(tab)}
                  aria-current={activeTab === tab ? 'page' : undefined}
                  className={`rounded-xl px-3.5 py-2.5 text-xs font-bold uppercase tracking-wider transition-all whitespace-nowrap ${
                    activeTab === tab
                      ? 'bg-gradient-to-r from-primary-500 to-primary-700 text-white shadow-md shadow-primary-700/20'
                      : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-white'
                  }`}
                >
                  {tab.replace(/-/g, ' ')}
                  {tab === 'moderation' && moderationQueue.length > 0 && (
                    <span
                      className={`ml-1.5 rounded-full px-1.5 py-0.5 text-xs ${activeTab === tab ? 'bg-white/20' : 'bg-primary-100 text-primary-800 dark:bg-primary-500/15 dark:text-primary-200'}`}
                    >
                      {moderationQueue.length}
                    </span>
                  )}
                </button>
              ))}
            </div>
          </nav>

          {/* Tab Content */}
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={activeTab}
          initial={{ opacity: shouldReduceMotion ? 1 : 0, x: shouldReduceMotion ? 0 : 10 }}
            animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: shouldReduceMotion ? 1 : 0, x: shouldReduceMotion ? 0 : -10 }}
          transition={{ duration: shouldReduceMotion ? 0 : 0.2 }}
            className="space-y-6"
          >
            {activeTab === 'overview' && (
                <div className="space-y-6">
                  <section>
                    <div className="mb-3 flex items-end justify-between gap-3">
                      <div>
                        <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                          Operations at a glance
                        </h2>
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                          Jump directly to active review work and platform signals.
                        </p>
                      </div>
                      <span className="hidden items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400 sm:inline-flex">
                        <Clock3 className="h-3.5 w-3.5" /> Updated in real time
                      </span>
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                      {reviewCards.map((card, index) => (
                        <motion.button
                          type="button"
                          key={card.label}
                          onClick={() => selectTab(card.tab)}
                          {...fadeUp}
                          transition={{ ...fadeUp.transition, delay: index * 0.04 }}
                          className="glass-card group rounded-2xl border border-slate-200/80 p-4 text-left transition-all hover:-translate-y-0.5 hover:border-primary-300 dark:border-white/10 sm:p-5"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                                {card.label}
                              </p>
                              <p
                                className={`mt-2 text-3xl font-extrabold tracking-tight ${card.color}`}
                              >
                                {card.value}
                              </p>
                              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                                {card.description}
                              </p>
                            </div>
                            <card.icon className={`h-5 w-5 shrink-0 ${card.color}`} />
                          </div>
                          <div className="mt-3 flex items-center gap-1 text-xs font-bold uppercase tracking-wider text-slate-400 transition-colors group-hover:text-primary-600 dark:group-hover:text-primary-300">
                            View queue <ArrowRight className="h-3 w-3" />
                          </div>
                        </motion.button>
                      ))}
                    </div>
                  </section>

                  <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
                    <section className="glass-card rounded-2xl border border-slate-200/80 p-5 dark:border-white/10 sm:p-6">
                      <div className="mb-4 flex items-center justify-between gap-3">
                        <div>
                          <h2 className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-white">
                            <Shield className="h-4 w-4 text-primary-600 dark:text-primary-300" /> Priority moderation
                          </h2>
                          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                            Recent items awaiting an administrator decision.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => selectTab('moderation')}
                          className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-primary-700 hover:text-primary-800 dark:text-primary-300 dark:hover:text-primary-200"
                        >
                          Open queue <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div className="space-y-2.5">
                        {moderationQueue.slice(0, 4).map((item) => (
                          <div
                            key={item.id}
                            className="flex items-start justify-between gap-3 rounded-xl border border-slate-200/80 bg-white/50 p-3 dark:border-white/10 dark:bg-white/[0.03]"
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs font-bold text-slate-700 dark:bg-white/10 dark:text-slate-200">
                                  {item.anonymous_id || 'Anonymous peer'}
                                </span>
                                <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                                  {item.content_type?.replace(/_/g, ' ') || 'content'}
                                </span>
                              </div>
                              <p className="mt-1.5 line-clamp-2 text-xs text-slate-600 dark:text-slate-300">
                                {item.ai_reason || item.content_text || 'Content needs review.'}
                              </p>
                            </div>
                            <span
                              className={`shrink-0 rounded-full px-2 py-1 text-xs font-bold uppercase ${item.ai_severity === 'HIGH' ? 'bg-soot-100 text-soot-700 dark:bg-soot-500/15 dark:text-soot-300' : 'bg-mist-100 text-mist-700 dark:bg-mist-500/15 dark:text-mist-300'}`}
                            >
                              {item.ai_severity || 'Review'}
                            </span>
                          </div>
                        ))}
                        {moderationQueue.length === 0 && (
                          <p className="rounded-xl bg-eucalyptus-50 px-4 py-7 text-center text-sm text-eucalyptus-700 dark:bg-eucalyptus-500/10 dark:text-eucalyptus-300">
                            No pending moderation items. The queue is clear.
                          </p>
                        )}
                      </div>
                    </section>

                    <section className="glass-card rounded-2xl border border-slate-200/80 p-5 dark:border-white/10 sm:p-6">
                      <div className="mb-4 flex items-center justify-between gap-3">
                        <div>
                          <h2 className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-white">
                            <Activity className="h-4 w-4 text-eucalyptus-600" /> Recent platform
                            activity
                          </h2>
                          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                            Audit trail for administration and safety actions.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => selectTab('audit-logs')}
                          className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-primary-700 hover:text-primary-800 dark:text-primary-300 dark:hover:text-primary-200"
                        >
                          View audit <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div className="space-y-2.5">
                        {auditLogs.slice(0, 4).map((entry, index) => (
                          <div
                            key={entry.id || `${entry.action}-${index}`}
                            className="flex items-start gap-3 rounded-xl border border-slate-200/80 bg-white/50 p-3 dark:border-white/10 dark:bg-white/[0.03]"
                          >
                            <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-eucalyptus-500/10 text-eucalyptus-600 dark:text-eucalyptus-300">
                              <FileText className="h-4 w-4" />
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-xs font-bold text-slate-800 dark:text-slate-100">
                                {entry.action || 'Platform activity'}
                              </p>
                              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                                {entry.target_type
                                  ? `${entry.target_type}${entry.target_id ? ` #${entry.target_id}` : ''} Â· `
                                  : ''}
                                {entry.created_at
                                  ? new Date(entry.created_at).toLocaleString()
                                  : 'Recent'}
                              </p>
                            </div>
                            {entry.severity && (
                              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-600 dark:bg-white/10 dark:text-slate-300">
                                {entry.severity}
                              </span>
                            )}
                          </div>
                        ))}
                        {auditLogs.length === 0 && (
                          <p className="rounded-xl bg-slate-100/80 px-4 py-7 text-center text-sm text-slate-500 dark:bg-white/5 dark:text-slate-400">
                            No audit activity is available yet.
                          </p>
                        )}
                      </div>
                    </section>
                  </div>

                  <section className="glass-card rounded-2xl border border-slate-200/80 p-5 dark:border-white/10 sm:p-6">
                    <div className="mb-4 flex items-center justify-between gap-3">
                      <div>
                        <h2 className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-white">
                          <AlertTriangle className="h-4 w-4 text-mist-600" /> Latest violations
                        </h2>
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                          Recent pseudonymized safety signals.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-3">
                        <label className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
                          Severity
                          <select
                            value={violationsSeverityFilter}
                            onChange={(event) => setViolationsSeverityFilter(event.target.value)}
                            className="input-field py-1 text-xs"
                            aria-label="Filter latest violations by severity"
                          >
                            <option value="ALL">All</option>
                            <option value="HIGH">High</option>
                            <option value="MEDIUM">Medium</option>
                            <option value="LOW">Low</option>
                          </select>
                        </label>
                        <button
                          type="button"
                          onClick={() => selectTab('violations')}
                          className="inline-flex items-center gap-1 text-xs font-bold text-primary-700 hover:text-primary-800 dark:text-primary-300 dark:hover:text-primary-200"
                        >
                          All violations <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                      {filteredViolations.slice(0, 4).map((v) => (
                        <div
                          key={v.id}
                          className="flex items-center justify-between gap-3 rounded-xl border border-slate-200/80 p-3 dark:border-white/10"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-mono text-xs font-bold text-slate-800 dark:text-slate-100">
                              {v.anonymous_id || 'Anonymous peer'}
                            </p>
                            <p className="mt-1 truncate text-xs text-slate-500 dark:text-slate-400">
                              {v.violation_type || 'Potential Red Flag'}
                            </p>
                          </div>
                          <span
                            className={`shrink-0 rounded-full px-2 py-1 text-xs font-bold ${
                              String(v.severity).toUpperCase() === 'HIGH'
                                ? 'bg-soot-100 text-soot-600 dark:bg-soot-500/15 dark:text-soot-300'
                                : String(v.severity).toUpperCase() === 'LOW'
                                  ? 'bg-eucalyptus-100 text-eucalyptus-700 dark:bg-eucalyptus-500/15 dark:text-eucalyptus-300'
                                  : 'bg-mist-100 text-mist-700 dark:bg-mist-500/15 dark:text-mist-300'
                            }`}
                          >
                            {v.severity || 'MEDIUM'}
                          </span>
                        </div>
                      ))}
                      {filteredViolations.length === 0 && (
                        <p className="col-span-full rounded-xl bg-slate-100/80 px-4 py-7 text-center text-sm text-slate-500 dark:bg-white/5 dark:text-slate-400">
                          {violations.length === 0
                            ? 'No violations reported. Safety activity will appear here.'
                            : 'No violations match this severity.'}
                        </p>
                      )}
                    </div>
                  </section>
                </div>
              )}

              {activeTab === 'wellbeing' && canViewMoodTrends && (
              <section className="space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h2 className="text-xl font-bold flex items-center gap-2">
                      <HeartPulse className="w-5 h-5 text-soot-600" /> Department Wellbeing Trends
                    </h2>
                    <p className="text-sm text-surface-500 mt-1">Anonymized daily averages for the last 30 days. Individual check-ins and notes are never shown.</p>
                  </div>
                  <button
                    type="button"
                    onClick={fetchMoodTrends}
                    disabled={moodLoading}
                    className="btn-secondary inline-flex items-center gap-2"
                    aria-label="Refresh wellbeing trends"
                  >
                    <RefreshCw className={`w-4 h-4 ${moodLoading ? 'animate-spin' : ''}`} /> Refresh
                  </button>
                </div>

                {moodLoading ? (
                  <div className="glass-card py-16 text-center text-surface-500">Loading department trends...</div>
                ) : moodError ? (
                  <div className="glass-card p-8 text-center">
                    <p className="text-sm text-soot-600 mb-4">{moodError}</p>
                    <button type="button" onClick={fetchMoodTrends} className="btn-primary">Retry</button>
                  </div>
                ) : Object.keys(moodTrends).length === 0 ? (
                  <div className="glass-card py-16 text-center text-surface-500">No aggregated check-ins are available for the last 30 days.</div>
                ) : (
                  <div className="space-y-5">
                    {Object.entries(moodTrends).map(([department, entries]) => {
                      const totalCheckIns = entries.reduce((total, entry) => total + Number(entry.check_in_count || 0), 0);
                      const avgDeptMood = entries.length
                        ? (entries.reduce((sum, entry) => sum + Number(entry.avg_score || 0), 0) / entries.length).toFixed(1)
                        : '—';
                      return (
                      <div key={department} className="glass-card min-w-0 rounded-2xl border border-slate-200/80 p-5 dark:border-white/10 sm:p-6">
                        <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
                          <div>
                            <h3 className="font-bold text-surface-900 dark:text-white">{department || 'Unassigned department'}</h3>
                            <p className="text-xs text-surface-500">30-day anonymized wellbeing average (1 = Very Low, 5 = Excellent)</p>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="rounded-full bg-primary-500/10 px-3 py-1 text-xs font-bold text-primary-700 dark:text-primary-300">
                              Avg {avgDeptMood} / 5
                            </span>
                            <span className="rounded-full bg-slate-100 dark:bg-white/5 px-3 py-1 text-xs font-mono text-surface-500">
                              {totalCheckIns} check-ins
                            </span>
                          </div>
                        </div>
                        <div className="h-56 min-w-0 sm:h-64">
                          <ResponsiveContainer width="100%" height="100%">
                            <AreaChart data={entries} margin={{ top: 8, right: 16, left: -12, bottom: 2 }}>
                              <defs>
                                <linearGradient id={`admin-mood-fill-${department.replace(/[^a-zA-Z0-9]/g, '')}`} x1="0" y1="0" x2="0" y2="1">
                                  <stop offset="0%" stopColor="#98AA9D" stopOpacity={0.35} />
                                  <stop offset="100%" stopColor="#B3C9D6" stopOpacity={0.04} />
                                </linearGradient>
                              </defs>
                              <CartesianGrid strokeDasharray="3 4" vertical={false} stroke="rgba(99,102,241,0.14)" />
                              <ReferenceLine y={3} stroke="rgba(148,163,184,0.45)" strokeDasharray="3 3" />
                              <XAxis dataKey="date" tickFormatter={date => String(date).slice(5, 10)} axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                              <YAxis domain={[1, 5]} ticks={[1, 2, 3, 4, 5]} axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                              <Tooltip
                                contentStyle={{ borderRadius: '12px', border: '1px solid rgba(99,102,241,0.2)', backgroundColor: 'rgba(15,23,42,0.92)', color: '#f8fafc', fontSize: '12px' }}
                                formatter={(value, _name, props) => [
                                  `${Number(value).toFixed(1)} / 5 (${props.payload?.participant_count || 0} students)`,
                                  'Avg Mood',
                                ]}
                              />
                              <Area
                                type="monotone"
                                dataKey="avg_score"
                                stroke="#697C70"
                                strokeWidth={3}
                                fill={`url(#admin-mood-fill-${department.replace(/[^a-zA-Z0-9]/g, '')})`}
                                dot={{ r: 4, fill: '#697C70', stroke: '#F2EFE2', strokeWidth: 2 }}
                                activeDot={{ r: 6, fill: '#B3C9D6', stroke: '#2D3536', strokeWidth: 2 }}
                                isAnimationActive={!shouldReduceMotion}
                                animationDuration={shouldReduceMotion ? 0 : 800}
                              />
                            </AreaChart>
                          </ResponsiveContainer>
                        </div>
                      </div>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {activeTab === 'users' && (
              <div className="glass-card overflow-hidden">
                <div className="p-4 border-b border-surface-100 dark:border-surface-800">
                  <input
                    type="text"
                    placeholder="Search by Anonymous ID or Email..."
                    className="input-field w-full md:w-96"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[760px] text-left">
                    <thead className="bg-surface-50 dark:bg-surface-800/50 text-xs uppercase tracking-widest font-bold text-surface-500">
                      <tr>
                        <th className="px-6 py-4">Anonymous ID</th>
                        <th className="px-6 py-4">Email</th>
                        <th className="px-6 py-4">Role</th>
                        <th className="px-6 py-4">Status</th>
                        <th className="px-6 py-4">Joined</th>
                        <th className="px-6 py-4">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-surface-100 dark:divide-surface-800">
                      {filteredUsers.map(u => (
                        <tr key={u.id} className="text-sm hover:bg-surface-50 dark:hover:bg-surface-800/30 transition-colors">
                          <td className="px-6 py-4 font-mono font-bold text-primary-600">{u.anonymous_id || 'N/A'}</td>
                          <td className="px-6 py-4 text-surface-600 dark:text-surface-400">{u.email}</td>
                          <td className="px-6 py-4">
                            <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${
                              u.role === 'student'
                                ? 'bg-mist-100 text-mist-700 dark:bg-mist-500/15 dark:text-mist-300'
                                : 'bg-primary-100 text-primary-700 dark:bg-primary-500/15 dark:text-primary-300'
                            }`}>
                              {u.role}
                            </span>
                          </td>
                          <td className="px-6 py-4">
                            <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${
                              u.is_locked
                                ? 'bg-soot-100 text-soot-700 dark:bg-soot-500/15 dark:text-soot-300'
                                : 'bg-eucalyptus-100 text-eucalyptus-700 dark:bg-eucalyptus-500/15 dark:text-eucalyptus-300'
                            }`}>
                              {u.is_locked ? 'LOCKED' : 'ACTIVE'}
                            </span>
                          </td>
                          <td className="px-6 py-4 text-surface-500 text-xs">
                            {new Date(u.created_at).toLocaleDateString()}
                          </td>
                          <td className="px-6 py-4 flex items-center gap-2">
                            {u.role === 'super_admin' || (u.role === 'admin' && user?.role !== 'super_admin') ? (
                              <span className="text-xs font-bold text-surface-500">{u.role.toUpperCase()}</span>
                            ) : (
                              <select
                                className="bg-transparent text-xs font-bold text-surface-600 outline-none cursor-pointer"
                                value={u.role}
                                onChange={(e) => handleUpdateRole(u.id, e.target.value)}
                              >
                                <option value="student">STUDENT</option>
                                <option value="faculty">FACULTY</option>
                                {user?.role === 'super_admin' && <option value="admin">ADMIN</option>}
                              </select>
                            )}
                            {u.is_locked ? (
                              <button
                                onClick={() => handleUnlockUser(u.id)}
                                className="text-xs font-bold bg-eucalyptus-100 text-eucalyptus-600 px-2 py-1 rounded hover:bg-eucalyptus-200 transition-colors"
                              >
                                Unlock
                              </button>
                            ) : null}
                            {u.role === 'student' && (
                              <button
                                type="button"
                                onClick={() => handleOverrideBehaviorScore(u.id)}
                                className="text-xs font-bold bg-slate-100 text-slate-700 px-2 py-1 rounded hover:bg-slate-200 dark:bg-white/10 dark:text-slate-200 transition-colors"
                              >
                                Override Score
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {activeTab === 'violations' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-lg font-bold text-surface-900 dark:text-white">Violation Records</h2>
                  <label className="flex items-center gap-2 text-sm font-semibold text-surface-600 dark:text-surface-300">
                    Severity
                    <select
                      value={violationsSeverityFilter}
                      onChange={(event) => setViolationsSeverityFilter(event.target.value)}
                      className="input-field text-sm"
                      aria-label="Filter violations by severity"
                    >
                      <option value="ALL">All</option>
                      <option value="HIGH">High</option>
                      <option value="MEDIUM">Medium</option>
                      <option value="LOW">Low</option>
                    </select>
                  </label>
                </div>
                <div className="glass-card overflow-hidden">
                  <div className="overflow-x-auto">
                  <table className="w-full min-w-[640px] text-left">
                    <thead className="bg-surface-50 dark:bg-surface-800/50 text-xs uppercase tracking-widest font-bold text-surface-500">
                      <tr>
                        <th className="px-6 py-4">User</th>
                        <th className="px-6 py-4">Type</th>
                        <th className="px-6 py-4">Severity</th>
                        <th className="px-6 py-4">Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-surface-100 dark:divide-surface-800">
                      {filteredViolations.map(v => (
                        <tr key={v.id} className="text-sm transition-colors hover:bg-surface-50 dark:hover:bg-surface-800/30">
                          <td className="px-6 py-4 font-mono font-bold text-surface-900 dark:text-white">{v.anonymous_id}</td>
                          <td className="px-6 py-4 text-surface-600 dark:text-surface-400">{v.violation_type || 'Moderate Content'}</td>
                          <td className="px-6 py-4">
                            <span className={`text-xs font-bold px-2 py-0.5 rounded-full italic ${
                              String(v.severity).toUpperCase() === 'HIGH'
                                ? 'bg-soot-100 text-soot-700 dark:bg-soot-500/15 dark:text-soot-300'
                                : String(v.severity).toUpperCase() === 'LOW'
                                  ? 'bg-eucalyptus-100 text-eucalyptus-700 dark:bg-eucalyptus-500/15 dark:text-eucalyptus-300'
                                  : 'bg-mist-100 text-mist-700 dark:bg-mist-500/15 dark:text-mist-300'
                            }`}>
                              {v.severity}
                            </span>
                          </td>
                          <td className="px-6 py-4 text-surface-500 font-mono text-xs">{new Date(v.created_at).toLocaleString()}</td>
                        </tr>
                      ))}
                      {filteredViolations.length === 0 && (
                        <tr>
                          <td colSpan="4" className="px-6 py-10 text-center text-sm text-surface-500">
                            {violations.length === 0 ? 'No violation records found.' : 'No violations match this severity.'}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'moderation' && (
              <div className="space-y-8">
                {/* Moderation Queue */}
                <section>
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                    <h2 className="text-xl font-bold flex items-center gap-2">
                      <Shield className="w-6 h-6 text-primary-500" /> Unified Moderation Queue
                    </h2>
                    <div className="flex flex-wrap items-center gap-3">
                      <label className="flex items-center gap-2 text-sm font-semibold text-surface-600 dark:text-surface-300">
                        Source
                        <select
                          value={sourceFilter}
                          onChange={(e) => setSourceFilter(e.target.value)}
                          className="input-field text-sm"
                          aria-label="Filter moderation queue by source module"
                        >
                          <option value="ALL">All sources</option>
                          {(moderationFacets.sources || []).map((source) => (
                            <option key={source.content_type} value={source.content_type}>
                              {source.content_type.replace(/_/g, ' ')} ({source.count})
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="flex items-center gap-2 text-sm font-semibold text-surface-600 dark:text-surface-300">
                        Severity
                        <select
                          value={severityFilter}
                          onChange={(e) => setSeverityFilter(e.target.value)}
                          className="input-field text-sm"
                          aria-label="Filter moderation queue by severity"
                        >
                          <option value="ALL">All severities</option>
                          <option value="HIGH">High</option>
                          <option value="MEDIUM">Medium</option>
                          <option value="LOW">Low</option>
                        </select>
                      </label>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 gap-4">
                    {filteredModerationQueue.map(item => (
                      <div key={item.id} className="glass-card p-6 flex flex-col md:flex-row justify-between gap-6 border-l-4 border-l-primary-500">
                        <div className="flex-1">
                          <div className="flex items-center gap-3 mb-3">
                            <span className="font-mono font-bold text-surface-900 dark:text-white bg-surface-100 dark:bg-surface-800 px-2 py-1 rounded">{item.anonymous_id}</span>
                            <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-surface-100 text-surface-600 uppercase tracking-widest">{item.content_type}</span>
                            <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${
                              String(item.ai_severity).toUpperCase() === 'HIGH'
                                ? 'bg-soot-100 text-soot-600'
                                : String(item.ai_severity).toUpperCase() === 'LOW'
                                  ? 'bg-eucalyptus-100 text-eucalyptus-700'
                                  : 'bg-mist-100 text-mist-700'
                            }`}>{item.ai_severity}</span>
                          </div>
                          <p className="text-surface-700 dark:text-surface-300 italic mb-4">&ldquo;{item.content_text}&rdquo;</p>
                          <p className="text-xs text-surface-500">AI Reason: <span className="font-semibold">{item.ai_reason}</span></p>
                        </div>
                        <div className="flex items-center gap-2">
                          <button onClick={() => handleModerationAction(item.id, 'approve')} className="p-2 bg-eucalyptus-100 text-eucalyptus-600 rounded-lg hover:bg-eucalyptus-200 transition-colors" title="Approve">
                            <Check className="w-5 h-5" />
                          </button>
                          <button onClick={() => handleModerationAction(item.id, 'reject')} className="p-2 bg-soot-100 text-soot-600 rounded-lg hover:bg-soot-200 transition-colors" title="Reject">
                            <X className="w-5 h-5" />
                          </button>
                          <button onClick={() => handleModerationAction(item.id, 'escalate')} className="p-2 bg-soot-100 text-soot-700 rounded-lg hover:bg-soot-200 dark:bg-soot-500/15 dark:text-soot-300 dark:hover:bg-soot-500/25 transition-colors" title="Escalate & Suspend">
                            <ArrowUpCircle className="w-5 h-5" />
                          </button>
                        </div>
                      </div>
                    ))}
                    {filteredModerationQueue.length === 0 && (
                      <div className="glass-card p-12 text-center text-surface-500">
                        {moderationQueue.length === 0 ? 'Queue is empty. Everything looks safe!' : 'No items match this severity filter.'}
                      </div>
                    )}
                  </div>
                </section>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                  {/* Escalation History */}
                  <section>
                    <h2 className="text-lg font-bold mb-4">Escalation History</h2>
                    <div className="glass-card overflow-hidden">
                      <div className="overflow-x-auto">
                        <table className="w-full min-w-[600px] text-left text-sm">
                          <thead className="bg-surface-50 dark:bg-surface-800/50 text-xs font-bold text-surface-500 border-b border-surface-100 dark:border-surface-800">
                            <tr>
                              <th className="px-4 py-3">ID</th>
                              <th className="px-4 py-3">Level</th>
                              <th className="px-4 py-3">Reason</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-surface-100 dark:divide-surface-800">
                            {escalations.slice(0, 10).map(e => (
                              <tr key={e.id}>
                                <td className="px-4 py-3 font-mono">{e.anonymous_id}</td>
                                <td className="px-4 py-3">
                                  <span className={`text-xs font-bold px-2 py-0.5 rounded-full uppercase ${
                                    e.level === 'suspension' || e.level === 'identity_reveal' ? 'bg-soot-100 text-soot-600' : 'bg-mist-100 text-mist-600'
                                  }`}>{e.level}</span>
                                </td>
                                <td className="px-4 py-3 text-xs text-surface-600">{e.reason}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </section>

                  {/* Behavior Monitoring */}
                  <section>
                    <h2 className="text-lg font-bold mb-4 text-soot-600 flex items-center gap-2">
                      <AlertTriangle className="w-5 h-5" /> Low Behavior Scores
                    </h2>
                    <div className="space-y-3">
                      {lowScoreUsers.map(u => (
                        <div key={u.user_id} className="glass-card p-4 flex items-center justify-between border-r-4 border-r-soot-500">
                          <div>
                            <p className="font-bold text-surface-900 dark:text-white">{u.anonymous_id}</p>
                            <p className="text-xs text-soot-600 font-bold">Score: {u.behavior_score}</p>
                          </div>
                          <button 
                            onClick={() => handleRevealIdentity(u.user_id)}
                            className="p-2 bg-surface-100 dark:bg-surface-800 text-surface-600 hover:text-soot-600 transition-colors rounded-lg"
                            title="Reveal Identity (Dual Approval)"
                          >
                            <Eye className="w-5 h-5" />
                          </button>
                        </div>
                      ))}
                      {lowScoreUsers.length === 0 && (
                        <p className="text-center text-sm text-surface-500 py-10 glass-card">All users are well-behaved.</p>
                      )}
                    </div>
                  </section>
                </div>
              </div>
            )}

            {activeTab === 'trust' && (
              <section className="glass-card overflow-hidden">
                <div className="border-b border-surface-200 p-5 dark:border-surface-800">
                  <h2 className="font-bold text-surface-900 dark:text-white">Community Badge Tiers</h2>
                  <p className="mt-1 text-xs text-surface-500">Numeric trust scores are private to the matching engine; this view shows badge tiers only.</p>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-surface-100 p-4 dark:border-surface-800">
                  <p className="text-sm font-semibold text-surface-600 dark:text-surface-300">Filter community members by badge</p>
                  <label className="flex items-center gap-2 text-sm font-semibold text-surface-600 dark:text-surface-300">
                    Badge tier
                    <select
                      value={badgeTierFilter}
                      onChange={(event) => setBadgeTierFilter(event.target.value)}
                      className="input-field text-sm"
                      aria-label="Filter users by community badge tier"
                    >
                      <option value="ALL">All tiers</option>
                      <option value="bronze">Bronze</option>
                      <option value="silver">Silver</option>
                      <option value="gold">Gold</option>
                      <option value="platinum">Platinum</option>
                    </select>
                  </label>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[600px] text-left text-sm">
                    <thead className="bg-surface-50 text-xs uppercase text-surface-500 dark:bg-surface-800"><tr><th className="p-4">Anonymous ID</th><th className="p-4">Badge</th><th className="p-4">Department</th></tr></thead>
                    <tbody>
                      {filteredBadgeUsers.map((account, idx) => (
                        <tr key={`${account.id}-${account.anonymous_id || idx}-${account.badge_tier}`} className="border-t border-surface-100 dark:border-surface-800">
                          <td className="p-4 font-mono">{account.anonymous_id || 'N/A'}</td>
                          <td className="p-4"><BadgeDisplay tier={getBadgeTier(account.badge_tier)} size="sm" /></td>
                          <td className="p-4">{account.department || 'Unassigned'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {filteredBadgeUsers.length === 0 && (
                    <p className="p-8 text-center text-sm text-surface-500">
                      {studentBadgeUsers.length === 0 ? 'No student badges available.' : 'No students have this badge tier yet.'}
                    </p>
                  )}
                </div>
              </section>
            )}
            {activeTab === 'escalations' && (
              <div className="glass-card overflow-hidden">
                <div className="p-4 border-b border-surface-100 dark:border-surface-800 bg-surface-50/50 dark:bg-surface-800/20 flex justify-between items-center">
                  <h3 className="font-bold text-surface-900 dark:text-white flex items-center gap-2">
                    <ArrowUpCircle className="w-5 h-5 text-soot-600" /> Escalation Records
                  </h3>
                  <label className="flex items-center gap-2 text-sm font-semibold text-surface-600 dark:text-surface-300">
                    Level
                    <select
                      value={escalationLevelFilter}
                      onChange={(event) => setEscalationLevelFilter(event.target.value)}
                      className="input-field text-sm"
                      aria-label="Filter escalations by level"
                    >
                      <option value="ALL">All Levels</option>
                      {escalationLevels.map((level) => {
                        const labelMap = {
                          warning: 'Warnings',
                          removal: 'Removal',
                          suspension: 'Suspension',
                          identity_reveal: 'Identity Reveal',
                        };
                        return (
                          <option key={level} value={level}>
                            {labelMap[level.toLowerCase()] || level.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())}
                          </option>
                        );
                      })}
                    </select>
                  </label>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[760px] text-left">
                    <thead className="bg-surface-50 dark:bg-surface-800/50 text-xs uppercase tracking-widest font-bold text-surface-500">
                      <tr>
                        <th className="px-6 py-4">ID</th>
                        <th className="px-6 py-4">User</th>
                        <th className="px-6 py-4">Level</th>
                        <th className="px-6 py-4">Reason</th>
                        <th className="px-6 py-4">Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-surface-100 dark:divide-surface-800">
                      {filteredEscalations.map(e => (
                        <tr key={e.id} className="text-sm transition-colors hover:bg-surface-50 dark:hover:bg-surface-800/30">
                          <td className="px-6 py-4 font-mono text-xs text-surface-500">{e.id}</td>
                          <td className="px-6 py-4 font-mono font-bold text-surface-900 dark:text-white">{e.anonymous_id || `User ${e.user_id}`}</td>
                          <td className="px-6 py-4">
                            <span className={`text-xs font-bold px-2 py-0.5 rounded-full uppercase ${
                              e.level === 'suspension' || e.level === 'identity_reveal' ? 'bg-soot-100 text-soot-600' : 'bg-mist-100 text-mist-600'
                            }`}>{e.level}</span>
                          </td>
                          <td className="px-6 py-4 text-surface-600 dark:text-surface-400">{e.reason}</td>
                          <td className="px-6 py-4 text-surface-500 font-mono text-xs">{new Date(e.created_at).toLocaleString()}</td>
                        </tr>
                      ))}
                      {filteredEscalations.length === 0 && (
                        <tr>
                          <td colSpan="5" className="px-6 py-10 text-center text-surface-500">
                            {escalations.length === 0 ? 'No escalations found.' : 'No escalations match this level.'}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {adminSectionError && ['complaints', 'appeals', 'repeat-offenders', 'security', 'rules', 'policy-review'].includes(activeTab) && (
              <div role="alert" className="rounded-lg border border-soot-200 bg-soot-50 p-3 text-sm text-soot-700 dark:border-soot-800 dark:bg-soot-950/30 dark:text-soot-300">{adminSectionError}</div>
            )}

            {adminSectionLoading && ['complaints', 'appeals', 'repeat-offenders', 'security', 'rules', 'policy-review'].includes(activeTab) && (
              <div className="glass-card p-8 text-center text-surface-500">Loading Higher Authority data...</div>
            )}

            {activeTab === 'complaints' && !adminSectionLoading && (
              <div className="space-y-6">
                {revealedComplaintIdentity && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-mist-400 bg-mist-100/60 p-4 text-sm text-mist-900 dark:border-mist-700/60 dark:bg-mist-950/30 dark:text-mist-200">
                    <div>
                      <p className="font-bold">Approved Identity Reveal{revealedComplaintIdentity.complaint_id ? ` Â· Case #${revealedComplaintIdentity.complaint_id}` : ''}</p>
                      <p className="mt-0.5 font-mono text-xs">Real Account Email: {revealedComplaintIdentity.email || 'Account unavailable'}</p>
                    </div>
                    <button type="button" onClick={() => setRevealedComplaintIdentity(null)} className="btn-secondary text-xs">Dismiss</button>
                  </div>
                )}

                <section className="space-y-4">
                  <h2 className="text-lg font-bold text-surface-900 dark:text-white">Pending Identity-Reveal Approvals</h2>
                  {pendingComplaintReveals.map(request => (
                    <div key={request.record_id} className="glass-card flex flex-wrap items-center justify-between gap-4 p-4">
                      <div>
                        <p className="font-semibold">
                          Complaint #{request.complaint_id}
                          {request.reported_anonymous_id ? ` Â· Target ${request.reported_anonymous_id}` : ''}
                        </p>
                        {request.requested_by_anonymous_id && (
                          <p className="mt-0.5 text-xs text-surface-500">Requested by {request.requested_by_anonymous_id}</p>
                        )}
                        <p className="mt-1 text-xs text-surface-500">Justification: {request.justification}</p>
                      </div>
                      <button type="button" onClick={() => approveComplaintReveal(request.record_id)} className="btn-secondary inline-flex items-center gap-2"><Eye className="h-4 w-4" /> Approve as second admin</button>
                    </div>
                  ))}
                  {pendingComplaintReveals.length === 0 && <p className="text-sm text-surface-500">No pending identity reveals.</p>}
                </section>

                <section className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h2 className="text-lg font-bold text-surface-900 dark:text-white">Escalated Complaints</h2>
                    <label className="flex items-center gap-2 text-sm font-semibold text-surface-600 dark:text-surface-300">
                      Category
                      <select
                        value={complaintCategoryFilter}
                        onChange={(event) => setComplaintCategoryFilter(event.target.value)}
                        className="input-field text-sm"
                        aria-label="Filter escalated complaints by category"
                      >
                        <option value="ALL">All categories</option>
                        {complaintCategories.map((category) => (
                          <option key={category} value={category}>{category.replace(/_/g, ' ')}</option>
                        ))}
                      </select>
                    </label>
                  </div>
                  {filteredEscalatedComplaints.map(item => (
                    <article key={item.id} className="glass-card space-y-4 border-l-4 border-l-mist-500 p-5">
                      <header className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <p className="font-semibold capitalize">{String(item.category || 'other').replace(/_/g, ' ')} Â· Case #{item.id}</p>
                          <p className="mt-1 text-xs text-surface-500">Reporter {item.reporter_anonymous_id} Â· Reported {item.reported_anonymous_id || 'content'}</p>
                        </div>
                        <span className="rounded-full bg-mist-100 px-2.5 py-1 text-xs font-semibold text-mist-800 dark:bg-mist-900/40 dark:text-mist-200">{item.priority === 'high' ? 'High Priority' : item.is_flagged ? 'Priority review' : 'Escalated'}</span>
                      </header>
                      <p className="whitespace-pre-wrap text-sm text-surface-700 dark:text-surface-300">{item.reason}</p>
                      {item.evidence_ref && <p className="text-xs text-surface-500">Evidence: {item.evidence_ref}</p>}
                      {item.faculty_note && <p className="rounded-lg bg-surface-50 p-3 text-xs text-surface-600 dark:bg-surface-800/60 dark:text-surface-300">Faculty escalation note: {item.faculty_note}</p>}
                      <textarea rows={2} maxLength={1000} value={complaintNotes[item.id] || ''} onChange={event => setComplaintNotes(current => ({ ...current, [item.id]: event.target.value }))} placeholder="Resolution or rejection note (10+ characters)" className="w-full rounded-lg border border-surface-200 bg-white p-3 text-sm dark:border-surface-700 dark:bg-surface-950" />
                      <div className="flex flex-wrap gap-2">
                        <button type="button" onClick={() => resolveEscalatedComplaint(item.id, 'resolve')} className="btn-primary inline-flex items-center gap-2"><Check className="h-4 w-4" /> Resolve</button>
                        <button type="button" onClick={() => resolveEscalatedComplaint(item.id, 'reject')} className="btn-secondary inline-flex items-center gap-2"><X className="h-4 w-4" /> Reject</button>
                        {item.reported_anonymous_id && (
                          <button
                            type="button"
                            onClick={() => requestComplaintReveal(item.id)}
                            disabled={(complaintJustifications[item.id] || '').trim().length < 20}
                            className="btn-secondary inline-flex items-center gap-2 disabled:opacity-50"
                          >
                            <Eye className="h-4 w-4 text-primary-500" /> Request Identity Reveal
                          </button>
                        )}
                        <button type="button" onClick={() => loadComplaintAudit(item.id)} className="btn-secondary inline-flex items-center gap-2"><History className="h-4 w-4" /> Load permanent history</button>
                      </div>
                      {item.reported_anonymous_id && (
                        <textarea
                          rows={2}
                          maxLength={1000}
                          value={complaintJustifications[item.id] || ''}
                          onChange={event => setComplaintJustifications(current => ({ ...current, [item.id]: event.target.value }))}
                          placeholder="Identity reveal justification (20+ characters; requires secondary admin approval)"
                          className="w-full rounded-lg border border-surface-200 bg-white p-3 text-sm dark:border-surface-700 dark:bg-surface-950"
                        />
                      )}
                      {complaintAudits[item.id] && (
                        <ol className="space-y-2 border-t border-surface-200 pt-4 dark:border-surface-700">
                          {complaintAudits[item.id].map(entry => (
                            <li key={entry.id} className="text-xs text-surface-600 dark:text-surface-300">
                              <strong>{entry.action}</strong> Â· {entry.actor_anonymous_id ? `${entry.actor_anonymous_id} (${entry.actor_role || 'user'})` : `${entry.actor_role || 'actor'} #${entry.actor_id || 'system'}`} Â· {new Date(entry.created_at).toLocaleString()} Â· {JSON.stringify(entry.details)}
                            </li>
                          ))}
                          {complaintAudits[item.id].length === 0 && <li className="text-xs text-surface-500">No history records yet.</li>}
                        </ol>
                      )}
                    </article>
                  ))}
                  {filteredEscalatedComplaints.length === 0 && (
                    <div className="glass-card p-10 text-center text-surface-500">
                      {escalatedComplaints.length === 0 ? 'No escalated complaints.' : 'No complaints match this category.'}
                    </div>
                  )}
                </section>

                <section className="glass-card space-y-4 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-lg font-bold text-surface-900 dark:text-white flex items-center gap-2">
                        <History className="h-5 w-5 text-primary-500" /> Permanent Complaint Audit Trail
                      </h2>
                      <p className="text-xs text-surface-500">Append-only permanent record of every status change, assignment, escalation, and identity reveal.</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={historyCaseIdFilter}
                        onChange={event => setHistoryCaseIdFilter(event.target.value)}
                        placeholder="Case #ID"
                        className="input-field w-28 text-xs"
                        aria-label="Filter permanent complaint history by case ID"
                      />
                      <select
                        value={historyActionFilter}
                        onChange={event => setHistoryActionFilter(event.target.value)}
                        className="input-field text-xs"
                        aria-label="Filter permanent complaint history by action"
                      >
                        <option value="ALL">All actions</option>
                        <option value="COMPLAINT_SUBMITTED">COMPLAINT_SUBMITTED</option>
                        <option value="COMPLAINT_ASSIGNED">COMPLAINT_ASSIGNED</option>
                        <option value="COMPLAINT_RESOLVED">COMPLAINT_RESOLVED</option>
                        <option value="COMPLAINT_REJECTED">COMPLAINT_REJECTED</option>
                        <option value="COMPLAINT_ESCALATED">COMPLAINT_ESCALATED</option>
                        <option value="IDENTITY_REVEAL_REQUESTED">IDENTITY_REVEAL_REQUESTED</option>
                        <option value="IDENTITY_REVEAL_APPROVED">IDENTITY_REVEAL_APPROVED</option>
                      </select>
                      <button type="button" onClick={() => loadPermanentComplaintHistory(historyCaseIdFilter, historyActionFilter)} className="btn-secondary text-xs">
                        Query
                      </button>
                    </div>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[720px] text-left text-xs">
                      <thead className="bg-surface-50 dark:bg-surface-800/50 text-xs uppercase text-surface-500">
                        <tr>
                          <th className="px-3 py-2.5">Case</th>
                          <th className="px-3 py-2.5">Action</th>
                          <th className="px-3 py-2.5">Actor</th>
                          <th className="px-3 py-2.5">Details</th>
                          <th className="px-3 py-2.5">Timestamp</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-surface-100 dark:divide-surface-800">
                        {permanentComplaintHistory.map(entry => (
                          <tr key={entry.id}>
                            <td className="px-3 py-2.5 font-mono font-bold">#{entry.complaint_id}</td>
                            <td className="px-3 py-2.5 font-mono font-semibold text-primary-600 dark:text-primary-400">{entry.action}</td>
                            <td className="px-3 py-2.5 font-mono">{entry.actor_anonymous_id ? `${entry.actor_anonymous_id} (${entry.actor_role || 'user'})` : `${entry.actor_role || 'system'} #${entry.actor_id || 'â€”'}`}</td>
                            <td className="px-3 py-2.5 text-surface-600 dark:text-surface-300">{typeof entry.details === 'string' ? entry.details : JSON.stringify(entry.details)}</td>
                            <td className="px-3 py-2.5 font-mono text-surface-500 whitespace-nowrap">{new Date(entry.created_at).toLocaleString()}</td>
                          </tr>
                        ))}
                        {permanentComplaintHistory.length === 0 && (
                          <tr>
                            <td colSpan="5" className="px-3 py-6 text-center text-surface-500">No permanent complaint history entries match this filter.</td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                    {historyHasMore && (
                      <div className="pt-3 text-center">
                        <button
                          type="button"
                          onClick={() => loadPermanentComplaintHistory(historyCaseIdFilter, historyActionFilter, true)}
                          className="btn-secondary text-xs"
                        >
                          Load More History
                        </button>
                      </div>
                    )}
                  </div>
                </section>
              </div>
            )}

            {activeTab === 'appeals' && !adminSectionLoading && (
              <section className="space-y-4">
                <h2 className="text-lg font-bold">Pending Notice Appeals</h2>
                {noticeAppeals.map(appeal => (
                  <article key={appeal.id} className="glass-card space-y-3 p-5">
                    <div className="flex items-center justify-between gap-3">
                      <h3 className="font-semibold">{appeal.title}</h3>
                      <div className="flex items-center gap-2">
                        <span className={`text-xs font-bold px-2.5 py-0.5 rounded-full uppercase ${
                          appeal.status === 'pending' ? 'bg-mist-100 text-mist-700' : 'bg-eucalyptus-100 text-eucalyptus-700'
                        }`}>{appeal.status || 'pending'}</span>
                        <span className="text-xs text-surface-500">Appeal #{appeal.id} · {appeal.anonymous_id}</span>
                      </div>
                    </div>
                    <p className="whitespace-pre-wrap text-sm text-surface-600 dark:text-surface-300">{appeal.body}</p>
                    <p className="text-sm text-mist-700 dark:text-mist-300">Appeal reason: {appeal.reason}</p>
                    {(!appeal.status || appeal.status === 'pending') && (
                      <>
                        <textarea rows={2} maxLength={1000} value={appealNotes[appeal.id] || ''} onChange={event => setAppealNotes(current => ({ ...current, [appeal.id]: event.target.value }))} placeholder="Optional decision note" className="w-full rounded-lg border border-surface-200 bg-white p-3 text-sm dark:border-surface-700 dark:bg-surface-950" />
                        <div className="flex gap-2"><button type="button" onClick={() => reviewNoticeAppeal(appeal.id, 'publish')} className="btn-primary">Approve appeal</button><button type="button" onClick={() => reviewNoticeAppeal(appeal.id, 'reject')} className="btn-secondary">Reject appeal</button></div>
                      </>
                    )}
                  </article>
                ))}
                {noticeAppeals.length === 0 && <div className="glass-card p-10 text-center text-surface-500">No pending notice appeals.</div>}
              </section>
            )}

            {activeTab === 'repeat-offenders' && !adminSectionLoading && (
              <section className="glass-card overflow-hidden">
                <div className="border-b border-surface-200 p-5 dark:border-surface-800"><h2 className="font-bold">Repeat Offender Review</h2><p className="mt-1 text-xs text-surface-500">Accounts with at least three recorded violations in the last 90 days.</p></div>
                <div className="overflow-x-auto"><table className="w-full min-w-[700px] text-left text-sm"><thead className="bg-surface-50 text-xs uppercase text-surface-500 dark:bg-surface-800"><tr><th className="p-4">Anonymous ID</th><th className="p-4">Violations</th><th className="p-4">High severity</th><th className="p-4">Behavior score</th><th className="p-4">Latest</th></tr></thead><tbody>{repeatOffenders.map(row => <tr key={row.user_id} className="border-t border-surface-100 dark:border-surface-800"><td className="p-4 font-mono">{row.anonymous_id}</td><td className="p-4">{row.violation_count}</td><td className="p-4">{row.high_severity_count}</td><td className="p-4">{row.behavior_score}</td><td className="p-4">{new Date(row.last_violation_at).toLocaleString()}</td></tr>)}</tbody></table></div>
                {repeatOffenders.length === 0 && <p className="p-8 text-center text-sm text-surface-500">No repeat-offender cases meet this threshold.</p>}
              </section>
            )}

            {activeTab === 'security' && !adminSectionLoading && securitySignals && (
              <section className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-soot-500/20 bg-soot-600/5 p-4">
                  <p className="text-xs text-surface-600 dark:text-surface-300">Potential account-compromise indicators from failed logins and safety events; these are review signals, not confirmed breaches.</p>
                  <button
                    type="button"
                    onClick={async () => {
                      const justification = window.prompt('Provide emergency justification (min 10 chars) to invalidate all student & faculty sessions:');
                      if (!justification || justification.trim().length < 10) return;
                      try {
                        const res = await api.post('/admin/security/invalidate-sessions', { justification: justification.trim() });
                        alert(res.data.message || 'Sessions invalidated.');
                      } catch (err) {
                        setAdminSectionError(err.response?.data?.message || 'Failed to invalidate sessions.');
                      }
                    }}
                    className="btn-danger text-xs px-3 py-2"
                  >
                    Emergency Invalidate Sessions
                  </button>
                </div>
                <div className="grid gap-4 sm:grid-cols-3"><div className="glass-card p-5"><p className="text-xs uppercase text-surface-500">Accounts requiring review</p><p className="mt-2 text-2xl font-bold">{securitySignals.accounts_requiring_review_count}</p></div><div className="glass-card p-5"><p className="text-xs uppercase text-surface-500">Locked accounts</p><p className="mt-2 text-2xl font-bold">{securitySignals.locked_account_count}</p></div><div className="glass-card p-5"><p className="text-xs uppercase text-surface-500">High-severity violations Â· 24h</p><p className="mt-2 text-2xl font-bold">{securitySignals.high_severity_violations_24h}</p></div></div>
                <div className="glass-card overflow-hidden"><div className="border-b border-surface-200 p-5 dark:border-surface-800"><h2 className="font-bold">Accounts Requiring Security Review</h2></div><div className="overflow-x-auto"><table className="w-full min-w-[650px] text-left text-sm"><thead className="bg-surface-50 text-xs uppercase text-surface-500 dark:bg-surface-800"><tr><th className="p-4">Anonymous ID</th><th className="p-4">Role signal</th><th className="p-4">Failed attempts</th><th className="p-4">Lock expires</th></tr></thead><tbody>{securitySignals.accounts_requiring_review.map(row => <tr key={row.user_id} className="border-t border-surface-100 dark:border-surface-800"><td className="p-4 font-mono">{row.anonymous_id || 'Profile unavailable'}</td><td className="p-4">{row.is_locked ? 'Locked' : 'Repeated login failures'}</td><td className="p-4">{row.failed_attempts}</td><td className="p-4">{row.lock_until ? new Date(row.lock_until).toLocaleString() : 'â€”'}</td></tr>)}</tbody></table></div>{securitySignals.accounts_requiring_review.length === 0 && <p className="p-8 text-center text-sm text-surface-500">No accounts currently require security review.</p>}</div>
              </section>
            )}

            {activeTab === 'security' && !adminSectionLoading && !securitySignals && !adminSectionError && (
              <div className="glass-card rounded-2xl p-8 text-center text-sm text-slate-600 dark:text-slate-300">
                Security signal data is unavailable. Refresh this section to try again.
                <button type="button" onClick={() => loadAdminSection('security')} className="btn-secondary mx-auto mt-4 flex items-center gap-2">
                  <RefreshCw className="h-4 w-4" /> Retry
                </button>
              </div>
            )}

            {activeTab === 'rules' && !adminSectionLoading && (
              <section className="space-y-4">
                <form onSubmit={addModerationRule} className="glass-card flex flex-wrap items-end gap-3 p-5">
                  <label className="min-w-[220px] flex-1 text-xs font-semibold">Keyword or phrase<input value={newRuleTerm} onChange={event => setNewRuleTerm(event.target.value)} maxLength={120} required className="input-field mt-1 w-full" /></label>
                  <label className="text-xs font-semibold">Severity<select value={newRuleSeverity} onChange={event => setNewRuleSeverity(event.target.value)} className="input-field mt-1"><option value="MEDIUM">Medium</option><option value="HIGH">High</option></select></label>
                  <button type="submit" className="btn-primary">Add rule</button>
                </form>
                <div className="glass-card divide-y divide-surface-200 dark:divide-surface-800">{moderationRules.map(rule => <div key={rule.id} className="flex flex-wrap items-center gap-3 p-4"><span className="min-w-[180px] flex-1 font-mono text-sm">{rule.term}</span><select value={rule.severity} onChange={event => updateModerationRule(rule.id, { severity: event.target.value })} className="input-field text-xs"><option value="MEDIUM">Medium</option><option value="HIGH">High</option></select><label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={Boolean(rule.enabled)} onChange={event => updateModerationRule(rule.id, { enabled: event.target.checked })} /> Enabled</label><button type="button" onClick={() => removeModerationRule(rule.id)} className="text-xs font-semibold text-soot-600">Delete</button></div>)}{moderationRules.length === 0 && <p className="p-8 text-center text-sm text-surface-500">No custom rules. Built-in safety terms remain active.</p>}</div>
              </section>
            )}

            {activeTab === 'policy-review' && !adminSectionLoading && (
              <section className="space-y-4">
                <form onSubmit={savePolicyReview} className="glass-card space-y-3 p-5"><h2 className="font-bold">Record This Weekâ€™s Policy Review</h2><textarea value={policySummary} onChange={event => setPolicySummary(event.target.value)} minLength={20} maxLength={5000} rows={4} required placeholder="Summarize policy changes, moderation trends, and actions agreed this week." className="w-full rounded-lg border border-surface-200 bg-white p-3 text-sm dark:border-surface-700 dark:bg-surface-950" /><button type="submit" className="btn-primary">Save weekly review</button></form>
                <div className="space-y-3">{policyReviews.map(review => <article key={review.id} className="glass-card p-5"><div className="flex justify-between gap-3 text-xs text-surface-500"><span>Week of {new Date(review.review_week).toLocaleDateString()}</span><span>{review.reviewer_email || 'Admin unavailable'}</span></div><p className="mt-3 whitespace-pre-wrap text-sm">{review.summary}</p></article>)}</div>
                {policyReviews.length === 0 && <p className="text-center text-sm text-surface-500">No weekly reviews have been recorded.</p>}
              </section>
            )}

            {activeTab === 'audit-logs' && (
              <div className="glass-card overflow-hidden">
                <div className="p-4 border-b border-surface-100 dark:border-surface-800 bg-surface-50/50 dark:bg-surface-800/20 flex justify-between items-center">
                  <h3 className="font-bold text-surface-900 dark:text-white flex items-center gap-2">
                    <History className="w-5 h-5 text-mist-600" /> System Audit Logs
                  </h3>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[760px] text-left">
                    <thead className="bg-surface-50 dark:bg-surface-800/50 text-xs uppercase tracking-widest font-bold text-surface-500">
                      <tr>
                        <th className="px-6 py-4">ID</th>
                        <th className="px-6 py-4">Admin/System</th>
                        <th className="px-6 py-4">Action</th>
                        <th className="px-6 py-4">Target User</th>
                        <th className="px-6 py-4">Details</th>
                        <th className="px-6 py-4">Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-surface-100 dark:divide-surface-800">
                      {auditLogs.map(log => (
                        <tr key={log.id} className="text-sm transition-colors hover:bg-surface-50 dark:hover:bg-surface-800/30">
                          <td className="px-6 py-4 font-mono text-xs text-surface-500">{log.id}</td>
                          <td className="px-6 py-4 font-bold text-surface-900 dark:text-white">{log.admin_id ? `Admin ${log.admin_id}` : 'System'}</td>
                          <td className="px-6 py-4">
                            <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-surface-100 text-surface-600 uppercase tracking-widest">
                              {log.action}
                            </span>
                          </td>
                          <td className="px-6 py-4 font-mono">{log.target_user_id || 'N/A'}</td>
                          <td className="px-6 py-4 text-surface-600 dark:text-surface-400 text-xs">
                            <pre className="whitespace-pre-wrap font-mono bg-surface-50 dark:bg-surface-800/50 p-2 rounded max-w-xs overflow-hidden text-xs">
                              {JSON.stringify(log.details, null, 2)}
                            </pre>
                          </td>
                          <td className="px-6 py-4 text-surface-500 font-mono text-xs">{new Date(log.created_at).toLocaleString()}</td>
                        </tr>
                      ))}
                      {auditLogs.length === 0 && (
                        <tr>
                          <td colSpan="6" className="px-6 py-10 text-center text-surface-500">
                            No audit logs found.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </motion.div>
        </AnimatePresence>
        </div>
      </main>
      <Footer />
    </>
  );
}

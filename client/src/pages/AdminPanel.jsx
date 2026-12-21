import { useState, useEffect, useRef, useContext } from 'react';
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
import { ThemeContext } from '../context/ThemeContext';
import { toast } from 'react-hot-toast';
import ActionDialog from '../components/modals/ActionDialog';
import AdminDateTime from '../components/admin/AdminDateTime';
import AdminRecordDetails from '../components/admin/AdminRecordDetails';
import AdminStatusBadge from '../components/admin/AdminStatusBadge';
import AdminTextPreview from '../components/admin/AdminTextPreview';
import AdminUserSummary from '../components/admin/AdminUserSummary';
import { formatAdminDateValue, formatAdminLabel } from '../utils/adminPresentation';

const BADGE_TIERS = ['bronze', 'silver', 'gold', 'platinum'];
const getBadgeTier = (value) => {
  const normalizedTier = String(value || '').trim().toLowerCase();
  return BADGE_TIERS.includes(normalizedTier) ? normalizedTier : 'bronze';
};

/**
 * AdminPanel â€” central command for PeerBridge administrators.
 * Real-time monitoring of platform stats, moderation, and violations.
 */
export default function AdminPanel() {
  const { user } = useAuth();
  const { socket, isConnected } = useSocket();
  const { isDark } = useContext(ThemeContext);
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
  const [escalationPage, setEscalationPage] = useState(1);
  const [escalationPagination, setEscalationPagination] = useState({
    page: 1,
    limit: 100,
    totalRecords: 0,
    totalPages: 0,
  });
  const [escalationError, setEscalationError] = useState('');
  const [auditLogs, setAuditLogs] = useState([]);
  const [lowScoreUsers, setLowScoreUsers] = useState([]);
  const [moodTrends, setMoodTrends] = useState({});
  const [moodFrom, setMoodFrom] = useState('');
  const [moodTo, setMoodTo] = useState('');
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
  const [academicAppeals, setAcademicAppeals] = useState([]);
  const [appealNotes, setAppealNotes] = useState({});
  const [academicAppealNotes, setAcademicAppealNotes] = useState({});
  const [repeatOffenders, setRepeatOffenders] = useState([]);
  const [securitySignals, setSecuritySignals] = useState(null);
  const [safetyAlerts, setSafetyAlerts] = useState([]);
  const [moderationRules, setModerationRules] = useState([]);
  const [ruleDrafts, setRuleDrafts] = useState({});
  const [moderationThreshold, setModerationThreshold] = useState(0.7);
  const [thresholdDraft, setThresholdDraft] = useState('0.70');
  const [newRuleTerm, setNewRuleTerm] = useState('');
  const [newRuleSeverity, setNewRuleSeverity] = useState('MEDIUM');
  const [policyReviews, setPolicyReviews] = useState([]);
  const [policySummary, setPolicySummary] = useState('');
  const [adminSectionLoading, setAdminSectionLoading] = useState(false);
  const [adminSectionError, setAdminSectionError] = useState('');
  const [tablesError, setTablesError] = useState('');
  const [moderationDataError, setModerationDataError] = useState('');
  const [severityFilter, setSeverityFilter] = useState('ALL');
  const [sourceFilter, setSourceFilter] = useState('ALL');
  const [moderationFacets, setModerationFacets] = useState({ sources: [], severities: [] });
  const [violationsSeverityFilter, setViolationsSeverityFilter] = useState('ALL');
  const [badgeTierFilter, setBadgeTierFilter] = useState('ALL');
  const [escalationLevelFilter, setEscalationLevelFilter] = useState('ALL');
  const [complaintCategoryFilter, setComplaintCategoryFilter] = useState('ALL');
  const [activeTab, setActiveTab] = useState('overview');
  const [searchQuery, setSearchQuery] = useState('');
  const [statsFrom, setStatsFrom] = useState('');
  const [statsTo, setStatsTo] = useState('');
  const [statsError, setStatsError] = useState('');
  const [scoreOverrideTarget, setScoreOverrideTarget] = useState(null);
  const [scoreOverrideDraft, setScoreOverrideDraft] = useState('');
  const [scoreOverrideJustification, setScoreOverrideJustification] = useState('');
  const [scoreOverrideError, setScoreOverrideError] = useState('');
  const [scoreOverrideMessage, setScoreOverrideMessage] = useState('');
  const [scoreOverrideSaving, setScoreOverrideSaving] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [departmentAssignDialog, setDepartmentAssignDialog] = useState(null);
  const [departmentAssignValue, setDepartmentAssignValue] = useState('');
  const [departmentAssignError, setDepartmentAssignError] = useState('');
  const [invalidateDialogOpen, setInvalidateDialogOpen] = useState(false);
  const [invalidateReason, setInvalidateReason] = useState('');
  const [invalidateBusy, setInvalidateBusy] = useState(false);
  const statsRangeRef = useRef({ from: statsFrom, to: statsTo });
  const moodRangeRef = useRef({ from: moodFrom, to: moodTo });
  const isDepartmentAdmin = user?.role === 'department_admin';
  const isSuperAdmin = user?.role === 'super_admin';
  const canViewMoodTrends = user?.role === 'admin' || isDepartmentAdmin || isSuperAdmin;

  useEffect(() => {
    statsRangeRef.current = { from: statsFrom, to: statsTo };
    moodRangeRef.current = { from: moodFrom, to: moodTo };
  }, [statsFrom, statsTo, moodFrom, moodTo]);

  const fetchMoodTrends = async (from = moodFrom, to = moodTo) => {
    setMoodLoading(true);
    setMoodError('');
    try {
      if (Boolean(from) !== Boolean(to)) {
        throw new Error('Choose both a start and end date for wellbeing trends.');
      }
      const params = from && to ? { from, to } : {};
      const res = await api.get('/mood/aggregated', { params });
      setMoodTrends(res.data.data || {});
    } catch (err) {
      setMoodError(err.response?.data?.message || err.message || 'Could not load wellbeing trends.');
    } finally {
      setMoodLoading(false);
    }
  };

  const loadAdminSection = async (section) => {
    setAdminSectionLoading(true);
    setAdminSectionError('');
    try {
      if (section === 'complaints') {
        const [cases, history, reveals] = await Promise.all([
          api.get('/complaints/admin/escalated'),
          api.get('/complaints/admin/history'),
          isDepartmentAdmin
            ? Promise.resolve({ data: { data: [] } })
            : api.get('/complaints/admin/reveal-pending'),
        ]);
        setEscalatedComplaints(cases.data.data || []);
        setPendingComplaintReveals(reveals.data.data || []);
        setPermanentComplaintHistory(history.data.data || []);
      } else if (section === 'appeals') {
        const [noticeResponse, academicResponse] = await Promise.all([
          api.get('/admin/appeals'),
          api.get('/admin/academic-appeals'),
        ]);
        setNoticeAppeals(noticeResponse.data.data || []);
        setAcademicAppeals(academicResponse.data.data || []);
      } else if (section === 'repeat-offenders') {
        const response = await api.get('/admin/repeat-offenders');
        setRepeatOffenders(response.data.data || []);
      } else if (section === 'security') {
        const response = await api.get('/admin/security/signals');
        setSecuritySignals(response.data.data || null);
      } else if (section === 'rules') {
        const [rulesResponse, settingsResponse] = await Promise.all([
          api.get('/admin/moderation/rules'),
          api.get('/admin/moderation/settings'),
        ]);
        const rules = rulesResponse.data.data || [];
        setModerationRules(rules);
        setRuleDrafts(Object.fromEntries(rules.map(rule => [rule.id, rule.term])));
        const threshold = Number(settingsResponse.data.data?.ai_abuse_threshold ?? 0.7);
        setModerationThreshold(threshold);
        setThresholdDraft(threshold.toFixed(2));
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
      setHistoryHasMore(response.data.pagination?.has_more ?? rows.length === 50);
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

  const reviewAcademicAppeal = async (appealId, decision) => {
    const note = (academicAppealNotes[appealId] || '').trim();
    if (decision === 'rejected' && note.length < 10) {
      setAdminSectionError('Provide a rejection reason of at least 10 characters.');
      return;
    }
    try {
      await api.patch(`/admin/academic-appeals/${appealId}`, { decision, note });
      await loadAdminSection('appeals');
    } catch (err) {
      setAdminSectionError(err.response?.data?.message || 'Could not review academic appeal.');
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

  const saveModerationRuleTerm = async (ruleId) => {
    const term = String(ruleDrafts[ruleId] || '').trim();
    if (term.length < 2 || term.length > 120) {
      setAdminSectionError('Rule term must be between 2 and 120 characters.');
      return;
    }
    await updateModerationRule(ruleId, { term });
  };

  const saveModerationThreshold = async (event) => {
    event.preventDefault();
    try {
      const value = Number(thresholdDraft);
      await api.patch('/admin/moderation/settings', { ai_abuse_threshold: value });
      setModerationThreshold(value);
      await loadAdminSection('rules');
    } catch (err) {
      setAdminSectionError(err.response?.data?.message || 'Could not update AI detection threshold.');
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
      await fetchEscalations();
    };
    loadData();

    // 3. Socket Real-time Updates
    if (!socket || !isConnected) return;

    socket.emit('admin:init');

    const onAdminStats = (data) => {
      const { from, to } = statsRangeRef.current;
      if (from && to) fetchStats(from, to);
      else setStats(data);
    };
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

    const onSafetyAlert = (alert = {}) => {
      setSafetyAlerts(prev => [{
        ...alert,
        id: `${Date.now()}-${Math.random()}`,
        created_at: alert.timestamp || new Date().toISOString(),
      }, ...prev].slice(0, 10));
      fetchModerationData();
      fetchEscalations();
      fetchStats(statsRangeRef.current.from, statsRangeRef.current.to);
      api.get('/admin/security/signals')
        .then(response => setSecuritySignals(response.data.data || null))
        .catch(error => console.error('Failed to refresh security signals', error));
    };
    const onModerationUpdated = () => {
      fetchModerationData();
      fetchEscalations();
    };
    const onAcademicAppealSubmitted = () => loadAdminSection('appeals');
    const onMoodUpdated = () => fetchMoodTrends(moodRangeRef.current.from, moodRangeRef.current.to);

    socket.on('admin:stats', onAdminStats);
    socket.on('admin:new_violation', onNewViolation);
    socket.on('admin:new_moderation', onNewModeration);
    socket.on('trust:score_updated', onTrustUpdated);
    socket.on('safety:alert', onSafetyAlert);
    socket.on('safety:low_score', onSafetyAlert);
    socket.on('admin:moderation_updated', onModerationUpdated);
    socket.on('academic:appeal_submitted', onAcademicAppealSubmitted);
    socket.on('admin:mood_updated', onMoodUpdated);

    return () => {
      socket.off('admin:stats', onAdminStats);
      socket.off('admin:new_violation', onNewViolation);
      socket.off('admin:new_moderation', onNewModeration);
      socket.off('trust:score_updated', onTrustUpdated);
      socket.off('safety:alert', onSafetyAlert);
      socket.off('safety:low_score', onSafetyAlert);
      socket.off('admin:moderation_updated', onModerationUpdated);
      socket.off('academic:appeal_submitted', onAcademicAppealSubmitted);
      socket.off('admin:mood_updated', onMoodUpdated);
    };
  }, [socket, isConnected]);

  const fetchStats = async (from = statsFrom, to = statsTo) => {
    setStatsError('');
    try {
      if (Boolean(from) !== Boolean(to)) {
        throw new Error('Choose both a start and end date for usage statistics.');
      }
      const params = from && to ? { from, to } : {};
      const res = await api.get('/admin/stats', { params });
      setStats(res.data.data);
    } catch (err) {
      setStatsError(err.response?.data?.message || err.message || 'Failed to fetch usage statistics.');
    }
  };

  const fetchInitialTables = async () => {
    setTablesError('');
    try {
      const [usersRes, violationsRes] = await Promise.all([
        api.get('/admin/users'),
        api.get('/admin/violations')
      ]);
      setUsers(usersRes.data.data);
      setViolations(violationsRes.data.data);
    } catch (err) {
      console.error('Failed to fetch admin tables', err);
      setTablesError(err.response?.data?.message || 'Failed to load users and violations.');
    }
  };

  const fetchEscalations = async (page = escalationPage, level = escalationLevelFilter) => {
    setEscalationError('');
    const params = { page, limit: 100 };
    if (level !== 'ALL') params.level = level;
    try {
      const response = await api.get('/admin/escalations', { params });
      setEscalations(response.data.data.records || []);
      setEscalationPagination(response.data.data.pagination);
    } catch (err) {
      setEscalationError(err.response?.data?.message || 'Failed to load escalation history.');
    }
  };

  const fetchModerationData = async () => {
    setModerationDataError('');
    try {
      const queueParams = {};
      if (severityFilter !== 'ALL') queueParams.severity = severityFilter;
      if (sourceFilter !== 'ALL') queueParams.source = sourceFilter;
      const [queueRes, lowScoresRes, auditLogsRes, facetsRes] = await Promise.all([
        api.get('/admin/moderation/queue', { params: queueParams }),
        api.get('/admin/low-scores'),
        api.get('/admin/audit-logs'),
        api.get('/admin/moderation/facets'),
      ]);
      setModerationQueue(queueRes.data.data);
      setLowScoreUsers(lowScoresRes.data.data);
      setAuditLogs(auditLogsRes.data.data);
      setModerationFacets(facetsRes.data.data || { sources: [], severities: [] });
    } catch (err) {
      console.error('Failed to fetch moderation data', err);
      setModerationDataError(err.response?.data?.message || 'Failed to load moderation and audit data.');
    }
  };

  const handleModerationAction = async (id, action) => {
    try {
      await api.post(`/admin/moderation/${id}/${action}`);
      setModerationQueue(prev => prev.filter(item => item.id !== id));
      // Refresh related data
      fetchModerationData();
      fetchEscalations();
    } catch (err) {
      toast.error(err.response?.data?.message || `Failed to ${action} content`);
    }
  };

  const handleUpdateRole = async (userId, newRole) => {
    const body = { role: newRole };
    if (newRole === 'department_admin') {
      const currentDepartment = users.find(account => account.id === userId)?.department || '';
      setDepartmentAssignDialog({ userId, newRole, currentDepartment });
      setDepartmentAssignValue(currentDepartment);
      setDepartmentAssignError('');
      return;
    }
    try {
      await api.patch(`/admin/users/${userId}/role`, body);
      setUsers(prev => prev.map(u => u.id === userId
        ? { ...u, role: newRole, ...(body.department ? { department: body.department } : {}) }
        : u));
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update role');
    }
  };

  const confirmDepartmentAssignment = async () => {
    const department = departmentAssignValue.trim();
    if (!department) {
      setDepartmentAssignError('Enter a department assignment.');
      return;
    }
    if (!departmentAssignDialog) return;
    try {
      await api.patch(`/admin/users/${departmentAssignDialog.userId}/role`, {
        role: departmentAssignDialog.newRole,
        department,
      });
      setUsers(prev => prev.map(u => u.id === departmentAssignDialog.userId
        ? { ...u, role: departmentAssignDialog.newRole, department }
        : u));
      toast.success('Department assignment saved.');
      setDepartmentAssignDialog(null);
      setDepartmentAssignValue('');
      setDepartmentAssignError('');
    } catch (err) {
      setDepartmentAssignError(err.response?.data?.message || 'Failed to update role.');
    }
  };

  const confirmInvalidateSessions = async () => {
    const justification = invalidateReason.trim();
    if (justification.length < 10) {
      return;
    }
    setInvalidateBusy(true);
    try {
      const response = await api.post('/admin/security/invalidate-sessions', { justification });
      toast.success(response.data.message || 'Sessions invalidated.');
      setInvalidateDialogOpen(false);
      setInvalidateReason('');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to invalidate sessions.');
    } finally {
      setInvalidateBusy(false);
    }
  };

  const handleUnlockUser = async (userId) => {
    try {
      await api.patch(`/admin/users/${userId}/unlock`);
      setUsers(prev => prev.map(u => u.id === userId ? { ...u, is_locked: false } : u));
      toast.success('Account unlocked successfully');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to unlock account');
    }
  };

  const handleOverrideBehaviorScore = async (event) => {
    event.preventDefault();
    if (!scoreOverrideTarget) return;
    const score = Number(scoreOverrideDraft);
    if (!Number.isInteger(score) || score < 0 || score > 100) {
      setScoreOverrideError('Enter a whole-number score between 0 and 100.');
      return;
    }
    const justification = scoreOverrideJustification.trim();
    if (justification.length < 10) {
      setScoreOverrideError('Provide a justification of at least 10 characters.');
      return;
    }
    setScoreOverrideError('');
    setScoreOverrideSaving(true);
    try {
      await api.patch(`/admin/users/${scoreOverrideTarget.id}/behavior-score`, {
        score,
        justification,
      });
      const previousScore = scoreOverrideTarget.behavior_score;
      setUsers(current => current.map(account => account.id === scoreOverrideTarget.id
        ? { ...account, behavior_score: score }
        : account));
      setScoreOverrideMessage(
        `Behavior score updated from ${previousScore ?? 'not recorded'} to ${score}; the change was recorded in the audit history.`
      );
      setScoreOverrideTarget(null);
      setScoreOverrideDraft('');
      setScoreOverrideJustification('');
      await fetchModerationData();
    } catch (err) {
      setScoreOverrideError(err.response?.data?.message || 'Failed to override behavior score.');
    } finally {
      setScoreOverrideSaving(false);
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
    const query = searchQuery.toLowerCase();
    return anonId.toLowerCase().includes(query);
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
      label: 'Active Users',
      value: stats.active_today,
      detail: 'Last 24 hours or selected dates',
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
      detail: 'Accepted matches from database records',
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
    ...(!isDepartmentAdmin ? ['rules', 'policy-review'] : []),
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
      <main className="admin-console min-h-screen bg-canvas px-4 pb-16 pt-24 text-surface-900 transition-colors dark:text-surface-50 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-7xl">
          <motion.header
            {...fadeUp}
            className="relative isolate mb-6 overflow-hidden rounded-3xl border border-surface-200/80 bg-gradient-to-br from-white via-canvas to-eucalyptus-100/70 p-5 shadow-lg shadow-surface-900/5 transition-colors dark:border-surface-700 dark:from-surface-900 dark:via-surface-900 dark:to-eucalyptus-950/60 sm:mb-8 sm:p-7 lg:p-8"
          >
            <div className="pointer-events-none absolute -right-16 -top-24 h-72 w-72 rounded-full bg-eucalyptus-500/10 blur-3xl dark:bg-eucalyptus-500/15" />
            <div className="pointer-events-none absolute -bottom-36 right-1/3 h-64 w-64 rounded-full bg-mist-500/10 blur-3xl" />
            <div className="relative grid gap-7 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-center xl:gap-10">
              <div className="min-w-0 max-w-3xl">
                <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-eucalyptus-500/25 bg-eucalyptus-500/10 px-3 py-1.5 text-xs font-bold uppercase tracking-wider text-eucalyptus-800 dark:text-eucalyptus-200">
                  <Shield className="h-3.5 w-3.5" />
                  Security &amp; Moderation Core
                  <span
                    className={`ml-1 h-2 w-2 rounded-full ${isConnected ? 'bg-eucalyptus-500' : 'bg-mist-500'}`}
                  />
                  {isConnected ? 'Live' : 'Reconnecting'}
                </div>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-surface-600 dark:text-surface-300">
                  {user?.name ? `Welcome back, ${user.name}` : 'Platform oversight workspace'}
                </p>
                <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-surface-900 dark:text-white sm:text-4xl">
                  Admin <span className="brand-text">Command Center</span>
                </h1>
                <p className="mt-3 max-w-2xl text-sm leading-relaxed text-surface-600 dark:text-surface-300">
                  Real-time platform oversight, pseudonymized moderation, and compliance tracking â€”
                  all in one workspace.
                </p>
                <div className="mt-6 flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    onClick={() => selectTab('moderation')}
                    className="btn-primary min-h-11 gap-2 px-4 py-2.5 text-sm text-white hover:text-white"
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
                    className="btn-secondary min-h-11 gap-2 px-4 py-2.5 text-sm text-surface-800 hover:bg-surface-50 hover:text-surface-950 dark:text-surface-200 dark:hover:bg-white/10 dark:hover:text-white"
                  >
                    <FileText className="h-4 w-4 text-eucalyptus-600 dark:text-eucalyptus-300" /> Complaint center
                  </button>
                  <button
                    type="button"
                    onClick={refreshDashboard}
                    disabled={isRefreshing}
                    className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-surface-200 bg-white/70 px-4 py-2.5 text-sm font-semibold text-surface-700 transition hover:border-eucalyptus-400 hover:bg-white hover:text-surface-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-eucalyptus-500 disabled:cursor-not-allowed disabled:opacity-60 dark:border-surface-700 dark:bg-surface-800/60 dark:text-surface-200 dark:hover:border-eucalyptus-400 dark:hover:bg-surface-800 dark:hover:text-white"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
                    Refresh data
                  </button>
                </div>
              </div>
              <div className="grid w-full grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-1">
                <div className="glass-card flex min-h-28 items-center justify-between gap-4 rounded-2xl border border-surface-200/80 p-4 shadow-sm dark:border-surface-700 sm:p-5">
                  <div className="min-w-0">
                    <p className="text-xs font-bold uppercase tracking-wider text-surface-600 dark:text-surface-300">
                      Open reviews
                    </p>
                    <p className="mt-1 text-3xl font-extrabold tracking-tight text-surface-900 dark:text-white">
                      {moderationQueue.length}
                    </p>
                    <p className="mt-1 text-xs text-surface-500 dark:text-surface-400">
                      Moderation queue
                    </p>
                  </div>
                  <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-eucalyptus-400/30 bg-eucalyptus-400/15 text-eucalyptus-700 dark:border-eucalyptus-300/20 dark:bg-eucalyptus-300/10 dark:text-eucalyptus-200">
                    <Shield className="h-5 w-5" />
                  </span>
                </div>
                <div className="glass-card flex min-h-28 items-center justify-between gap-4 rounded-2xl border border-surface-200/80 p-4 shadow-sm dark:border-surface-700 sm:p-5">
                  <div className="min-w-0">
                    <p className="text-xs font-bold uppercase tracking-wider text-surface-600 dark:text-surface-300">
                      Audit events
                    </p>
                    <p className="mt-1 text-3xl font-extrabold tracking-tight text-surface-900 dark:text-white">
                      {auditLogs.length}
                    </p>
                    <p className="mt-1 text-xs text-surface-500 dark:text-surface-400">
                      Recent records loaded
                    </p>
                  </div>
                  <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-mist-400/40 bg-mist-400/15 text-mist-700 dark:border-mist-300/20 dark:bg-mist-300/10 dark:text-mist-200">
                    <History className="h-5 w-5" />
                  </span>
                </div>
              </div>
            </div>
          </motion.header>

          <div className="glass-card mb-5 rounded-2xl border border-surface-200/80 p-4 shadow-sm dark:border-surface-700 sm:mb-6 sm:p-5">
            <div className="flex flex-wrap items-end gap-3">
              <label className="flex w-full flex-col text-xs font-semibold text-surface-700 dark:text-surface-200 sm:w-auto">
                Usage from
                <input type="date" value={statsFrom} onChange={event => setStatsFrom(event.target.value)} className="input-field mt-1 w-full sm:w-48" />
              </label>
              <label className="flex w-full flex-col text-xs font-semibold text-surface-700 dark:text-surface-200 sm:w-auto">
                Usage to
                <input type="date" value={statsTo} onChange={event => setStatsTo(event.target.value)} className="input-field mt-1 w-full sm:w-48" />
              </label>
              <div className="flex w-full flex-wrap gap-2 sm:w-auto">
                <button type="button" onClick={() => fetchStats()} className="btn-secondary min-h-10 flex-1 px-4 py-2 text-xs sm:flex-none">Apply usage dates</button>
                <button type="button" onClick={() => { setStatsFrom(''); setStatsTo(''); fetchStats('', ''); }} className="btn-ghost min-h-10 flex-1 px-4 py-2 text-xs sm:flex-none">Clear</button>
              </div>
            </div>
            {statsError && <p role="alert" className="w-full text-xs text-soot-600 dark:text-soot-300">{statsError}</p>}
            {(tablesError || moderationDataError) && (
              <p role="alert" className="w-full text-xs text-soot-600 dark:text-soot-300">
                {tablesError || moderationDataError}
                <button type="button" onClick={refreshDashboard} className="ml-2 underline">Retry</button>
              </p>
            )}
          </div>

          {/* Stats Grid */}
          <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-5">
            {statCards.map((card, idx) => (
              <motion.button
                type="button"
                key={card.label}
                onClick={() => selectTab(card.tab)}
                initial={{ opacity: shouldReduceMotion ? 1 : 0, y: shouldReduceMotion ? 0 : 10 }}
                animate={{ opacity: 1, y: 0 }}
                whileHover={shouldReduceMotion ? undefined : { y: -2, scale: 1.01 }}
                transition={{ duration: shouldReduceMotion ? 0 : 0.22, delay: shouldReduceMotion ? 0 : idx * 0.04 }}
                className="glass-card group flex min-h-36 min-w-0 flex-col justify-between rounded-2xl border border-eucalyptus-400/30 p-4 text-left transition-all hover:-translate-y-0.5 hover:border-eucalyptus-500/60 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-eucalyptus-500 dark:border-surface-700 dark:hover:border-mist-300/50 sm:p-5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-bold uppercase tracking-wider text-surface-600 dark:text-surface-300">
                      {card.label}
                    </p>
                    <p
                      className={`mt-2 bg-gradient-to-r ${card.gradient} bg-clip-text font-mono text-2xl font-extrabold tracking-tight text-transparent`}
                    >
                      {card.value ?? '—'}
                    </p>
                  </div>
                  <div className="shrink-0 rounded-xl border border-eucalyptus-400/30 bg-eucalyptus-400/15 p-2.5 text-eucalyptus-700 transition-colors group-hover:bg-eucalyptus-500/20 dark:border-mist-300/20 dark:bg-mist-300/10 dark:text-mist-200">
                    <card.icon className="h-4 w-4" />
                  </div>
                </div>
                <p className="mt-3 line-clamp-2 text-xs text-surface-600 dark:text-surface-400">
                  {card.detail}
                </p>
                <div className="mt-4 flex items-center justify-between border-t border-surface-200/80 pt-3 text-xs font-semibold text-eucalyptus-700 transition-colors group-hover:text-eucalyptus-900 dark:border-surface-700 dark:text-mist-300 dark:group-hover:text-mist-100">
                  <span>Open report</span>
                  <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                </div>
              </motion.button>
            ))}
          </div>

          {/* Navigation Tabs */}
          <nav
            aria-label="Admin dashboard sections"
            className="glass-card mb-6 rounded-2xl border border-surface-200/80 p-2 shadow-sm dark:border-surface-700 sm:mb-8 sm:p-2.5"
          >
            <div className="flex gap-1.5 overflow-x-auto pb-1 no-scrollbar" role="group" aria-label="Dashboard sections">
              {dashboardTabs.map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => selectTab(tab)}
                  aria-current={activeTab === tab ? 'page' : undefined}
                  className={`min-h-10 shrink-0 rounded-xl px-4 py-2.5 text-xs font-bold capitalize tracking-wide transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-eucalyptus-500 whitespace-nowrap ${
                    activeTab === tab
                      ? 'bg-gradient-to-r from-primary-600 to-primary-800 text-white shadow-md shadow-primary-800/20'
                      : 'text-surface-600 hover:bg-eucalyptus-100 hover:text-surface-900 dark:text-surface-300 dark:hover:bg-surface-800 dark:hover:text-white'
                  }`}
                >
                  {tab.replace(/-/g, ' ')}
                  {tab === 'moderation' && moderationQueue.length > 0 && (
                    <span
                      className={`ml-1.5 rounded-full px-1.5 py-0.5 text-xs ${activeTab === tab ? 'bg-white/20 text-white' : 'bg-eucalyptus-100 text-eucalyptus-800 dark:bg-eucalyptus-500/15 dark:text-eucalyptus-200'}`}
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
              <div className="space-y-5 sm:space-y-6">
                  <section>
                  <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
                      <div>
                      <h2 className="font-display text-xl font-bold tracking-tight text-surface-900 dark:text-white">
                          Operations at a glance
                        </h2>
                      <p className="mt-1 text-sm text-surface-600 dark:text-surface-400">
                          Jump directly to active review work and platform signals.
                        </p>
                      </div>
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-eucalyptus-400/30 bg-eucalyptus-100/70 px-3 py-1.5 text-xs font-semibold text-eucalyptus-800 dark:border-eucalyptus-400/20 dark:bg-eucalyptus-500/10 dark:text-eucalyptus-200">
                      <Clock3 className="h-3.5 w-3.5" aria-hidden="true" /> Updated in real time
                      </span>
                    </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                      {reviewCards.map((card, index) => (
                        <motion.button
                          type="button"
                          key={card.label}
                          onClick={() => selectTab(card.tab)}
                          {...fadeUp}
                          transition={{ ...fadeUp.transition, delay: index * 0.04 }}
                        className="glass-card group flex min-h-36 min-w-0 flex-col justify-between rounded-2xl border border-surface-200/80 p-4 text-left transition-all hover:-translate-y-0.5 hover:border-eucalyptus-400 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-eucalyptus-500 dark:border-surface-700 dark:hover:border-eucalyptus-400 sm:p-5"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                            <p className="text-sm font-semibold text-surface-700 dark:text-surface-200">
                                {card.label}
                              </p>
                              <p
                              className={`mt-2 text-3xl font-extrabold tracking-tight ${card.color}`}
                              >
                                {new Intl.NumberFormat().format(Number(card.value) || 0)}
                              </p>
                            <p className="mt-1 text-xs leading-relaxed text-surface-600 dark:text-surface-400">
                                {card.description}
                              </p>
                            </div>
                          <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-eucalyptus-100/80 dark:bg-eucalyptus-500/15 ${card.color}`}>
                            <card.icon className="h-5 w-5" aria-hidden="true" />
                          </span>
                          </div>
                        <div className="mt-4 flex items-center justify-between border-t border-surface-200/80 pt-3 text-xs font-semibold text-eucalyptus-700 transition-colors group-hover:text-eucalyptus-900 dark:border-surface-700 dark:text-mist-300 dark:group-hover:text-mist-100">
                          <span>View queue</span> <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                          </div>
                        </motion.button>
                      ))}
                    </div>
                  </section>

                  {safetyAlerts.length > 0 && (
                  <section className="glass-card rounded-2xl border border-mist-300/70 p-4 shadow-sm dark:border-mist-700/50 sm:p-5">
                    <h2 className="flex items-center gap-2 font-display text-base font-bold text-surface-900 dark:text-white">
                      <AlertTriangle className="h-4 w-4 text-mist-600" aria-hidden="true" /> Live safety alerts
                      </h2>
                      <ul className="mt-3 space-y-2">
                      {safetyAlerts.map(alert => (
                        <li key={alert.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-surface-200 pt-3 text-xs dark:border-surface-700">
                            <div className="flex flex-wrap items-center gap-2">
                              <AdminStatusBadge value={alert.content_type || alert.escalation_level || 'safety activity'} kind="enum" />
                              {alert.severity && <AdminStatusBadge value={alert.severity} kind="severity" />}
                              {alert.anonymous_id && <AdminUserSummary anonymousId={alert.anonymous_id} compact />}
                            </div>
                            <AdminDateTime value={alert.created_at} className="text-surface-500" />
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}

                  <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
                    <section className="glass-card min-w-0 rounded-2xl border border-surface-200/80 p-4 shadow-sm dark:border-surface-700 sm:p-6">
                      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <h2 className="flex items-center gap-2 font-display text-base font-bold text-surface-900 dark:text-white">
                            <Shield className="h-4 w-4 text-eucalyptus-600 dark:text-eucalyptus-300" aria-hidden="true" /> Priority moderation
                          </h2>
                          <p className="mt-1 text-xs text-surface-600 dark:text-surface-400">
                            Recent items awaiting an administrator decision.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => selectTab('moderation')}
                          className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-lg px-2 text-xs font-bold text-eucalyptus-700 transition-colors hover:bg-eucalyptus-100 hover:text-eucalyptus-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-eucalyptus-500 dark:text-mist-300 dark:hover:bg-surface-800 dark:hover:text-white"
                        >
                          Open queue <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div className="space-y-2.5">
                        {moderationQueue.slice(0, 4).map((item) => (
                          <div
                            key={item.id}
                            className="flex min-w-0 flex-col gap-3 rounded-xl border border-surface-200/80 bg-white/50 p-3 transition-colors hover:border-eucalyptus-400/70 dark:border-surface-700 dark:bg-surface-800/40 sm:flex-row sm:items-start sm:justify-between sm:p-4"
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <AdminUserSummary anonymousId={item.anonymous_id} compact />
                                <AdminStatusBadge value={item.content_type || 'content'} kind="enum" />
                              </div>
                              <div className="mt-2 text-xs leading-relaxed text-surface-700 dark:text-surface-300">
                                <AdminTextPreview value={item.ai_reason || item.content_text} fallback="Content needs review." maxLength={180} />
                              </div>
                            </div>
                            <AdminStatusBadge value={item.ai_severity || 'Review'} kind="severity" className="shrink-0 self-start" />
                          </div>
                        ))}
                        {moderationQueue.length === 0 && (
                          <p className="rounded-xl bg-eucalyptus-50 px-4 py-7 text-center text-sm text-eucalyptus-700 dark:bg-eucalyptus-500/10 dark:text-eucalyptus-300">
                            No pending moderation items. The queue is clear.
                          </p>
                        )}
                      </div>
                    </section>

                    <section className="glass-card min-w-0 rounded-2xl border border-surface-200/80 p-4 shadow-sm dark:border-surface-700 sm:p-6">
                      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <h2 className="flex items-center gap-2 font-display text-base font-bold text-surface-900 dark:text-white">
                            <Activity className="h-4 w-4 text-eucalyptus-600 dark:text-eucalyptus-300" aria-hidden="true" /> Recent platform
                            activity
                          </h2>
                          <p className="mt-1 text-xs text-surface-600 dark:text-surface-400">
                            Audit trail for administration and safety actions.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => selectTab('audit-logs')}
                          className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-lg px-2 text-xs font-bold text-eucalyptus-700 transition-colors hover:bg-eucalyptus-100 hover:text-eucalyptus-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-eucalyptus-500 dark:text-mist-300 dark:hover:bg-surface-800 dark:hover:text-white"
                        >
                          View audit <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div className="space-y-2.5">
                        {auditLogs.slice(0, 4).map((entry, index) => (
                          <div
                            key={entry.id || `${entry.action}-${index}`}
                            className="flex min-w-0 items-start gap-3 rounded-xl border border-surface-200/80 bg-white/50 p-3 transition-colors hover:border-eucalyptus-400/70 dark:border-surface-700 dark:bg-surface-800/40 sm:p-4"
                          >
                            <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-eucalyptus-400/20 bg-eucalyptus-500/10 text-eucalyptus-700 dark:text-eucalyptus-300">
                              <FileText className="h-4 w-4" />
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="break-words text-xs font-bold text-surface-800 dark:text-surface-100">
                                {formatAdminLabel(entry.action || 'Platform activity', 'action')}
                              </p>
                              <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-surface-600 dark:text-surface-400">
                                {entry.actor_anonymous_id && (
                                  <AdminUserSummary anonymousId={entry.actor_anonymous_id} role={entry.actor_role} compact />
                                )}
                                {entry.target_type && (String(entry.target_type).toLowerCase() === 'user' ? (
                                  <AdminUserSummary
                                    anonymousId={entry.target_anonymous_id}
                                    role={entry.target_role}
                                    referenceId={entry.target_id}
                                    fallback="User identity unavailable"
                                    compact
                                  />
                                ) : (
                                  <span title={entry.target_id ? `Internal reference #${entry.target_id}` : undefined}>
                                    {formatAdminLabel(entry.target_type)} target
                                  </span>
                                ))}
                                <AdminDateTime value={entry.created_at} fallback="Recent" />
                              </div>
                            </div>
                            {entry.severity && <AdminStatusBadge value={entry.severity} kind="severity" />}
                          </div>
                        ))}
                        {auditLogs.length === 0 && (
                          <p className="rounded-xl bg-eucalyptus-50/80 px-4 py-7 text-center text-sm text-surface-600 dark:bg-surface-800/60 dark:text-surface-400">
                            No audit activity is available yet.
                          </p>
                        )}
                      </div>
                    </section>
                  </div>

                  <section className="glass-card min-w-0 rounded-2xl border border-surface-200/80 p-4 shadow-sm dark:border-surface-700 sm:p-6">
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h2 className="flex items-center gap-2 font-display text-base font-bold text-surface-900 dark:text-white">
                          <AlertTriangle className="h-4 w-4 text-mist-600" aria-hidden="true" /> Latest violations
                        </h2>
                        <p className="mt-1 text-xs text-surface-600 dark:text-surface-400">
                          Recent pseudonymized safety signals.
                        </p>
                      </div>
                      <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:gap-3">
                        <label className="flex items-center gap-2 text-xs font-semibold text-surface-700 dark:text-surface-300">
                          Severity
                          <select
                            value={violationsSeverityFilter}
                            onChange={(event) => setViolationsSeverityFilter(event.target.value)}
                            className="input-field min-h-9 w-auto py-1 text-xs"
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
                          className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2 text-xs font-bold text-eucalyptus-700 transition-colors hover:bg-eucalyptus-100 hover:text-eucalyptus-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-eucalyptus-500 dark:text-mist-300 dark:hover:bg-surface-800 dark:hover:text-white"
                        >
                          All violations <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                      {filteredViolations.slice(0, 4).map((v) => (
                        <div
                          key={v.id}
                          className="flex min-w-0 items-center justify-between gap-3 rounded-xl border border-surface-200/80 bg-white/40 p-3 transition-colors hover:border-eucalyptus-400/70 dark:border-surface-700 dark:bg-surface-800/30 sm:p-4"
                        >
                          <div className="min-w-0">
                            <AdminUserSummary anonymousId={v.anonymous_id} fallback="Anonymous peer" compact />
                            <p className="mt-1 truncate text-xs text-surface-600 dark:text-surface-400">
                              {formatAdminLabel(v.violation_type || 'Potential Red Flag', 'category')}
                            </p>
                            <AdminDateTime value={v.created_at} className="mt-1 block text-xs text-surface-500" />
                          </div>
                          <AdminStatusBadge value={v.severity || 'MEDIUM'} kind="severity" className="shrink-0" />
                        </div>
                      ))}
                      {filteredViolations.length === 0 && (
                        <p className="col-span-full rounded-xl bg-eucalyptus-50/80 px-4 py-7 text-center text-sm text-surface-600 dark:bg-surface-800/60 dark:text-surface-400">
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
                <div className="glass-card flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-surface-200/80 p-4 shadow-sm dark:border-surface-700 sm:p-5">
                  <div>
                    <h2 className="text-xl font-bold flex items-center gap-2">
                      <HeartPulse className="w-5 h-5 text-soot-600" /> Department Wellbeing Trends
                    </h2>
                    <p className="text-sm text-surface-500 mt-1">Anonymized weekly averages. A data point is shown only when at least five students contributed that week; individual records and notes are never shown.</p>
                  </div>
                  <div className="flex flex-wrap items-end gap-2">
                    <label className="text-xs font-semibold">From<input type="date" value={moodFrom} onChange={event => setMoodFrom(event.target.value)} className="input-field mt-1 block" /></label>
                    <label className="text-xs font-semibold">To<input type="date" value={moodTo} onChange={event => setMoodTo(event.target.value)} className="input-field mt-1 block" /></label>
                    <button type="button" onClick={fetchMoodTrends} disabled={moodLoading} className="btn-secondary text-xs">Apply</button>
                    <button type="button" onClick={() => { setMoodFrom(''); setMoodTo(''); fetchMoodTrends('', ''); }} className="btn-secondary text-xs">Clear</button>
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
                  <div className="glass-card py-16 text-center text-surface-500">No weekly department aggregate meets the five-participant privacy threshold for this date range.</div>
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
                            <p className="text-xs text-surface-500">Weekly anonymized average (1 = Very Low, 5 = Excellent)</p>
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
                              <CartesianGrid strokeDasharray="3 4" vertical={false} stroke={isDark ? 'rgba(179,201,214,0.14)' : 'rgba(105,124,112,0.18)'} />
                              <ReferenceLine y={3} stroke={isDark ? 'rgba(179,201,214,0.45)' : 'rgba(105,124,112,0.42)'} strokeDasharray="3 3" />
                              <XAxis dataKey="date" tickFormatter={date => formatAdminDateValue(String(date), true)} axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: isDark ? '#B8C2BD' : '#697C70' }} />
                              <YAxis domain={[1, 5]} ticks={[1, 2, 3, 4, 5]} axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: isDark ? '#B8C2BD' : '#697C70' }} />
                              <Tooltip
                                contentStyle={{
                                  borderRadius: '12px',
                                  border: `1px solid ${isDark ? 'rgba(152,170,157,0.28)' : 'rgba(105,124,112,0.30)'}`,
                                  backgroundColor: isDark ? 'rgba(29,35,36,0.98)' : 'rgba(250,248,242,0.98)',
                                  color: isDark ? '#F2EFE2' : '#2D3536',
                                  fontSize: '12px',
                                  fontFamily: 'DM Sans, sans-serif',
                                  boxShadow: '0 12px 30px rgba(45,53,54,0.16)',
                                }}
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
              <div className="space-y-4">
              {scoreOverrideMessage && (
                <p role="status" className="rounded-xl border border-eucalyptus-300 bg-eucalyptus-50 p-3 text-sm text-eucalyptus-800 dark:border-eucalyptus-700 dark:bg-eucalyptus-900/20 dark:text-eucalyptus-200">
                  {scoreOverrideMessage}
                </p>
              )}
              <div className="glass-card overflow-hidden rounded-2xl border border-surface-200/80 shadow-sm dark:border-surface-700">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-surface-200 p-4 dark:border-surface-700 sm:p-5">
                  <div>
                    <h2 className="font-display text-lg font-bold text-surface-900 dark:text-white">User Directory</h2>
                    <p className="mt-1 text-xs text-surface-600 dark:text-surface-400">{filteredUsers.length} matching accounts</p>
                  </div>
                  <input
                    type="text"
                    placeholder="Search by anonymous ID..."
                    className="input-field w-full sm:w-96"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[1050px] text-left text-sm">
                    <thead className="border-b border-surface-200 bg-surface-50/90 text-xs uppercase tracking-widest text-surface-600 dark:border-surface-700 dark:bg-surface-800/70 dark:text-surface-300">
                      <tr>
                        <th className="px-6 py-4">Pseudonymous ID</th>
                        <th className="px-6 py-4">Role</th>
                        <th className="px-6 py-4">Status</th>
                        <th className="px-6 py-4">Department</th>
                        <th className="px-6 py-4">Behavior score</th>
                        <th className="px-6 py-4">Joined</th>
                        <th className="px-6 py-4">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-surface-100 dark:divide-surface-800">
                      {filteredUsers.map(u => (
                        <tr key={u.id} className="transition-colors hover:bg-eucalyptus-50/50 dark:hover:bg-surface-800/50">
                          <td className="px-6 py-4"><AdminUserSummary anonymousId={u.anonymous_id} fallback="Identity unavailable" referenceId={u.id} compact /></td>
                          <td className="px-6 py-4">
                            <AdminStatusBadge value={u.role} kind="role" />
                          </td>
                          <td className="px-6 py-4">
                            <AdminStatusBadge value={u.is_locked ? 'locked' : 'active'} />
                          </td>
                          <td className="px-6 py-4 text-surface-600 dark:text-surface-300">{u.department || 'Unassigned'}</td>
                          <td className="px-6 py-4 text-surface-600 dark:text-surface-300">{u.behavior_score ?? 'Not recorded'}{u.behavior_score !== null && u.behavior_score !== undefined ? ' / 100' : ''}</td>
                          <td className="px-6 py-4 text-surface-500 text-xs">
                            <AdminDateTime value={u.created_at} dateOnly />
                          </td>
                          <td className="px-6 py-4">
                            <div className="flex flex-wrap items-center gap-2">
                            {isDepartmentAdmin || u.role === 'super_admin' ||
                            ((u.role === 'admin' || u.role === 'department_admin') && !isSuperAdmin) ? (
                              <span className="text-xs font-bold text-surface-500">{formatAdminLabel(u.role, 'role')}</span>
                            ) : (
                              <select
                                className="input-field w-auto px-3 py-2 text-xs font-bold"
                                value={u.role}
                                onChange={(e) => handleUpdateRole(u.id, e.target.value)}
                              >
                                <option value="student">Student</option>
                                <option value="faculty">Faculty</option>
                                {isSuperAdmin && <option value="admin">Admin</option>}
                                {isSuperAdmin && <option value="department_admin">Department Admin</option>}
                              </select>
                            )}
                            {u.is_locked ? (
                              <button
                                onClick={() => handleUnlockUser(u.id)}
                                className="min-h-8 rounded-lg border border-eucalyptus-300 bg-eucalyptus-100 px-3 py-1.5 text-xs font-bold text-eucalyptus-700 transition-colors hover:bg-eucalyptus-200 dark:border-eucalyptus-700 dark:bg-eucalyptus-500/15 dark:text-eucalyptus-200"
                              >
                                Unlock
                              </button>
                            ) : null}
                            {u.role === 'student' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setScoreOverrideTarget(u);
                                  setScoreOverrideDraft(u.behavior_score === null || u.behavior_score === undefined ? '' : String(u.behavior_score));
                                  setScoreOverrideJustification('');
                                  setScoreOverrideError('');
                                }}
                                className="min-h-8 rounded-lg border border-mist-300 bg-mist-100 px-3 py-1.5 text-xs font-bold text-mist-800 transition-colors hover:bg-mist-200 dark:border-mist-700 dark:bg-mist-500/15 dark:text-mist-200"
                              >
                                Override Score
                              </button>
                            )}
                            </div>
                          </td>
                        </tr>
                      ))}
                      {filteredUsers.length === 0 && (
                        <tr>
                          <td colSpan="7" className="px-6 py-10 text-center text-sm text-surface-500">
                            {users.length === 0 ? 'No users are available.' : 'No users match this anonymous ID.'}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
              </div>
            )}

            {activeTab === 'violations' && (
              <div className="space-y-4">
                <div className="glass-card flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-surface-200/80 p-4 shadow-sm dark:border-surface-700 sm:p-5">
                  <div>
                    <h2 className="font-display text-lg font-bold text-surface-900 dark:text-white">Violation Records</h2>
                    <p className="mt-1 text-xs text-surface-600 dark:text-surface-400">{filteredViolations.length} matching records</p>
                  </div>
                  <label className="flex items-center gap-2 text-xs font-semibold text-surface-700 dark:text-surface-300">
                    Severity
                    <select
                      value={violationsSeverityFilter}
                      onChange={(event) => setViolationsSeverityFilter(event.target.value)}
                      className="input-field w-auto text-sm"
                      aria-label="Filter violations by severity"
                    >
                      <option value="ALL">All</option>
                      <option value="HIGH">High</option>
                      <option value="MEDIUM">Medium</option>
                      <option value="LOW">Low</option>
                    </select>
                  </label>
                </div>
                <div className="glass-card overflow-hidden rounded-2xl border border-surface-200/80 shadow-sm dark:border-surface-700">
                  <div className="overflow-x-auto">
                  <table className="w-full min-w-[640px] text-left">
                    <thead className="border-b border-surface-200 bg-surface-50/90 text-xs uppercase tracking-widest text-surface-600 dark:border-surface-700 dark:bg-surface-800/70 dark:text-surface-300">
                      <tr>
                        <th className="px-6 py-4">User</th>
                        <th className="px-6 py-4">Type</th>
                        <th className="px-6 py-4">Severity</th>
                        <th className="px-6 py-4">Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-surface-100 dark:divide-surface-800">
                      {filteredViolations.map(v => (
                        <tr key={v.id} className="text-sm transition-colors hover:bg-eucalyptus-50/50 dark:hover:bg-surface-800/50">
                          <td className="px-6 py-4"><AdminUserSummary anonymousId={v.anonymous_id} fallback="Identity unavailable" compact /></td>
                          <td className="px-6 py-4 text-surface-600 dark:text-surface-400">{formatAdminLabel(v.violation_type || 'Moderate Content', 'category')}</td>
                          <td className="px-6 py-4"><AdminStatusBadge value={v.severity} kind="severity" /></td>
                          <td className="px-6 py-4 text-surface-500 text-xs"><AdminDateTime value={v.created_at} /></td>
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
                  <div className="glass-card mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-surface-200/80 p-4 shadow-sm dark:border-surface-700 sm:p-5">
                    <h2 className="flex items-center gap-2 font-display text-xl font-bold text-surface-900 dark:text-white">
                      <Shield className="h-5 w-5 text-eucalyptus-600 dark:text-eucalyptus-300" /> Unified Moderation Queue
                    </h2>
                    <div className="flex flex-wrap items-center gap-3">
                      <label className="flex items-center gap-2 text-xs font-semibold text-surface-700 dark:text-surface-300">
                        Source
                        <select
                          value={sourceFilter}
                          onChange={(e) => setSourceFilter(e.target.value)}
                          className="input-field w-auto text-xs"
                          aria-label="Filter moderation queue by source module"
                        >
                          <option value="ALL">All sources</option>
                          {(moderationFacets.sources || []).map((source) => (
                            <option key={source.content_type} value={source.content_type}>
                              {formatAdminLabel(source.content_type)} ({source.count})
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="flex items-center gap-2 text-xs font-semibold text-surface-700 dark:text-surface-300">
                        Severity
                        <select
                          value={severityFilter}
                          onChange={(e) => setSeverityFilter(e.target.value)}
                          className="input-field w-auto text-xs"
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
                      <div key={item.id} className="glass-card flex flex-col justify-between gap-5 rounded-2xl border border-surface-200/80 border-l-4 border-l-eucalyptus-500 p-4 shadow-sm dark:border-surface-700 dark:border-l-eucalyptus-400 sm:p-5 lg:flex-row">
                        <div className="min-w-0 flex-1">
                          <div className="mb-3 flex flex-wrap items-center gap-2">
                            <AdminUserSummary anonymousId={item.anonymous_id} fallback="Identity unavailable" compact />
                            <AdminStatusBadge value={item.content_type} kind="enum" />
                            <AdminStatusBadge value={item.ai_severity} kind="severity" />
                          </div>
                          <div className="mb-4 rounded-xl bg-surface-50/80 p-3 text-sm text-surface-700 dark:bg-surface-800/50 dark:text-surface-300">
                            <AdminTextPreview value={item.content_text} label="Show full submitted content" maxLength={420} fallback="Content unavailable" />
                          </div>
                          <div className="text-xs text-surface-600 dark:text-surface-400">
                            <span className="font-semibold">Review reason: </span>
                            <AdminTextPreview value={item.ai_reason} maxLength={240} fallback="No automated reason provided." />
                          </div>
                        </div>
                        <div className="flex shrink-0 flex-wrap items-center gap-2 lg:flex-col lg:items-stretch">
                          <button onClick={() => handleModerationAction(item.id, 'approve')} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-eucalyptus-300 bg-eucalyptus-100 px-3 py-2 text-xs font-bold text-eucalyptus-700 hover:bg-eucalyptus-200 transition-colors dark:border-eucalyptus-700 dark:bg-eucalyptus-500/15 dark:text-eucalyptus-200" title="Approve">
                            <Check className="w-5 h-5" />
                            <span>Approve</span>
                          </button>
                          <button onClick={() => handleModerationAction(item.id, 'reject')} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-mist-300 bg-mist-100 px-3 py-2 text-xs font-bold text-mist-800 hover:bg-mist-200 transition-colors dark:border-mist-700 dark:bg-mist-500/15 dark:text-mist-200" title="Reject">
                            <X className="w-5 h-5" />
                            <span>Reject</span>
                          </button>
                          <button onClick={() => handleModerationAction(item.id, 'escalate')} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-soot-300 bg-soot-100 px-3 py-2 text-xs font-bold text-soot-700 hover:bg-soot-200 dark:border-soot-700 dark:bg-soot-500/15 dark:text-soot-300 transition-colors" title="Escalate & Suspend">
                            <ArrowUpCircle className="w-5 h-5" />
                            <span>Escalate</span>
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
                    <h2 className="mb-4 font-display text-lg font-bold text-surface-900 dark:text-white">Escalation History</h2>
                    <div className="glass-card overflow-hidden rounded-2xl border border-surface-200/80 shadow-sm dark:border-surface-700">
                      <div className="overflow-x-auto">
                        <table className="w-full min-w-[600px] text-left text-sm">
                          <thead className="border-b border-surface-200 bg-surface-50/90 text-xs uppercase text-surface-600 dark:border-surface-700 dark:bg-surface-800/70 dark:text-surface-300">
                            <tr>
                              <th className="px-4 py-3">Student</th>
                              <th className="px-4 py-3">Level</th>
                              <th className="px-4 py-3">Reason</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-surface-100 dark:divide-surface-800">
                            {escalations.slice(0, 10).map(e => (
                              <tr key={e.id}>
                                <td className="px-4 py-3"><AdminUserSummary anonymousId={e.anonymous_id} fallback="Identity unavailable" compact /></td>
                                <td className="px-4 py-3"><AdminStatusBadge value={e.level} kind="enum" /></td>
                                <td className="px-4 py-3 text-xs text-surface-600"><AdminTextPreview value={e.reason} maxLength={180} /></td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </section>

                  {/* Behavior Monitoring */}
                  <section>
                    <h2 className="mb-4 flex items-center gap-2 font-display text-lg font-bold text-surface-900 dark:text-white">
                      <AlertTriangle className="w-5 h-5" /> Low Behavior Scores
                    </h2>
                    <div className="space-y-3">
                      {lowScoreUsers.map(u => (
                        <div key={u.user_id} className="glass-card flex items-center justify-between rounded-2xl border border-surface-200/80 border-r-4 border-r-mist-500 p-4 shadow-sm dark:border-surface-700">
                          <div>
                            <AdminUserSummary anonymousId={u.anonymous_id} fallback="Identity unavailable" />
                            <p className="mt-1 text-xs font-bold text-mist-800 dark:text-mist-300">Behavior score: {u.behavior_score ?? 'Unavailable'} / 100</p>
                          </div>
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
              <section className="glass-card overflow-hidden rounded-2xl border border-surface-200/80 shadow-sm dark:border-surface-700">
                <div className="border-b border-surface-200 p-4 dark:border-surface-700 sm:p-5">
                  <h2 className="font-display text-lg font-bold text-surface-900 dark:text-white">Community Badge Tiers</h2>
                  <p className="mt-1 text-xs text-surface-600 dark:text-surface-400">Numeric trust scores are private to the matching engine; this view shows badge tiers only.</p>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-surface-200 p-4 dark:border-surface-700">
                  <p className="text-sm font-semibold text-surface-700 dark:text-surface-300">Filter community members by badge</p>
                  <label className="flex items-center gap-2 text-xs font-semibold text-surface-700 dark:text-surface-300">
                    Badge tier
                    <select
                      value={badgeTierFilter}
                      onChange={(event) => setBadgeTierFilter(event.target.value)}
                      className="input-field w-auto text-sm"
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
                    <thead className="border-b border-surface-200 bg-surface-50/90 text-xs uppercase text-surface-600 dark:border-surface-700 dark:bg-surface-800/70 dark:text-surface-300"><tr><th className="p-4">Anonymous ID</th><th className="p-4">Badge</th><th className="p-4">Department</th></tr></thead>
                    <tbody>
                      {filteredBadgeUsers.map((account, idx) => (
                        <tr key={`${account.id}-${account.anonymous_id || idx}-${account.badge_tier}`} className="border-t border-surface-100 transition-colors hover:bg-eucalyptus-50/50 dark:border-surface-800 dark:hover:bg-surface-800/50">
                          <td className="p-4"><AdminUserSummary anonymousId={account.anonymous_id} fallback="Identity unavailable" compact /></td>
                          <td className="p-4"><AdminStatusBadge value={getBadgeTier(account.badge_tier)} kind="badge" /></td>
                          <td className="p-4">{account.department || 'Department unavailable'}</td>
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
              <div className="space-y-3">
                {escalationError && <p role="alert" className="rounded-lg border border-soot-200 bg-soot-50 p-3 text-sm text-soot-700 dark:border-soot-800 dark:bg-soot-950/30 dark:text-soot-300">{escalationError}</p>}
                <div className="glass-card overflow-hidden rounded-2xl border border-surface-200/80 shadow-sm dark:border-surface-700">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-surface-200 p-4 dark:border-surface-700 sm:p-5">
                  <h3 className="flex items-center gap-2 font-display text-lg font-bold text-surface-900 dark:text-white">
                    <ArrowUpCircle className="h-5 w-5 text-mist-700 dark:text-mist-300" /> Escalation Records
                  </h3>
                  <label className="flex items-center gap-2 text-xs font-semibold text-surface-700 dark:text-surface-300">
                    Level
                    <select
                      value={escalationLevelFilter}
                      onChange={(event) => {
                        const level = event.target.value;
                        setEscalationLevelFilter(level);
                        setEscalationPage(1);
                        fetchEscalations(1, level);
                      }}
                      className="input-field w-auto text-sm"
                      aria-label="Filter escalations by level"
                    >
                      <option value="ALL">All Levels</option>
                      {escalationLevels.map(level => (
                        <option key={level} value={level}>{formatAdminLabel(level)}</option>
                      ))}
                    </select>
                  </label>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[760px] text-left">
                    <thead className="border-b border-surface-200 bg-surface-50/90 text-xs uppercase tracking-widest text-surface-600 dark:border-surface-700 dark:bg-surface-800/70 dark:text-surface-300">
                      <tr>
                        <th className="px-6 py-4">User</th>
                        <th className="px-6 py-4">Level</th>
                        <th className="px-6 py-4">Reason</th>
                        <th className="px-6 py-4">Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-surface-100 dark:divide-surface-800">
                      {filteredEscalations.map(e => (
                        <tr key={e.id} className="text-sm transition-colors hover:bg-eucalyptus-50/50 dark:hover:bg-surface-800/50">
                          <td className="px-6 py-4"><AdminUserSummary anonymousId={e.anonymous_id} fallback="Identity unavailable" referenceId={e.user_id} compact /></td>
                          <td className="px-6 py-4"><AdminStatusBadge value={e.level} kind="enum" /></td>
                          <td className="px-6 py-4 text-surface-600 dark:text-surface-400"><AdminTextPreview value={e.reason} maxLength={220} /></td>
                          <td className="px-6 py-4 text-surface-500 text-xs"><AdminDateTime value={e.created_at} /></td>
                        </tr>
                      ))}
                      {filteredEscalations.length === 0 && (
                        <tr>
                          <td colSpan="4" className="px-6 py-10 text-center text-surface-500">
                            {escalations.length === 0 ? 'No escalations found.' : 'No escalations match this level.'}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-surface-200 px-4 py-4 text-sm dark:border-surface-700">
                  <span className="text-surface-500">
                    {escalationPagination.totalRecords} records · Page {escalationPagination.page} of {Math.max(1, escalationPagination.totalPages)}
                  </span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={escalationPagination.page <= 1}
                      onClick={() => {
                        const page = escalationPage - 1;
                        setEscalationPage(page);
                        fetchEscalations(page);
                      }}
                      className="btn-secondary text-xs disabled:opacity-50"
                    >
                      Previous
                    </button>
                    <button
                      type="button"
                      disabled={escalationPage >= escalationPagination.totalPages}
                      onClick={() => {
                        const page = escalationPage + 1;
                        setEscalationPage(page);
                        fetchEscalations(page);
                      }}
                      className="btn-secondary text-xs disabled:opacity-50"
                    >
                      Next
                    </button>
                  </div>
                </div>
                </div>
              </div>
            )}

            {adminSectionError && ['complaints', 'appeals', 'repeat-offenders', 'security', 'rules', 'policy-review'].includes(activeTab) && (
              <div role="alert" className="rounded-lg border border-soot-200 bg-soot-50 p-3 text-sm text-soot-700 dark:border-soot-800 dark:bg-soot-950/30 dark:text-soot-300">{adminSectionError}</div>
            )}

            {adminSectionLoading && ['complaints', 'appeals', 'repeat-offenders', 'security', 'rules', 'policy-review'].includes(activeTab) && (
              <div className="glass-card p-8 text-center text-surface-500">Loading section data...</div>
            )}

            {activeTab === 'complaints' && !adminSectionLoading && (
              <div className="space-y-6">
                {!isDepartmentAdmin && revealedComplaintIdentity && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-mist-400 bg-mist-100/60 p-4 text-sm text-mist-900 shadow-sm dark:border-mist-700/60 dark:bg-mist-950/30 dark:text-mist-200">
                    <div>
                      <p className="font-bold">Approved Identity Reveal{revealedComplaintIdentity.complaint_id ? ` Â· Case #${revealedComplaintIdentity.complaint_id}` : ''}</p>
                      <p className="mt-0.5 font-mono text-xs">Real Account Email: {revealedComplaintIdentity.email || 'Account unavailable'}</p>
                    </div>
                    <button type="button" onClick={() => setRevealedComplaintIdentity(null)} className="btn-secondary text-xs">Dismiss</button>
                  </div>
                )}

                {!isDepartmentAdmin && (
                <section className="glass-card space-y-4 rounded-2xl border border-surface-200/80 p-4 shadow-sm dark:border-surface-700 sm:p-5">
                  <h2 className="font-display text-lg font-bold text-surface-900 dark:text-white">Pending Identity-Reveal Approvals</h2>
                  {pendingComplaintReveals.map(request => (
                    <div key={request.record_id} className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-surface-200 bg-white/50 p-4 dark:border-surface-700 dark:bg-surface-800/40">
                      <div>
                        <p className="font-semibold">Complaint #{request.complaint_id}</p>
                        <div className="mt-1 flex flex-wrap items-center gap-3">
                          <AdminUserSummary anonymousId={request.reported_anonymous_id} fallback="Reported identity unavailable" compact />
                          {request.requested_by_anonymous_id && (
                            <div className="flex items-center gap-2 text-xs text-surface-500">
                              <span>Requested by</span>
                              <AdminUserSummary anonymousId={request.requested_by_anonymous_id} compact />
                            </div>
                          )}
                        </div>
                        <div className="mt-2 text-xs text-surface-500">
                          <span className="font-semibold">Justification: </span>
                          <AdminTextPreview value={request.justification} maxLength={220} />
                        </div>
                      </div>
                      <button type="button" onClick={() => approveComplaintReveal(request.record_id)} className="btn-secondary inline-flex items-center gap-2"><Eye className="h-4 w-4" /> Approve as second admin</button>
                    </div>
                  ))}
                  {pendingComplaintReveals.length === 0 && <p className="text-sm text-surface-500">No pending identity reveals.</p>}
                </section>
                )}

                <section className="space-y-4">
                  <div className="glass-card flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-surface-200/80 p-4 shadow-sm dark:border-surface-700">
                    <h2 className="font-display text-lg font-bold text-surface-900 dark:text-white">Escalated Complaints</h2>
                    <label className="flex items-center gap-2 text-xs font-semibold text-surface-700 dark:text-surface-300">
                      Category
                      <select
                        value={complaintCategoryFilter}
                        onChange={(event) => setComplaintCategoryFilter(event.target.value)}
                        className="input-field w-auto text-sm"
                        aria-label="Filter escalated complaints by category"
                      >
                        <option value="ALL">All categories</option>
                        {complaintCategories.map((category) => (
                          <option key={category} value={category}>{formatAdminLabel(category, 'category')}</option>
                        ))}
                      </select>
                    </label>
                  </div>
                  {filteredEscalatedComplaints.map(item => (
                    <article key={item.id} className="glass-card space-y-4 rounded-2xl border border-surface-200/80 border-l-4 border-l-mist-500 p-4 shadow-sm dark:border-surface-700 sm:p-5">
                      <header className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <p className="font-semibold">{formatAdminLabel(item.category || 'other', 'category')} · Case #{item.id}</p>
                          <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-surface-500">
                            <span>Reporter</span>
                            <AdminUserSummary anonymousId={item.reporter_anonymous_id} fallback="Identity unavailable" compact />
                            <span>Reported</span>
                            <AdminUserSummary anonymousId={item.reported_anonymous_id} fallback="Content report" compact />
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <AdminStatusBadge value={item.status || 'escalated'} />
                          {item.priority === 'high' && <AdminStatusBadge value={item.priority} kind="priority" />}
                          {item.is_flagged && <AdminStatusBadge value="medium" kind="priority" label="Priority review" />}
                        </div>
                      </header>
                      <div className="text-sm text-surface-700 dark:text-surface-300">
                        <AdminTextPreview value={item.reason} label="Show full complaint" maxLength={500} fallback="No complaint description provided." />
                      </div>
                      {item.evidence_ref && (
                        <div className="text-xs text-surface-500">
                          <AdminRecordDetails value={{ evidence_reference: item.evidence_ref }} primaryCount={1} />
                        </div>
                      )}
                      {item.faculty_note && (
                        <div className="rounded-lg bg-surface-50 p-3 text-xs text-surface-600 dark:bg-surface-800/60 dark:text-surface-300">
                          <span className="font-semibold">Faculty escalation note: </span>
                          <AdminTextPreview value={item.faculty_note} maxLength={260} />
                        </div>
                      )}
                      <textarea rows={2} maxLength={1000} value={complaintNotes[item.id] || ''} onChange={event => setComplaintNotes(current => ({ ...current, [item.id]: event.target.value }))} placeholder="Resolution or rejection note (10+ characters)" className="input-field resize-y" />
                      <div className="flex flex-wrap gap-2">
                        <button type="button" onClick={() => resolveEscalatedComplaint(item.id, 'resolve')} className="btn-primary inline-flex items-center gap-2"><Check className="h-4 w-4" /> Resolve</button>
                        <button type="button" onClick={() => resolveEscalatedComplaint(item.id, 'reject')} className="btn-secondary inline-flex items-center gap-2"><X className="h-4 w-4" /> Reject</button>
                        {item.reported_anonymous_id && !isDepartmentAdmin && (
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
                      {item.reported_anonymous_id && !isDepartmentAdmin && (
                        <textarea
                          rows={2}
                          maxLength={1000}
                          value={complaintJustifications[item.id] || ''}
                          onChange={event => setComplaintJustifications(current => ({ ...current, [item.id]: event.target.value }))}
                          placeholder="Identity reveal justification (20+ characters; requires secondary admin approval)"
                          className="input-field resize-y"
                        />
                      )}
                      {complaintAudits[item.id] && (
                        <ol className="space-y-3 border-t border-surface-200 pt-4 dark:border-surface-700">
                          {complaintAudits[item.id].map(entry => (
                            <li key={entry.id} className="rounded-xl border border-surface-200 bg-surface-50/50 p-3 text-xs text-surface-600 dark:border-surface-700 dark:bg-surface-800/30 dark:text-surface-300">
                              <div className="flex flex-wrap items-center gap-2">
                                <AdminStatusBadge value={entry.action} kind="action" />
                                <AdminUserSummary
                                  anonymousId={entry.actor_anonymous_id}
                                  role={entry.actor_role}
                                  referenceId={entry.actor_id}
                                  fallback="System or unavailable actor"
                                  compact
                                />
                                <AdminDateTime value={entry.created_at} />
                              </div>
                              <AdminRecordDetails value={entry.details} primaryCount={3} className="mt-2" />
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

                <section className="glass-card space-y-4 rounded-2xl border border-surface-200/80 p-4 shadow-sm dark:border-surface-700 sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="flex items-center gap-2 font-display text-lg font-bold text-surface-900 dark:text-white">
                        <History className="h-5 w-5 text-eucalyptus-600 dark:text-eucalyptus-300" /> Permanent Complaint Audit Trail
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
                        <option value="COMPLAINT_SUBMITTED">{formatAdminLabel('COMPLAINT_SUBMITTED', 'action')}</option>
                        <option value="COMPLAINT_ASSIGNED">{formatAdminLabel('COMPLAINT_ASSIGNED', 'action')}</option>
                        <option value="COMPLAINT_RESOLVED">{formatAdminLabel('COMPLAINT_RESOLVED', 'action')}</option>
                        <option value="COMPLAINT_REJECTED">{formatAdminLabel('COMPLAINT_REJECTED', 'action')}</option>
                        <option value="COMPLAINT_ESCALATED">{formatAdminLabel('COMPLAINT_ESCALATED', 'action')}</option>
                        <option value="IDENTITY_REVEAL_REQUESTED">{formatAdminLabel('IDENTITY_REVEAL_REQUESTED', 'action')}</option>
                        <option value="IDENTITY_REVEAL_APPROVED">{formatAdminLabel('IDENTITY_REVEAL_APPROVED', 'action')}</option>
                      </select>
                      <button type="button" onClick={() => loadPermanentComplaintHistory(historyCaseIdFilter, historyActionFilter)} className="btn-secondary text-xs">
                        Query
                      </button>
                    </div>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[720px] text-left text-xs">
                      <thead className="border-b border-surface-200 bg-surface-50/90 text-xs uppercase text-surface-600 dark:border-surface-700 dark:bg-surface-800/70 dark:text-surface-300">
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
                            <td className="px-3 py-2.5"><AdminStatusBadge value={entry.action} kind="action" /></td>
                            <td className="px-3 py-2.5">
                              <AdminUserSummary
                                anonymousId={entry.actor_anonymous_id}
                                role={entry.actor_role}
                                referenceId={entry.actor_id}
                                fallback="System or unavailable actor"
                                compact
                              />
                            </td>
                            <td className="px-3 py-2.5 text-surface-600 dark:text-surface-300">
                              <AdminRecordDetails value={entry.details} primaryCount={3} />
                            </td>
                            <td className="px-3 py-2.5 text-surface-500 whitespace-nowrap"><AdminDateTime value={entry.created_at} /></td>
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
                <h2 className="font-display text-lg font-bold text-surface-900 dark:text-white">Notice Appeals</h2>
                {noticeAppeals.map(appeal => (
                  <article key={appeal.id} className="glass-card space-y-3 rounded-2xl border border-surface-200/80 p-4 shadow-sm dark:border-surface-700 sm:p-5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <h3 className="truncate font-semibold" title={appeal.title || 'Notice title unavailable'}>{appeal.title || 'Notice title unavailable'}</h3>
                      </div>
                      <div className="flex items-center gap-2">
                        <AdminStatusBadge value={appeal.status || 'pending'} />
                        <span className="text-xs text-surface-500">Appeal #{appeal.id}</span>
                      </div>
                    </div>
                    <AdminUserSummary anonymousId={appeal.anonymous_id} fallback="Identity unavailable" compact />
                    <div className="text-sm text-surface-600 dark:text-surface-300"><AdminTextPreview value={appeal.body} label="Show full notice" maxLength={500} /></div>
                    <div className="text-sm text-mist-700 dark:text-mist-300"><span className="font-semibold">Appeal reason: </span><AdminTextPreview value={appeal.reason} maxLength={280} /></div>
                    {(!appeal.status || appeal.status === 'pending') && (
                      <>
                        <textarea rows={2} maxLength={1000} value={appealNotes[appeal.id] || ''} onChange={event => setAppealNotes(current => ({ ...current, [appeal.id]: event.target.value }))} placeholder="Optional decision note" className="input-field resize-y" />
                        <div className="flex flex-wrap gap-2"><button type="button" onClick={() => reviewNoticeAppeal(appeal.id, 'publish')} className="btn-primary">Approve appeal</button><button type="button" onClick={() => reviewNoticeAppeal(appeal.id, 'reject')} className="btn-secondary">Reject appeal</button></div>
                      </>
                    )}
                  </article>
                ))}
                {noticeAppeals.length === 0 && <div className="glass-card p-10 text-center text-surface-500">No pending notice appeals.</div>}
                <h2 className="pt-4 font-display text-lg font-bold text-surface-900 dark:text-white">Academic Request Appeals</h2>
                {academicAppeals.map(appeal => (
                  <article key={appeal.id} className="glass-card space-y-3 rounded-2xl border border-surface-200/80 p-4 shadow-sm dark:border-surface-700 sm:p-5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <h3 className="min-w-0 break-words font-semibold">{appeal.title || appeal.subject || `Academic request #${appeal.request_id}`}</h3>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-surface-500">
                        {appeal.status && <AdminStatusBadge value={appeal.status} />}
                        <span>Appeal #{appeal.id}</span>
                      </div>
                    </div>
                    <AdminUserSummary anonymousId={appeal.anonymous_id} fallback="Identity unavailable" compact />
                    <div className="text-sm text-surface-600 dark:text-surface-300"><AdminTextPreview value={appeal.description} label="Show full request" maxLength={500} /></div>
                    <div className="text-sm text-mist-700 dark:text-mist-300"><span className="font-semibold">Appeal reason: </span><AdminTextPreview value={appeal.appeal_reason} maxLength={280} /></div>
                    <textarea rows={2} maxLength={1000} value={academicAppealNotes[appeal.id] || ''} onChange={event => setAcademicAppealNotes(current => ({ ...current, [appeal.id]: event.target.value }))} placeholder="Decision note (required to reject; 10+ characters)" className="input-field resize-y" />
                    <div className="flex flex-wrap gap-2">
                      <button type="button" onClick={() => reviewAcademicAppeal(appeal.id, 'approved')} className="btn-primary">Approve appeal</button>
                      <button type="button" onClick={() => reviewAcademicAppeal(appeal.id, 'rejected')} className="btn-secondary">Reject appeal</button>
                    </div>
                  </article>
                ))}
                {academicAppeals.length === 0 && <div className="glass-card p-6 text-center text-sm text-surface-500">No pending academic request appeals.</div>}
              </section>
            )}

            {activeTab === 'repeat-offenders' && !adminSectionLoading && (
              <section className="glass-card overflow-hidden rounded-2xl border border-surface-200/80 shadow-sm dark:border-surface-700">
                <div className="border-b border-surface-200 p-4 dark:border-surface-700 sm:p-5"><h2 className="font-display text-lg font-bold text-surface-900 dark:text-white">Repeat Offender Review</h2><p className="mt-1 text-xs text-surface-600 dark:text-surface-400">Accounts with at least three recorded violations in the last 90 days.</p></div>
                <div className="overflow-x-auto"><table className="w-full min-w-[700px] text-left text-sm"><thead className="border-b border-surface-200 bg-surface-50/90 text-xs uppercase text-surface-600 dark:border-surface-700 dark:bg-surface-800/70 dark:text-surface-300"><tr><th className="p-4">Student</th><th className="p-4">Violations</th><th className="p-4">High severity</th><th className="p-4">Behavior score</th><th className="p-4">Latest violation</th></tr></thead><tbody>{repeatOffenders.map(row => <tr key={row.user_id} className="border-t border-surface-100 transition-colors hover:bg-eucalyptus-50/50 dark:border-surface-800 dark:hover:bg-surface-800/50"><td className="p-4"><AdminUserSummary anonymousId={row.anonymous_id} fallback="Identity unavailable" compact /></td><td className="p-4 font-mono font-bold text-surface-800 dark:text-surface-200">{row.violation_count ?? '—'}</td><td className="p-4"><AdminStatusBadge value={row.high_severity_count > 0 ? 'high' : 'low'} kind="severity" label={String(row.high_severity_count ?? 0)} /></td><td className="p-4">{row.behavior_score ?? 'Unavailable'} / 100</td><td className="p-4"><AdminDateTime value={row.last_violation_at} /></td></tr>)}</tbody></table></div>
                {repeatOffenders.length === 0 && <p className="p-8 text-center text-sm text-surface-500">No repeat-offender cases meet this threshold.</p>}
              </section>
            )}

            {activeTab === 'security' && !adminSectionLoading && securitySignals && (
              <section className="space-y-4">
                <div className="glass-card flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-mist-400/30 p-4 shadow-sm dark:border-mist-700/50">
                  <p className="text-xs text-surface-600 dark:text-surface-300">Potential account-compromise indicators from failed logins and safety events; these are review signals, not confirmed breaches.</p>
                  {!isDepartmentAdmin && (
                  <button
                    type="button"
                    onClick={async () => {
                      setInvalidateReason('');
                      setInvalidateDialogOpen(true);
                    }}
                    className="btn-danger text-xs px-3 py-2"
                  >
                    Emergency Invalidate Sessions
                  </button>
                  )}
                </div>
                <div className="grid gap-4 sm:grid-cols-3">
                  <div className="glass-card rounded-2xl border border-surface-200/80 p-5 dark:border-surface-700"><p className="text-xs font-bold uppercase tracking-wider text-surface-600 dark:text-surface-300">Suspicious breach signals · 30d</p><p className="mt-2 font-mono text-3xl font-bold text-surface-900 dark:text-white">{securitySignals.suspicious_breach_signals?.length || 0}</p></div>
                  <div className="glass-card rounded-2xl border border-surface-200/80 p-5 dark:border-surface-700"><p className="text-xs font-bold uppercase tracking-wider text-surface-600 dark:text-surface-300">Confirmed session incidents</p><p className="mt-2 font-mono text-3xl font-bold text-surface-900 dark:text-white">{securitySignals.confirmed_incidents?.length || 0}</p></div>
                  <div className="glass-card rounded-2xl border border-surface-200/80 p-5 dark:border-surface-700"><p className="text-xs font-bold uppercase tracking-wider text-surface-600 dark:text-surface-300">Accounts requiring review</p><p className="mt-2 font-mono text-3xl font-bold text-surface-900 dark:text-white">{securitySignals.accounts_requiring_review_count}</p></div>
                </div>
                <div className="glass-card overflow-hidden rounded-2xl border border-amber-300/60 shadow-sm dark:border-amber-700/50">
                  <div className="border-b border-surface-200 p-4 dark:border-surface-700 sm:p-5">
                    <h2 className="font-display text-lg font-bold text-surface-900 dark:text-white">Automated Login Anomaly Alerts</h2>
                    <p className="mt-1 text-xs text-surface-600 dark:text-surface-400">
                      In {securitySignals.login_detection_rules?.window_minutes || 15} minutes: alert at {securitySignals.login_detection_rules?.failures_per_source || 10}+ failures or {securitySignals.login_detection_rules?.distinct_accounts_per_source || 3}+ accounts from one source, or {securitySignals.login_detection_rules?.failures_per_account || 5}+ failures or {securitySignals.login_detection_rules?.distinct_sources_per_account || 3}+ sources for one account. Identifiers are HMAC-hashed and never shown.
                    </p>
                  </div>
                  <div className="divide-y divide-surface-100 dark:divide-surface-800">
                    {(securitySignals.login_anomalies || []).map((alert, index) => (
                      <div key={`${alert.type}-${index}`} className="flex flex-wrap items-center justify-between gap-2 p-4 text-sm">
                        <div>
                          <p className="font-semibold text-surface-900 dark:text-white">
                            {alert.type === 'source_spray'
                              ? `Repeated failures from one network source (${alert.targeted_accounts} accounts targeted)`
                              : `Repeated attempts against one account from ${alert.source_count} network sources`}
                          </p>
                          <p className="mt-1 text-xs text-surface-500">{alert.failure_count} failed attempts in the detection window</p>
                        </div>
                        <AdminDateTime value={alert.last_attempt_at} className="text-xs text-surface-500" />
                      </div>
                    ))}
                    {(securitySignals.login_anomalies || []).length === 0 && (
                      <p className="p-6 text-center text-sm text-surface-500">No login anomalies meet the defined thresholds.</p>
                    )}
                  </div>
                </div>
                <div className="glass-card overflow-hidden rounded-2xl border border-surface-200/80 shadow-sm dark:border-surface-700">
                  <div className="border-b border-surface-200 p-4 dark:border-surface-700 sm:p-5">
                    <h2 className="font-display text-lg font-bold text-surface-900 dark:text-white">Confirmed Security Incidents</h2>
                    <p className="mt-1 text-xs text-surface-600 dark:text-surface-400">Only persisted session-invalidation events are confirmed incidents. Login failures and aggregate signals remain indicators.</p>
                  </div>
                  <div className="divide-y divide-surface-100 dark:divide-surface-800">
                    {securitySignals.confirmed_incidents?.map(incident => (
                      <div key={incident.id} className="flex flex-wrap justify-between gap-2 p-4 text-sm">
                        <div className="flex flex-wrap items-center gap-2">
                          <AdminStatusBadge value={incident.action} kind="action" />
                          {incident.anonymous_id && <AdminUserSummary anonymousId={incident.anonymous_id} compact />}
                        </div>
                        <AdminDateTime value={incident.created_at} className="text-xs text-surface-500" />
                      </div>
                    ))}
                    {securitySignals.confirmed_incidents?.length === 0 && <p className="p-6 text-center text-sm text-surface-500">No confirmed incidents are recorded.</p>}
                  </div>
                </div>
                <div className="glass-card overflow-hidden rounded-2xl border border-surface-200/80 shadow-sm dark:border-surface-700">
                  <div className="border-b border-surface-200 p-4 dark:border-surface-700 sm:p-5"><h2 className="font-display text-lg font-bold text-surface-900 dark:text-white">Accounts Requiring Security Review</h2></div>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[650px] text-left text-sm">
                      <thead className="border-b border-surface-200 bg-surface-50/90 text-xs uppercase text-surface-600 dark:border-surface-700 dark:bg-surface-800/70 dark:text-surface-300">
                        <tr><th className="p-4">Student</th><th className="p-4">Review signal</th><th className="p-4">Failed attempts</th><th className="p-4">Lock expires</th></tr>
                      </thead>
                      <tbody>
                        {securitySignals.accounts_requiring_review.map(row => (
                          <tr key={row.user_id} className="border-t border-surface-100 dark:border-surface-800">
                            <td className="p-4"><AdminUserSummary anonymousId={row.anonymous_id} fallback="Profile unavailable" compact /></td>
                            <td className="p-4"><AdminStatusBadge value={row.is_locked ? 'locked' : 'under_review'} label={row.is_locked ? 'Account locked' : 'Repeated login failures'} /></td>
                            <td className="p-4">{row.failed_attempts ?? 'Unavailable'}</td>
                            <td className="p-4">{row.lock_until ? <AdminDateTime value={row.lock_until} /> : 'No active lock'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {securitySignals.accounts_requiring_review.length === 0 && <p className="p-8 text-center text-sm text-surface-500">No accounts currently require security review.</p>}
                </div>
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
                <form onSubmit={saveModerationThreshold} className="glass-card flex flex-wrap items-end gap-3 rounded-2xl border border-surface-200/80 p-4 shadow-sm dark:border-surface-700 sm:p-5">
                  <label className="text-xs font-semibold text-surface-700 dark:text-surface-200">AI abuse probability threshold (0.50–0.99)<input type="number" min="0.5" max="0.99" step="0.01" value={thresholdDraft} onChange={event => setThresholdDraft(event.target.value)} className="input-field mt-1 block w-full sm:w-40" required /></label>
                  <span className="text-xs text-surface-500">Current active threshold: {moderationThreshold.toFixed(2)}</span>
                  <button type="submit" className="btn-primary">Save threshold</button>
                </form>
                <form onSubmit={addModerationRule} className="glass-card flex flex-wrap items-end gap-3 rounded-2xl border border-surface-200/80 p-4 shadow-sm dark:border-surface-700 sm:p-5">
                  <label className="min-w-[220px] flex-1 text-xs font-semibold">Keyword or phrase<input value={newRuleTerm} onChange={event => setNewRuleTerm(event.target.value)} maxLength={120} required className="input-field mt-1 w-full" /></label>
                  <label className="text-xs font-semibold text-surface-700 dark:text-surface-200">Severity<select value={newRuleSeverity} onChange={event => setNewRuleSeverity(event.target.value)} className="input-field mt-1 w-auto"><option value="MEDIUM">Medium</option><option value="HIGH">High</option></select></label>
                  <button type="submit" className="btn-primary">Add rule</button>
                </form>
                <div className="glass-card divide-y divide-surface-200 rounded-2xl border border-surface-200/80 shadow-sm dark:divide-surface-700 dark:border-surface-700">
                  {moderationRules.map(rule => (
                    <div key={rule.id} className="flex flex-wrap items-center gap-3 p-4 transition-colors first:rounded-t-2xl last:rounded-b-2xl hover:bg-eucalyptus-50/40 dark:hover:bg-surface-800/40">
                      <input
                        aria-label={`Moderation rule term ${rule.id}`}
                        value={ruleDrafts[rule.id] ?? rule.term}
                        onChange={event => setRuleDrafts(current => ({ ...current, [rule.id]: event.target.value }))}
                        maxLength={120}
                        className="input-field min-w-[180px] flex-1 font-mono text-sm"
                      />
                      <button
                        type="button"
                        onClick={() => saveModerationRuleTerm(rule.id)}
                        disabled={(ruleDrafts[rule.id] ?? rule.term) === rule.term}
                        className="btn-secondary text-xs disabled:opacity-50"
                      >
                        Save term
                      </button>
                      <AdminStatusBadge value={rule.severity} kind="severity" />
                      <select value={rule.severity} onChange={event => updateModerationRule(rule.id, { severity: event.target.value })} className="input-field text-xs" aria-label="Rule severity">
                        <option value="MEDIUM">Medium</option>
                        <option value="HIGH">High</option>
                      </select>
                      <label className="flex items-center gap-2 text-xs">
                        <input type="checkbox" checked={Boolean(rule.enabled)} onChange={event => updateModerationRule(rule.id, { enabled: event.target.checked })} />
                        <AdminStatusBadge value={rule.enabled ? 'active' : 'inactive'} />
                      </label>
                      <button type="button" onClick={() => removeModerationRule(rule.id)} className="text-xs font-semibold text-soot-600">Delete</button>
                    </div>
                  ))}
                  {moderationRules.length === 0 && <p className="p-8 text-center text-sm text-surface-500">No custom rules. Built-in safety terms remain active.</p>}
                </div>
              </section>
            )}

            {activeTab === 'policy-review' && !adminSectionLoading && (
              <section className="space-y-4">
                <form onSubmit={savePolicyReview} className="glass-card space-y-3 rounded-2xl border border-surface-200/80 p-4 shadow-sm dark:border-surface-700 sm:p-5"><h2 className="font-display text-lg font-bold text-surface-900 dark:text-white">Record This Week&apos;s Policy Review</h2><textarea value={policySummary} onChange={event => setPolicySummary(event.target.value)} minLength={20} maxLength={5000} rows={4} required placeholder="Summarize policy changes, moderation trends, and actions agreed this week." className="input-field resize-y" /><button type="submit" className="btn-primary">Save weekly review</button></form>
                <div className="space-y-3">
                  {policyReviews.map(review => (
                    <article key={review.id} className="glass-card rounded-2xl border border-surface-200/80 p-4 shadow-sm dark:border-surface-700 sm:p-5">
                      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-surface-500">
                        <span>Week of <AdminDateTime value={review.review_week} dateOnly /></span>
                        <AdminUserSummary anonymousId={review.reviewer_anonymous_id} fallback="Administrator" compact />
                      </div>
                      <div className="mt-3 text-sm"><AdminTextPreview value={review.summary} label="Show full policy review" maxLength={700} /></div>
                    </article>
                  ))}
                </div>
                {policyReviews.length === 0 && <p className="text-center text-sm text-surface-500">No weekly reviews have been recorded.</p>}
              </section>
            )}

            {activeTab === 'audit-logs' && (
              <div className="glass-card overflow-hidden rounded-2xl border border-surface-200/80 shadow-sm dark:border-surface-700">
                <div className="flex items-center justify-between border-b border-surface-200 p-4 dark:border-surface-700 sm:p-5">
                  <h3 className="flex items-center gap-2 font-display text-lg font-bold text-surface-900 dark:text-white">
                    <History className="h-5 w-5 text-mist-600 dark:text-mist-300" /> System Audit Logs
                  </h3>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[760px] text-left">
                    <thead className="border-b border-surface-200 bg-surface-50/90 text-xs uppercase tracking-widest text-surface-600 dark:border-surface-700 dark:bg-surface-800/70 dark:text-surface-300">
                      <tr>
                        <th className="px-6 py-4">Admin/System</th>
                        <th className="px-6 py-4">Action</th>
                        <th className="px-6 py-4">Target</th>
                        <th className="px-6 py-4">Details</th>
                        <th className="px-6 py-4">Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-surface-100 dark:divide-surface-800">
                      {auditLogs.map(log => (
                        <tr key={log.id} className="text-sm transition-colors hover:bg-eucalyptus-50/50 dark:hover:bg-surface-800/50">
                          <td className="px-6 py-4">
                            <AdminUserSummary
                              anonymousId={log.actor_anonymous_id}
                              role={log.actor_role}
                              referenceId={log.user_id}
                              fallback="System"
                              compact
                            />
                          </td>
                          <td className="px-6 py-4"><AdminStatusBadge value={log.action} kind="action" /></td>
                          <td className="px-6 py-4">
                            {String(log.target_type || '').toLowerCase() === 'user' ? (
                              <AdminUserSummary
                                anonymousId={log.target_anonymous_id}
                                role={log.target_role}
                                referenceId={log.target_id}
                                fallback="User identity unavailable"
                                compact
                              />
                            ) : log.target_type ? (
                              <span title={log.target_id ? `Internal reference #${log.target_id}` : undefined}>
                                {formatAdminLabel(log.target_type)} target
                              </span>
                            ) : (
                              <span className="text-surface-500">No target</span>
                            )}
                          </td>
                          <td className="max-w-md px-6 py-4 text-xs text-surface-600 dark:text-surface-400">
                            <AdminRecordDetails value={log.details} primaryCount={3} />
                          </td>
                          <td className="px-6 py-4 text-surface-500 text-xs"><AdminDateTime value={log.created_at} /></td>
                        </tr>
                      ))}
                      {auditLogs.length === 0 && (
                        <tr>
                          <td colSpan="5" className="px-6 py-10 text-center text-surface-500">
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
      <ActionDialog
        isOpen={Boolean(departmentAssignDialog)}
        title="Assign Department Admin"
        description="Choose the department this Administrator can manage."
        confirmLabel="Save assignment"
        reasonLabel="Department"
        reasonPlaceholder="e.g. Computer Science"
        reasonValue={departmentAssignValue}
        onReasonChange={(value) => {
          setDepartmentAssignValue(value);
          setDepartmentAssignError('');
        }}
        reasonError={departmentAssignError}
        onConfirm={confirmDepartmentAssignment}
        onCancel={() => {
          setDepartmentAssignDialog(null);
          setDepartmentAssignValue('');
          setDepartmentAssignError('');
        }}
      />
      <ActionDialog
        isOpen={invalidateDialogOpen}
        title="Invalidate student and faculty sessions?"
        description="This emergency action invalidates active Student and Faculty sessions. Super Admin and unrelated sessions are preserved."
        confirmLabel="Invalidate sessions"
        cancelLabel="Cancel"
        danger
        busy={invalidateBusy}
        reasonLabel="Emergency justification"
        reasonPlaceholder="Minimum 10 characters"
        reasonValue={invalidateReason}
        onReasonChange={(value) => setInvalidateReason(value)}
        reasonError={invalidateReason.trim().length > 0 && invalidateReason.trim().length < 10 ? 'Provide at least 10 characters.' : ''}
        onConfirm={confirmInvalidateSessions}
        onCancel={() => {
          if (!invalidateBusy) {
            setInvalidateDialogOpen(false);
            setInvalidateReason('');
          }
        }}
      />
      {scoreOverrideTarget && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-surface-950/65 p-4 backdrop-blur-md" role="presentation">
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="score-override-title"
            onSubmit={handleOverrideBehaviorScore}
            className="glass-card max-h-[calc(100vh-2rem)] w-full max-w-lg overflow-y-auto space-y-5 rounded-2xl border border-surface-200 p-5 shadow-2xl sm:p-6 dark:border-surface-700"
          >
            <div>
              <div className="flex items-center justify-between gap-3">
                <h2 id="score-override-title" className="font-display text-lg font-bold text-surface-900 dark:text-white">Override behavior score</h2>
                <span className="rounded-full border border-mist-400/30 bg-mist-100 px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-mist-800 dark:border-mist-700/50 dark:bg-mist-500/10 dark:text-mist-200">Admin action</span>
              </div>
              <div className="mt-2">
                <AdminUserSummary anonymousId={scoreOverrideTarget.anonymous_id} fallback="Identity unavailable" referenceId={scoreOverrideTarget.id} />
              </div>
              <p className="mt-2 text-sm text-surface-600 dark:text-surface-300">
                Current score: <strong>{scoreOverrideTarget.behavior_score ?? 'Not recorded'}</strong>
                {scoreOverrideTarget.behavior_score !== null && scoreOverrideTarget.behavior_score !== undefined ? ' / 100' : ''}
              </p>
            </div>
            <label className="block text-sm font-semibold text-surface-700 dark:text-surface-200">
              New score
              <input
                type="number"
                min="0"
                max="100"
                step="1"
                required
                value={scoreOverrideDraft}
                onChange={event => setScoreOverrideDraft(event.target.value)}
                className="input-field mt-1 w-full"
              />
            </label>
            <label className="block text-sm font-semibold text-surface-700 dark:text-surface-200">
              Justification
              <textarea
                rows={4}
                minLength={10}
                maxLength={1000}
                required
                value={scoreOverrideJustification}
                onChange={event => setScoreOverrideJustification(event.target.value)}
                placeholder="Explain why this adjustment is necessary."
                className="input-field mt-1 w-full resize-y"
              />
            </label>
            {scoreOverrideError && <p role="alert" className="text-sm text-soot-600 dark:text-soot-300">{scoreOverrideError}</p>}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setScoreOverrideTarget(null)}
                disabled={scoreOverrideSaving}
                className="btn-secondary"
              >
                Cancel
              </button>
              <button type="submit" disabled={scoreOverrideSaving} className="btn-primary disabled:opacity-50">
                {scoreOverrideSaving ? 'Saving…' : 'Save score'}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}

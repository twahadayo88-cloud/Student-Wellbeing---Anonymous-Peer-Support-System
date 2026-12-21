import { useState, useEffect } from 'react';
import {
  Award,
  BookOpen,
  HeartHandshake,
  Inbox,
  MessageSquare,
  Search,
  ShieldCheck,
  Signal,
  Sparkles,
  UserRound,
  Users,
} from 'lucide-react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import AppShell from '../components/layout/AppShell';
import useAuth from '../hooks/useAuth';
import api from '../services/api';
import { useSocket } from '../context/SocketContext';
import toast from 'react-hot-toast';
import ChatBox from '../components/chat/ChatBox';
import OnboardingModal from '../components/modals/OnboardingModal';
import ChatRequestModal from '../components/modals/ChatRequestModal';
import BadgeDisplay from '../components/trust/BadgeDisplay';
import FacultyDashboard from '../components/dashboard/FacultyDashboard';
import ChatRequestsCenter from '../components/dashboard/ChatRequestsCenter';

/** DiceBear Notionists avatar URL */
const dicebearUrl = (seed) =>
  `https://api.dicebear.com/7.x/notionists/svg?seed=${encodeURIComponent(seed || 'peer')}&backgroundColor=transparent`;

const fadeUp = (delay = 0, shouldReduceMotion = false) => ({
  initial: shouldReduceMotion ? false : { opacity: 0, y: 20 },
  animate: { opacity: 1, y: 0 },
  transition: shouldReduceMotion ? { duration: 0 } : { duration: 0.5, delay, ease: [0.22, 1, 0.36, 1] },
});

export default function Dashboard() {
  const { user } = useAuth();
  const { socket, isConnected, connError } = useSocket();
  const shouldReduceMotion = useReducedMotion();
  const [searchParams] = useSearchParams();

  const [conversations, setConversations] = useState([]);
  const [activePeer, setActivePeer] = useState(null);
  const [myProfile, setMyProfile] = useState(null);
  const [recommendations, setRecommendations] = useState([]);
  const [isLoadingMatches, setIsLoadingMatches] = useState(true);
  const [pendingRequests, setPendingRequests] = useState({ incoming: [], sent: [] });
  const [selectedPeerForRequest, setSelectedPeerForRequest] = useState(null);
  const [selectedPeerForDetails, setSelectedPeerForDetails] = useState(null);
  const [showOnboarding, setShowOnboarding] = useState(
    user?.onboarding_required === true && user?.role === 'student'
  );
  const { updateUser } = useAuth();
  const [socketReady, setSocketReady] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('All areas');
  const [respondingRequestId, setRespondingRequestId] = useState(null);
  const isRequestsView = user?.role === 'student' && searchParams.get('view') === 'requests';

  // --- Real-time Socket Data ------------------------------------------
  useEffect(() => {
    if (!socket || !isConnected) return;
    socket.emit('dashboard:init');
    setSocketReady(true);

    const onDashboardData = (data) => {
      setMyProfile(prev => ({
        ...prev,
        anonymous_id: data.anonymous_id,
        badge_tier: data.badge_tier || 'bronze',
      }));
      setConversations(data.active_chats || []);
      setPendingRequests(data.pending_requests || { incoming: [], sent: [] });
      setRecommendations(data.recommended_peers || []);
      setIsLoadingMatches(false);
      if (data.onboarding_required !== undefined) {
        setShowOnboarding(data.onboarding_required && user?.role === 'student');
      }
    };

    const onChatRequestNew = (data) => {
      setPendingRequests(prev => ({
        ...prev,
        incoming: [
          { ...data, status: data.status || 'pending' },
          ...prev.incoming.filter((request) => (request.id || request.request_id) !== (data.id || data.request_id)),
        ],
      }));
    };

    const onChatRequestAccepted = (data) => {
      setPendingRequests(prev => ({
        ...prev,
        sent: prev.sent.map(r => r.id === data.request_id ? { ...r, status: 'accepted' } : r),
      }));
      socket.emit('dashboard:init');
    };

    const onChatRequestDeclined = (data) => {
      setPendingRequests(prev => ({
        ...prev,
        sent: prev.sent.map(r => r.id === data.request_id ? { ...r, status: 'declined' } : r),
      }));
      socket.emit('dashboard:init');
    };

    const onBadgeUpgraded = (data) => {
      toast.success(`ðŸ† You reached ${data.new_tier.toUpperCase()} tier!`, { duration: 6000 });
      setMyProfile(prev => prev ? { ...prev, badge_tier: data.new_tier } : prev);
    };

    const onMatchNew = (data) => setRecommendations(prev => [data, ...prev]);
    const onConversationRefresh = () => socket.emit('dashboard:init');

    socket.on('dashboard:data', onDashboardData);
    socket.on('dashboard:error', () => setIsLoadingMatches(false));
    socket.on('chat_request:new', onChatRequestNew);
    socket.on('chat_request:accepted', onChatRequestAccepted);
    socket.on('chat_request:declined', onChatRequestDeclined);
    socket.on('badge:tier_upgraded', onBadgeUpgraded);
    socket.on('match:new', onMatchNew);
    socket.on('conversation:refresh', onConversationRefresh);

    return () => {
      socket.off('dashboard:data', onDashboardData);
      socket.off('dashboard:error');
      socket.off('chat_request:new', onChatRequestNew);
      socket.off('chat_request:accepted', onChatRequestAccepted);
      socket.off('chat_request:declined', onChatRequestDeclined);
      socket.off('badge:tier_upgraded', onBadgeUpgraded);
      socket.off('match:new', onMatchNew);
      socket.off('conversation:refresh', onConversationRefresh);
    };
  }, [socket, isConnected, user?.role]);

  const handleResponseToRequest = async (requestId, status) => {
    setRespondingRequestId(requestId);
    try {
      await api.post('/chat/respond', { request_id: requestId, status });
      setPendingRequests((prev) => ({
        ...prev,
        incoming: prev.incoming.map((request) =>
          (request.id || request.request_id) === requestId
            ? { ...request, status }
            : request
        ),
      }));
      socket?.emit('dashboard:init');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Error responding to request');
    } finally {
      setRespondingRequestId(null);
    }
  };

  // --- Faculty Dashboard View ---------------------------------------
  if (user?.role === 'department_admin') {
    return <Navigate to="/admin" replace />;
  }

  if (user?.role === 'admin' || user?.role === 'super_admin') {
    return <Navigate to="/admin" replace />;
  }

  if (user?.role === 'faculty') {
    return (
      <AppShell variant="sidebar" maxWidth="max-w-7xl">
        <FacultyDashboard user={user} />
      </AppShell>
    );
  }

  // --- Loading / Disconnect State ------------------------------------
  if (!isConnected && !socketReady) {
    return (
      <AppShell
        variant="auto"
        isAdmin={user?.role === 'admin' || user?.role === 'department_admin' || user?.role === 'super_admin'}
        maxWidth="max-w-7xl"
        className="flex min-h-[calc(100vh-10rem)] items-center justify-center"
      >
        <div className="glass-card mx-auto max-w-sm rounded-2xl border border-eucalyptus-400/30 px-8 py-10 text-center shadow-sm dark:border-eucalyptus-400/20">
            <div className="mx-auto h-12 w-12 rounded-full border-4 border-eucalyptus-200 border-t-eucalyptus-600 animate-spin dark:border-eucalyptus-800 dark:border-t-eucalyptus-300" />
            <p className="mt-5 font-semibold text-surface-700 dark:text-surface-300">
              {connError ? 'Connection lost — Reconnecting...' : 'Connecting to PeerBridge...'}
            </p>
            {connError && <p className="mt-2 text-xs text-soot-700 dark:text-soot-300">{connError}</p>}
        </div>
      </AppShell>
    );
  }

  const incomingCount = pendingRequests.incoming.filter((request) => request.status === 'pending').length;
  const sidebarRequestCount = incomingCount;
  const normalizeArea = (area) => typeof area === 'string'
    ? area.trim().replace(/\s+/g, ' ').toLowerCase()
    : '';
  const availableAreas = [
    'All areas',
    ...Array.from(recommendations.reduce((areas, peer) => {
      const label = typeof peer.department === 'string'
        ? peer.department.trim().replace(/\s+/g, ' ')
        : '';
      const key = normalizeArea(label);
      if (key && !areas.has(key)) areas.set(key, label);
      return areas;
    }, new Map()).values()),
  ];

  const filteredRecommendations = recommendations.filter((peer) => {
    const searchable = [
      peer.anonymous_id,
      peer.department,
      ...(Array.isArray(peer.subjects) ? peer.subjects : []),
    ].filter(Boolean).join(' ').toLowerCase();
    const matchesSearch = searchable.includes(searchQuery.trim().toLowerCase());
    const matchesDepartment = departmentFilter === 'All areas' ||
      normalizeArea(peer.department) === normalizeArea(departmentFilter);
    return matchesSearch && matchesDepartment;
  });

  return (
    <>
      <AppShell
        variant="auto"
        isAdmin={user?.role === 'admin' || user?.role === 'department_admin' || user?.role === 'super_admin'}
        maxWidth="max-w-6xl"
        incomingCount={sidebarRequestCount}
        className="pb-8"
      >

          {/* PAGE HEADER (standardized) */}
          {!isRequestsView && <motion.div {...fadeUp(0, shouldReduceMotion)}>
            <div className="mb-6 flex flex-col gap-3 pt-2 sm:flex-row sm:items-end sm:justify-between">
              <div className="min-w-0">
                <p className="mb-1 text-xs font-bold uppercase tracking-[0.18em] text-eucalyptus-700 dark:text-eucalyptus-300">
                  Student workspace
                </p>
                <h1 className="font-display text-2xl font-bold tracking-tight text-surface-900 dark:text-white sm:text-3xl">
                  Welcome back, <span className="brand-text">{myProfile?.anonymous_id?.split('#')[0] || 'Peer'}</span>
                </h1>
                <p className="mt-1 flex items-center gap-1.5 text-sm text-surface-600 dark:text-surface-300">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-eucalyptus-600 dark:text-eucalyptus-400" />
                  Trust-Based Secure Dashboard
                </p>
              </div>
              {myProfile?.anonymous_id && (
                <div className="inline-flex max-w-full items-center gap-2 self-start rounded-xl border border-eucalyptus-400/30 bg-eucalyptus-100/70 px-3 py-2 text-xs dark:border-eucalyptus-400/20 dark:bg-eucalyptus-500/10 sm:self-auto">
                  <span className="text-surface-500 dark:text-surface-400">Your anonymous ID</span>
                  <span className="max-w-48 truncate font-mono font-bold text-eucalyptus-800 dark:text-eucalyptus-200" title={myProfile.anonymous_id}>
                    {myProfile.anonymous_id}
                  </span>
                </div>
              )}
            </div>
          </motion.div>}

          {isRequestsView ? (
            <ChatRequestsCenter
              requests={pendingRequests}
              onRespond={handleResponseToRequest}
              respondingRequestId={respondingRequestId}
            />
          ) : (
          <>
          {/* --- Redesigned Student Hero + Integrated Bento Metrics --- */}
          <motion.div
            {...fadeUp(0.1, shouldReduceMotion)}
            className="relative mx-auto mb-6 w-full max-w-6xl overflow-hidden rounded-3xl border border-eucalyptus-400/30 bg-[#FAF8F2]/95 p-5 shadow-lg shadow-surface-900/5 dark:border-eucalyptus-400/20 dark:bg-surface-900/95 sm:p-7"
          >
            <div className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full bg-eucalyptus-500/10 blur-3xl" />
            <div className="pointer-events-none absolute -bottom-24 left-1/3 h-56 w-56 rounded-full bg-mist-500/10 blur-3xl" />

            {/* Top Row — Identity, Quick Actions & Illustration */}
            <div className="relative z-10 grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1fr)_12rem] lg:items-center">
              <div className="min-w-0 max-w-3xl">
                <span className="mb-3 inline-flex items-center gap-1.5 rounded-full border border-eucalyptus-400/30 bg-eucalyptus-100/80 px-3 py-1 text-xs font-bold text-eucalyptus-800 dark:border-eucalyptus-400/20 dark:bg-eucalyptus-500/10 dark:text-eucalyptus-200">
                  <Sparkles className="h-3.5 w-3.5 text-eucalyptus-600 dark:text-eucalyptus-300" />
                  PeerBridge Student Hub
                </span>
                <h2 className="font-display text-2xl font-bold leading-tight tracking-tight text-surface-900 dark:text-white sm:text-3xl">
                  Connect, Learn &amp; Grow with Verified Peers
                </h2>
                <p className="mt-2 max-w-2xl text-sm leading-relaxed text-surface-600 dark:text-surface-300">
                  Discover high-trust study partners, manage peer chat requests, and stay on top of your academic support &amp; wellbeing.
                </p>
                <div className="mt-5 flex flex-wrap gap-2.5">
                  <Link to="/academic" className="btn-primary min-h-11 px-4 py-2.5 text-sm">
                    <BookOpen className="h-3.5 w-3.5" />
                    Ask for Help
                  </Link>
                  <Link to="/chat" className="btn-secondary min-h-11 px-4 py-2.5 text-sm">
                    <MessageSquare className="h-3.5 w-3.5 text-eucalyptus-600 dark:text-eucalyptus-300" />
                    Open Messages
                  </Link>
                  <Link to="/mood" className="btn-secondary min-h-11 px-4 py-2.5 text-sm">
                    <HeartHandshake className="h-3.5 w-3.5 text-mist-700 dark:text-mist-300" />
                    Daily Mood Check-in
                  </Link>
                </div>
              </div>

              {/* Student identity avatar */}
              <motion.div
                initial={shouldReduceMotion ? false : { opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.35, ease: 'easeOut' }}
                className="relative h-32 w-32 justify-self-center lg:h-44 lg:w-44"
              >
                <div
                  className={`absolute inset-0 rounded-full opacity-50 blur-2xl ${shouldReduceMotion ? '' : 'animate-pulse-slow'}`}
                  style={{ background: 'radial-gradient(circle, rgba(152,170,157,0.38), rgba(179,201,214,0.28), transparent 70%)' }}
                />
                <div className="absolute inset-0 flex items-center justify-center rounded-full border-2 border-eucalyptus-400/40 bg-gradient-to-br from-eucalyptus-100 to-mist-100 text-eucalyptus-700 shadow-xl shadow-eucalyptus-700/15 dark:from-surface-800 dark:to-surface-900 dark:text-eucalyptus-200">
                  <UserRound className="h-16 w-16 md:h-20 md:w-20" aria-hidden="true" />
                </div>
                <img
                  src={dicebearUrl(myProfile?.anonymous_id || user?.anonymous_id || 'PB')}
                  alt="Your anonymous profile avatar"
                  className="relative h-full w-full rounded-full border-2 border-primary-400/40 object-cover shadow-xl shadow-primary-700/20"
                  onError={(event) => {
                    event.currentTarget.style.display = 'none';
                  }}
                />
              </motion.div>
            </div>

            {/* Bottom Row — Compact, Attractive Stat Pills */}
            <div className="relative z-10 mt-7 grid grid-cols-1 gap-3 border-t border-eucalyptus-400/20 pt-5 sm:grid-cols-2 lg:grid-cols-4 dark:border-eucalyptus-400/15">
              <motion.div
                initial={shouldReduceMotion ? false : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.35, delay: 0.12 }}
                whileHover={shouldReduceMotion ? undefined : { y: -3, scale: 1.02 }}
              >
                <Link
                  to="/chat"
                  className="glass-card group flex min-h-24 items-center gap-3 rounded-2xl border border-eucalyptus-400/25 px-4 py-4 transition-all hover:-translate-y-0.5 hover:border-eucalyptus-500/50 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-eucalyptus-500 dark:border-eucalyptus-400/15"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-eucalyptus-400/25 bg-eucalyptus-100 text-eucalyptus-700 dark:border-eucalyptus-400/20 dark:bg-eucalyptus-500/15 dark:text-eucalyptus-200">
                    <MessageSquare className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-surface-600 dark:text-surface-300">Active Chats</p>
                    <p className="mt-1 font-mono text-2xl font-black leading-tight text-eucalyptus-800 dark:text-eucalyptus-200">{conversations.length}</p>
                  </div>
                </Link>
              </motion.div>

              <motion.div
                initial={shouldReduceMotion ? false : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.35, delay: 0.18 }}
                whileHover={shouldReduceMotion ? undefined : { y: -3, scale: 1.02 }}
                className="glass-card flex min-h-24 items-center gap-3 rounded-2xl border border-mist-400/25 px-4 py-4 dark:border-mist-400/15"
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-mist-400/30 bg-mist-100 text-mist-700 dark:border-mist-400/20 dark:bg-mist-500/15 dark:text-mist-200">
                  <Users className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-surface-600 dark:text-surface-300">Matching Peers</p>
                  <p className="mt-1 font-mono text-2xl font-black leading-tight text-mist-700 dark:text-mist-200">{recommendations.length}</p>
                </div>
              </motion.div>

              <motion.div
                initial={shouldReduceMotion ? false : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.35, delay: 0.24 }}
                whileHover={shouldReduceMotion ? undefined : { y: -3, scale: 1.02 }}
              >
                <Link
                  to="/dashboard?view=requests"
                  className="glass-card group flex min-h-24 items-center gap-3 rounded-2xl border border-mist-400/25 px-4 py-4 transition-all hover:-translate-y-0.5 hover:border-mist-500/50 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-eucalyptus-500 dark:border-mist-400/15"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-mist-400/30 bg-mist-100 text-mist-700 dark:border-mist-400/20 dark:bg-mist-500/15 dark:text-mist-200">
                    <Inbox className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-surface-600 dark:text-surface-300">Requests</p>
                    <p className="mt-1 font-mono text-2xl font-black leading-tight text-mist-700 dark:text-mist-200">{incomingCount}</p>
                  </div>
                </Link>
              </motion.div>

              <motion.div
                initial={shouldReduceMotion ? false : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.35, delay: 0.3 }}
                whileHover={shouldReduceMotion ? undefined : { y: -3, scale: 1.02 }}
              >
                <Link
                  to="/leaderboard"
                  className="glass-card group flex min-h-24 items-center gap-3 rounded-2xl border border-eucalyptus-400/25 px-4 py-4 transition-all hover:-translate-y-0.5 hover:border-eucalyptus-500/50 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-eucalyptus-500 dark:border-eucalyptus-400/15"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-eucalyptus-400/25 bg-eucalyptus-100 text-eucalyptus-700 dark:border-eucalyptus-400/20 dark:bg-eucalyptus-500/15 dark:text-eucalyptus-200">
                    <Award className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-surface-600 dark:text-surface-300">Badge Tier</p>
                    <div className="mt-0.5">
                      {myProfile?.badge_tier ? (
                        <BadgeDisplay tier={myProfile.badge_tier} size="sm" />
                      ) : (
                        <span className="text-sm font-black text-slate-500 dark:text-gray-400">—</span>
                      )}
                    </div>
                  </div>
                </Link>
              </motion.div>
            </div>
          </motion.div>


          {/* --- Recommended Peers (Full Width) --- */}
          <div className="space-y-6">
            <div>
              <motion.section {...fadeUp(0.2, shouldReduceMotion)}>
                <div className="w-full space-y-5 pt-1">
                  {/* Section Heading + Live Filter Bar */}
                  <div className="glass-card flex min-w-0 flex-col gap-3 rounded-2xl border border-surface-200/80 p-4 shadow-sm dark:border-surface-700 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <h2 className="font-display text-base font-bold text-surface-900 dark:text-white">
                        Recommended Peers
                      </h2>
                      <p className="mt-1 text-xs text-surface-600 dark:text-surface-400">
                        Matched by shared subjects, semester proximity, and trust score
                      </p>
                    </div>
                    <div className="flex w-full min-w-0 flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">
                      <div className="relative w-full sm:w-auto">
                        <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                        <input
                          type="text"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="Filter peers or subjects..."
                          className="input-field w-full py-1.5 pl-10 pr-3 text-xs sm:w-64 md:w-72"
                        />
                      </div>
                      <select
                        value={departmentFilter}
                        onChange={(e) => setDepartmentFilter(e.target.value)}
                        className="input-field w-full min-w-[140px] px-3 py-1.5 text-xs sm:w-auto"
                        aria-label="Filter peers by department"
                      >
                        {availableAreas.map((area) => (
                          <option key={area} value={area}>{area}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {isLoadingMatches ? (
                    <div className="grid w-full grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3" aria-label="Loading recommended peers">
                      {[1, 2, 3].map(i => (
                        <div key={i} className="glass-card w-full overflow-hidden rounded-2xl border border-surface-200/80 dark:border-surface-700">
                          <div className="flex items-center gap-3 border-b border-surface-200 px-5 py-4 dark:border-surface-700">
                            <div className="skeleton h-11 w-11 rounded-full" />
                            <div className="space-y-2">
                              <div className="skeleton h-3 w-28 rounded" />
                              <div className="skeleton h-2.5 w-20 rounded" />
                            </div>
                          </div>
                          <div className="space-y-3 p-5">
                            <div className="skeleton h-2.5 w-24 rounded" />
                            <div className="flex gap-2">
                              <div className="skeleton h-7 w-20 rounded-lg" />
                              <div className="skeleton h-7 w-16 rounded-lg" />
                            </div>
                            <div className="skeleton h-10 w-full rounded-xl" />
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : filteredRecommendations.length > 0 ? (
                    <div className="grid w-full grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
                      {filteredRecommendations.map((peer, idx) => (
                        <motion.div
                          key={peer.anonymous_id}
                          initial={shouldReduceMotion ? false : { opacity: 0, y: 14, scale: 0.98 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          whileHover={shouldReduceMotion ? undefined : { y: -4 }}
                          transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.3, delay: Math.min(idx * 0.05, 0.3) }}
                          className="glass-card group w-full min-w-0 overflow-hidden rounded-2xl border border-surface-200/80 transition-all duration-300 hover:-translate-y-0.5 hover:border-eucalyptus-400/60 hover:shadow-lg dark:border-surface-700"
                        >
                          {/* Card Top Header */}
                          <div className="flex items-start justify-between gap-3 border-b border-surface-200 bg-eucalyptus-50/40 px-4 py-4 dark:border-surface-700 dark:bg-surface-800/40 sm:px-5">
                            <div className="flex min-w-0 items-center gap-3">
                              <div className="h-12 w-12 shrink-0 overflow-hidden rounded-full border border-eucalyptus-400/30 bg-eucalyptus-100 shadow-sm dark:border-eucalyptus-400/20 dark:bg-surface-800">
                                <img src={dicebearUrl(peer.anonymous_id)} alt="Peer avatar"
                                  className="w-full h-full object-cover"
                                  onError={(e) => { e.target.style.display = 'none'; }} />
                              </div>
                              <div className="min-w-0">
                                <p className="truncate font-mono text-sm font-bold text-surface-900 dark:text-white" title={peer.anonymous_id}>
                                  {peer.anonymous_id}
                                </p>
                                <p className="mt-1 text-xs text-surface-600 dark:text-surface-400">
                                  {peer.department || 'Department unavailable'}
                                  {peer.semester ? ` · Semester ${peer.semester}` : ''}
                                </p>
                              </div>
                            </div>
                            {/* Badge Tier Icon */}
                            <button
                              type="button"
                              onClick={() => setSelectedPeerForDetails(peer)}
                              aria-label={`Show ${peer.badge_tier || 'bronze'} badge details`}
                              className="shrink-0 rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-eucalyptus-500 focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-offset-surface-900"
                            >
                              <BadgeDisplay tier={peer.badge_tier} size="sm" showLabel={false} />
                            </button>
                          </div>

                          {/* Card Body — Specialties & Subjects Tags */}
                          <div className="space-y-3 p-4 sm:p-5">
                            <p className="text-xs font-bold uppercase tracking-wider text-surface-500 dark:text-surface-400">Specialties &amp; subjects</p>
                            <div className="flex min-h-8 flex-wrap gap-2">
                              {Array.isArray(peer.subjects) && peer.subjects.slice(0, 3).map(s => (
                                <span key={s} className="rounded-lg border border-mist-300/60 bg-mist-100/70 px-2.5 py-1.5 text-xs font-medium text-mist-800 dark:border-mist-700/50 dark:bg-mist-500/10 dark:text-mist-200">
                                  {s}
                                </span>
                              ))}
                              {(!Array.isArray(peer.subjects) || peer.subjects.length === 0) && (
                                <span className="text-xs text-surface-500 dark:text-surface-400">No subjects listed</span>
                              )}
                            </div>
                          </div>

                          {/* Card Bottom Action */}
                          <div className="px-4 pb-4 pt-1 sm:px-5 sm:pb-5">
                            <button
                              onClick={() => setSelectedPeerForRequest(peer)}
                              className="btn-primary min-h-11 w-full py-3 text-sm"
                            >
                              Send Chat Request
                            </button>
                          </div>
                        </motion.div>
                      ))}
                    </div>
                  ) : recommendations.length > 0 ? (
                    <div className="glass-card col-span-full w-full rounded-2xl border border-surface-200/80 p-8 text-center dark:border-surface-700 sm:p-10">
                      <h3 className="mb-2 font-display text-lg font-bold text-surface-900 dark:text-white">No peers match those filters</h3>
                      <p className="text-sm text-surface-600 dark:text-surface-400">Try a different search or select another area.</p>
                    </div>
                  ) : (
                    <div className="glass-card col-span-full w-full rounded-2xl border border-surface-200/80 p-8 text-center dark:border-surface-700 sm:p-10">
                      <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl border border-eucalyptus-400/30 bg-eucalyptus-100 text-eucalyptus-700 dark:border-eucalyptus-400/20 dark:bg-eucalyptus-500/10 dark:text-eucalyptus-200">
                        <Signal className="h-7 w-7" />
                      </div>
                      <h3 className="mb-2 font-display text-lg font-bold text-surface-900 dark:text-white">No matches yet</h3>
                      <p className="mx-auto max-w-xs text-sm text-surface-600 dark:text-surface-400">
                        No peer matches available right now. Post an academic help request to get matched.
                      </p>
                      <Link to="/academic" className="btn-primary mt-5 text-sm px-6 py-2">
                        Browse Academic Board
                      </Link>
                    </div>
                  )}
                </div>
              </motion.section>
            </div>
          </div>

          {/* --- Quick Actions Strip (kept hidden for student since shortcuts are in right rail) --- */}
          {false && user?.role !== 'student' && <motion.div {...fadeUp(0.5, shouldReduceMotion)} className="mt-8 grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { to: '/chat', label: 'Messages', icon: 'ðŸ’¬', color: 'from-primary-500/10 to-primary-700/10', border: 'rgba(108,122,137,0.15)' },
              { to: '/academic', label: 'Academic Board', icon: 'ðŸŽ“', color: 'from-primary-500/10 to-primary-700/10', border: 'rgba(108,122,137,0.15)' },
              { to: '/mood', label: 'Mood Tracker', icon: 'ðŸŒŸ', color: 'from-primary-500/10 to-primary-700/10', border: 'rgba(108,122,137,0.15)' },
              { to: '/leaderboard', label: 'Leaderboard', icon: 'ðŸ†', color: 'from-eucalyptus-500/10 to-mist-500/10', border: 'rgba(152,170,157,0.2)' },
            ].map((action) => (
              <Link key={action.to} to={action.to}
                className={`glass-card p-4 flex flex-col items-center gap-2 text-center group hover:scale-[1.03] transition-transform`}
                style={{ border: `1px solid ${action.border}` }}>
                <span className="text-2xl group-hover:scale-110 transition-transform">{action.icon}</span>
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">{action.label}</span>
              </Link>
            ))}
          </motion.div>}
          </>
          )}
      </AppShell>

      <OnboardingModal
        isOpen={showOnboarding}
        onClose={() => {
          setShowOnboarding(false);
          setMyProfile(prev => ({ ...prev, onboarding_required: false }));
          updateUser({ onboarding_required: false });
        }}
        anonymousId={myProfile?.anonymous_id}
      />

      <ChatRequestModal
        isOpen={!!selectedPeerForRequest}
        onClose={() => setSelectedPeerForRequest(null)}
        peer={selectedPeerForRequest}
        onSuccess={() => {
          api.get('/chat/pending').then(r => {
            if (r.data.success) setPendingRequests(r.data.data);
          });
        }}
      />

      <AnimatePresence initial={false}>
      {selectedPeerForDetails && (
        <motion.div
          initial={shouldReduceMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={shouldReduceMotion ? undefined : { opacity: 0 }}
          transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.18 }}
          className="fixed inset-0 z-[100] flex items-center justify-center bg-surface-950/65 p-4 backdrop-blur-md"
          onClick={() => setSelectedPeerForDetails(null)}
        >
          <motion.section
            initial={shouldReduceMotion ? false : { opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={shouldReduceMotion ? undefined : { opacity: 0, y: 8, scale: 0.98 }}
            transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.2 }}
            role="dialog"
            aria-modal="true"
            aria-labelledby="peer-badge-details-title"
            className="glass-card relative max-h-[calc(100vh-2rem)] w-full max-w-md overflow-y-auto rounded-2xl border border-surface-200 p-5 text-surface-900 shadow-2xl dark:border-surface-700 dark:text-surface-100 sm:p-6"
            onClick={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setSelectedPeerForDetails(null)}
              aria-label="Close peer details"
              className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-xl border border-surface-200 bg-white/80 text-surface-600 transition-colors hover:border-eucalyptus-400 hover:text-surface-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-eucalyptus-500 dark:border-surface-700 dark:bg-surface-800 dark:text-surface-300 dark:hover:text-white"
            >
              ×
            </button>
            <h2 id="peer-badge-details-title" className="mb-5 pr-12 font-display text-lg font-bold">Peer details</h2>
            <div className="mb-5 flex items-center gap-3 rounded-2xl border border-surface-200 bg-eucalyptus-50/50 p-3 dark:border-surface-700 dark:bg-surface-800/50">
              <div className="h-12 w-12 shrink-0 overflow-hidden rounded-full border border-eucalyptus-400/30 bg-eucalyptus-100 dark:border-eucalyptus-400/20 dark:bg-surface-800">
                <img src={dicebearUrl(selectedPeerForDetails.anonymous_id)} alt="Peer avatar" className="h-full w-full object-cover" />
              </div>
              <div className="min-w-0">
                <p className="truncate font-mono text-sm font-bold" title={selectedPeerForDetails.anonymous_id}>{selectedPeerForDetails.anonymous_id}</p>
                <p className="mt-1 text-xs text-surface-600 dark:text-surface-400">
                  {selectedPeerForDetails.department || 'Department unavailable'}{selectedPeerForDetails.semester ? ` · Semester ${selectedPeerForDetails.semester}` : ''}
                </p>
              </div>
            </div>
            <div className="mb-5">
              <p className="mb-2 text-xs font-bold uppercase tracking-wider text-surface-500 dark:text-surface-400">Trust badge</p>
              <BadgeDisplay tier={selectedPeerForDetails.badge_tier} size="md" />
            </div>
            <div className="mb-6">
              <p className="mb-2 text-xs font-bold uppercase tracking-wider text-surface-500 dark:text-surface-400">Specialties &amp; subjects</p>
              <div className="flex flex-wrap gap-2">
                {Array.isArray(selectedPeerForDetails.subjects) && selectedPeerForDetails.subjects.length > 0 ? (
                  selectedPeerForDetails.subjects.map((subject) => (
                    <span key={subject} className="rounded-lg border border-mist-300/60 bg-mist-100/70 px-3 py-1.5 text-xs font-medium text-mist-800 dark:border-mist-700/50 dark:bg-mist-500/10 dark:text-mist-200">{subject}</span>
                  ))
                ) : (
                  <span className="text-sm text-slate-600 dark:text-slate-400">No subjects listed</span>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setSelectedPeerForDetails(null);
                setSelectedPeerForRequest(selectedPeerForDetails);
              }}
              className="btn-primary min-h-11 w-full py-3 text-sm"
            >
              Send Chat Request
            </button>
          </motion.section>
        </motion.div>
      )}
      </AnimatePresence>

      <AnimatePresence>
        {activePeer && (
          <ChatBox key={activePeer.conversation_id || activePeer.anonymous_id} peer={activePeer} onClose={() => setActivePeer(null)} />
        )}
      </AnimatePresence>
    </>
  );
}

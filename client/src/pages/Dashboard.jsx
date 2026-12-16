import { useState, useEffect, useContext } from 'react';
import {
  Award,
  BookOpen,
  HeartHandshake,
  Inbox,
  MessageSquare,
  Moon,
  Search,
  Signal,
  Sparkles,
  Sun,
  Users,
} from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { ThemeContext } from '../context/ThemeContext';
import AppShell from '../components/layout/AppShell';
import PageHeader from '../components/layout/PageHeader';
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
  const { isDark, toggleTheme } = useContext(ThemeContext);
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
        isAdmin={user?.role === 'admin' || user?.role === 'super_admin'}
        maxWidth="max-w-7xl"
        className="flex min-h-[calc(100vh-10rem)] items-center justify-center"
      >
        <div className="text-center space-y-4">
            <div className="w-14 h-14 rounded-full mx-auto"
              style={{ border: '3px solid transparent', borderTopColor: '#6c7a89', animation: 'spin 0.8s linear infinite' }} />
            <p className="text-slate-600 dark:text-slate-400 font-semibold">
              {connError ? 'Connection lost — Reconnecting...' : 'Connecting to PeerBridge...'}
            </p>
            {connError && <p className="text-xs text-soot-600">{connError}</p>}
        </div>
      </AppShell>
    );
  }

  const incomingCount = pendingRequests.incoming.filter((request) => request.status === 'pending').length;
  const sidebarRequestCount = incomingCount;
  const availableAreas = [
    'All areas',
    ...new Set(recommendations.map((peer) => peer.department).filter(Boolean)),
  ];

  const filteredRecommendations = recommendations.filter((peer) => {
    const searchable = [
      peer.anonymous_id,
      peer.department,
      ...(Array.isArray(peer.subjects) ? peer.subjects : []),
    ].filter(Boolean).join(' ').toLowerCase();
    const matchesSearch = searchable.includes(searchQuery.trim().toLowerCase());
    const matchesDepartment = departmentFilter === 'All areas' ||
      peer.department === departmentFilter ||
      (Array.isArray(peer.subjects) && peer.subjects.includes(departmentFilter));
    return matchesSearch && matchesDepartment;
  });

  return (
    <>
      <AppShell
        variant="auto"
        isAdmin={user?.role === 'admin' || user?.role === 'super_admin'}
        maxWidth="max-w-6xl"
        incomingCount={sidebarRequestCount}
        className="pb-8"
      >

          {/* PAGE HEADER (standardized) */}
          {!isRequestsView && <motion.div {...fadeUp(0, shouldReduceMotion)}>
            <PageHeader
              title={<>Welcome back, <span className="brand-text">{myProfile?.anonymous_id?.split('#')[0] || 'Peer'}</span></>}
              subtitle="Trust-Based Secure Dashboard"
              myId={myProfile?.anonymous_id}
              tone="light"
              actions={
                user?.role === 'student' && (
                  <>
                    <button
                      type="button"
                      onClick={toggleTheme}
                      aria-label={`Switch to ${isDark ? 'light' : 'dark'} mode`}
                      title={`Switch to ${isDark ? 'light' : 'dark'} mode`}
                      className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition-colors hover:border-primary-300 hover:text-primary-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:border-primary-500/50 dark:hover:text-primary-300"
                    >
                      {isDark ? <Sun size={17} /> : <Moon size={17} />}
                    </button>
                  </>
                )
              }
            />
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
            className="relative mx-auto mb-6 w-full max-w-6xl overflow-hidden rounded-2xl border border-[#98AA9D]/35 bg-[#FAF8F2]/95 p-4 shadow-sm dark:border-[#98AA9D]/20 dark:bg-[#2D3536]/95 md:p-5"
          >
            <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-primary-500/15 blur-3xl" />
            <div className="pointer-events-none absolute -bottom-24 left-1/3 h-64 w-64 rounded-full bg-accent-500/15 blur-3xl" />

            {/* Top Row — Identity, Quick Actions & Illustration */}
            <div className="relative z-10 flex flex-col justify-between gap-4 md:flex-row md:items-center">
              <div className="min-w-0 max-w-2xl">
                <span className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-primary-500/30 bg-primary-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-primary-700 dark:text-primary-200">
                  <Sparkles className="h-3 w-3 text-accent-600 dark:text-accent-400" />
                  PeerBridge Student Hub
                </span>
                <h2 className="font-display text-xl font-bold leading-tight tracking-tight text-slate-900 dark:text-white md:text-2xl">
                  Connect, Learn &amp; Grow with Verified Peers
                </h2>
                <p className="mt-1.5 text-xs sm:text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                  Discover high-trust study partners, manage peer chat requests, and stay on top of your academic support &amp; wellbeing.
                </p>
                <div className="mt-3.5 flex flex-wrap gap-2">
                  <Link to="/academic" className="btn-primary px-4 py-2 text-xs">
                    <BookOpen className="h-3.5 w-3.5" />
                    Ask for Help
                  </Link>
                  <Link to="/chat" className="btn-secondary px-4 py-2 text-xs">
                    <MessageSquare className="h-3.5 w-3.5 text-primary-600 dark:text-primary-300" />
                    Open Messages
                  </Link>
                  <Link to="/mood" className="btn-secondary px-4 py-2 text-xs">
                    <HeartHandshake className="h-3.5 w-3.5 text-accent-600 dark:text-accent-400" />
                    Daily Mood Check-in
                  </Link>
                </div>
              </div>

              {/* Student dashboard video illustration */}
              <div className="relative h-36 w-36 shrink-0 self-center md:h-44 md:w-44">
                <div
                  className="absolute inset-0 rounded-full opacity-50 blur-2xl animate-pulse-slow"
                  style={{ background: 'radial-gradient(circle, rgba(79,70,229,0.45), rgba(13,148,136,0.3), transparent 70%)' }}
                />
                <video
                  className="relative h-full w-full rounded-full border-2 border-primary-400/40 object-cover shadow-xl shadow-primary-700/20 motion-reduce:hidden"
                  autoPlay
                  muted
                  loop
                  playsInline
                  preload="metadata"
                  aria-hidden="true"
                  onError={(event) => {
                    event.currentTarget.style.display = 'none';
                  }}
                >
                  <source src="/student_dashboard.mp4" type="video/mp4" />
                </video>
              </div>
            </div>

            {/* Bottom Row — Compact, Attractive Stat Pills */}
            <div className="relative z-10 mt-6 grid grid-cols-2 gap-3 border-t border-primary-200/70 pt-4 dark:border-white/10 lg:grid-cols-4">
              <motion.div
                initial={shouldReduceMotion ? false : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.35, delay: 0.12 }}
                whileHover={shouldReduceMotion ? undefined : { y: -3, scale: 1.02 }}
              >
                <Link
                  to="/chat"
                  className="stat-card flex items-center gap-3 rounded-2xl px-3.5 py-2.5 transition hover:border-primary-300 hover:shadow-md dark:hover:border-primary-500/40"
                >
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary-500/15 text-primary-600 dark:text-primary-300">
                    <MessageSquare className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Active Chats</p>
                    <p className="font-mono text-xl font-black leading-tight text-primary-600 dark:text-primary-300">{conversations.length}</p>
                  </div>
                </Link>
              </motion.div>

              <motion.div
                initial={shouldReduceMotion ? false : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.35, delay: 0.18 }}
                whileHover={shouldReduceMotion ? undefined : { y: -3, scale: 1.02 }}
                className="stat-card flex items-center gap-3 rounded-2xl px-3.5 py-2.5"
              >
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-500/15 text-accent-600 dark:text-accent-400">
                  <Users className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Matching Peers</p>
                  <p className="font-mono text-xl font-black leading-tight text-accent-600 dark:text-accent-400">{recommendations.length}</p>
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
                  className="stat-card flex items-center gap-3 rounded-2xl px-3.5 py-2.5 transition hover:border-mist-400/50 hover:shadow-md"
                >
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-mist-500/15 text-mist-700 dark:text-mist-300">
                    <Inbox className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Requests</p>
                    <p className="font-mono text-xl font-black leading-tight text-mist-700 dark:text-mist-300">{incomingCount}</p>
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
                  className="stat-card flex items-center gap-3 rounded-2xl px-3.5 py-2.5 transition hover:border-primary-300 hover:shadow-md"
                >
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary-500/15 text-primary-600 dark:text-primary-300">
                    <Award className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Badge Tier</p>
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
                  <div className="flex flex-col gap-3 border-b border-slate-200 pb-3 dark:border-white/10 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <h2 className="text-base font-bold text-slate-900 dark:text-white">
                        Recommended Peers
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Matched by shared subjects, semester proximity, and trust score
                      </p>
                    </div>
                    <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-nowrap sm:items-center">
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
                    <div className="grid w-full grid-cols-1 gap-5 lg:grid-cols-2">
                      {[1, 2, 3].map(i => (
                        <div key={i} className="w-full overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-lg dark:border-slate-800/90 dark:bg-[#111118] dark:shadow-2xl">
                          <div className="flex items-center gap-3 border-b border-slate-200 bg-slate-50 px-5 py-4 dark:border-slate-800/60 dark:bg-slate-900/30">
                            <div className="skeleton w-10 h-10 rounded-full" />
                            <div className="skeleton h-4 w-32 rounded" />
                          </div>
                          <div className="p-5 space-y-3">
                            <div className="skeleton h-3 w-36 rounded" />
                            <div className="skeleton h-8 w-full rounded-xl" />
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
                          className="w-full overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition duration-300 group hover:border-primary-300 hover:shadow-lg hover:shadow-primary-700/10 dark:border-white/10 dark:bg-[#111827] dark:shadow-xl dark:hover:border-primary-500/40"
                        >
                          {/* Card Top Header */}
                          <div className="flex justify-between items-center border-b border-slate-200 bg-slate-50 px-5 py-4 dark:border-slate-800/60 dark:bg-slate-900/30">
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-10 h-10 rounded-full bg-slate-100 border border-slate-200 overflow-hidden flex-shrink-0 dark:bg-slate-800 dark:border-slate-700">
                                <img src={dicebearUrl(peer.anonymous_id)} alt="Peer avatar"
                                  className="w-full h-full object-cover"
                                  onError={(e) => { e.target.style.display = 'none'; }} />
                              </div>
                              <div className="min-w-0">
                                <p className="text-sm font-bold text-slate-900 dark:text-white font-mono truncate">
                                  {peer.anonymous_id}
                                </p>
                                <p className="text-xs text-slate-600 dark:text-gray-400 mt-0.5 truncate">
                                  {peer.department}{peer.semester ? ` | Sem ${peer.semester}` : ''}
                                </p>
                              </div>
                            </div>
                            {/* Badge Tier Icon */}
                            <button
                              type="button"
                              onClick={() => setSelectedPeerForDetails(peer)}
                              aria-label={`Show ${peer.badge_tier || 'bronze'} badge details`}
                              className="rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-offset-slate-900"
                            >
                              <BadgeDisplay tier={peer.badge_tier} size="sm" showLabel={false} />
                            </button>
                          </div>

                          {/* Card Body — Specialties & Subjects Tags */}
                          <div className="p-5 space-y-3">
                            <p className="text-xs text-slate-600 dark:text-gray-400 font-medium">Specialties &amp; Subjects:</p>
                            <div className="flex flex-wrap gap-2">
                              {Array.isArray(peer.subjects) && peer.subjects.slice(0, 3).map(s => (
                                <span key={s} className="text-xs px-3 py-1.5 rounded-xl bg-slate-100 border border-slate-200 text-slate-700 font-mono font-medium dark:bg-slate-800/90 dark:border-slate-700/60 dark:text-gray-200">
                                  {s}
                                </span>
                              ))}
                            </div>
                          </div>

                          {/* Card Bottom Action */}
                          <div className="px-5 pb-5 pt-1">
                            <button
                              onClick={() => setSelectedPeerForRequest(peer)}
                              className="w-full rounded-2xl bg-gradient-to-r from-primary-500 via-primary-600 to-primary-700 py-3 text-xs font-bold text-white shadow-lg shadow-primary-700/20 transition hover:opacity-95"
                            >
                              Send Chat Request
                            </button>
                          </div>
                        </motion.div>
                      ))}
                    </div>
                  ) : recommendations.length > 0 ? (
                    <div className="col-span-full w-full rounded-2xl border border-slate-200 bg-white p-10 text-center dark:border-white/10 dark:bg-[#111820]">
                      <h3 className="mb-2 text-lg font-bold text-slate-900 dark:text-white">No peers match those filters</h3>
                      <p className="text-sm text-slate-600 dark:text-gray-400">Try a different search or select another area.</p>
                    </div>
                  ) : (
                    <div className="col-span-full w-full rounded-2xl border border-slate-200 bg-white p-10 text-center dark:border-white/10 dark:bg-[#111820]">
                      <div className="w-16 h-16 rounded-2xl mx-auto mb-4 flex items-center justify-center"
                        style={{ background: 'rgba(108,122,137,0.1)', border: '1px solid rgba(108,122,137,0.2)' }}>
                        <Signal className="w-7 h-7" style={{ color: '#6c7a89' }} />
                      </div>
                      <h3 className="font-bold text-slate-900 dark:text-white mb-2 text-lg">No matches yet</h3>
                      <p className="text-slate-600 dark:text-gray-400 text-sm max-w-xs mx-auto">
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
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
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
            className="relative w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-slate-900 shadow-2xl dark:border-slate-700 dark:bg-[#111118] dark:text-slate-100"
            onClick={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setSelectedPeerForDetails(null)}
              aria-label="Close peer details"
              className="absolute right-4 top-4 rounded-lg px-2 py-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-white"
            >
              ×
            </button>
            <h2 id="peer-badge-details-title" className="mb-5 text-lg font-bold">Peer details</h2>
            <div className="mb-5 flex items-center gap-3">
              <div className="h-12 w-12 overflow-hidden rounded-full border border-slate-200 bg-slate-100 dark:border-slate-700 dark:bg-slate-800">
                <img src={dicebearUrl(selectedPeerForDetails.anonymous_id)} alt="Peer avatar" className="h-full w-full object-cover" />
              </div>
              <div>
                <p className="font-mono font-bold">{selectedPeerForDetails.anonymous_id}</p>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  {selectedPeerForDetails.department}{selectedPeerForDetails.semester ? ` | Sem ${selectedPeerForDetails.semester}` : ''}
                </p>
              </div>
            </div>
            <div className="mb-5">
              <p className="mb-2 text-xs font-medium text-slate-600 dark:text-slate-400">Badge</p>
              <BadgeDisplay tier={selectedPeerForDetails.badge_tier} size="md" />
            </div>
            <div className="mb-6">
              <p className="mb-2 text-xs font-medium text-slate-600 dark:text-slate-400">Specialties &amp; Subjects</p>
              <div className="flex flex-wrap gap-2">
                {Array.isArray(selectedPeerForDetails.subjects) && selectedPeerForDetails.subjects.length > 0 ? (
                  selectedPeerForDetails.subjects.map((subject) => (
                    <span key={subject} className="rounded-xl border border-slate-200 bg-slate-100 px-3 py-1.5 text-xs font-mono text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">{subject}</span>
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
              className="w-full rounded-xl bg-gradient-to-r from-primary-500 via-primary-600 to-primary-700 py-3 text-sm font-bold text-white shadow-lg shadow-primary-700/20 transition hover:opacity-95"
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

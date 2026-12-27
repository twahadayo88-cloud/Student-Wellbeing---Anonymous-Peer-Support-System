import { useContext, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Award, Moon, Sun } from 'lucide-react';
import { motion, useReducedMotion } from 'framer-motion';
import { ThemeContext } from '../../context/ThemeContext';
import useAuth from '../../hooks/useAuth';
import { useSocket } from '../../context/SocketContext';
import NotificationBell from '../common/NotificationBell';
import { ShieldIcon, AlertIcon, BellIcon, AcademicIcon, BoardIcon, BookIcon, HeartIcon, TrophyIcon, GridIcon, ChatIcon, UserIcon } from './icons.jsx';

/**
 * Sidebar — sticky left navigation for the app.
 * Mirrors the top Navbar links but in a vertical layout.
 * Uses glassmorphism background and gradient hover effects.
 */
export default function Sidebar({ incomingCount = 0 }) {
  const { user } = useAuth();
  const { socket, isConnected } = useSocket();
  const { isDark, toggleTheme } = useContext(ThemeContext);
  const location = useLocation();
  const shouldReduceMotion = useReducedMotion();

  // ─── Real-time live counts & profile from dashboard:init socket data ───
  const [liveStats, setLiveStats] = useState({
    myId: null,
    badgeTier: null,
  });

  useEffect(() => {
    if (!socket || !isConnected) return;
    socket.emit('dashboard:init');

    const onDashboardData = (data) => {
      setLiveStats({
        myId: data.anonymous_id || null,
        badgeTier: data.badge_tier || null,
      });
    };

    const onConversationRefresh = () => socket.emit('dashboard:init');

    socket.on('dashboard:data', onDashboardData);
    socket.on('conversation:refresh', onConversationRefresh);

    return () => {
      socket.off('dashboard:data', onDashboardData);
      socket.off('conversation:refresh', onConversationRefresh);
    };
  }, [socket, isConnected]);

  const isActive = (path) => {
    const [pathname, query] = path.split('?');
    return location.pathname === pathname &&
      (query ? location.search === `?${query}` : !location.search);
  };

  const isDepartmentAdmin = user?.role === 'department_admin';
  const isAdmin = user?.role === 'admin' || user?.role === 'super_admin' || isDepartmentAdmin;
  const isFaculty = user?.role === 'faculty';
  const identityId = liveStats.myId || user?.anonymous_id;
  const badgeTier = liveStats.badgeTier || user?.badge_tier;

  const links = isDepartmentAdmin
    ? [
        { to: '/admin', label: 'Department Admin', icon: ShieldIcon },
        { to: '/complaint-review', label: 'Escalated Complaints', icon: AlertIcon },
      ]
    : isAdmin
    ? [
        { to: '/admin', label: 'Admin Panel', icon: ShieldIcon },
        { to: '/complaint-review', label: 'Escalated', icon: AlertIcon },
        { to: '/announcements', label: 'Announcements', icon: BellIcon },
        { to: '/notices', label: 'Community', icon: BoardIcon },
      ]
    : isFaculty
    ? [
        { to: '/dashboard', label: 'Dashboard', icon: GridIcon },
        { to: '/announcements', label: 'Announcements', icon: BellIcon },
        { to: '/academic', label: 'Academic', icon: AcademicIcon },
        { to: '/notices', label: 'Community', icon: BoardIcon },
        { to: '/resources', label: 'Resources', icon: BookIcon },
        { to: '/complaint-review', label: 'Complaints', icon: AlertIcon },
      ]
    : [
        { to: '/dashboard', label: 'Dashboard', icon: GridIcon },
        { to: '/dashboard?view=requests', label: 'Chat Requests', icon: BellIcon, badge: incomingCount },
        { to: '/chat', label: 'Messages', icon: ChatIcon },
        { to: '/announcements', label: 'Announcements', icon: BellIcon },
        { to: '/academic', label: 'Academic Board', icon: AcademicIcon },
        { to: '/notices', label: 'Community Board', icon: BoardIcon },
        { to: '/resources', label: 'Resources', icon: BookIcon },
        { to: '/complaints', label: 'Complaints', icon: AlertIcon },
        { to: '/mood', label: 'Mood', icon: HeartIcon },
        { to: '/leaderboard', label: 'Leaderboard', icon: TrophyIcon },
      ];

  return (
    <>
    <aside className="fixed inset-y-0 left-0 z-40 flex w-14 flex-col border-r border-[#4F6056]/60 bg-[#1D2324] shadow-xl shadow-black/20 sm:w-60">
      {/* Logo at top-left */}
      <Link
        to="/dashboard"
        aria-label="PeerBridge dashboard"
        className="group relative flex h-14 shrink-0 items-center justify-center overflow-hidden border-b border-[#697C70]/30 bg-gradient-to-br from-[#4F6056] to-[#1D2324] text-white"
      >
        <span aria-hidden="true" className="absolute inset-0 bg-gradient-to-r from-white/0 via-white/20 to-white/0 opacity-0 transition-opacity duration-300 group-hover:opacity-100" />
        <span className="relative block text-sm font-black tracking-[0.12em] sm:hidden">PB</span>
        <span className="relative hidden text-center transition duration-300 group-hover:scale-105 sm:block">
          <span className="block text-sm font-black leading-tight tracking-[0.12em]">PEERBRIDGE</span>
          <span className="mt-0.5 block text-[10px] font-semibold uppercase tracking-[0.2em] text-[#B3C9D6]">Connect &amp; grow</span>
        </span>
        <span className="sr-only">PeerBridge</span>
      </Link>
      <nav className="mt-2 flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-1.5 py-2 pb-20 sm:px-2">
        {links.map((link) => (
          <Link
            key={link.to}
            to={link.to}
            title={link.label}
            aria-current={isActive(link.to) ? 'page' : undefined}
            className={`relative flex min-h-9 items-center justify-center gap-2 overflow-hidden rounded-lg border-l-2 px-1.5 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#98AA9D] sm:justify-start sm:px-2.5 ${
              isActive(link.to)
                ? 'border-[#98AA9D] text-white shadow-sm shadow-black/20'
                : 'border-transparent text-[#F2EFE2]/75 hover:bg-[#2D3536] hover:text-white'
            }`}
          >
            {isActive(link.to) && (
              <motion.span
                layoutId="sidebar-active-route"
                initial={false}
                transition={{ duration: shouldReduceMotion ? 0 : 0.18, ease: 'easeOut' }}
                className="absolute inset-0 rounded-r-lg bg-gradient-to-r from-[#4F6056] to-[#2D3536]"
              />
            )}
            {link.icon && <link.icon size={16} className="relative z-10 shrink-0" />}
            <span className="relative z-10 hidden min-w-0 flex-1 truncate sm:inline">{link.label}</span>
            {link.badge > 0 && (
              <span className="absolute right-0 top-0 z-10 flex min-w-4 items-center justify-center rounded-full bg-[#B3C9D6] px-1 py-0.5 text-xs font-bold leading-none text-[#1D2324] sm:static sm:min-w-5 sm:px-1.5 sm:text-xs">
                {link.badge}
              </span>
            )}
          </Link>
        ))}
        <div className="mt-2 border-t border-[#4F6056]/60 pt-2">
          <div className="mb-1 px-2 sm:px-2.5">
            <p className="hidden text-[10px] font-bold uppercase tracking-[0.18em] text-[#B3C9D6] sm:block">
              Personal Data
            </p>
          </div>
          <Link
            to="/profile"
            title="My Profile"
            aria-current={isActive('/profile') ? 'page' : undefined}
            className={`relative flex min-h-9 items-center justify-center gap-2 overflow-hidden rounded-lg border-l-2 px-1.5 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#98AA9D] sm:justify-start sm:px-2.5 ${
              isActive('/profile')
                ? 'border-[#98AA9D] text-white shadow-sm shadow-black/20'
                : 'border-transparent text-[#F2EFE2]/75 hover:bg-[#2D3536] hover:text-white'
            }`}
          >
            {isActive('/profile') && (
              <motion.span
                layoutId="sidebar-active-route"
                initial={false}
                transition={{ duration: shouldReduceMotion ? 0 : 0.18, ease: 'easeOut' }}
                className="absolute inset-0 rounded-r-lg bg-gradient-to-r from-[#4F6056] to-[#2D3536]"
              />
            )}
            <UserIcon size={16} className="relative z-10 shrink-0" />
            <span className="relative z-10 hidden flex-1 sm:inline">My Profile</span>
          </Link>
          <Link
            to="/privacy-policy"
            title="Privacy & Policy"
            aria-current={isActive('/privacy-policy') ? 'page' : undefined}
            className={`relative mt-0.5 flex min-h-9 items-center justify-center gap-2 overflow-hidden rounded-lg border-l-2 px-1.5 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#98AA9D] sm:justify-start sm:px-2.5 ${
              isActive('/privacy-policy')
                ? 'border-[#98AA9D] text-white shadow-sm shadow-black/20'
                : 'border-transparent text-[#F2EFE2]/75 hover:bg-[#2D3536] hover:text-white'
            }`}
          >
            {isActive('/privacy-policy') && (
              <motion.span
                layoutId="sidebar-active-route"
                initial={false}
                transition={{ duration: shouldReduceMotion ? 0 : 0.18, ease: 'easeOut' }}
                className="absolute inset-0 rounded-r-lg bg-gradient-to-r from-[#4F6056] to-[#2D3536]"
              />
            )}
            <ShieldIcon size={16} className="relative z-10 shrink-0" />
            <span className="relative z-10 hidden flex-1 sm:inline">Privacy &amp; Policy</span>
          </Link>
        </div>
      </nav>
    </aside>

      <motion.div
        initial={shouldReduceMotion ? false : { opacity: 0, y: -4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: shouldReduceMotion ? 0 : 0.16, ease: 'easeOut' }}
        className="fixed left-14 right-0 top-0 z-30 flex h-14 items-center justify-end gap-2 border-b border-[#4F6056]/70 bg-[#1D2324]/95 px-4 text-[#F2EFE2] shadow-lg shadow-black/20 backdrop-blur-xl sm:left-60"
      >
        <NotificationBell />
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={`Switch to ${isDark ? 'light' : 'dark'} mode`}
          title={`Switch to ${isDark ? 'light' : 'dark'} mode`}
          className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#4F6056]/70 bg-[#2D3536] text-[#B3C9D6] transition-colors hover:border-[#98AA9D]/60 hover:bg-[#4F6056] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#98AA9D]"
        >
          {isDark ? <Sun size={16} /> : <Moon size={16} />}
        </button>
      </motion.div>

      <motion.div
        initial={shouldReduceMotion ? false : { opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: shouldReduceMotion ? 0 : 0.2, ease: 'easeOut' }}
        role="group"
        aria-label="User identity"
        title={identityId || 'Anonymous account'}
        className="fixed bottom-2 left-1 z-40 flex w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#697C70]/45 bg-[#2D3536] p-1.5 shadow-lg shadow-black/25 sm:left-2 sm:w-56 sm:justify-start sm:gap-2.5 sm:px-2.5 sm:py-2"
      >
        <Award size={18} className="shrink-0 text-[#B3C9D6]" />
        <div className="hidden min-w-0 sm:block">
          <p
            className="max-w-40 truncate font-mono text-[11px] font-bold text-white"
            title={identityId || 'Anonymous account'}
          >
            {identityId || 'Anonymous account'}
          </p>
          <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#B3C9D6]">
            {badgeTier ? `${String(badgeTier).toUpperCase()} TIER` : (user?.role || 'MEMBER')}
          </p>
        </div>
      </motion.div>
    </>
  );
}

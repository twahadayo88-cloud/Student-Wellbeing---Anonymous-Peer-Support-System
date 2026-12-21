import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { 
  ShieldCheck, 
  BookOpen, 
  TrendingUp, 
  Clock, 
  CheckCircle2, 
  UserCheck, 
  ArrowRight,
  RefreshCw,
  Info,
  Megaphone
} from 'lucide-react';
import api from '../../services/api';
import toast from 'react-hot-toast';

export default function FacultyDashboard({ user }) {
  const navigate = useNavigate();
  const shouldReduceMotion = useReducedMotion();
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState(null);
  const [complaints, setComplaints] = useState([]);
  const [pendingResources, setPendingResources] = useState([]);
  const [pendingAnnouncements, setPendingAnnouncements] = useState([]);
  const [academicTrends, setAcademicTrends] = useState({ trends: [], unmatched_requests: [] });
  const [queueErrors, setQueueErrors] = useState([]);
  const [activeTab, setActiveTab] = useState('announcements');

  const loadFacultyData = async () => {
    setLoading(true);
    setQueueErrors([]);
    try {
      const [profileRes, complaintsRes, resourcesRes, noticesRes, trendsRes] = await Promise.allSettled([
        api.get('/profile/me'),
        api.get('/complaints/faculty/mine'),
        api.get('/resources/faculty/pending'),
        api.get('/notices/faculty/review'),
        api.get('/academic/trends'),
      ]);

      const failed = [];
      if (profileRes.status === 'fulfilled') {
        setProfile(profileRes.value.data?.data || null);
      } else {
        failed.push('profile');
      }
      if (complaintsRes.status === 'fulfilled') {
        setComplaints(complaintsRes.value.data?.data || []);
      } else {
        failed.push('assigned complaints');
      }
      if (resourcesRes.status === 'fulfilled') {
        setPendingResources(resourcesRes.value.data?.data || []);
      } else {
        failed.push('pending resources');
      }
      if (noticesRes.status === 'fulfilled') {
        setPendingAnnouncements(noticesRes.value.data?.data || []);
      } else {
        failed.push('notice review');
      }
      if (trendsRes.status === 'fulfilled') {
        setAcademicTrends(trendsRes.value.data?.data || { trends: [], unmatched_requests: [] });
      } else {
        failed.push('academic trends');
      }
      if (failed.length) {
        setQueueErrors(failed);
        toast.error(`Failed to load: ${failed.join(', ')}`);
      }
    } catch (err) {
      toast.error('Failed to load some faculty dashboard data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadFacultyData();
  }, []);

  const facultyName = [profile?.name, profile?.full_name, user?.name]
    .find((name) => typeof name === 'string' && name.trim() && name.trim().toLowerCase() !== 'anonymous faculty')
    ?.trim() || 'Respected Faculty Member';

  const fadeUp = (delay = 0) => ({
    initial: { opacity: shouldReduceMotion ? 1 : 0, y: shouldReduceMotion ? 0 : 15 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: shouldReduceMotion ? 0 : 0.35, delay: shouldReduceMotion ? 0 : delay }
  });

  const tabMotion = {
    initial: { opacity: shouldReduceMotion ? 1 : 0, y: shouldReduceMotion ? 0 : 6 },
    animate: { opacity: 1, y: 0 },
    exit: { opacity: shouldReduceMotion ? 1 : 0, y: 0 },
    transition: { duration: shouldReduceMotion ? 0 : 0.18 }
  };

  const facultyStats = [
    {
      id: 'complaints',
      label: 'Assigned Complaints',
      count: complaints.length,
      subtext: `${complaints.filter(c => ['open', 'under_review'].includes(c.status)).length} require review`,
      icon: ShieldCheck,
      link: '/complaint-review',
      actionLabel: 'Review Complaints'
    },
    {
      id: 'resources',
      label: 'Pending Resources',
      count: pendingResources.length,
      subtext: 'Awaiting faculty approval',
      icon: BookOpen,
      link: '/resources',
      actionLabel: 'Approve Materials'
    },
    {
      id: 'announcements',
      label: 'Campus Announcements',
      count: pendingAnnouncements.length ? `${pendingAnnouncements.length} In Review` : 'Active',
      subtext: 'Broadcast official department notices',
      icon: Megaphone,
      link: '/announcements',
      actionLabel: 'Do Announcement'
    },
    {
      id: 'academic',
      label: 'Academic Support Activity',
      count: academicTrends?.trends?.length ? `${academicTrends.trends.length} Active Trends` : 'Board Open',
      subtext: 'Click card to open Academic Support Board',
      icon: TrendingUp,
      link: '/academic',
      actionLabel: 'Go to Academic Board'
    }
  ];

  return (
    <div className="space-y-6 pb-12 sm:space-y-8">
      <motion.section
        {...fadeUp(0)}
        className="relative isolate overflow-hidden rounded-3xl border border-eucalyptus-400/30 bg-gradient-to-br from-white via-eucalyptus-50/80 to-mist-100/50 p-5 shadow-xl shadow-surface-900/5 dark:border-eucalyptus-400/20 dark:from-surface-900 dark:via-surface-900 dark:to-eucalyptus-950/40 dark:shadow-2xl sm:p-7 lg:p-8"
      >
        <div className="pointer-events-none absolute -right-16 -top-24 h-72 w-72 rounded-full bg-eucalyptus-500/10 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-32 right-1/3 h-64 w-64 rounded-full bg-mist-500/10 blur-3xl" />
        <div className="relative z-10 grid gap-7 lg:grid-cols-[minmax(0,1fr)_15rem] lg:items-center xl:gap-10">
          <div className="min-w-0 max-w-3xl">
            <span className="mb-3 inline-flex items-center gap-1.5 rounded-full border border-eucalyptus-400/30 bg-eucalyptus-100/80 px-3 py-1 text-[11px] font-bold tracking-wide text-eucalyptus-800 dark:border-eucalyptus-400/20 dark:bg-eucalyptus-500/10 dark:text-eucalyptus-200">
              <UserCheck className="h-3 w-3" />
              FACULTY WORKSPACE
            </span>
            <h1 className="font-display text-3xl font-bold tracking-tight text-surface-900 dark:text-white sm:text-4xl">
              Welcome, <span className="brand-text">{facultyName}</span>
            </h1>
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-surface-600 dark:text-surface-300">
              {profile?.designation ? `${profile.designation} · ` : 'Faculty · '}
              {profile?.department ? `${profile.department} Department` : 'University Faculty'}
              {' '}— support your department, review student work, and keep your community informed.
            </p>
            {user?.anonymous_id && (
              <div className="mt-3 inline-flex max-w-full items-center gap-2 rounded-lg border border-eucalyptus-400/25 bg-white/60 px-3 py-1.5 text-xs dark:border-eucalyptus-400/15 dark:bg-surface-800/60">
                <span className="text-surface-500 dark:text-surface-400">Faculty ID</span>
                <span className="max-w-48 truncate font-mono font-bold text-eucalyptus-800 dark:text-eucalyptus-200" title={user.anonymous_id}>
                  {user.anonymous_id}
                </span>
              </div>
            )}
            <div className="mt-5 flex flex-wrap gap-2.5">
              <Link to="/announcements" className="btn-primary min-h-11 px-4 py-2.5 text-sm">
                <Megaphone className="h-3.5 w-3.5" />
                Post Announcement
              </Link>
              <Link to="/profile" className="btn-secondary min-h-11 px-4 py-2.5 text-sm">
                <Clock className="h-3.5 w-3.5 text-eucalyptus-700 dark:text-eucalyptus-300" />
                Office Hours &amp; Profile
              </Link>
              <button
                type="button"
                onClick={loadFacultyData}
                disabled={loading}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-eucalyptus-400/30 bg-white/70 px-4 py-2.5 text-sm font-semibold text-surface-700 transition hover:border-eucalyptus-500/60 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-eucalyptus-500 disabled:cursor-not-allowed disabled:opacity-60 dark:border-eucalyptus-400/20 dark:bg-surface-800/60 dark:text-surface-200 dark:hover:border-eucalyptus-400 dark:hover:bg-surface-800"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>
          </div>

          <div className="relative mx-auto hidden h-52 w-52 shrink-0 items-center justify-center md:flex">
            <div className="absolute inset-0 rounded-full border border-dashed border-eucalyptus-400/40" />
            <div className="absolute inset-5 rounded-full border border-mist-500/30" />
            <div className="absolute inset-8 rounded-full bg-eucalyptus-500/10 blur-2xl" />
            <div className="relative flex h-24 w-24 items-center justify-center rounded-3xl border border-eucalyptus-400/30 bg-eucalyptus-100 text-eucalyptus-700 shadow-xl shadow-eucalyptus-700/15 dark:border-eucalyptus-400/20 dark:bg-surface-800 dark:text-eucalyptus-200">
              <BookOpen className="h-12 w-12" strokeWidth={1.5} />
            </div>
            <div className="absolute left-0 top-8 flex h-10 w-10 items-center justify-center rounded-2xl border border-eucalyptus-400/30 bg-white text-eucalyptus-700 shadow-lg dark:border-eucalyptus-400/20 dark:bg-surface-900 dark:text-eucalyptus-300">
              <Megaphone className="h-5 w-5" />
            </div>
            <div className="absolute bottom-5 right-0 flex h-10 w-10 items-center justify-center rounded-2xl border border-mist-400/30 bg-white text-mist-700 shadow-lg dark:border-mist-400/20 dark:bg-surface-900 dark:text-mist-300">
              <ShieldCheck className="h-5 w-5" />
            </div>
          </div>
        </div>

        {queueErrors.length > 0 && (
          <div role="alert" className="relative z-10 mt-5 rounded-xl border border-mist-400/30 bg-mist-100/70 px-4 py-3 text-xs text-mist-800 dark:border-mist-700/40 dark:bg-mist-500/10 dark:text-mist-200">
            Some dashboard data could not be loaded: {queueErrors.join(', ')}.
          </div>
        )}
        <div className="relative z-10 mt-6 flex flex-col gap-3 border-t border-eucalyptus-400/20 pt-5 text-xs dark:border-eucalyptus-400/15 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex w-full gap-2 overflow-x-auto sm:w-auto" role="tablist" aria-label="Faculty workload queues">
            <Clock className="h-4 w-4 text-eucalyptus-700 dark:text-eucalyptus-300" />
            <span className="text-surface-600 dark:text-surface-400">Office hours</span>
            <span className="rounded-lg border border-eucalyptus-400/25 bg-white/70 px-2.5 py-1 font-medium text-surface-800 dark:border-eucalyptus-400/15 dark:bg-surface-800/60 dark:text-white">
              {Array.isArray(profile?.office_hours)
                ? (profile.office_hours.length ? profile.office_hours.join(', ') : 'Not set yet')
                : (profile?.office_hours || 'Not set yet')}
            </span>
          </div>
          <p className="text-slate-600 dark:text-slate-400">
            Department announcements are delivered directly to your students.
          </p>
        </div>
      </motion.section>

      {/* ─── Metric Cards Grid (Entire Card Clickable) ─── */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-4">
        {facultyStats.map((stat, i) => {
          const Icon = stat.icon;
          return (
            <motion.button
              type="button"
              key={stat.id}
              {...fadeUp(0.08 + i * 0.04)}
              whileHover={shouldReduceMotion ? undefined : { y: -2, scale: 1.01 }}
              whileTap={shouldReduceMotion ? undefined : { scale: 0.99 }}
              onClick={() => navigate(stat.link)}
              className="group flex min-h-44 w-full cursor-pointer select-none flex-col justify-between rounded-2xl border border-eucalyptus-400/30 bg-white/90 p-4 text-left shadow-sm transition-all hover:-translate-y-0.5 hover:border-eucalyptus-500/50 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-eucalyptus-500 focus-visible:ring-offset-2 dark:border-eucalyptus-400/15 dark:bg-surface-900/90 dark:hover:border-mist-300/40 dark:focus-visible:ring-offset-surface-900 sm:p-5"
            >
              <div>
                <div className="flex items-center justify-between mb-2">
                  <div className="rounded-xl border border-eucalyptus-400/30 bg-eucalyptus-100 p-2.5 text-eucalyptus-700 dark:border-eucalyptus-400/20 dark:bg-eucalyptus-500/15 dark:text-eucalyptus-200">
                    <Icon className="w-4 h-4" />
                  </div>
                  <ArrowRight className="h-4 w-4 text-eucalyptus-700/60 transition-transform group-hover:translate-x-1 group-hover:text-eucalyptus-800 dark:text-eucalyptus-300/70 dark:group-hover:text-eucalyptus-200" />
                </div>
                <h3 className="text-xs font-bold uppercase tracking-wide text-surface-600 transition-colors group-hover:text-surface-900 dark:text-surface-300 dark:group-hover:text-white">
                  {stat.label}
                </h3>
                <p className="mt-2 font-mono text-2xl font-extrabold tracking-tight text-surface-900 dark:text-white">
                  {stat.count}
                </p>
                <p className="mt-1 text-xs leading-snug text-surface-600 dark:text-surface-400">
                  {stat.subtext}
                </p>
              </div>

              <div className="mt-4 flex w-full items-center justify-between border-t border-surface-200/80 pt-3 text-xs font-semibold text-eucalyptus-700 group-hover:text-eucalyptus-900 dark:border-surface-700 dark:text-mist-300 dark:group-hover:text-mist-100">
                <span>{stat.actionLabel}</span>
                <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-1" />
              </div>
            </motion.button>
          );
        })}
      </div>

      {/* ─── Faculty Role & Action Guide ─── */}
      <motion.div {...fadeUp(0.3)} className="glass-card rounded-2xl border border-eucalyptus-400/30 p-5 shadow-sm dark:border-eucalyptus-400/15 sm:p-7">
        <div className="mb-5 flex items-start gap-3.5">
          <div className="rounded-xl border border-eucalyptus-400/30 bg-eucalyptus-100 p-2.5 text-eucalyptus-700 dark:border-eucalyptus-400/20 dark:bg-eucalyptus-500/15 dark:text-eucalyptus-200">
            <Info className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-surface-900 dark:text-white">
              Faculty Capabilities & Platform Role
            </h2>
            <p className="text-xs text-surface-500 dark:text-surface-400 mt-0.5">
              Faculty focuses exclusively on announcements, academic materials oversight, and student conflict mediation:
            </p>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-surface-200/80 bg-eucalyptus-50/40 p-4 dark:border-surface-700 dark:bg-surface-800/40">
            <div className="flex items-center gap-2 font-semibold text-sm text-surface-900 dark:text-white mb-2">
              <Megaphone className="h-4 w-4 text-eucalyptus-700 dark:text-eucalyptus-300" />
              1. Announcements
            </div>
            <p className="text-xs text-surface-600 dark:text-surface-400 leading-relaxed">
              Post authoritative announcements to all students in your department without AI filtering.
            </p>
          </div>

          <div className="rounded-2xl border border-surface-200/80 bg-eucalyptus-50/40 p-4 dark:border-surface-700 dark:bg-surface-800/40">
            <div className="flex items-center gap-2 font-semibold text-sm text-surface-900 dark:text-white mb-2">
              <BookOpen className="w-4 h-4 text-mist-600" />
              2. Resource Approvals
            </div>
            <p className="text-xs text-surface-600 dark:text-surface-400 leading-relaxed">
              Review and approve study guides, past exams, and lecture notes uploaded by students.
            </p>
          </div>

          <div className="rounded-2xl border border-surface-200/80 bg-eucalyptus-50/40 p-4 dark:border-surface-700 dark:bg-surface-800/40">
            <div className="flex items-center gap-2 font-semibold text-sm text-surface-900 dark:text-white mb-2">
              <ShieldCheck className="w-4 h-4 text-mist-600" />
              3. Level-1 Complaints
            </div>
            <p className="text-xs text-surface-600 dark:text-surface-400 leading-relaxed">
              Act as first-line confidential mediator for peer disputes before administrative escalation.
            </p>
          </div>

          <button
            type="button"
            onClick={() => navigate('/academic')}
            className="rounded-2xl border border-surface-200/80 bg-eucalyptus-50/40 p-4 text-left transition-colors hover:border-eucalyptus-500/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-eucalyptus-500 dark:border-surface-700 dark:bg-surface-800/40"
          >
            <div className="flex items-center gap-2 font-semibold text-sm text-surface-900 dark:text-white mb-2">
              <TrendingUp className="w-4 h-4 text-eucalyptus-600" />
              4. Academic Board
            </div>
            <p className="text-xs text-surface-600 dark:text-surface-400 leading-relaxed">
              Click to view live academic requests and subject difficulty trends across your department.
            </p>
          </button>
        </div>
      </motion.div>

      {/* ─── Workload Queues Tabs ─── */}
      <motion.div {...fadeUp(0.4)} className="glass-card rounded-2xl border border-eucalyptus-400/25 p-4 shadow-sm dark:border-eucalyptus-400/15 sm:p-6">
        <div className="flex flex-col justify-between gap-4 border-b border-surface-200 pb-4 dark:border-surface-700 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3">
            <h3 className="text-base font-bold text-surface-900 dark:text-white">
              Faculty Workload Queues
            </h3>
            <span className="rounded-full border border-eucalyptus-400/30 bg-eucalyptus-100 px-2.5 py-1 text-xs font-semibold text-eucalyptus-800 dark:border-eucalyptus-400/20 dark:bg-eucalyptus-500/10 dark:text-eucalyptus-200">
              Live
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              aria-pressed={activeTab === 'announcements'}
              onClick={() => setActiveTab('announcements')}
              className={`min-h-10 shrink-0 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-eucalyptus-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-surface-900 ${
                activeTab === 'announcements'
                  ? 'bg-eucalyptus-700 text-white shadow-sm'
                  : 'border border-surface-200 bg-surface-50 text-surface-600 hover:border-eucalyptus-400 hover:text-surface-900 dark:border-surface-700 dark:bg-surface-800 dark:text-surface-300'
              }`}
            >
              Announcements ({pendingAnnouncements.length})
            </button>
            <button
              type="button"
              aria-pressed={activeTab === 'resources'}
              onClick={() => setActiveTab('resources')}
              className={`min-h-10 shrink-0 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-eucalyptus-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-surface-900 ${
                activeTab === 'resources'
                  ? 'bg-eucalyptus-700 text-white shadow-sm'
                  : 'border border-surface-200 bg-surface-50 text-surface-600 hover:border-eucalyptus-400 hover:text-surface-900 dark:border-surface-700 dark:bg-surface-800 dark:text-surface-300'
              }`}
            >
              Resources ({pendingResources.length})
            </button>
            <button
              type="button"
              aria-pressed={activeTab === 'complaints'}
              onClick={() => setActiveTab('complaints')}
              className={`min-h-10 shrink-0 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-eucalyptus-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-surface-900 ${
                activeTab === 'complaints'
                  ? 'bg-eucalyptus-700 text-white shadow-sm'
                  : 'border border-surface-200 bg-surface-50 text-surface-600 hover:border-eucalyptus-400 hover:text-surface-900 dark:border-surface-700 dark:bg-surface-800 dark:text-surface-300'
              }`}
            >
              Complaints ({complaints.length})
            </button>
          </div>
        </div>

        {/* Tab Content */}
        <AnimatePresence mode="wait" initial={false}>
        <motion.div key={activeTab} {...tabMotion} className="mt-5">
          {loading ? (
            <div className="flex min-h-36 items-center justify-center rounded-2xl border border-surface-200/80 bg-surface-50/50 dark:border-surface-700 dark:bg-surface-800/30">
              <div className="text-center">
                <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-eucalyptus-600 border-t-transparent dark:border-eucalyptus-300" />
                <p className="mt-3 text-xs font-semibold text-surface-500 dark:text-surface-400">Loading workload queue…</p>
              </div>
            </div>
          ) : (
            <>
          {activeTab === 'announcements' && (
            <div>
              <div className="mb-4 flex items-center justify-between">
                <p className="text-xs text-surface-500 dark:text-surface-400">
                  Official announcements broadcasted to students and reported community content for review.
                </p>
                <Link
                  to="/announcements"
                  className="btn-primary text-xs py-1.5 px-3 inline-flex items-center gap-1.5"
                >
                  <Megaphone className="w-3.5 h-3.5" />
                  Do Announcement
                </Link>
              </div>

              {pendingAnnouncements.length === 0 ? (
                <div className="py-10 text-center text-surface-500 text-sm bg-surface-50/50 dark:bg-surface-800/20 rounded-xl">
                  <CheckCircle2 className="w-9 h-9 mx-auto text-eucalyptus-600 mb-2 opacity-80" />
                  <p className="font-semibold text-surface-700 dark:text-surface-300">Announcements Queue Clear</p>
                  <p className="text-xs mt-1 text-surface-400">No reported notices or appeals requiring review right now.</p>
                </div>
              ) : (
                <div className="divide-y divide-surface-200 dark:divide-surface-800">
                  {pendingAnnouncements.slice(0, 5).map((notice) => (
                    <div key={notice.id} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <span className="font-semibold text-sm text-surface-900 dark:text-white">
                          {notice.title}
                        </span>
                        <p className="text-xs text-surface-500 dark:text-surface-400 mt-1 line-clamp-1">
                          {notice.body}
                        </p>
                      </div>
                      <Link
                        to="/announcements"
                        className="btn-primary text-xs py-1.5 px-3 self-start sm:self-auto"
                      >
                        Review Announcement
                      </Link>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'resources' && (
            <div>
              {pendingResources.length === 0 ? (
                <div className="py-10 text-center text-surface-500 text-sm bg-surface-50/50 dark:bg-surface-800/20 rounded-xl">
                  <CheckCircle2 className="w-9 h-9 mx-auto text-eucalyptus-600 mb-2 opacity-80" />
                  <p className="font-semibold text-surface-700 dark:text-surface-300">Resource Queue Clear</p>
                  <p className="text-xs mt-1 text-surface-400">No student study materials waiting for approval.</p>
                </div>
              ) : (
                <div className="divide-y divide-surface-200 dark:divide-surface-800">
                  {pendingResources.slice(0, 5).map((res) => (
                    <div key={res.id} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-sm text-surface-900 dark:text-white">
                            {res.title}
                          </span>
                          <span className="text-xs px-2 py-0.5 rounded bg-mist-100 text-mist-700 dark:bg-mist-900/30 dark:text-mist-300">
                            {res.subject || 'Resource'}
                          </span>
                        </div>
                        <p className="text-xs text-surface-500 dark:text-surface-400 mt-1 line-clamp-1">
                          {res.description || 'Uploaded by student'}
                        </p>
                      </div>
                      <Link
                        to="/resources"
                        className="btn-primary text-xs py-1.5 px-3 self-start sm:self-auto"
                      >
                        Review Material
                      </Link>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'complaints' && (
            <div>
              {complaints.length === 0 ? (
                <div className="py-10 text-center text-surface-500 text-sm bg-surface-50/50 dark:bg-surface-800/20 rounded-xl">
                  <CheckCircle2 className="w-9 h-9 mx-auto text-eucalyptus-600 mb-2 opacity-80" />
                  <p className="font-semibold text-surface-700 dark:text-surface-300">Complaints Queue Clear</p>
                  <p className="text-xs mt-1 text-surface-400">No active student complaints assigned to you.</p>
                </div>
              ) : (
                <div className="divide-y divide-surface-200 dark:divide-surface-800">
                  {complaints.slice(0, 5).map((comp) => (
                    <div key={comp.id} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-bold text-primary-600 dark:text-primary-400">
                            #{comp.id}
                          </span>
                          <span className="text-xs uppercase font-semibold px-2 py-0.5 rounded bg-surface-100 dark:bg-surface-800 text-surface-700 dark:text-surface-300">
                            {String(comp.category || 'other').replace(/_/g, ' ')}
                          </span>
                          {(comp.priority === 'high' || comp.is_flagged) && (
                            <span className="text-xs font-semibold px-2 py-0.5 rounded bg-soot-500/10 text-soot-600 dark:text-soot-300 border border-soot-500/20">
                              {comp.priority === 'high' ? 'High Priority' : 'Flagged'}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-surface-600 dark:text-surface-300 mt-1.5 line-clamp-1">
                          {comp.reason}
                        </p>
                      </div>
                      <Link
                        to="/complaint-review"
                        className="btn-primary text-xs py-1.5 px-3 self-start sm:self-auto"
                      >
                        Mediate
                      </Link>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
            </>
          )}
        </motion.div>
        </AnimatePresence>
      </motion.div>

      {/* ─── Faculty Quick Action Links ─── */}
      <motion.div {...fadeUp(0.5)} className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 sm:gap-4">
        <Link
          to="/announcements"
          className="glass-card flex min-h-20 items-center gap-3.5 rounded-2xl border border-eucalyptus-400/25 p-4 transition-all hover:-translate-y-0.5 hover:border-eucalyptus-500/50 hover:shadow-md dark:border-eucalyptus-400/15"
        >
          <div className="rounded-xl border border-eucalyptus-400/30 bg-eucalyptus-100 p-3 text-eucalyptus-700 transition-transform group-hover:scale-105 dark:border-eucalyptus-400/20 dark:bg-eucalyptus-500/15 dark:text-eucalyptus-200">
            <Megaphone className="w-5 h-5" />
          </div>
          <div>
            <h4 className="text-xs font-bold text-surface-900 dark:text-white">Do Announcement</h4>
            <p className="text-xs text-surface-500 dark:text-surface-400">Broadcast official notice</p>
          </div>
        </Link>

        <Link
          to="/academic"
          className="glass-card flex min-h-20 items-center gap-3.5 rounded-2xl border border-mist-400/25 p-4 transition-all hover:-translate-y-0.5 hover:border-mist-500/50 hover:shadow-md dark:border-mist-400/15"
        >
          <div className="rounded-xl border border-mist-400/30 bg-mist-100 p-3 text-mist-700 transition-transform group-hover:scale-105 dark:border-mist-400/20 dark:bg-mist-500/15 dark:text-mist-200">
            <TrendingUp className="w-5 h-5" />
          </div>
          <div>
            <h4 className="text-xs font-bold text-surface-900 dark:text-white">Academic Board</h4>
            <p className="text-xs text-surface-500 dark:text-surface-400">View department trends</p>
          </div>
        </Link>

        <Link
          to="/resources"
          className="glass-card flex min-h-20 items-center gap-3.5 rounded-2xl border border-eucalyptus-400/25 p-4 transition-all hover:-translate-y-0.5 hover:border-eucalyptus-500/50 hover:shadow-md dark:border-eucalyptus-400/15"
        >
          <div className="rounded-xl border border-eucalyptus-400/30 bg-eucalyptus-100 p-3 text-eucalyptus-700 transition-transform group-hover:scale-105 dark:border-eucalyptus-400/20 dark:bg-eucalyptus-500/15 dark:text-eucalyptus-200">
            <BookOpen className="w-5 h-5" />
          </div>
          <div>
            <h4 className="text-xs font-bold text-surface-900 dark:text-white">Approve Resources</h4>
            <p className="text-xs text-surface-500 dark:text-surface-400">Review student uploads</p>
          </div>
        </Link>

        <Link
          to="/profile"
          className="glass-card flex min-h-20 items-center gap-3.5 rounded-2xl border border-eucalyptus-400/25 p-4 transition-all hover:-translate-y-0.5 hover:border-eucalyptus-500/50 hover:shadow-md dark:border-eucalyptus-400/15"
        >
          <div className="rounded-xl border border-mist-400/30 bg-mist-100 p-3 text-mist-700 transition-transform group-hover:scale-105 dark:border-mist-400/20 dark:bg-mist-500/15 dark:text-mist-200">
            <Clock className="w-5 h-5" />
          </div>
          <div>
            <h4 className="text-xs font-bold text-surface-900 dark:text-white">Office Hours</h4>
            <p className="text-xs text-surface-500 dark:text-surface-400">Set availability schedule</p>
          </div>
        </Link>
      </motion.div>
    </div>
  );
}

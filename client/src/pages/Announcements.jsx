import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { 
  Megaphone, 
  Send, 
  RefreshCw, 
  Search, 
  Clock, 
  UserCheck, 
  AlertCircle, 
  CheckCircle2, 
  Bookmark, 
  Lightbulb,
  ThumbsUp, 
  ShieldAlert,
  Building2,
  Calendar
} from 'lucide-react';
import { toast } from 'react-hot-toast';
import api from '../services/api';
import useAuth from '../hooks/useAuth';
import AppShell from '../components/layout/AppShell';
import PageHeader from '../components/layout/PageHeader';

export default function Announcements() {
  const shouldReduceMotion = useReducedMotion();
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin' || user?.role === 'super_admin';
  const isFaculty = user?.role === 'faculty' || user?.role === 'admin' || user?.role === 'super_admin';

  const [announcements, setAnnouncements] = useState([]);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const loadRef = useRef(false);
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState('feed'); // 'feed' | 'create'
  const [busy, setBusy] = useState(false);

  // Form state for creating announcement
  const [form, setForm] = useState({
    title: '',
    body: '',
    expiry_days: 30,
  });

  const loadData = useCallback(async () => {
    if (loadRef.current) return;
    loadRef.current = true;
    setLoading(true);
    setLoadError('');
    try {
      const [profileRes, announcementsRes] = await Promise.allSettled([
        api.get('/profile/me'),
        api.get('/notices', { params: { category: 'announcements' } }),
      ]);

      if (profileRes.status === 'fulfilled') {
        setProfile(profileRes.value.data?.data || null);
      }
      if (announcementsRes.status === 'fulfilled') {
        setAnnouncements(announcementsRes.value.data?.data || []);
      } else {
        setLoadError('Could not load department announcements.');
      }
    } catch (err) {
      toast.error('Failed to load announcements.');
      setLoadError('Could not load department announcements.');
    } finally {
      setLoading(false);
      loadRef.current = false;
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreateAnnouncement = async (e) => {
    e.preventDefault();
    if (!profile?.department) {
      toast.error('Please set your department in Profile before posting an announcement.');
      return;
    }
    setBusy(true);
    try {
      await api.post('/notices', {
        ...form,
        category: 'announcements',
      });
      toast.success('Official announcement published to your department!');
      setForm({ title: '', body: '', expiry_days: 30 });
      setTab('feed');
      await loadData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to publish announcement.');
    } finally {
      setBusy(false);
    }
  };

  const react = async (postId, reaction) => {
    if (busy) return;
    setBusy(true);
    try {
      const item = announcements.find(announcement => announcement.id === postId);
      await api.put(`/notices/${postId}/reaction`, {
        reaction: item?.my_reaction === reaction ? null : reaction,
      });
      loadData();
    } catch (err) {
      toast.error('Could not save reaction.');
    } finally {
      setBusy(false);
    }
  };

  const save = async (postId, currentlySaved) => {
    if (busy) return;
    setBusy(true);
    try {
      await api.put(`/notices/${postId}/save`, { saved: !currentlySaved });
      toast.success(currentlySaved ? 'Removed from saved announcements.' : 'Announcement saved.');
      loadData();
    } catch (err) {
      toast.error('Could not save announcement.');
    } finally {
      setBusy(false);
    }
  };

  const filteredAnnouncements = announcements.filter(item => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return item.title?.toLowerCase().includes(q) || item.body?.toLowerCase().includes(q);
  });

  const userDepartment = profile?.department;

  return (
    <AppShell variant="auto" isAdmin={isAdmin} maxWidth="max-w-5xl">
        {/* PAGE HEADER (standardized) */}
        <PageHeader
          title={<>Department <span className="brand-text">Announcements</span></>}
          subtitle="Trust-Based Secure Dashboard"
          actions={
            <>
              <button
                onClick={loadData}
                disabled={loading}
                className="btn-secondary text-xs inline-flex items-center gap-2"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
              {isFaculty && (
                <button
                  onClick={() => setTab(tab === 'create' ? 'feed' : 'create')}
                  className="btn-primary text-xs inline-flex items-center gap-2"
                >
                  <Megaphone className="w-3.5 h-3.5" />
                  {tab === 'create' ? 'View Announcements' : 'Post Announcement'}
                </button>
              )}
            </>
          }
        />

        {/* Department Status Banner */}
        <div className="glass-card mb-8 flex flex-col justify-between gap-5 rounded-2xl border border-eucalyptus-400/25 p-4 shadow-sm dark:border-eucalyptus-400/15 sm:flex-row sm:items-center sm:p-5">
          <div className="flex items-center gap-3">
            <div className="rounded-xl border border-eucalyptus-400/30 bg-eucalyptus-100 p-2.5 text-eucalyptus-700 dark:border-eucalyptus-400/20 dark:bg-eucalyptus-500/15 dark:text-eucalyptus-200">
              <Building2 className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs text-surface-500 dark:text-surface-400 font-medium">Your Active Department</p>
              <p className="text-sm font-bold text-surface-900 dark:text-white font-mono">
                {userDepartment ? `${userDepartment} Department` : 'No Department Selected'}
              </p>
            </div>
          </div>

          {!userDepartment ? (
            <div className="flex items-center gap-2 text-mist-600 dark:text-mist-300 text-xs font-semibold">
              <AlertCircle className="w-4 h-4" />
              <span>Set department in profile to receive and view announcements</span>
              <Link to="/profile" className="underline ml-1 text-primary-700 hover:text-primary-600 dark:text-primary-300 dark:hover:text-primary-200">Go to Profile →</Link>
            </div>
          ) : (
            <div className="w-full sm:max-w-sm">
              <video
                className="h-40 w-full rounded-xl border border-surface-200 object-cover shadow-md dark:border-white/10 sm:h-44"
                autoPlay
                muted
                loop
                playsInline
                preload="metadata"
                aria-label="Department announcements video"
                onError={(event) => {
                  event.currentTarget.style.display = 'none';
                }}
              >
                <source src="/student_DA.mp4" type="video/mp4" />
              </video>
              <p className="mt-3 flex items-start gap-2 text-xs font-medium leading-relaxed text-surface-600 dark:text-surface-300">
                <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-eucalyptus-400" />
                <span>Announcements are strictly isolated to students &amp; faculty of {userDepartment}</span>
              </p>
            </div>
          )}
        </div>

        {/* Create Announcement Form (Faculty Only) */}
        <AnimatePresence mode="wait" initial={false}>
        {tab === 'create' && isFaculty && (
          <motion.div
            key="announcement-form"
            initial={shouldReduceMotion ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={shouldReduceMotion ? undefined : { opacity: 0, y: -4 }}
            transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.18 }}
            className="glass-card mb-10 rounded-3xl border border-eucalyptus-400/25 p-5 shadow-sm dark:border-eucalyptus-400/15 sm:p-8"
          >
            <div className="flex items-center gap-2.5 mb-5 pb-4 border-b border-surface-200 dark:border-white/10">
              <Megaphone className="w-5 h-5 text-pink-500" />
              <h2 className="text-lg font-bold text-surface-900 dark:text-white">
                Publish Official Announcement to {userDepartment || 'Department'}
              </h2>
            </div>

            <form onSubmit={handleCreateAnnouncement} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-surface-700 dark:text-surface-300 mb-1.5">
                  Announcement Title
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  placeholder="e.g., Midterm Exam Schedule & Syllabus Details"
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  className="input-field"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-surface-700 dark:text-surface-300 mb-1.5">
                  Announcement Details / Body
                </label>
                <textarea
                  required
                  minLength={10}
                  maxLength={2000}
                  rows={5}
                  placeholder="Write the full official announcement details here..."
                  value={form.body}
                  onChange={(e) => setForm({ ...form, body: e.target.value })}
                  className="input-field resize-y leading-relaxed"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-surface-700 dark:text-surface-300 mb-1.5">
                    Expiry Window
                  </label>
                  <select
                    value={form.expiry_days}
                    onChange={(e) => setForm({ ...form, expiry_days: Number(e.target.value) })}
                    className="input-field"
                  >
                    <option value={7}>7 Days</option>
                    <option value={30}>30 Days</option>
                    <option value={60}>60 Days</option>
                    <option value={90}>90 Days</option>
                  </select>
                </div>

                <div className="flex items-end">
                  <div className="text-xs text-surface-500 dark:text-surface-400 pb-2">
                    Notice will be visible only to students enrolled in <strong className="text-pink-500">{userDepartment}</strong>.
                  </div>
                </div>
              </div>

              <div className="pt-3 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setTab('feed')}
                  className="btn-secondary text-xs px-4 py-2"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy || !userDepartment}
                  className="btn-primary text-xs px-5 py-2 inline-flex items-center gap-2"
                >
                  <Send className="w-4 h-4" />
                  {busy ? 'Publishing…' : 'Publish Announcement'}
                </button>
              </div>
            </form>
          </motion.div>
        )}
        </AnimatePresence>

        {/* Search bar */}
        <div className="mb-6">
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-surface-400" />
            <input
              type="text"
              placeholder={`Search ${userDepartment || ''} announcements...`}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="input-field pl-10"
            />
          </div>
        </div>

        {/* Announcements List */}
        {loading ? (
          <div className="py-20 text-center text-surface-500">
            <div className="mx-auto mb-3 h-8 w-8 animate-spin rounded-full border-2 border-eucalyptus-600 border-t-transparent dark:border-eucalyptus-300" />
            <p className="text-sm">Loading department announcements…</p>
          </div>
        ) : loadError ? (
          <div className="rounded-2xl border border-soot-300/40 bg-soot-100/70 p-8 text-center dark:border-soot-700/40 dark:bg-soot-500/10">
            <p className="text-sm font-semibold text-soot-800 dark:text-soot-200">{loadError}</p>
            <button type="button" onClick={loadData} className="btn-secondary mt-4 min-h-11 px-5 py-2.5 text-xs">
              Retry
            </button>
          </div>
        ) : filteredAnnouncements.length === 0 ? (
          <div className="py-20 text-center glass-card p-8">
            <CheckCircle2 className="w-12 h-12 text-pink-500 mx-auto mb-3 opacity-80" />
            <h3 className="text-base font-bold text-surface-900 dark:text-white">
              No Announcements for {userDepartment || 'Your Department'}
            </h3>
            <p className="text-xs text-surface-500 dark:text-surface-400 mt-1 max-w-md mx-auto">
              {search.trim()
                ? 'No announcements match your search query.'
                : 'Faculty has not posted any official announcements for this department recently.'}
            </p>
            {isFaculty && (
              <button
                onClick={() => setTab('create')}
                className="btn-primary mt-4 text-xs inline-flex items-center gap-1.5"
              >
                <Megaphone className="w-3.5 h-3.5" />
                Create First Announcement
              </button>
            )}
          </div>
        ) : (
          <motion.div
            initial={shouldReduceMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.18 }}
            className="space-y-4"
          >
            {filteredAnnouncements.map((item) => (
              <motion.article
                key={item.id}
                initial={shouldReduceMotion ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.18 }}
                className="glass-card group border-l-4 border-l-eucalyptus-500 p-5 transition-all hover:-translate-y-0.5 hover:border-eucalyptus-400/50 hover:shadow-md dark:border-surface-700 dark:border-l-eucalyptus-400 sm:p-6"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-pink-500/10 text-pink-600 dark:text-pink-400 border border-pink-500/20">
                      <Megaphone className="w-3 h-3" />
                      Official Announcement
                    </span>
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-mono text-surface-600 dark:text-surface-400 bg-surface-100 dark:bg-white/5 border border-surface-200 dark:border-white/10">
                      <Building2 className="w-3 h-3 text-pink-500" />
                      {item.department || userDepartment}
                    </span>
                  </div>

                  <div className="flex items-center gap-3 text-xs text-surface-400">
                    <span className="inline-flex items-center gap-1 font-mono">
                      <Calendar className="w-3.5 h-3.5" />
                      {new Date(item.created_at).toLocaleDateString()}
                    </span>
                    <span className="inline-flex items-center gap-1 font-mono">
                      <Clock className="w-3.5 h-3.5" />
                      Expires {new Date(item.expires_at).toLocaleDateString()}
                    </span>
                  </div>
                </div>

                <h3 className="text-lg font-bold text-surface-900 dark:text-white mb-2 group-hover:text-pink-500 transition-colors">
                  {item.title}
                </h3>
                <p className="text-sm text-surface-700 dark:text-surface-300 whitespace-pre-line leading-relaxed mb-4">
                  {item.body}
                </p>

                <div className="pt-3 border-t border-surface-100 dark:border-white/10 flex items-center justify-between text-xs text-surface-500">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-eucalyptus-400"></span>
                    <UserCheck className="w-3.5 h-3.5 text-pink-500" />
                    <span className="font-medium text-surface-600 dark:text-surface-300">Verified Faculty Broadcast</span>
                  </div>

                  {user?.role === 'student' && (
                  <div className="flex flex-wrap items-center gap-3">
                    {[
                      { value: 'helpful', label: 'Helpful', icon: ThumbsUp, count: item.helpful_count },
                      { value: 'interesting', label: 'Interesting', icon: Lightbulb, count: item.interesting_count },
                      { value: 'important', label: 'Important', icon: ShieldAlert, count: item.important_count },
                    ].map(({ value, label, icon: Icon, count }) => (
                      <button
                        key={value}
                        type="button"
                        aria-label={`${label} reaction`}
                        aria-pressed={item.my_reaction === value}
                        onClick={() => react(item.id, value)}
                        disabled={busy}
                        className={`inline-flex items-center gap-1.5 transition-colors ${item.my_reaction === value ? 'text-pink-500 font-semibold' : 'hover:text-pink-500'}`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span>{count || 0}</span>
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => save(item.id, item.saved_by_me)}
                      disabled={busy}
                      className={`inline-flex items-center gap-1.5 transition-colors ${
                        item.saved_by_me ? 'text-mist-600 font-semibold' : 'hover:text-mist-500'
                      }`}
                    >
                      <Bookmark className="w-3.5 h-3.5" />
                      <span>{item.saved_by_me ? 'Saved' : 'Save'}</span>
                    </button>
                  </div>
                  )}
                </div>
              </motion.article>
            ))}
          </motion.div>
        )}
    </AppShell>
  );
}

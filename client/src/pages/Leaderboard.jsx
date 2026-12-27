import React, { useState, useEffect } from 'react';
import api from '../services/api';
import {
  Trophy, Medal, Filter, Search, Hash,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import AppShell from '../components/layout/AppShell';
import PageHeader from '../components/layout/PageHeader';
import BadgeDisplay from '../components/trust/BadgeDisplay';
import useAuth from '../hooks/useAuth';

const Leaderboard = () => {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin' || user?.role === 'super_admin';
  const isStudent = user?.role === 'student';
  const [leaderboard, setLeaderboard] = useState([]);
  const [selectedMonth, setSelectedMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [displayedMonth, setDisplayedMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedDept, setSelectedDept] = useState('All');
  const [searchTerm, setSearchTerm] = useState('');
  const [departmentOptions, setDepartmentOptions] = useState(['All']);

  // Keep the department list stable while a department filter is active; the
  // filtered response only contains that department.
  const departments = departmentOptions;

  useEffect(() => {
    let cancelled = false;
    const fetchLeaderboard = async () => {
      try {
        setLoading(true);
        setError('');
        const params = { month: selectedMonth };
        if (!isStudent && selectedDept !== 'All') params.department = selectedDept;
        const response = await api.get('/trust/leaderboard', { params });
        const rows = response.data.data || [];
        if (!cancelled) {
          setLeaderboard(rows);
          setDisplayedMonth(response.data.period || selectedMonth);
          if (!isStudent && selectedDept === 'All') {
            setDepartmentOptions(['All', ...new Set(rows.map(item => item.department).filter(Boolean))]);
          }
        }
      } catch (error) {
        console.error('Failed to fetch leaderboard:', error);
        if (!cancelled) {
          setLeaderboard([]);
          setError(error.response?.data?.message || 'Leaderboard data is unavailable.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    fetchLeaderboard();
    return () => { cancelled = true; };
  }, [isStudent, selectedMonth, selectedDept]);

  const filteredLeaderboard = leaderboard.filter(item =>
    (item.anonymous_id || '').toLowerCase().includes(searchTerm.toLowerCase())
  );

  // Server already orders rows and assigns a consistent rank_position; search
  // only narrows the visible list, so ranks stay unchanged while searching.
  const rankShown = (item) => (item.rank_position ?? '-');
  const formatTrust = (item) => (item.trust_score === null || item.trust_score === undefined ? '—' : Number(item.trust_score));
  const formatRating = (item) => {
    const count = Number(item.rating_count || 0);
    const rating = Number(item.avg_rating || 0);
    if (count === 0 && rating === 0) return '—';
    return `★ ${rating.toFixed(1)}`;
  };
  const topThree = filteredLeaderboard.slice(0, 3);

  const getRankIcon = (rank) => {
    if (rank === 1) return <Medal className="text-mist-600 drop-shadow" size={22} />;
    if (rank === 2) return <Medal className="text-slate-300 drop-shadow" size={22} />;
    if (rank === 3) return <Medal className="text-eucalyptus-500 drop-shadow" size={22} />;
    return <span className="text-surface-500 font-bold text-sm">#{rank}</span>;
  };

  const getRankBg = (rank) => {
    if (rank === 1) return 'from-mist-500/20 via-eucalyptus-500/10 to-transparent border-mist-500/40 shadow-lg shadow-mist-500/20';
    if (rank === 2) return 'from-slate-400/20 via-pink-500/5 to-transparent border-slate-400/30';
    if (rank === 3) return 'from-eucalyptus-500/20 via-mist-500/5 to-transparent border-eucalyptus-500/30';
    return 'from-white/[0.03] to-transparent border-white/5';
  };

  const getDicebear = (seed) =>
    `https://api.dicebear.com/7.x/notionists/svg?seed=${encodeURIComponent(seed)}&backgroundColor=transparent`;

  return (
    <AppShell variant="auto" isAdmin={isAdmin} maxWidth="max-w-5xl" contentClassName="space-y-6">
            {/* PAGE HEADER (standardized) */}
            <PageHeader
              tone="light"
              title={
                <span className="flex items-center gap-3">
                  <div
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-eucalyptus-400/30 bg-eucalyptus-700 text-white shadow-md shadow-eucalyptus-700/20"
                  >
                    <Trophy size={22} />
                  </div>
                  Peer Recognition Board
                </span>
              }
              subtitle="Trust-Based Secure Dashboard"
              actions={
                <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-500">
                    Period
                    <input
                      type="month"
                      value={selectedMonth}
                      onChange={(e) => setSelectedMonth(e.target.value)}
                      className="input-field py-2 text-xs"
                      aria-label="Leaderboard month"
                    />
                  </label>
                  {!isStudent && (
                    <div className="relative">
                      <Filter className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={15} />
                      <select
                        value={selectedDept}
                        onChange={(e) => setSelectedDept(e.target.value)}
                        className="input-field pl-9 py-2 text-xs appearance-none cursor-pointer"
                      >
                        {departments.map(dept => (
                          <option key={dept} value={dept}>{dept}</option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={15} />
                    <input
                      type="text"
                      placeholder="Search helper..."
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      className="input-field pl-9 py-2 text-xs w-full sm:w-56"
                    />
                  </div>
                </div>
              }
            />

            {/* Top 3 Spotlight Cards */}
            {!loading && topThree.length > 0 && searchTerm === '' && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5 mb-10 items-end">
                {topThree.map((item) => {
                  const rank = item.rank_position;
                  return (
                    <motion.div
                      key={item.id || item.anonymous_id}
                      initial={{ y: 20, opacity: 0 }}
                      animate={{ y: 0, opacity: 1 }}
                      transition={{ delay: rank * 0.08 }}
                      className={`relative p-6 rounded-2xl border bg-gradient-to-br glass-card ${getRankBg(rank)} ${
                        rank === 1 ? 'md:-translate-y-3 shadow-2xl ring-2 ring-mist-400/50' : ''
                      } text-center backdrop-blur-md`}
                    >
                      <div className="absolute -top-4 left-1/2 -translate-x-1/2">
                        {getRankIcon(rank)}
                      </div>
                      <div className="w-16 h-16 rounded-2xl mx-auto mb-3 mt-2 overflow-hidden border border-white/20 bg-gradient-to-br from-eucalyptus-500/20 to-mist-500/20 p-1 flex items-center justify-center shadow-md">
                        <img
                          src={getDicebear(item.anonymous_id)}
                          alt={item.anonymous_id}
                          className="w-full h-full object-cover"
                          onError={(e) => { e.currentTarget.style.display = 'none'; }}
                        />
                      </div>
                      <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white mb-0.5 truncate font-mono">
                        @{item.anonymous_id}
                      </h3>
                      <p className="text-slate-400 text-xs mb-3 font-medium">{item.department}</p>
                      <div className="flex flex-col items-center gap-2">
                        <BadgeDisplay tier={item.badge_tier || 'bronze'} size="sm" />
                        <div className="grid grid-cols-3 gap-3 w-full mt-3 pt-3 border-t border-slate-200/40 dark:border-white/5">
                          <div>
                            <p className="text-xs text-slate-400 uppercase tracking-wider font-semibold">Trust</p>
                            <p className="text-base font-extrabold text-slate-900 dark:text-white font-mono">
                              {formatTrust(item)}
                            </p>
                          </div>
                          <div>
                            <p className="text-xs text-slate-400 uppercase tracking-wider font-semibold">Helped</p>
                            <p className="text-base font-extrabold text-slate-900 dark:text-white font-mono">{item.help_count}</p>
                          </div>
                          <div>
                            <p className="text-xs text-slate-400 uppercase tracking-wider font-semibold">Rating</p>
                            <p className="text-base font-extrabold text-mist-600 dark:text-mist-300 font-mono">{formatRating(item)}</p>
                          </div>
                        </div>
                      </div>
                    </motion.div>
                  );
                })}
              </div>
            )}

            {/* Full List Table */}
            <div className="glass-card w-full overflow-hidden rounded-2xl border border-eucalyptus-400/25 shadow-xl dark:border-eucalyptus-400/15">
              <div className="overflow-x-auto w-full">
              {/* Table Header */}
              <div className="grid min-w-[640px] grid-cols-12 gap-2 px-3 py-3 border-b border-slate-200/80 dark:border-white/5 text-slate-400 text-xs font-bold uppercase tracking-wider bg-slate-100/50 dark:bg-white/[0.02]">
                <div className="col-span-1 text-center">Rank</div>
                <div className="col-span-3">Peer Helper</div>
                <div className="col-span-2">Department</div>
                <div className="col-span-2 text-center">Badge</div>
                <div className="col-span-1 text-center">Trust</div>
                <div className="col-span-1 text-center">Helped</div>
                <div className="col-span-1 text-right">Rating</div>
              </div>

              <AnimatePresence mode="popLayout">
                {loading ? (
                  <div className="divide-y divide-slate-100 dark:divide-white/5">
                    {[1, 2, 3, 4, 5].map(n => (
                      <div key={n} className="grid min-w-[640px] grid-cols-12 gap-2 px-3 py-3 animate-pulse">
                        <div className="col-span-1 flex justify-center"><div className="w-5 h-5 bg-slate-200 dark:bg-white/10 rounded-full" /></div>
                        <div className="col-span-3 flex items-center gap-3">
                          <div className="w-8 h-8 bg-slate-200 dark:bg-white/10 rounded-xl" />
                          <div className="h-4 bg-slate-200 dark:bg-white/10 rounded w-28" />
                        </div>
                        <div className="col-span-2"><div className="h-4 bg-slate-200 dark:bg-white/10 rounded w-20" /></div>
                        <div className="col-span-2 flex justify-center"><div className="w-16 h-6 bg-slate-200 dark:bg-white/10 rounded-full" /></div>
                        <div className="col-span-1 flex justify-center"><div className="h-4 bg-slate-200 dark:bg-white/10 rounded w-6" /></div>
                        <div className="col-span-1 flex justify-center"><div className="h-4 bg-slate-200 dark:bg-white/10 rounded w-6" /></div>
                        <div className="col-span-1 flex justify-end"><div className="h-4 bg-slate-200 dark:bg-white/10 rounded w-8" /></div>
                      </div>
                    ))}
                  </div>
                ) : filteredLeaderboard.length === 0 ? (
                  <div className="py-20 text-center">
                    <Trophy className="w-12 h-12 text-pink-500/30 mx-auto mb-3" />
                    <p className="text-slate-600 dark:text-slate-300 text-sm font-semibold">
                      {error || `No rankings available for ${displayedMonth}.`}
                    </p>
                    {!error && <p className="text-slate-400 text-xs mt-1">Rankings are shown only for the selected month.</p>}
                  </div>
                ) : (
                  filteredLeaderboard.map((item, index) => (
                    <motion.div
                      key={item.id || item.anonymous_id}
                      initial={{ x: -10, opacity: 0 }}
                      animate={{ x: 0, opacity: 1 }}
                      transition={{ delay: index * 0.03 }}
                      className={`grid min-w-[640px] grid-cols-12 gap-2 px-3 py-3 items-center border-b border-slate-100 dark:border-white/5 last:border-0 hover:bg-slate-50/80 dark:hover:bg-white/[0.03] transition-colors ${
                        item.rank_position <= 3 ? 'bg-gradient-to-r ' + getRankBg(item.rank_position) : ''
                      }`}
                    >
                      <div className="col-span-1 flex justify-center">
                        {getRankIcon(rankShown(item))}
                      </div>
                      <div className="col-span-3 flex items-center gap-3">
                        <div className="w-8 h-8 rounded-xl bg-pink-500/10 border border-pink-500/20 overflow-hidden flex items-center justify-center shrink-0">
                          <img
                            src={getDicebear(item.anonymous_id)}
                            alt={item.anonymous_id}
                            className="w-full h-full object-cover"
                            onError={(e) => { e.currentTarget.style.display = 'none'; }}
                          />
                        </div>
                        <span className="font-semibold text-slate-800 dark:text-slate-100 text-xs sm:text-sm truncate font-mono">
                          @{item.anonymous_id}
                        </span>
                      </div>
                      <div className="col-span-2 text-xs text-slate-500 dark:text-slate-400 truncate font-medium">
                        {item.department}
                      </div>
                      <div className="col-span-2 flex justify-center">
                        <BadgeDisplay tier={item.badge_tier || 'bronze'} showLabel={false} size="sm" />
                      </div>
                      <div className="col-span-1 text-center font-extrabold text-slate-800 dark:text-white text-xs font-mono">
                        {formatTrust(item)}
                      </div>
                      <div className="col-span-1 text-center font-bold text-slate-800 dark:text-white text-xs font-mono">
                        {item.help_count}
                      </div>
                      <div className="col-span-1 text-right font-extrabold text-mist-600 dark:text-mist-300 text-xs font-mono">
                        {formatRating(item)}
                      </div>
                    </motion.div>
                  ))
                )}
              </AnimatePresence>
              </div>
            </div>

            {/* Footer note */}
            {!loading && filteredLeaderboard.length > 0 && (
              <p className="text-center text-xs text-slate-400 mt-6 flex items-center justify-center gap-1.5 font-medium">
                <Hash size={13} className="text-pink-500" />
                {`Rankings for ${displayedMonth}. All identities remain strictly anonymous.`}
              </p>
            )}
    </AppShell>
  );
};

export default Leaderboard;

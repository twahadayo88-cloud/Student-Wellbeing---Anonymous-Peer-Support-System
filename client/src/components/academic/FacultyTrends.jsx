import React from 'react';
import { BarChart, Bar, Legend, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { TrendingUp } from 'lucide-react';
import { motion, useReducedMotion } from 'framer-motion';

const CustomTooltip = ({ active, payload }) => {
  if (active && payload && payload.length) {
    const item = payload[0].payload;
    return (
      <div className="glass-card-brand p-4 rounded-2xl shadow-2xl min-w-[200px] border border-white/10">
        <p className="text-sm font-bold text-white mb-2 pb-1 border-b border-white/10">
          {item.subject}
        </p>
        <div className="space-y-1.5 font-mono">
          <div className="flex justify-between items-center text-xs">
            <span className="text-slate-300 font-medium">Total Requests:</span>
            <span className="font-bold text-pink-300">{item.total_requests}</span>
          </div>
          <div className="flex justify-between items-center text-xs">
            <span className="text-slate-300 font-medium">Critical Urgency:</span>
            <span className={`font-bold ${Number(item.critical_count) > 0 ? 'text-soot-600' : 'text-slate-400'}`}>
              {Number(item.critical_count)}
            </span>
          </div>
          <div className="flex justify-between items-center text-xs">
            <span className="text-slate-300 font-medium">Resolved:</span>
            <span className={`font-bold ${Number(item.resolved_count) > 0 ? 'text-eucalyptus-600' : 'text-slate-400'}`}>
              {Number(item.resolved_count)}
            </span>
          </div>
          <div className="flex justify-between items-center text-xs">
            <span className="text-slate-300 font-medium">Unmatched 24h+:</span>
            <span className={`font-bold ${Number(item.unmatched_24h_count) > 0 ? 'text-mist-600' : 'text-slate-400'}`}>
              {Number(item.unmatched_24h_count || 0)}
            </span>
          </div>
        </div>
      </div>
    );
  }
  return null;
};

const FacultyTrends = ({ data }) => {
  const shouldReduceMotion = useReducedMotion();
  const trendRows = Array.isArray(data) ? data : data?.trends || [];
  const unmatchedRequests = Array.isArray(data?.unmatched_requests) ? data.unmatched_requests : [];

  if (trendRows.length === 0 && unmatchedRequests.length === 0) {
    return (
      <motion.div
        initial={shouldReduceMotion ? false : { opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.18 }}
        className="glass-card p-10 rounded-2xl text-center border border-slate-200/60 dark:border-white/5"
      >
        <TrendingUp className="w-10 h-10 mx-auto mb-3 text-primary-500/60 dark:text-pink-500/60" />
        <h3 className="text-base font-bold text-slate-800 dark:text-white">No Trend Data Yet</h3>
        <p className="text-xs text-slate-500 dark:text-surface-400 mt-1">Department trends will populate as academic requests are submitted and matched.</p>
      </motion.div>
    );
  }

  const criticalCount = trendRows.reduce((sum, item) => sum + Number(item.critical_count || 0), 0);
  const totalRequests = trendRows.reduce((sum, item) => sum + Number(item.total_requests || 0), 0);
  const resolvedCount = trendRows.reduce((sum, item) => sum + Number(item.resolved_count || 0), 0);

  return (
    <motion.div
      initial={shouldReduceMotion ? false : { opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.18 }}
      className="space-y-6"
    >
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="glass-card p-5 rounded-2xl border border-slate-200/60 dark:border-white/5">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-surface-400 mb-1">Total Requests</div>
          <div className="text-2xl font-extrabold font-mono text-primary-700 dark:text-pink-400">{totalRequests}</div>
        </div>
        <div className="glass-card p-5 rounded-2xl border border-slate-200/60 dark:border-white/5">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-surface-400 mb-1">Critical Urgency</div>
          <div className="text-2xl font-extrabold font-mono text-soot-700 dark:text-soot-300">{criticalCount}</div>
        </div>
        <div className="glass-card p-5 rounded-2xl border border-slate-200/60 dark:border-white/5">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-surface-400 mb-1">Resolved</div>
          <div className="text-2xl font-extrabold font-mono text-eucalyptus-700 dark:text-eucalyptus-300">{resolvedCount}</div>
        </div>
        <div className="glass-card p-5 rounded-2xl border border-slate-200/60 dark:border-white/5">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-surface-400 mb-1">Unmatched 24h+</div>
          <div className="text-2xl font-extrabold font-mono text-mist-700 dark:text-mist-300">
            {unmatchedRequests.length}
          </div>
        </div>
      </div>

      <div className="glass-card-brand p-6 sm:p-8 rounded-3xl border border-white/10 dark:bg-[#151b21]">
        <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-6 flex items-center gap-2">
          <div className="p-2 rounded-xl bg-primary-500/10 border border-primary-500/20 text-primary-600 dark:text-pink-500">
            <TrendingUp className="w-4 h-4" />
          </div>
          Academic Volume Trends <span className="text-xs font-mono font-normal text-slate-500 dark:text-surface-400">(30 Day Horizon)</span>
        </h3>

        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={trendRows} margin={{ top: 8, right: 12, left: -12, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 4" vertical={false} stroke="rgba(99,102,241,0.14)" />
              <XAxis
                dataKey="subject"
                axisLine={false}
                tickLine={false}
                tick={{ fontSize: 11, fill: '#64748b' }}
              />
              <YAxis
                allowDecimals={false}
                axisLine={false}
                tickLine={false}
                tick={{ fontSize: 11, fill: '#64748b' }}
              />
              <Tooltip
                content={<CustomTooltip />}
                cursor={{ fill: 'rgba(99, 102, 241, 0.08)' }}
              />
              <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
              <Bar name="Total Requests" dataKey="total_requests" fill="#697C70" radius={[6, 6, 0, 0]} barSize={22} animationDuration={shouldReduceMotion ? 0 : 800} />
              <Bar name="Resolved" dataKey="resolved_count" fill="#98AA9D" radius={[6, 6, 0, 0]} barSize={22} animationDuration={shouldReduceMotion ? 0 : 800} />
              <Bar name="Unmatched 24h+" dataKey="unmatched_24h_count" fill="#B3C9D6" radius={[6, 6, 0, 0]} barSize={22} animationDuration={shouldReduceMotion ? 0 : 800} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="mt-6 pt-6 border-t border-slate-200/70 dark:border-white/10">
          <h4 className="text-xs font-bold uppercase tracking-wider mb-4 text-slate-500 dark:text-surface-300">Detailed Subject Diagnostics</h4>
          <div className="space-y-3">
            {trendRows.map((item, idx) => (
              <div key={idx} className="flex flex-col sm:flex-row sm:items-center justify-between text-sm p-4 glass-card rounded-xl border border-slate-200/60 dark:border-white/5 gap-2">
                <span className="font-bold text-slate-900 dark:text-white font-mono">{item.subject}</span>
                <div className="flex flex-wrap items-center gap-4 text-xs font-mono">
                  <span className="text-slate-500 dark:text-surface-400">Avg Resolution: <strong className="text-slate-900 dark:text-white">{Math.round(item.avg_resolution_hours || 0)}h</strong></span>
                  <span className={Number(item.critical_count) > 0 ? 'text-soot-700 dark:text-soot-300 font-bold' : 'text-slate-500 dark:text-surface-400'}>
                    Critical: {Number(item.critical_count)}
                  </span>
                  <span className={Number(item.unmatched_24h_count) > 0 ? 'text-mist-700 dark:text-mist-300 font-bold' : 'text-slate-500 dark:text-surface-400'}>
                    Unmatched 24h+: {Number(item.unmatched_24h_count || 0)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {unmatchedRequests.length > 0 && (
        <section aria-label="Unmatched academic requests" className="glass-card border-l-4 border-l-mist-500 rounded-2xl p-6 border border-slate-200/60 dark:border-white/5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">Unmatched Requests</h3>
              <p className="text-xs text-slate-500 dark:text-surface-400">Students awaiting peer tutors for over 24 hours</p>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-mist-500/10 border border-mist-500/20 text-xs font-mono font-bold text-mist-700 dark:text-mist-300">
              {unmatchedRequests.length} Pending
            </span>
          </div>
          <ul className="divide-y divide-slate-100 dark:divide-white/5">
            {unmatchedRequests.map((request, index) => (
              <li key={`${request.subject}-${request.created_at}-${index}`} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                <span className="font-mono font-bold text-slate-900 dark:text-white">{request.subject}</span>
                <span className="text-xs font-mono text-slate-500 dark:text-surface-400">
                  <span className="text-mist-700 dark:text-mist-300 font-semibold">{request.urgency} priority</span> · waiting {Number(request.hours_waiting)}h · {new Date(request.created_at).toLocaleDateString()}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </motion.div>
  );
};

export default FacultyTrends;

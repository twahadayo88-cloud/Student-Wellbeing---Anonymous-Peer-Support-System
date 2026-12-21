import React, { useEffect, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import { BarChart, Bar, Legend, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { TrendingUp } from 'lucide-react';
import { motion, useReducedMotion } from 'framer-motion';

const CustomTooltip = ({ active, payload }) => {
  if (active && payload && payload.length) {
    const item = payload[0].payload;
    return (
      <div className="min-w-[220px] rounded-2xl border border-eucalyptus-400/30 bg-[#FAF8F2]/98 p-4 shadow-2xl backdrop-blur-md dark:border-eucalyptus-400/20 dark:bg-surface-900/98">
        <p className="mb-2 border-b border-surface-200 pb-2 text-sm font-bold text-surface-900 dark:border-surface-700 dark:text-white">
          {item.subject}
        </p>
        <div className="space-y-1.5 font-mono">
          <div className="flex justify-between items-center text-xs">
            <span className="font-medium text-surface-600 dark:text-surface-400">Total Requests:</span>
            <span className="font-bold text-eucalyptus-800 dark:text-eucalyptus-200">{item.total_requests}</span>
          </div>
          <div className="flex justify-between items-center text-xs">
            <span className="font-medium text-surface-600 dark:text-surface-400">Critical Urgency:</span>
            <span className={`font-bold ${Number(item.critical_count) > 0 ? 'text-soot-600' : 'text-slate-400'}`}>
              {Number(item.critical_count)}
            </span>
          </div>
          <div className="flex justify-between items-center text-xs">
            <span className="font-medium text-surface-600 dark:text-surface-400">Resolved:</span>
            <span className={`font-bold ${Number(item.resolved_count) > 0 ? 'text-eucalyptus-600' : 'text-slate-400'}`}>
              {Number(item.resolved_count)}
            </span>
          </div>
          <div className="flex justify-between items-center text-xs">
            <span className="font-medium text-surface-600 dark:text-surface-400">Unmatched 24h+:</span>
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
  const chartContainerRef = useRef(null);
  const [chartReady, setChartReady] = useState(false);
  const trendRows = Array.isArray(data) ? data : data?.trends || [];
  const unmatchedRequests = Array.isArray(data?.unmatched_requests) ? data.unmatched_requests : [];

  useEffect(() => {
    const element = chartContainerRef.current;
    if (!element) return undefined;

    const measure = () => {
      const rect = element.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) setChartReady(true);
    };

    measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }

    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry?.contentRect.width > 0 && entry.contentRect.height > 0) setChartReady(true);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [trendRows.length]);

  if (trendRows.length === 0 && unmatchedRequests.length === 0) {
    return (
      <motion.div
        initial={shouldReduceMotion ? false : { opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.18 }}
        className="glass-card rounded-2xl border border-eucalyptus-400/25 p-10 text-center dark:border-eucalyptus-400/15"
      >
        <TrendingUp className="mx-auto mb-3 h-10 w-10 text-eucalyptus-600/60 dark:text-eucalyptus-300/60" />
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
        <div className="glass-card rounded-2xl border border-eucalyptus-400/25 p-5 dark:border-eucalyptus-400/15">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-surface-400 mb-1">Total Requests</div>
          <div className="text-2xl font-extrabold font-mono text-primary-700 dark:text-pink-400">{totalRequests}</div>
        </div>
        <div className="glass-card rounded-2xl border border-eucalyptus-400/25 p-5 dark:border-eucalyptus-400/15">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-surface-400 mb-1">Critical Urgency</div>
          <div className="text-2xl font-extrabold font-mono text-soot-700 dark:text-soot-300">{criticalCount}</div>
        </div>
        <div className="glass-card rounded-2xl border border-eucalyptus-400/25 p-5 dark:border-eucalyptus-400/15">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-surface-400 mb-1">Resolved</div>
          <div className="text-2xl font-extrabold font-mono text-eucalyptus-700 dark:text-eucalyptus-300">{resolvedCount}</div>
        </div>
        <div className="glass-card rounded-2xl border border-eucalyptus-400/25 p-5 dark:border-eucalyptus-400/15">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-surface-400 mb-1">Unmatched 24h+</div>
          <div className="text-2xl font-extrabold font-mono text-mist-700 dark:text-mist-300">
            {unmatchedRequests.length}
          </div>
        </div>
      </div>

      <div className="glass-card rounded-3xl border border-eucalyptus-400/25 p-5 shadow-sm dark:border-eucalyptus-400/15 sm:p-8">
        <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-6 flex items-center gap-2">
          <div className="rounded-xl border border-eucalyptus-400/20 bg-eucalyptus-500/10 p-2 text-eucalyptus-700 dark:text-eucalyptus-300">
            <TrendingUp className="w-4 h-4" />
          </div>
          Academic Volume Trends <span className="text-xs font-mono font-normal text-slate-500 dark:text-surface-400">(30 Day Horizon)</span>
        </h3>

        <div ref={chartContainerRef} className="h-72 w-full min-w-0" style={{ minHeight: '18rem' }}>
          {chartReady && (
          <ResponsiveContainer
            width="100%"
            height="100%"
            minWidth={0}
            minHeight={288}
            initialDimension={{ width: 640, height: 288 }}
          >
            <BarChart data={trendRows} margin={{ top: 8, right: 12, left: -12, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 4" vertical={false} stroke="rgba(105,124,112,0.18)" />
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
                cursor={{ fill: 'rgba(152, 170, 157, 0.12)' }}
              />
              <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
              <Bar name="Total Requests" dataKey="total_requests" fill="#697C70" radius={[6, 6, 0, 0]} barSize={22} animationDuration={shouldReduceMotion ? 0 : 800} />
              <Bar name="Resolved" dataKey="resolved_count" fill="#98AA9D" radius={[6, 6, 0, 0]} barSize={22} animationDuration={shouldReduceMotion ? 0 : 800} />
              <Bar name="Unmatched 24h+" dataKey="unmatched_24h_count" fill="#B3C9D6" radius={[6, 6, 0, 0]} barSize={22} animationDuration={shouldReduceMotion ? 0 : 800} />
            </BarChart>
          </ResponsiveContainer>
          )}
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
        <section aria-label="Unmatched academic requests" className="glass-card rounded-2xl border border-l-4 border-mist-400/30 border-l-mist-500 p-5 dark:border-mist-700/40 sm:p-6">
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

CustomTooltip.propTypes = {
  active: PropTypes.bool,
  payload: PropTypes.arrayOf(PropTypes.shape({
    payload: PropTypes.shape({
      subject: PropTypes.string,
      total_requests: PropTypes.oneOfType([PropTypes.number, PropTypes.string]),
      critical_count: PropTypes.oneOfType([PropTypes.number, PropTypes.string]),
      resolved_count: PropTypes.oneOfType([PropTypes.number, PropTypes.string]),
      unmatched_24h_count: PropTypes.oneOfType([PropTypes.number, PropTypes.string]),
    }),
  })),
};

FacultyTrends.propTypes = {
  data: PropTypes.oneOfType([
    PropTypes.array,
    PropTypes.shape({
      trends: PropTypes.array,
      unmatched_requests: PropTypes.array,
    }),
  ]),
};

export default FacultyTrends;

import { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import api from '../../services/api';
import { useSocket } from '../../context/SocketContext';

export default function NotificationBell({ align = 'right' }) {
  const shouldReduceMotion = useReducedMotion();
  const { socket } = useSocket();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  const containerRef = useRef(null);

  const loadNotifications = useCallback(async () => {
    try {
      const res = await api.get('/notifications');
      setItems(res.data?.data || []);
    } catch {
      // Non-fatal
    }
  }, []);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  useEffect(() => {
    if (!socket) return undefined;
    const refresh = () => loadNotifications();
    socket.on('notice:new', refresh);
    socket.on('notice:expiring', refresh);
    return () => {
      socket.off('notice:new', refresh);
      socket.off('notice:expiring', refresh);
    };
  }, [socket, loadNotifications]);

  useEffect(() => {
    const onClickOutside = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  const unreadCount = items.filter((item) => !item.is_read).length;

  const markRead = async (id) => {
    try {
      await api.patch(`/notifications/${id}/read`);
      setItems((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: 1 } : n)));
    } catch {
      // Ignore
    }
  };

  const markAllRead = async () => {
    try {
      await api.patch('/notifications/read-all');
      setItems((prev) => prev.map((n) => ({ ...n, is_read: 1 })));
    } catch {
      // Ignore
    }
  };

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => {
          setOpen((prev) => !prev);
          if (!open) loadNotifications();
        }}
        aria-label="Notifications"
        aria-haspopup="menu"
        aria-expanded={open}
        className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-[#4F6056]/70 bg-[#2D3536] text-[#B3C9D6] transition-all hover:border-[#98AA9D]/60 hover:bg-[#4F6056] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#98AA9D]"
      >
        <Bell size={16} />
        {unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-soot-600 px-1 text-[10px] font-bold text-white">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      <AnimatePresence initial={false}>
      {open && (
        <motion.div
          role="menu"
          initial={shouldReduceMotion ? false : { opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={shouldReduceMotion ? undefined : { opacity: 0, y: -4 }}
          transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.16, ease: 'easeOut' }}
          className={`absolute ${align === 'left' ? 'left-0' : 'right-0'} z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-surface-200 bg-[#FAF8F2]/98 shadow-2xl shadow-surface-900/20 backdrop-blur-xl dark:border-surface-700 dark:bg-surface-900/98`}
        >
          <div className="flex items-center justify-between border-b border-surface-200 px-4 py-3 dark:border-surface-700">
            <span className="text-xs font-bold uppercase tracking-wider text-surface-700 dark:text-surface-200">
              Notifications {unreadCount > 0 ? `(${unreadCount})` : ''}
            </span>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={markAllRead}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-eucalyptus-700 hover:bg-eucalyptus-100 dark:text-mist-300 dark:hover:bg-surface-800"
              >
                <CheckCheck size={13} /> Mark all read
              </button>
            )}
          </div>
          <div className="max-h-80 divide-y divide-surface-200 overflow-y-auto dark:divide-surface-700">
            {items.length === 0 ? (
              <p className="p-6 text-center text-xs text-surface-500 dark:text-surface-400">No notifications yet.</p>
            ) : (
              items.map((item) => (
              <motion.button
                  key={item.id}
                  type="button"
                  role="menuitem"
                initial={shouldReduceMotion ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.14 }}
                  onClick={() => !item.is_read && markRead(item.id)}
                  className={`block w-full px-4 py-3 text-left transition-colors hover:bg-eucalyptus-50/70 dark:hover:bg-surface-800/60 ${
                    item.is_read ? 'opacity-60' : 'bg-eucalyptus-50/70 dark:bg-eucalyptus-500/[0.08]'
                  }`}
                >
                  <p className="text-xs font-medium leading-relaxed text-surface-800 dark:text-surface-200">{item.message}</p>
                  <p className="mt-1 font-mono text-[11px] text-surface-500 dark:text-surface-400">
                    {new Date(item.created_at).toLocaleString()}
                  </p>
                </motion.button>
              ))
            )}
          </div>
        </motion.div>
      )}
      </AnimatePresence>
    </div>
  );
}

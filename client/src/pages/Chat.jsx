import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { Megaphone, MessageSquare, Plus } from 'lucide-react';
import Sidebar from '../components/layout/Sidebar';
import PageHeader from '../components/layout/PageHeader';
import ChatBox from '../components/chat/ChatBox';
import AcademicBoard from './AcademicBoard';
import useAuth from '../hooks/useAuth';
import api from '../services/api';
import { useSocket } from '../context/SocketContext';

export default function Chat() {
  const shouldReduceMotion = useReducedMotion();
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const { socket } = useSocket();
  const [conversations, setConversations] = useState([]);
  const [announcements, setAnnouncements] = useState([]);
  const [activePeer, setActivePeer] = useState(null);
  const [activeAnnouncement, setActiveAnnouncement] = useState(null);
  const [chatMode, setChatMode] = useState('chat_only');

  // New Layout State
  const [activeTab, setActiveTab] = useState(() => {
    const tabFromUrl = searchParams.get('tab');
    return tabFromUrl === 'academic' ? 'academic' : tabFromUrl === 'announcements' ? 'announcements' : 'chats';
  }); // 'chats' | 'announcements' | 'academic'
  const [isCreatingBroadcast, setIsCreatingBroadcast] = useState(false);
  const [broadcastMsg, setBroadcastMsg] = useState('');

  const [isLoading, setIsLoading] = useState(true);
  const [conversationsError, setConversationsError] = useState('');
  const [announcementsError, setAnnouncementsError] = useState('');
  const [notification, setNotification] = useState(null);
  const [readAnnouncements, setReadAnnouncements] = useState([]);
  const initialLoadRef = useRef(false);
  const conversationsRequestRef = useRef(false);

  const isFaculty = user?.role === 'faculty' || user?.role === 'admin' || user?.role === 'super_admin';

  // Persistence Key for Read Status (Per-User to avoid mixups)
  const READ_KEY = `read_broadcasts_${user?.anonymous_id}`;

  // Sync active tab from URL query params (e.g., /chat?tab=academic)
  useEffect(() => {
    const tabFromUrl = searchParams.get('tab');
    if (tabFromUrl === 'academic' && activeTab !== 'academic') {
      setActiveTab('academic');
      setActivePeer(null);
      setActiveAnnouncement(null);
      setIsCreatingBroadcast(false);
    } else if (tabFromUrl === 'announcements' && activeTab !== 'announcements') {
      setActiveTab('announcements');
      setActivePeer(null);
    }
  }, [searchParams, activeTab]);

  const fetchInitialData = useCallback(async () => {
    if (initialLoadRef.current) return;
    initialLoadRef.current = true;
    setIsLoading(true);
    setConversationsError('');
    setAnnouncementsError('');
    try {
      // Fetch concurrently but handle failure independently so one doesn't break the other
      const [convRes, annRes] = await Promise.allSettled([
        api.get('/communication/conversations'),
        api.get('/communication/broadcasts')
      ]);

      if (convRes.status === 'fulfilled' && convRes.value.data.success) {
        setConversations(convRes.value.data.data);
      } else if (convRes.status === 'rejected') {
        console.error('Failed to load conversations', convRes.reason);
        setConversationsError('Could not load your conversations. Please retry.');
      }

      if (annRes.status === 'fulfilled' && annRes.value.data.success) {
        setAnnouncements(annRes.value.data.data);
      } else if (annRes.status === 'rejected') {
        console.error('Failed to load announcements', annRes.reason);
        setAnnouncementsError('Could not load department broadcasts. Please retry.');
      }
    } catch (err) {
      console.error('Critical failure in initial data fetch', err);
      setConversationsError('Could not load your conversations. Please retry.');
      setAnnouncementsError('Could not load department broadcasts. Please retry.');
    } finally {
      setIsLoading(false);
      initialLoadRef.current = false;
    }
  }, []);

  useEffect(() => {
    fetchInitialData();
    const saved = localStorage.getItem(READ_KEY);
    if (saved) {
      try {
        setReadAnnouncements(JSON.parse(saved));
      } catch {
        setReadAnnouncements([]);
      }
    }
  }, [user?.anonymous_id, READ_KEY, fetchInitialData]);

  const fetchConversations = useCallback(async () => {
    if (conversationsRequestRef.current) return;
    conversationsRequestRef.current = true;
    setConversationsError('');
    try {
      const res = await api.get('/communication/conversations');
      if (res.data.success) {
        setConversations(res.data.data);
      }
    } catch (err) {
      console.error('Failed to load conversations', err);
      setConversationsError('Could not refresh your conversations. Please retry.');
    } finally {
      conversationsRequestRef.current = false;
    }
  }, []);

  useEffect(() => {
    if (!socket) return;

    const onAccepted = (data) => {
      setNotification({ type: 'success', msg: `Your chat request was accepted by ${data.receiver_anonymous_id}!` });
      setTimeout(() => setNotification(null), 4000);
      fetchConversations();
    };

    const onDeclined = (data) => {
      setNotification({ type: 'error', msg: `Your chat request to ${data.receiver_anonymous_id} was declined.` });
      setTimeout(() => setNotification(null), 4000);
    };

    const onBroadcast = (data) => {
      setAnnouncements(prev => [data, ...prev]);
      setNotification({ type: 'success', msg: <> <Megaphone className="w-4 h-4 inline mr-1" /> New announcement from your department!</> });
      setTimeout(() => setNotification(null), 5000);
    };

    socket.on('chat_request:accepted', onAccepted);
    socket.on('chat_request:declined', onDeclined);
    socket.on('system_broadcast', onBroadcast);
    socket.on('conversation:refresh', fetchConversations);

    return () => {
      socket.off('chat_request:accepted', onAccepted);
      socket.off('chat_request:declined', onDeclined);
      socket.off('system_broadcast', onBroadcast);
      socket.off('conversation:refresh', fetchConversations);
    };
  }, [socket, fetchConversations]);

  const handleBroadcast = () => {
    if (!socket || !broadcastMsg.trim()) return;
    socket.emit('broadcast_message', { message: broadcastMsg });
    setBroadcastMsg('');
    setIsCreatingBroadcast(false);
    // Faculty also sees their own broadcast locally or via socket?
    // The server emits to the room. If faculty is in the room, they'll see it.
  };

  const modes = [
    {
      id: 'chat_only',
      label: 'Chat Only',
      icon: (
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 10h.01M12 10h.01M16 10h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
        </svg>
      )
    },
    {
      id: 'study_group',
      label: 'Study Group',
      icon: (
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
        </svg>
      )
    },
    {
      id: 'campus_meeting',
      label: 'Campus Meeting',
      icon: (
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
        </svg>
      )
    },
  ];

  // Socket listener for real-time sidebar updates
  useEffect(() => {
    if (!socket) return;

    const handleNewMessage = (data) => {
      setConversations((prev) => {
        const foundIndex = prev.findIndex(c => c.peer_anonymous_id === data.sender_anonymous_id || c.peer_anonymous_id === data.receiver_anonymous_id);
        if (foundIndex === -1) return prev;

        const updated = [...prev];
        const conv = updated[foundIndex];

        // Update unread count if we are the receiver and NOT currently viewing this chat
        const isReceiver = data.receiver_anonymous_id === user?.anonymous_id;
        const isNotActive = activePeer?.anonymous_id !== data.sender_anonymous_id;

        updated[foundIndex] = {
          ...conv,
          last_message: data.message,
          last_message_time: data.timestamp,
          unread_count: (isReceiver && isNotActive) ? (conv.unread_count || 0) + 1 : conv.unread_count
        };

        // Move to top
        const item = updated.splice(foundIndex, 1)[0];
        updated.unshift(item);
        return updated;
      });
    };

    socket.on('receive_message', handleNewMessage);
    socket.on('message_sent', handleNewMessage);

    return () => {
      socket.off('receive_message', handleNewMessage);
      socket.off('message_sent', handleNewMessage);
    };
  }, [socket, activePeer, user]);

  return (
    <>
      <Sidebar />
      <main className="ml-14 flex min-h-screen w-[calc(100%-3.5rem)] flex-1 overflow-y-auto overflow-x-hidden bg-canvas px-3 pb-4 pt-16 transition-colors sm:ml-60 sm:w-[calc(100%-15rem)] sm:px-6 sm:pt-20">
        <div className="mx-auto w-full max-w-6xl">

          {/* PAGE HEADER (standardized) */}
          <PageHeader
            tone="light"
            title="Chat Inbox"
            subtitle="Trust-Based Secure Dashboard"
          />

          {/* Bounded Main Chat Box */}
          <div className="flex h-[calc(100dvh-180px)] min-h-[420px] w-full overflow-hidden rounded-2xl border border-eucalyptus-400/30 bg-[#FAF8F2]/95 text-surface-900 shadow-xl shadow-surface-900/10 transition-colors md:h-[calc(100vh-190px)] md:min-h-[500px] md:rounded-3xl dark:border-eucalyptus-400/15 dark:bg-surface-900/95 dark:text-surface-100">

        {/* Toast Notification */}
        <AnimatePresence>
        {notification && (
          <motion.div
            initial={shouldReduceMotion ? false : { opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={shouldReduceMotion ? undefined : { opacity: 0, y: -4 }}
            transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.16 }}
            className={`fixed top-4 right-6 z-50 px-5 py-3 rounded-2xl text-sm font-medium shadow-xl border backdrop-blur-md ${
            notification.type === 'success'
              ? 'bg-eucalyptus-950/80 border-eucalyptus-500/40 text-eucalyptus-300'
              : 'bg-soot-950/80 border-soot-500/40 text-soot-300'
          }`}>
            {notification.msg}
          </motion.div>
        )}
        </AnimatePresence>

        {/* MIDDLE PANEL: List View (Hidden when Academic Board is active) */}
        {activeTab !== 'academic' && (
        <div className={`${activePeer || activeAnnouncement || isCreatingBroadcast || activeTab === 'academic' ? 'hidden md:flex' : 'flex'} h-full w-full min-w-0 flex-shrink-0 flex-col overflow-hidden border-r border-surface-200 bg-eucalyptus-50/40 transition-colors md:w-80 dark:border-surface-700 dark:bg-surface-800/40`}>

          {/* Chats Tab */}
          {activeTab === 'chats' && (
            <>
              <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <h1 className="text-base font-bold tracking-wide">Conversations</h1>
                <span className="text-xs font-mono px-2 py-0.5 rounded-full bg-white dark:bg-white/5 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-800">
                  {conversations.length} Active
                </span>
              </div>

              <div className="flex-1 overflow-y-auto custom-scrollbar p-2 space-y-1">
                {isLoading ? (
                  <div className="animate-pulse space-y-2 pt-2 px-2">
                    {[1,2,3,4].map(n => <div key={n} className="h-16 bg-slate-200/70 dark:bg-white/5 rounded-2xl" />)}
                  </div>
                ) : conversationsError ? (
                  <div className="m-3 rounded-2xl border border-soot-300/40 bg-soot-100/70 p-4 text-center dark:border-soot-700/40 dark:bg-soot-500/10">
                    <p className="text-xs font-semibold text-soot-800 dark:text-soot-200">{conversationsError}</p>
                    <button
                      type="button"
                      onClick={fetchConversations}
                      className="btn-secondary mt-3 min-h-10 px-4 py-2 text-xs"
                    >
                      Retry
                    </button>
                  </div>
                ) : conversations.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-16 px-4 text-center">
                    <div className="w-12 h-12 bg-slate-100 dark:bg-white/5 rounded-2xl flex items-center justify-center mb-3 border border-slate-200 dark:border-white/5">
                      <MessageSquare className="w-6 h-6 text-primary-500/80 dark:text-primary-300" />
                    </div>
                    <p className="text-xs text-slate-500 dark:text-surface-400">No active chats. Start one from the dashboard or peer board.</p>
                  </div>
                ) : (
                  conversations.map((conv, idx) => {
                    const isActive = activePeer?.anonymous_id === conv.peer_anonymous_id;
                    const time = conv.last_message_time ? new Date(conv.last_message_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
                    const avatarUrl = `https://api.dicebear.com/7.x/notionists/svg?seed=${encodeURIComponent(conv.peer_anonymous_id || 'peer')}&backgroundColor=transparent`;

                    return (
                      <button
                        key={idx}
                        onClick={() => {
                          setActivePeer({
                            anonymous_id: conv.peer_anonymous_id,
                            conversation_id: conv.conversation_id ,
                            department: conv.peer_department,
                            semester: conv.peer_semester,
                            subject_context: conv.subject_context,
                          });
                          setIsCreatingBroadcast(false);
                          setActiveAnnouncement(null);
                          // Clear unread count locally
                          setConversations(prev => prev.map(c => c.conversation_id === conv.conversation_id ? { ...c, unread_count: 0 } : c));
                        }}
                        className={`w-full p-2.5 rounded-xl transition-all flex items-center space-x-3 group border ${
                          isActive
                            ? 'bg-gradient-to-r from-[#697C70]/15 via-[#98AA9D]/10 to-transparent border-[#697C70]/35 shadow-sm'
                            : 'border-transparent hover:bg-slate-100 dark:hover:bg-white/[0.04]'
                        }`}
                      >
                        <div className="relative flex-shrink-0">
                          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-slate-100 to-slate-200 dark:from-[#2D3536] dark:to-[#1D2324] border border-[#98AA9D]/30 flex items-center justify-center overflow-hidden p-0.5">
                            <img
                              src={avatarUrl}
                              alt="Avatar"
                              className="w-full h-full object-cover"
                              onError={(e) => { e.currentTarget.style.display = 'none'; }}
                            />
                          </div>
                          {conv.unread_count > 0 && (
                            <span className="absolute -top-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full border-2 border-slate-50 bg-gradient-to-r from-primary-500 to-primary-700 text-xs font-bold text-white shadow-sm dark:border-[#111118]">
                               {conv.unread_count > 9 ? '9+' : conv.unread_count}
                            </span>
                          )}
                        </div>
                        <div className="min-w-0 flex-1 flex flex-col justify-center text-left">
                          <div className="flex justify-between items-center mb-1">
                            <p className="text-sm font-bold text-slate-900 dark:text-white font-mono truncate pr-2 group-hover:text-primary-600 dark:group-hover:text-primary-300 transition-colors">
                               {conv.peer_anonymous_id}
                            </p>
                            <span className={`text-xs font-mono whitespace-nowrap ${conv.unread_count > 0 ? 'text-primary-700 dark:text-primary-300 font-bold' : 'text-slate-400 dark:text-surface-500'}`}>
                               {time}
                            </span>
                          </div>
                          <div className="flex justify-between items-center">
                            <p className={`text-xs truncate pr-2 ${conv.unread_count > 0 ? 'text-slate-900 dark:text-white font-medium' : 'text-slate-500 dark:text-surface-400'}`}>
                               {conv.last_message
                                  ? conv.last_message
                                  : conv.subject_context
                                    ? <span className="text-primary-700 dark:text-primary-300"><span className="text-xs font-bold uppercase tracking-wider">Topic:</span> {conv.subject_context}</span>
                                    : 'Start your conversation...'}
                            </p>
                          </div>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </>
          )}

          {/* Announcements Tab */}
          {activeTab === 'announcements' && (
            <>
              <div className="p-4 border-b border-slate-200 dark:border-white/5 flex justify-between items-center">
                <h1 className="text-lg font-bold text-slate-900 dark:text-white">Broadcasts</h1>
              </div>

              <div className="flex-1 overflow-y-auto custom-scrollbar p-2 space-y-2">
                {isFaculty && (
                   <button
                     onClick={() => {
                       setIsCreatingBroadcast(true);
                       setActiveAnnouncement(null);
                       setActivePeer(null);
                     }}
                     className={`w-full p-3 rounded-2xl transition-all flex items-center space-x-3 border ${
                       isCreatingBroadcast
                        ? 'bg-primary-500/10 border-primary-500/30'
                        : 'bg-slate-100 dark:bg-white/[0.02] hover:bg-slate-200 dark:hover:bg-white/[0.05] border-slate-200 dark:border-white/5'
                     }`}
                   >
                     <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-primary-400 to-primary-700 flex items-center justify-center text-white shadow-md shadow-primary-500/20">
                        <Plus size={22} />
                     </div>
                     <div className="text-left">
                        <p className="text-sm font-bold text-slate-900 dark:text-white">New Broadcast</p>
                        <p className="text-xs text-surface-400">Post department bulletin</p>
                     </div>
                   </button>
                )}

                {announcements.map((ann, idx) => (
                  <button
                    key={idx}
                    onClick={() => {
                      setActiveAnnouncement(ann);
                      setIsCreatingBroadcast(false);
                      setActivePeer(null);
                      if (!readAnnouncements.includes(ann.id)) {
                        const updated = [...readAnnouncements, ann.id];
                        setReadAnnouncements(updated);
                        localStorage.setItem(READ_KEY, JSON.stringify(updated));
                      }
                    }}
                    className={`w-full p-3 rounded-2xl transition-all text-left flex items-start space-x-3 relative border ${
                      activeAnnouncement === ann
                        ? 'bg-primary-500/10 border-primary-500/30 shadow-md'
                        : 'border-transparent hover:bg-slate-100 dark:hover:bg-white/[0.03]'
                    }`}
                  >
                    <div className="w-11 h-11 rounded-xl bg-primary-500/10 border border-primary-500/20 flex items-center justify-center text-primary-600 dark:text-primary-300 relative flex-shrink-0">
                      <Megaphone size={18} />
                    </div>
                    <div className="min-w-0 flex-1 relative flex flex-col justify-center">
                      <div className="flex justify-between items-start">
                        <p className="text-sm font-bold text-slate-900 dark:text-white font-mono truncate">{ann.sender_anonymous_id || 'Faculty Broadcast'}</p>
                        {!readAnnouncements.includes(ann.id) && (
                          <span className="w-2 h-2 bg-primary-500 rounded-full flex-shrink-0 mt-1 ml-2"></span>
                        )}
                      </div>
                      <div className="flex justify-between items-center mt-1">
                        <p className="text-xs text-slate-500 dark:text-surface-400 truncate">{ann.message}</p>
                        <p className="text-xs font-mono text-slate-400 dark:text-surface-500 ml-2 whitespace-nowrap">{new Date(ann.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</p>
                      </div>
                    </div>
                  </button>
                ))}

                {announcementsError ? (
                  <div className="m-3 rounded-2xl border border-soot-300/40 bg-soot-100/70 p-4 text-center dark:border-soot-700/40 dark:bg-soot-500/10">
                    <p className="text-xs font-semibold text-soot-800 dark:text-soot-200">{announcementsError}</p>
                    <button
                      type="button"
                      onClick={fetchInitialData}
                      className="btn-secondary mt-3 min-h-10 px-4 py-2 text-xs"
                    >
                      Retry
                    </button>
                  </div>
                ) : !isLoading && announcements.length === 0 && (
                   <div className="flex flex-col items-center justify-center py-16 px-4 text-center">
                    <div className="w-12 h-12 bg-slate-100 dark:bg-white/5 rounded-2xl flex items-center justify-center mb-3 border border-slate-200 dark:border-white/5">
                      <Megaphone className="w-6 h-6 text-primary-500/80 dark:text-primary-300" />
                    </div>
                    <p className="text-xs text-slate-500 dark:text-surface-400">No broadcasts yet.</p>
                  </div>
                )}
              </div>
            </>
          )}

        </div>
        )}

        {/* RIGHT PANEL: Main Content Area */}
        <div className={`${activePeer || activeAnnouncement || isCreatingBroadcast || activeTab === 'academic' ? 'flex' : 'hidden md:flex'} relative h-full min-w-0 flex-1 overflow-hidden ${activeTab === 'academic' ? 'bg-slate-50 dark:bg-[#09090e] overflow-y-auto' : 'bg-slate-50 dark:bg-[#0d0d14] transition-colors'}`}>

          {/* SCENARIO 0: Academic Board (Full Width) */}
          {activeTab === 'academic' ? (
             <div className="w-full h-full overflow-y-auto overflow-x-hidden custom-scrollbar">
                <AcademicBoard />
             </div>
          ) : isCreatingBroadcast ? (
             <div className="w-full h-full flex flex-col items-center justify-center p-8 bg-slate-50 dark:bg-[#09090e]">
                <motion.div
                  initial={shouldReduceMotion ? false : { scale: 0.98, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.18 }}
                  className="max-w-2xl w-full text-center"
                >
                   <div className="w-20 h-20 bg-gradient-to-br from-primary-500/20 to-primary-700/20 border border-primary-500/30 rounded-3xl flex items-center justify-center mx-auto mb-6 text-primary-600 dark:text-primary-300 shadow-xl shadow-primary-500/10">
                      <Megaphone size={36} />
                   </div>
                   <h2 className="mb-2 text-2xl font-bold text-slate-900 dark:text-white">Create Faculty Broadcast</h2>
                   <p className="text-surface-400 mb-8 text-sm">Send an official bulletin instantly to all students in your academic department.</p>

                   <div className="glass-card-brand p-6 rounded-3xl shadow-2xl text-left border border-white/10">
                      <textarea
                        value={broadcastMsg}
                        onChange={(e) => setBroadcastMsg(e.target.value)}
                        placeholder="Type your official broadcast message here..."
                        className="w-full h-40 bg-surface-50 dark:bg-[#09090e] border border-surface-200 dark:border-white/10 rounded-2xl p-4 text-surface-900 dark:text-white placeholder:text-surface-500 focus:ring-2 focus:ring-primary-500 outline-none resize-none text-sm leading-relaxed"
                      />
                      <div className="pt-4 flex items-center justify-between border-t border-surface-200 dark:border-white/10 mt-4">
                         <span className="text-xs text-surface-400 flex items-center gap-1.5">
                           <span className="w-2 h-2 rounded-full bg-eucalyptus-400"></span>
                           Encrypted & Verified Faculty Transmission
                         </span>
                         <button
                           onClick={handleBroadcast}
                           disabled={!broadcastMsg.trim()}
                           className="btn-primary text-xs px-6 py-2.5 rounded-xl font-bold transition-all disabled:opacity-50"
                         >
                           Broadcast Now
                         </button>
                      </div>
                   </div>
                </motion.div>
             </div>
          ) : activeAnnouncement ? (
             /* SCENARIO 2: Viewing an Announcement */
             <div className="w-full h-full flex flex-col items-center justify-center p-8 bg-slate-50 dark:bg-[#09090e]">
                <motion.div
                  initial={shouldReduceMotion ? false : { y: 8, opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.18 }}
                  className="max-w-2xl w-full"
                >
                   <div className="glass-card-brand rounded-3xl overflow-hidden border border-white/10 shadow-2xl">
                      <div className="p-8 text-center relative overflow-hidden" style={{ background: 'linear-gradient(135deg, rgba(108,122,137,0.2), rgba(89,102,116,0.15), rgba(65,76,87,0.1))' }}>
                         <div className="w-16 h-16 bg-gradient-to-tr from-primary-400 to-primary-700 rounded-2xl flex items-center justify-center text-white mx-auto mb-4 shadow-lg shadow-primary-500/20">
                            <Megaphone size={28} />
                         </div>
                         <span className="inline-block px-3 py-1 bg-primary-500/20 border border-primary-500/30 text-primary-700 dark:text-primary-300 text-xs font-bold uppercase tracking-widest rounded-full">
                           Official Department Broadcast
                         </span>
                      </div>

                      <div className="p-8">
                         <p className="text-slate-700 dark:text-surface-200 text-base leading-relaxed whitespace-pre-wrap mb-8">
                            {activeAnnouncement.message}
                         </p>

                         <div className="flex items-center justify-between border-t border-white/10 pt-6">
                            <div className="flex items-center space-x-3">
                               <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#1c1c28] to-[#12121a] border border-white/10 flex items-center justify-center overflow-hidden p-0.5">
                                 <img
                                   src={`https://api.dicebear.com/7.x/notionists/svg?seed=${encodeURIComponent(activeAnnouncement.sender_anonymous_id || 'faculty')}&backgroundColor=transparent`}
                                   alt="Avatar"
                                   className="w-full h-full object-cover"
                                 />
                               </div>
                               <div>
                                 <p className="text-sm font-bold text-slate-900 dark:text-white font-mono">{activeAnnouncement.sender_anonymous_id || 'System Admin'}</p>
                                 <p className="text-xs text-primary-700 dark:text-primary-300 capitalize">{activeAnnouncement.sender_role || 'Faculty Member'}</p>
                               </div>
                            </div>
                            <span className="text-xs text-surface-400 font-mono">
                               {new Date(activeAnnouncement.timestamp).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}
                            </span>
                         </div>
                      </div>
                   </div>
                </motion.div>
             </div>
          ) : activePeer ? (
             /* SCENARIO 3: Active Chat */
             <div className="w-full h-full flex flex-col">
               <button
                 type="button"
                 onClick={() => setActivePeer(null)}
                 className="md:hidden min-h-11 border-b border-surface-200 bg-white/90 px-4 py-2 text-left text-sm font-bold text-surface-700 dark:border-surface-700 dark:bg-surface-900 dark:text-surface-200"
               >
                 ← Back to conversations
               </button>
                <div className="flex items-center justify-between gap-2 border-b border-slate-200 dark:border-white/10 bg-white/80 dark:bg-[#111118]/90 px-4 py-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Chat Mode</span>
                  <div className="flex items-center gap-1.5">
                    {modes.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setChatMode(m.id)}
                        className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                          chatMode === m.id
                            ? 'bg-primary-600 text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-white/5 dark:text-slate-300 dark:hover:bg-white/10'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex-1 min-h-0">
                  <ChatBox
                    key={(activePeer.conversation_id || activePeer.anonymous_id) + chatMode}
                    peer={activePeer}
                    onClose={() => setActivePeer(null)}
                    initialMode={chatMode}
                    isInline={true}
                  />
                </div>
             </div>
          ) : (
              /* SCENARIO 4: Empty State (Default) */
             <div className="w-full h-full flex flex-col items-center justify-center text-center p-8 bg-slate-50 dark:bg-[#09090e]">
                <div className="w-24 h-24 mb-6 rounded-3xl bg-gradient-to-br from-primary-500/20 via-primary-400/10 to-primary-700/20 border border-primary-500/30 flex items-center justify-center shadow-xl shadow-primary-500/10">
                   <MessageSquare className="w-12 h-12 text-primary-600 dark:text-primary-300" />
                </div>
                <h2 className="text-2xl font-bold text-slate-900 dark:text-white mb-2">
                  Peer<span className="brand-text">Bridge</span> Secure Messenger
                </h2>
                <p className="text-slate-500 dark:text-surface-400 max-w-md text-sm leading-relaxed mb-8">
                  Connect anonymously with verified academic peers, share study materials, and access verified department broadcasts.
                </p>

                <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-slate-200/70 dark:bg-white/5 border border-slate-300 dark:border-white/10 text-xs text-slate-600 dark:text-surface-400 font-mono">
                   <span className="w-2 h-2 rounded-full bg-eucalyptus-400 animate-pulse"></span>
                   Zero-Knowledge Anonymous Encryption Active
                </div>
             </div>
           )}

          </div>
          </div>
        </div>
      </main>
    </>
  );
}

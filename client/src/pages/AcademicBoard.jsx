import React, { useState, useEffect } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useLocation } from 'react-router-dom';
import { Plus, Search, BookOpen, Star, GraduationCap, CheckCircle, ShieldCheck } from 'lucide-react';
import AppShell from '../components/layout/AppShell';
import PageHeader from '../components/layout/PageHeader';
import RequestCard from '../components/academic/RequestCard';
import PostRequestModal from '../components/academic/PostRequestModal';
import RequestDetailModal from '../components/academic/RequestDetailModal';
import FacultyTrends from '../components/academic/FacultyTrends';
import api from '../services/api';
import useAuth from '../hooks/useAuth';
import { toast } from 'react-hot-toast';
import { useSocket } from '../context/SocketContext';

const AcademicBoard = () => {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin' || user?.role === 'super_admin';
  const isEmbedded = useLocation().pathname === '/chat';
  const shouldReduceMotion = useReducedMotion();
  const { socket } = useSocket();
  const [requests, setRequests] = useState([]);
  const [trends, setTrends] = useState([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedRequest, setSelectedRequest] = useState(null);
  const [activeTab, setActiveTab] = useState('board');
  const [filterSubject, setFilterSubject] = useState('');
  const [searchText, setSearchText] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isHelper, setIsHelper] = useState(false);
  const [myRequests, setMyRequests] = useState([]);
  const [appealReasons, setAppealReasons] = useState({});

  const subjects = [
    'Computer Science', 'Mathematics', 'Physics', 'Biology',
    'Chemistry', 'Economics', 'Psychology', 'Literature', 'History'
  ];

  useEffect(() => {
    fetchRequests();
    if (user?.role === 'student') {
      fetchMyRequests();
    }
    if (user?.role === 'faculty') {
      fetchTrends();
    }
    if (user?.role === 'student') {
      checkHelperStatus();
    }

    if (!socket) return;

    const onNewRequest = (data) => {
      setRequests(prev => [data, ...prev]);
      toast(`New ${data.subject} help request!`, { icon: 'ℹ️' });
    };

    const onRequestUpdated = (data) => {
      setRequests(prev => prev.map(req =>
        req.id === data.request_id ? { ...req, status: data.status } : req
      ));
    };

    const onRequestsRefresh = () => fetchRequests();
    const onAcademicError = (data) => toast.error(data.message || 'Unable to send help offer');

    socket.on('academic:new_request', onNewRequest);
    socket.on('academic:request_updated', onRequestUpdated);
    socket.on('academic:requests_refresh', onRequestsRefresh);
    socket.on('academic:error', onAcademicError);

    return () => {
      socket.off('academic:new_request', onNewRequest);
      socket.off('academic:request_updated', onRequestUpdated);
      socket.off('academic:requests_refresh', onRequestsRefresh);
      socket.off('academic:error', onAcademicError);
    };
  }, [user, socket, filterSubject]);

  const fetchRequests = async () => {
    try {
      setIsLoading(true);
      const params = {};
      if (filterSubject) params.subject = filterSubject;
      if (searchText.trim()) params.search = searchText.trim();
      const res = await api.get('/academic/requests', { params });
      setRequests(res.data.data);
    } catch (err) {
      toast.error('Failed to load requests');
    } finally {
      setIsLoading(false);
    }
  };

  const fetchTrends = async () => {
    try {
      const res = await api.get('/academic/trends');
      setTrends(res.data.data);
    } catch (err) {
      console.error(err);
    }
  };

  const fetchMyRequests = async () => {
    try {
      const res = await api.get('/academic/requests/my');
      setMyRequests(res.data.data || []);
    } catch {
      // Non-fatal
    }
  };

  const handleAppeal = async (requestId) => {
    const reason = (appealReasons[requestId] || '').trim();
    if (reason.length < 5) {
      toast.error('Please enter an appeal reason (at least 5 characters).');
      return;
    }
    try {
      await api.post(`/academic/requests/${requestId}/appeal`, { reason });
      toast.success('Appeal submitted for review.');
      setAppealReasons((prev) => ({ ...prev, [requestId]: '' }));
      fetchMyRequests();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not submit appeal.');
    }
  };

  const checkHelperStatus = async () => {
    try {
      // Logic to check if user is registered as helper
      // For now we'll check if they have a listing
      const res = await api.get('/academic/helpers', { params: { my: true } });
      if (res.data.data && res.data.data.length > 0) {
        setIsHelper(true);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handlePostRequest = async (data) => {
    try {
      const res = await api.post('/academic/request', data);
      if (res.data.data.moderation.status === 'clean') {
        toast.success('Request posted successfully!');
        fetchRequests();
      } else if (res.data.data.moderation.status === 'hold') {
        toast.warning('Post held for moderation.');
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to post request');
    }
  };

  const handleOfferHelp = (requestId) => {
    if (user?.role !== 'student') {
      toast.error('Only students can offer peer help.');
      return;
    }
    if (socket) {
      socket.emit('academic:offer_help', { request_id: requestId });
      toast.success('Offer sent. Chat opens after the helper accepts.');
    }
  };

  const handleRegisterHelper = async () => {
    if (user?.role !== 'student') {
      toast.error('Only students can register as academic helpers.');
      return;
    }
    try {
      // Placeholder: default subjects
      await api.post('/academic/helper/register', { subjects: ['Computer Science', 'Mathematics'] });
      setIsHelper(true);
      toast.success('Registered as a helper!');
    } catch (err) {
      toast.error('Registration failed');
    }
  };

  return (
    <AppShell
      variant={isEmbedded ? 'embedded' : 'auto'}
      isAdmin={isAdmin}
      showFooter={!isEmbedded}
      maxWidth="max-w-5xl"
    >
        {/* PAGE HEADER (standardized) */}
        <PageHeader
          title={
            <span className="flex items-center">
              <div
                className="mr-3 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-eucalyptus-400/30 bg-eucalyptus-700 text-white shadow-md shadow-eucalyptus-700/20"
              >
                <GraduationCap className="w-6 h-6" />
              </div>
              Academic Support Board
            </span>
          }
          subtitle="Trust-Based Secure Dashboard"
          actions={
            <>
              {user?.role === 'faculty' && (
                <div className="glass-card flex w-full rounded-2xl border border-eucalyptus-400/25 p-1 shadow-sm dark:border-eucalyptus-400/15 sm:w-auto">
                  <button
                    onClick={() => setActiveTab('board')}
                    className={`min-h-10 rounded-xl px-4 py-2 text-xs font-bold transition-all ${
                      activeTab === 'board'
                        ? 'bg-eucalyptus-700 text-white shadow-sm'
                        : 'text-surface-600 hover:bg-eucalyptus-50 hover:text-surface-900 dark:text-surface-300 dark:hover:bg-surface-800 dark:hover:text-white'
                    }`}
                  >
                    Board
                  </button>
                  <button
                    onClick={() => setActiveTab('trends')}
                    className={`min-h-10 rounded-xl px-4 py-2 text-xs font-bold transition-all ${
                      activeTab === 'trends'
                        ? 'bg-eucalyptus-700 text-white shadow-sm'
                        : 'text-surface-600 hover:bg-eucalyptus-50 hover:text-surface-900 dark:text-surface-300 dark:hover:bg-surface-800 dark:hover:text-white'
                    }`}
                  >
                    Trends
                  </button>
                </div>
              )}

              {user?.role === 'student' && (
                <div className="glass-card flex rounded-2xl border border-eucalyptus-400/25 p-1 shadow-sm dark:border-eucalyptus-400/15">
                  <button
                    onClick={() => setActiveTab('board')}
                    className={`min-h-10 rounded-xl px-4 py-2 text-xs font-bold transition-all ${
                      activeTab === 'board'
                        ? 'bg-eucalyptus-700 text-white shadow-sm'
                        : 'text-surface-600 hover:bg-eucalyptus-50 hover:text-surface-900 dark:text-surface-300 dark:hover:bg-surface-800 dark:hover:text-white'
                    }`}
                  >
                    Board
                  </button>
                  <button
                    onClick={() => { setActiveTab('mine'); fetchMyRequests(); }}
                    className={`min-h-10 rounded-xl px-4 py-2 text-xs font-bold transition-all ${
                      activeTab === 'mine'
                        ? 'bg-eucalyptus-700 text-white shadow-sm'
                        : 'text-surface-600 hover:bg-eucalyptus-50 hover:text-surface-900 dark:text-surface-300 dark:hover:bg-surface-800 dark:hover:text-white'
                    }`}
                  >
                    My Requests
                  </button>
                </div>
              )}

              {user?.role !== 'faculty' && (
                <button
                  onClick={() => setIsModalOpen(true)}
                  className="btn-primary flex min-h-11 items-center rounded-xl px-5 py-2.5 text-sm font-bold"
                >
                  <Plus className="w-4 h-4 mr-1.5" />
                  Ask for Help
                </button>
              )}
            </>
          }
        />

        <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={activeTab}
          initial={shouldReduceMotion ? false : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={shouldReduceMotion ? undefined : { opacity: 0, y: -4 }}
          transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.16 }}
        >
        {activeTab === 'board' ? (
          <>
            {/* Filters & Actions */}
            <div className="glass-card mb-6 flex flex-col justify-between gap-4 rounded-2xl border border-eucalyptus-400/25 p-4 shadow-sm dark:border-eucalyptus-400/15 sm:p-5 md:flex-row md:items-center">
              <div className="flex flex-wrap items-center gap-3">
                <div className="relative">
                  <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Search by keyword..."
                    className="input-field pl-9 py-2 text-xs w-full md:w-64"
                    value={searchText}
                    onChange={(e) => setSearchText(e.target.value)}
                    onKeyPress={(e) => e.key === 'Enter' && fetchRequests()}
                  />
                </div>
                <select 
                  className="input-field py-2 text-xs"
                  value={filterSubject}
                  onChange={(e) => setFilterSubject(e.target.value)}
                >
                  <option value="">All Subjects</option>
                  {subjects.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>

              <div className="flex items-center space-x-3">
                {user?.role === 'student' && (
                  !isHelper ? (
                    <button
                      onClick={handleRegisterHelper}
                      className="flex min-h-10 items-center gap-2 rounded-xl border border-eucalyptus-400/30 bg-eucalyptus-100 px-4 py-2 text-xs font-bold text-eucalyptus-800 transition-colors hover:border-eucalyptus-500/50 hover:bg-eucalyptus-200 dark:border-eucalyptus-400/20 dark:bg-eucalyptus-500/10 dark:text-eucalyptus-200"
                    >
                      <Star className="w-4 h-4" />
                      <span>Become a Helper</span>
                    </button>
                  ) : (
                    <div className="flex min-h-10 items-center gap-2 rounded-xl border border-eucalyptus-400/30 bg-eucalyptus-100 px-3.5 py-1.5 text-eucalyptus-800 dark:border-eucalyptus-400/20 dark:bg-eucalyptus-500/10 dark:text-eucalyptus-200">
                      <CheckCircle className="w-4 h-4" />
                      <span className="text-xs font-bold uppercase tracking-wide">Active Helper</span>
                    </div>
                  )
                )}
                {user?.role === 'faculty' && (
                  <div className="flex min-h-10 items-center gap-2 rounded-xl border border-surface-200/80 bg-surface-50 px-3.5 py-1.5 text-xs font-semibold text-surface-600 dark:border-surface-700 dark:bg-surface-800 dark:text-surface-300">
                    <ShieldCheck className="h-4 w-4" />
                    <span>Faculty can review trends and academic requests</span>
                  </div>
                )}
              </div>
            </div>

            {/* Grid */}
            {isLoading ? (
              <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3" aria-label="Loading academic requests">
                {[1, 2, 3, 4, 5, 6].map(i => (
                  <div key={i} className="h-64 glass-card animate-pulse rounded-2xl" />
                ))}
              </div>
            ) : requests.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {requests.map((request) => (
                  <RequestCard 
                    key={request.id} 
                    request={request} 
                    onOfferHelp={handleOfferHelp}
                    onViewDetail={(r) => setSelectedRequest(r)}
                    isHelper={user?.role === 'student' && isHelper}
                  />
                ))}
              </div>
            ) : (
              <div className="glass-card rounded-3xl border border-eucalyptus-400/25 px-6 py-16 text-center shadow-sm dark:border-eucalyptus-400/15">
                <BookOpen className="mx-auto mb-3 h-14 w-14 text-eucalyptus-500/70 dark:text-eucalyptus-300/70" />
                <h3 className="text-base font-bold text-surface-700 dark:text-surface-200">No help requests found</h3>
                <p className="mt-1 text-xs text-surface-500 dark:text-surface-400">Be the first to ask or choose a different subject filter.</p>
              </div>
            )}
          </>
        ) : activeTab === 'mine' ? (
          <div className="space-y-4">
            {myRequests.length === 0 ? (
              <div className="glass-card rounded-3xl border border-eucalyptus-400/25 px-6 py-16 text-center shadow-sm dark:border-eucalyptus-400/15">
                <BookOpen className="mx-auto mb-3 h-12 w-12 text-eucalyptus-500/70 dark:text-eucalyptus-300/70" />
                <h3 className="text-base font-bold text-surface-700 dark:text-surface-200">No requests submitted yet</h3>
              </div>
            ) : (
              myRequests.map((req) => (
                <div key={req.id} className="glass-card space-y-3 rounded-2xl border border-eucalyptus-400/25 p-5 shadow-sm dark:border-eucalyptus-400/15">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="text-xs font-mono font-bold text-eucalyptus-700 dark:text-eucalyptus-300">{req.subject}</span>
                      <h3 className="text-base font-bold text-slate-900 dark:text-white">{req.title}</h3>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="px-2.5 py-1 rounded-full text-xs font-mono bg-slate-100 dark:bg-white/5 text-slate-700 dark:text-slate-300 capitalize">
                        {req.status}
                      </span>
                      {req.ai_moderation_status && req.ai_moderation_status !== 'clean' && (
                        <span className="px-2.5 py-1 rounded-full text-xs font-mono bg-mist-500/10 text-mist-700 dark:text-mist-300">
                          Moderation: {req.ai_moderation_status}
                        </span>
                      )}
                    </div>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300">{req.description}</p>
                  {req.ai_moderation_reason && (
                    <p className="text-xs text-mist-700 dark:text-mist-300">Reason: {req.ai_moderation_reason}</p>
                  )}
                  {(req.ai_moderation_status === 'hold' || req.ai_moderation_status === 'rejected') && req.appeal_status === 'none' && (
                    <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-slate-100 dark:border-white/5">
                      <input
                        type="text"
                        value={appealReasons[req.id] || ''}
                        onChange={(e) => setAppealReasons((prev) => ({ ...prev, [req.id]: e.target.value }))}
                        placeholder="Appeal reason (min 5 characters)..."
                        className="input-field flex-1 text-xs py-2"
                      />
                      <button
                        type="button"
                        onClick={() => handleAppeal(req.id)}
                        className="btn-primary px-4 py-2 text-xs font-bold rounded-xl"
                      >
                        Submit Appeal
                      </button>
                    </div>
                  )}
                  {req.appeal_status && req.appeal_status !== 'none' && (
                    <p className="text-xs font-mono text-slate-500">Appeal status: {req.appeal_status}</p>
                  )}
                </div>
              ))
            )}
          </div>
        ) : (
          <FacultyTrends data={trends} />
        )}
        </motion.div>
        </AnimatePresence>

        <PostRequestModal
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          onSubmit={handlePostRequest}
        />

        <RequestDetailModal
          isOpen={!!selectedRequest}
          onClose={() => setSelectedRequest(null)}
          request={selectedRequest}
          onOfferHelp={handleOfferHelp}
          isHelper={user?.role === 'student' && isHelper}
          role={user?.role}
        />
    </AppShell>
  );
};

export default AcademicBoard;

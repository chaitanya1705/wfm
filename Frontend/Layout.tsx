import React, { useState, useEffect } from 'react';
import { User, UserRole } from '../types';
import { LayoutDashboard, Network, CheckSquare, LogOut, Activity, HardDrive, UserCircle, BarChart2, Users, ChevronLeft, ChevronRight, Send, UserCog, Zap, AlertTriangle, X, CheckCircle2, Loader2 } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { getMyCredits, requestMoreCredits, CreditInfo } from './services/apiService';

interface LayoutProps {
  user: User;
  onLogout: () => void;
  activeTab: string;
  onTabChange: (tab: string) => void;
  children: React.ReactNode;
}

const Layout: React.FC<LayoutProps> = ({ user, onLogout, activeTab, onTabChange, children }) => {
  const [collapsed, setCollapsed] = useState(false);
  const [credits, setCredits] = useState<CreditInfo | null>(null);
  const [showRequestModal, setShowRequestModal] = useState(false);
  const [requestReason, setRequestReason] = useState('');
  const [requestLoading, setRequestLoading] = useState(false);
  const [requestDone, setRequestDone] = useState(false);
  const [requestError, setRequestError] = useState('');

  useEffect(() => {
    if (user.role === UserRole.ADMIN) return; // admin is exempt
    getMyCredits().then(setCredits).catch(() => {});
    const timer = setInterval(() => {
      getMyCredits().then(setCredits).catch(() => {});
    }, 60_000);
    return () => clearInterval(timer);
  }, [user.role]);

  const handleRequestSubmit = async () => {
    setRequestLoading(true);
    setRequestError('');
    try {
      await requestMoreCredits(requestReason);
      setRequestDone(true);
      setRequestReason('');
      setTimeout(() => { setShowRequestModal(false); setRequestDone(false); }, 2000);
    } catch (e: any) {
      setRequestError(e.message || 'Failed to submit request.');
    } finally {
      setRequestLoading(false);
    }
  };

  const navItems = [
    { id: 'dashboard', label: 'Command Center', icon: <LayoutDashboard size={20} />, roles: [UserRole.ADMIN, UserRole.MANAGER] },
    { id: 'signal_assignment', label: 'Signal Dispatch', icon: <Send size={20} />, roles: [UserRole.ADMIN] },
    { id: 'employee_dashboard', label: 'My Dashboard', icon: <UserCircle size={20} />, roles: [UserRole.EMPLOYEE] },
    { id: 'orchestrator', label: 'Live Operations', icon: <Network size={20} />, roles: [UserRole.ADMIN, UserRole.MANAGER] },
    { id: 'approvals', label: 'Approvals', icon: <CheckSquare size={20} />, roles: [UserRole.ADMIN, UserRole.MANAGER, UserRole.TEAM_LEAD] },
    { id: 'directory', label: 'RIS', icon: <Users size={20} />, roles: [UserRole.ADMIN, UserRole.MANAGER, UserRole.TEAM_LEAD] },
    { id: 'builder', label: 'Analytics', icon: <BarChart2 size={20} />, roles: [UserRole.ADMIN, UserRole.MANAGER] },
    { id: 'team', label: 'Team', icon: <UserCog size={20} />, roles: [UserRole.ADMIN] },
    { id: 'integrations', label: 'Data Management', icon: <HardDrive size={20} />, roles: [UserRole.ADMIN] },
  ];

  return (
    <div className="flex h-screen w-full bg-[#F5F5F7] text-[#1d1d1f] overflow-hidden">

      {/* macOS Style Sidebar */}
      <motion.aside
        initial={{ width: 256 }}
        animate={{ width: collapsed ? 80 : 256 }}
        className="bg-white/70 backdrop-blur-xl border-r border-white/40 z-20 flex flex-col justify-between relative transition-all duration-300 ease-in-out"
      >
        {/* Toggle Button */}
        <button
          onClick={() => setCollapsed(!collapsed)}
          className="absolute -right-3 top-8 bg-white border border-gray-200 rounded-full p-1 shadow-sm text-gray-400 hover:text-blue-500 z-50"
        >
          {collapsed ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
        </button>

        <div>
          <div className={`p-6 flex items-center ${collapsed ? 'justify-center pl-0 pr-0' : 'space-x-3 pl-8'}`}>
            <div className="w-8 h-8 bg-gradient-to-b from-blue-500 to-blue-600 rounded-lg flex items-center justify-center shadow-md flex-shrink-0">
              <Activity className="text-white w-5 h-5" />
            </div>
            {!collapsed && (
              <span className="font-semibold text-lg tracking-tight text-gray-900 overflow-hidden whitespace-nowrap">
                Nexus
              </span>
            )}
          </div>

          <nav className="mt-4 px-3 space-y-1">
            {navItems.map((item) => {
              if (!item.roles.includes(user.role)) return null;

              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => onTabChange(item.id)}
                  title={collapsed ? item.label : ''}
                  className={`w-full flex items-center ${collapsed ? 'justify-center px-0' : 'space-x-3 px-3'} py-3 rounded-lg transition-all duration-200 text-sm font-medium group ${isActive
                    ? 'bg-white text-blue-600 shadow-sm'
                    : 'text-gray-500 hover:bg-black/5 hover:text-gray-900'
                    }`}
                >
                  <div className={`${isActive ? 'text-blue-500' : 'text-gray-400 group-hover:text-gray-900'} transition-colors`}>
                    {item.icon}
                  </div>
                  {!collapsed && <span className="whitespace-nowrap">{item.label}</span>}
                </button>
              );
            })}
          </nav>
        </div>

        <div className={`p-4 border-t border-gray-200/50 bg-white/30 ${collapsed ? 'flex flex-col items-center' : ''}`}>
          {/* Credit widget — non-admin users only */}
          {!collapsed && credits && user.role !== UserRole.ADMIN && (
            <div className="mb-3 mx-0">
              <div className={`rounded-lg p-2.5 border ${credits.current_credits === 0 ? 'bg-red-50 border-red-200' : credits.current_credits <= 10 ? 'bg-amber-50 border-amber-200' : 'bg-slate-50 border-slate-200'}`}>
                <div className="flex items-center justify-between mb-1.5">
                  <div className="flex items-center gap-1">
                    <Zap className={`w-3 h-3 ${credits.current_credits === 0 ? 'text-red-500' : credits.current_credits <= 10 ? 'text-amber-500' : 'text-slate-400'}`} />
                    <span className="text-[9.5px] font-bold text-slate-500 uppercase tracking-wider">Credits</span>
                  </div>
                  <span className={`text-[11px] font-bold tabular-nums ${credits.current_credits === 0 ? 'text-red-600' : credits.current_credits <= 10 ? 'text-amber-600' : 'text-emerald-600'}`}>
                    {credits.current_credits}<span className="text-slate-400 font-normal">/{credits.monthly_limit}</span>
                  </span>
                </div>
                <div className="w-full h-1 bg-slate-200 rounded-full overflow-hidden mb-2">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${credits.current_credits === 0 ? 'bg-red-500' : credits.current_credits <= 10 ? 'bg-amber-500' : 'bg-emerald-500'}`}
                    style={{ width: `${Math.min(100, Math.max(0, (credits.current_credits / credits.monthly_limit) * 100))}%` }}
                  />
                </div>
                <button
                  onClick={() => { setShowRequestModal(true); setRequestDone(false); setRequestError(''); }}
                  className="w-full text-[9.5px] font-semibold text-blue-600 hover:text-blue-800 text-center transition-colors"
                >
                  {credits.current_credits === 0 ? '⚠ No credits — request more →' : 'Request more credits →'}
                </button>
              </div>
            </div>
          )}
          <div className={`flex items-center ${collapsed ? 'justify-center mb-4' : 'space-x-3 mb-3 px-2'}`}>
            <img
              src={user.avatar}
              alt="User"
              className="w-9 h-9 rounded-full border border-gray-200 shadow-sm"
            />
            {!collapsed && (
              <div className="overflow-hidden">
                <p className="text-sm font-semibold truncate text-gray-900">{user.name}</p>
                <p className="text-[11px] text-gray-500 truncate">{user.role.replace('_', ' ')}</p>
              </div>
            )}
          </div>
          <button
            onClick={onLogout}
            title="Sign Out"
            className={`flex items-center ${collapsed ? 'justify-center w-10 h-10' : 'w-full space-x-2 py-2'} rounded-lg hover:bg-red-50 text-gray-500 hover:text-red-500 transition-colors`}
          >
            <LogOut size={18} />
            {!collapsed && <span className="text-xs font-medium">Sign Out</span>}
          </button>
        </div>
      </motion.aside>

      {/* Main Content */}
      <main className="flex-1 overflow-y-auto relative z-10 p-8">
        <div className="max-w-7xl mx-auto h-full">
          {children}
        </div>
      </main>

      {/* Request More Credits Modal */}
      <AnimatePresence>
        {showRequestModal && (
          <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/30 z-50 flex items-center justify-center p-4"
            onClick={() => setShowRequestModal(false)}
          >
            <motion.div
              initial={{ scale: 0.96, y: 12 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.96, y: 12 }}
              className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-sm"
              onClick={e => e.stopPropagation()}
            >
              <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                <div className="flex items-center space-x-2.5">
                  <div className="w-8 h-8 bg-blue-600 rounded-lg flex items-center justify-center">
                    <Zap className="w-4 h-4 text-white" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-800">Request More Credits</h3>
                    <p className="text-[10px] text-slate-400">+5 credits per approved request</p>
                  </div>
                </div>
                <button onClick={() => setShowRequestModal(false)} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400">
                  <X className="w-4 h-4" />
                </button>
              </div>

              {requestDone ? (
                <div className="px-5 py-8 flex flex-col items-center text-center">
                  <CheckCircle2 className="w-10 h-10 text-emerald-500 mb-3" />
                  <p className="text-[13px] font-bold text-slate-800">Request submitted!</p>
                  <p className="text-[11px] text-slate-400 mt-1">Your admin will review it shortly.</p>
                </div>
              ) : (
                <>
                  <div className="px-5 py-4 space-y-3">
                    {credits && (
                      <div className="flex items-center justify-between bg-slate-50 rounded-lg px-3 py-2 border border-slate-200">
                        <span className="text-[11px] text-slate-500">Current balance</span>
                        <span className={`text-[12px] font-bold ${credits.current_credits === 0 ? 'text-red-600' : 'text-slate-700'}`}>
                          {credits.current_credits} / {credits.monthly_limit}
                        </span>
                      </div>
                    )}
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1 block">Reason (optional)</label>
                      <textarea
                        value={requestReason}
                        onChange={e => setRequestReason(e.target.value)}
                        rows={3}
                        placeholder="Briefly describe why you need more credits…"
                        className="w-full px-3 py-2 text-[12.5px] bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-300 resize-none"
                      />
                    </div>
                    {requestError && (
                      <div className="flex items-center gap-2 text-red-600 text-[11.5px] bg-red-50 px-3 py-2 rounded-lg border border-red-100">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        <span>{requestError}</span>
                      </div>
                    )}
                  </div>
                  <div className="px-5 py-3 border-t border-slate-100 flex justify-end space-x-2">
                    <button onClick={() => setShowRequestModal(false)} className="px-4 py-2 text-[12px] font-medium text-slate-500 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors">Cancel</button>
                    <button
                      onClick={handleRequestSubmit}
                      disabled={requestLoading}
                      className="flex items-center space-x-1.5 bg-blue-600 hover:bg-blue-700 text-white text-[12px] font-bold px-4 py-2 rounded-lg disabled:opacity-60 transition-colors"
                    >
                      {requestLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Zap className="w-3.5 h-3.5" />}
                      <span>Submit Request</span>
                    </button>
                  </div>
                </>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default Layout;
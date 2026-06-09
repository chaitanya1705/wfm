import React, { useState } from 'react';
import { User, UserRole } from '../types';
import {
  LayoutDashboard, Network, LogOut, HardDrive,
  UserCircle, BarChart2, Users, Send, UserCog, ChevronLeft, ChevronRight, Inbox,
  SearchCheck,
} from 'lucide-react';
import WorkForgeMark from './WorkForgeMark';
import UniversalSearch from './UniversalSearch';
import logoUrl from '../logo.png';
import { hasPermission } from '../services/permissions';
import { getPendingCount } from '../services/signupRequests';
import { getInboxUnreadCount } from '../services/inbox';
import Avatar from './Avatar';

interface LayoutProps {
  user: User;
  onLogout: () => void;
  activeTab: string;
  onTabChange: (tab: string) => void;
  children: React.ReactNode;
}

const navItems = [
  { id: 'dashboard',         label: 'Command Center',  Icon: LayoutDashboard, roles: [UserRole.ADMIN, UserRole.MANAGER] },
  { id: 'signal_assignment', label: 'Signal Dispatch', Icon: Send,            roles: [UserRole.ADMIN] },
  { id: 'my_signals',        label: 'My Signals',      Icon: Inbox,           roles: [UserRole.ADMIN, UserRole.MANAGER, UserRole.TEAM_LEAD, UserRole.EMPLOYEE] },
  { id: 'employee_dashboard',label: 'My Dashboard',    Icon: UserCircle,      roles: [UserRole.EMPLOYEE] },
  { id: 'orchestrator',      label: 'Live Operations', Icon: Network,         roles: [UserRole.ADMIN, UserRole.MANAGER] },
  { id: 'directory',         label: 'RIS',             Icon: Users,           roles: [UserRole.ADMIN, UserRole.MANAGER, UserRole.TEAM_LEAD] },
  { id: 'builder',           label: 'Analytics',       Icon: BarChart2,       roles: [UserRole.ADMIN, UserRole.MANAGER] },
  { id: 'talent_finder',     label: 'Workforce Search',Icon: SearchCheck,     roles: [UserRole.ADMIN, UserRole.MANAGER, UserRole.TEAM_LEAD] },
  { id: 'team',              label: 'Team',            Icon: UserCog,         roles: [UserRole.ADMIN] },
  { id: 'integrations',      label: 'Data Management', Icon: HardDrive,       roles: [UserRole.ADMIN] },
];

const Layout: React.FC<LayoutProps> = ({ user, onLogout, activeTab, onTabChange, children }) => {
  const [collapsed, setCollapsed] = useState(false);
  const pendingRequests = user.role === UserRole.ADMIN ? getPendingCount() : 0;
  const inboxUnread = getInboxUnreadCount(user.role, user.id);

  return (
    <div className="flex h-screen w-full bg-[#f1f5f9] overflow-hidden">

      {/* ── Sidebar ── */}
      <aside
        style={{ width: collapsed ? 64 : 220, minWidth: collapsed ? 64 : 220, transition: 'width 0.22s ease, min-width 0.22s ease' }}
        className="bg-[#0f1c2e] flex flex-col z-20 relative"
      >
        {/* Collapse toggle */}
        <button
          onClick={() => setCollapsed(!collapsed)}
          className="absolute -right-3 top-[22px] z-50 w-6 h-6 bg-[#1e3048] border border-[#2a4060] rounded-full flex items-center justify-center text-slate-400 hover:text-white hover:bg-[#2a4060] transition-colors shadow-md"
        >
          {collapsed ? <ChevronRight size={11} /> : <ChevronLeft size={11} />}
        </button>

        {/* Logo */}
        <div className={`flex items-center h-[60px] border-b border-white/[0.06] shrink-0 ${collapsed ? 'justify-center px-0' : 'px-3 gap-2.5'}`}>
          <img
            src={logoUrl}
            alt="ITCI"
            className={`object-contain shrink-0 ${collapsed ? 'h-9' : 'h-9'}`}
            style={{ transition: 'all 0.22s ease' }}
          />
          {!collapsed && <WorkForgeMark theme="dark" size={18} />}
        </div>

        {/* Navigation */}
        <nav className="flex-1 overflow-y-auto py-3 px-2 space-y-0.5">
          {navItems.map(({ id, label, Icon, roles }) => {
            if (!roles.includes(user.role)) return null;
            const alwaysVisible = id === 'dashboard' || id === 'employee_dashboard' || id === 'inbox';
            if (user.role !== UserRole.ADMIN && !alwaysVisible && !hasPermission(user.id, id)) return null;
            const isActive = activeTab === id;
            return (
              <button
                key={id}
                onClick={() => onTabChange(id)}
                title={collapsed ? label : undefined}
                className={`w-full flex items-center rounded-md py-2 text-[12.5px] font-medium transition-colors duration-150
                  ${collapsed ? 'justify-center px-0' : 'px-2.5'}
                  ${isActive
                    ? 'bg-blue-600 text-white'
                    : 'text-white/45 hover:bg-white/[0.06] hover:text-white/80'
                  }`}
              >
                <Icon size={15} className="shrink-0" />
                {!collapsed && <span className="truncate flex-1 ml-2.5 text-left">{label}</span>}
                {!collapsed && id === 'team' && pendingRequests > 0 && (
                  <span className="ml-auto shrink-0 min-w-[16px] h-4 px-1 bg-red-500 text-white text-[9px] font-bold rounded-full flex items-center justify-center">
                    {pendingRequests}
                  </span>
                )}
                {!collapsed && id === 'my_signals' && inboxUnread > 0 && (
                  <span className="ml-auto shrink-0 min-w-[16px] h-4 px-1 bg-blue-500 text-white text-[9px] font-bold rounded-full flex items-center justify-center">
                    {inboxUnread}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* User footer */}
        <div className="shrink-0 border-t border-white/[0.06] p-3 space-y-1.5">
          {!collapsed && (
            <div className="flex items-center space-x-2.5 px-0.5">
              <Avatar name={user.name} size={28} />
              <div className="min-w-0 flex-1 overflow-hidden">
                <p className="text-white text-[12px] font-semibold truncate">{user.name}</p>
                <p className="text-white/30 text-[10px] truncate">{user.role.replace('_', ' ')}</p>
              </div>
            </div>
          )}
          {collapsed && (
            <div className="flex justify-center">
              <Avatar name={user.name} size={28} />
            </div>
          )}
          <button
            onClick={onLogout}
            title="Sign Out"
            className={`w-full flex items-center rounded-md py-1.5 text-white/35 hover:text-red-400 hover:bg-white/[0.04] transition-colors text-[12px] font-medium
              ${collapsed ? 'justify-center px-0' : 'space-x-2 px-2'}`}
          >
            <LogOut size={13} className="shrink-0" />
            {!collapsed && <span>Sign Out</span>}
          </button>
        </div>
      </aside>

      {/* ── Main ── */}
      <div className="flex-1 flex flex-col overflow-hidden">

        {/* Top bar */}
        <div className="h-[60px] bg-white border-b border-slate-200/80 flex items-center px-5 gap-4 shrink-0">
          {/* Page label */}
          <p className="text-[12.5px] font-semibold text-slate-600 whitespace-nowrap shrink-0">
            {navItems.find(n => n.id === activeTab)?.label ?? 'WorkForge'}
          </p>

          <div className="w-px h-4 bg-slate-200 shrink-0" />

          {/* Universal search — takes remaining space */}
          <UniversalSearch
            userRole={user.role}
            userId={String(user.id)}
            userName={user.name}
            onNavigate={onTabChange}
          />

          {/* User info */}
          <div className="flex items-center space-x-2.5 shrink-0">
            <Avatar name={user.name} size={26} />
            <div className="hidden sm:block text-right">
              <p className="text-[11.5px] font-semibold text-slate-700 leading-none">{user.name}</p>
              <p className="text-[9.5px] text-slate-400 font-medium uppercase tracking-wide mt-0.5">{user.role.replace('_', ' ')}</p>
            </div>
          </div>
        </div>

        {/* Page content */}
        <main className="flex-1 overflow-y-auto p-6">
          <div className="max-w-7xl mx-auto">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
};

export default Layout;

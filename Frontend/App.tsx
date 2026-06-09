import React, { useState, useEffect } from 'react';
import Login from './components/Login';
import Layout from './components/Layout';
import Dashboard from './components/Dashboard';
import OrchestratorView from './components/OrchestratorView';
import Integrations from './components/Integrations';
import EmployeeView from './components/EmployeeView';
import DashboardBuilder from './components/DashboardBuilder';
import FilterBuilderView from './components/FilterBuilderView';
import EmployeeDirectory from './components/EmployeeDirectory';
import SignalAssignment from './components/SignalAssignment';
import TeamManagement from './components/TeamManagement';
import MySignals from './components/MySignals';
import { User, UserRole } from './types';
import { db } from './services/db';
import { getMe, getToken, apiLogout, clearToken } from './services/apiService';

function App() {
  const [viewState, setViewState] = useState<'login' | 'app' | 'loading'>('loading');
  const [user, setUser] = useState<User | null>(null);
  const [activeTab, setActiveTab] = useState('dashboard');

  // Initialize Data Persistence
  useEffect(() => {
    db.init();
  }, []);

  // Auto-login from stored token on mount
  useEffect(() => {
    const tryAutoLogin = async () => {
      const token = getToken();
      if (!token) {
        setViewState('login');
        return;
      }
      try {
        const me = await getMe();
        const appUser: User = {
          id: String(me.id),
          name: me.display_name,
          role: me.role as UserRole,
          avatar: `https://i.pravatar.cc/150?u=${me.username}`,
        };
        setUser(appUser);
        if (appUser.role === UserRole.EMPLOYEE) {
          setActiveTab('employee_dashboard');
        } else {
          setActiveTab('dashboard');
        }
        setViewState('app');
      } catch {
        clearToken();
        setViewState('login');
      }
    };
    tryAutoLogin();
  }, []);

  const handleLogin = (userData: { id: number; username: string; display_name: string; role: string; email: string; department: string }) => {
    const appUser: User = {
      id: String(userData.id),
      name: userData.display_name,
      role: userData.role as UserRole,
      avatar: `https://i.pravatar.cc/150?u=${userData.username}`,
    };
    setUser(appUser);

    // Set default tab based on role
    if (appUser.role === UserRole.EMPLOYEE) {
      setActiveTab('employee_dashboard');
    } else {
      setActiveTab('dashboard');
    }

    setViewState('app');
  };

  const handleLogout = async () => {
    await apiLogout();
    setUser(null);
    setViewState('login');
    setActiveTab('dashboard');
  };

  const renderContent = () => {
    if (!user) return null;

    switch (activeTab) {
      case 'dashboard':
        return <Dashboard user={user} onNavigate={setActiveTab} />;
      case 'employee_dashboard':
        return <EmployeeView user={user} />;
      case 'orchestrator':
        return <OrchestratorView user={user} />;
      case 'directory':
        return <EmployeeDirectory />;
      case 'builder':
        return <DashboardBuilder />;
      case 'signal_assignment':
        // Only Admin can see this
        if (user.role === UserRole.ADMIN) return <SignalAssignment />;
        return <Dashboard user={user} onNavigate={setActiveTab} />;
      case 'my_signals':
      case 'inbox':
        return <MySignals user={user} onNavigate={setActiveTab} defaultTab={activeTab === 'inbox' ? 'inbox' : 'signals'} />;
      case 'integrations':
        // Only Admin can see integrations
        if (user.role === UserRole.ADMIN) return <Integrations />;
        return <Dashboard user={user} onNavigate={setActiveTab} />;
      case 'talent_finder':
        return <FilterBuilderView />;
      case 'team':
        // Only Admin can see team management
        if (user.role === UserRole.ADMIN) return <TeamManagement />;
        return <Dashboard user={user} onNavigate={setActiveTab} />;
      default:
        return <Dashboard user={user} onNavigate={setActiveTab} />;
    }
  };

  if (viewState === 'loading') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F5F5F7]">
        <div className="w-8 h-8 border-4 border-blue-500 border-t-transparent rounded-full animate-spin"></div>
      </div>
    );
  }

  if (viewState === 'login') {
    return <Login onLogin={handleLogin} />;
  }

  return (
    <Layout
      user={user!}
      onLogout={handleLogout}
      activeTab={activeTab}
      onTabChange={setActiveTab}
    >
      {renderContent()}
    </Layout>
  );
}

export default App;
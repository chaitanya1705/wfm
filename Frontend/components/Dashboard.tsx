import React, { useState } from 'react';
import { AGENT_CONFIG } from '../constants';
import { User, AgentType } from '../types';
import { BarChart, Bar, LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend } from 'recharts';
import { Sparkles, RefreshCcw, TrendingUp, TrendingDown, Minus, ArrowUpRight } from 'lucide-react';
import { motion } from 'framer-motion';
import { getStats } from '../services/apiService';

// Skeleton shimmer for KPI cards while data loads
const KPISkeleton: React.FC = () => (
  <div className="bg-white rounded-xl border border-slate-200 p-4 animate-pulse">
    <div className="h-2.5 w-20 bg-slate-200 rounded mb-3" />
    <div className="h-7 w-16 bg-slate-200 rounded mb-2" />
    <div className="h-2 w-24 bg-slate-100 rounded mb-3" />
    <div className="h-0.5 w-full bg-slate-100 rounded-full" />
  </div>
);

const getMonthlyTrend = (): Promise<{ trend: { month: string; Demand: number; 'Bench (NE)': number }[] }> =>
  fetch('/api/stats/monthly-trend').then(r => r.json());

interface DashboardProps {
  user: User;
  onNavigate: (tab: string) => void;
}

// ── Status meta ───────────────────────────────────────────────────────────────
const STATUS: Record<string, { bar: string; text: string }> = {
  success: { bar: 'bg-emerald-400', text: 'text-emerald-600' },
  warning: { bar: 'bg-amber-400',   text: 'text-amber-600'   },
  danger:  { bar: 'bg-red-400',     text: 'text-red-600'     },
  neutral: { bar: 'bg-slate-200',   text: 'text-slate-400'   },
};

const TrendIcon: React.FC<{ dir?: string; status: string }> = ({ dir, status }) => {
  const cls = `w-3 h-3 ${STATUS[status]?.text ?? 'text-slate-400'}`;
  if (dir === 'up')   return <TrendingUp   className={cls} />;
  if (dir === 'down') return <TrendingDown className={cls} />;
  if (dir)            return <Minus        className={cls} />;
  return null;
};

// ── KPI Card ──────────────────────────────────────────────────────────────────
const KPICard: React.FC<{ kpi: { title: string; value: string; subTitle?: string; status: string; trend?: string; trendDir?: string } }> = ({ kpi }) => {
  const meta = STATUS[kpi.status] ?? STATUS.neutral;
  return (
    <div className="bg-white rounded-xl border border-slate-200 p-4">
      <div className="flex items-start justify-between">
        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1 leading-tight">{kpi.title}</p>
        {kpi.trend && (
          <span className={`flex items-center space-x-0.5 text-[10px] font-bold ${meta.text}`}>
            <span>{kpi.trend}</span>
            <TrendIcon dir={kpi.trendDir} status={kpi.status} />
          </span>
        )}
      </div>
      <p className="text-2xl font-bold text-slate-900 leading-none">{kpi.value}</p>
      {kpi.subTitle && <p className="text-[10.5px] text-slate-400 mt-1">{kpi.subTitle}</p>}
      <div className={`h-0.5 rounded-full mt-3 ${meta.bar}`} />
    </div>
  );
};

// ── Main Dashboard ────────────────────────────────────────────────────────────
const Dashboard: React.FC<DashboardProps> = ({ user, onNavigate }) => {
  const [insight, setInsight] = useState<string | null>(null);
  const [loadingInsight, setLoadingInsight] = useState(false);
  const [dbStats, setDbStats] = useState<any>(null);
  const [trendData, setTrendData] = useState<any[]>([]);

  React.useEffect(() => {
    getStats().then(setDbStats).catch(console.error);
    getMonthlyTrend().then(r => setTrendData(r.trend ?? [])).catch(console.error);
  }, []);

  const workforceKPIs = dbStats ? [
    { title: 'Total Employees',    value: dbStats.total_employees.toLocaleString(),                                      status: 'neutral' },
    { title: 'Bench (NE)',         value: dbStats.bench_employees.toLocaleString(),                                      status: dbStats.bench_employees > 500 ? 'danger' : 'success',  subTitle: 'Available now' },
    { title: 'Future Bench (BE)',  value: dbStats.future_bench_employees.toLocaleString(),                               status: 'warning',  subTitle: 'Freeing ≤30 days' },
    { title: 'NI Internal',        value: dbStats.ni_employees.toLocaleString(),                                         status: 'neutral',  subTitle: 'Non-billable' },
    { title: 'Avg Allocation',     value: `${dbStats.avg_allocation_pct}%`,                                              status: dbStats.avg_allocation_pct < 70 ? 'warning' : 'success' },
    { title: 'Departments',        value: dbStats.departments.toLocaleString(),                                          status: 'neutral' },
  ] : [];

  const demandKPIs = dbStats ? [
    { title: 'Active Demands',     value: dbStats.active_demands.toLocaleString(),                                       status: 'neutral' },
    { title: 'Total Demands',      value: dbStats.total_demands.toLocaleString(),                                        status: 'neutral' },
    { title: 'High Priority',      value: dbStats.high_priority_demands.toLocaleString(),                                status: 'warning',  trend: `${Math.round((dbStats.high_priority_demands / Math.max(dbStats.total_demands, 1)) * 100)}%`, trendDir: 'up' },
    { title: 'Demand-Bench Gap',   value: Math.max(0, dbStats.active_demands - dbStats.bench_employees).toLocaleString(), status: dbStats.active_demands > dbStats.bench_employees ? 'danger' : 'success', subTitle: 'Open vs available' },
    { title: 'Unique Skills',      value: dbStats.unique_skills.toLocaleString(),                                        status: 'success' },
    { title: 'Recent Matches',     value: (dbStats.recent_matches?.length || 0).toLocaleString(),                        status: 'success' },
  ] : [];


  const handleGenerateInsight = async () => {
    setLoadingInsight(true);
    try {
      const res = await fetch('/api/insights', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stats: dbStats ?? {} }),
      });
      const data = await res.json();
      setInsight(data.insight || 'No insight returned.');
    } catch {
      setInsight('AI Insight temporarily unavailable.');
    }
    setLoadingInsight(false);
  };

  const activeAgents = Object.entries(AGENT_CONFIG).filter(([key]) => key !== AgentType.ORCHESTRATOR);

  return (
    <div className="space-y-5 pb-8">

      {/* Page header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-bold text-slate-800">Command Center</h2>
          <p className="text-[11px] text-slate-400 mt-0.5">Workforce intelligence dashboard · Q3 FY26</p>
        </div>
        <button
          onClick={handleGenerateInsight}
          disabled={loadingInsight}
          className="flex items-center space-x-1.5 bg-blue-600 hover:bg-blue-700 text-white text-[12px] font-bold px-4 py-2 rounded-lg transition-colors disabled:opacity-60"
        >
          {loadingInsight ? <RefreshCcw className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
          <span>{loadingInsight ? 'Analyzing…' : 'AI Insight'}</span>
        </button>
      </div>

      {/* AI Insight banner */}
      {insight && (
        <motion.div
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-gradient-to-r from-blue-50 to-violet-50 border border-blue-100 rounded-xl p-4 flex items-start space-x-3"
        >
          <div className="w-7 h-7 rounded-lg bg-violet-100 flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4 text-violet-600" />
          </div>
          <div>
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">Strategic Analysis</p>
            <p className="text-[12.5px] text-slate-600 leading-relaxed">{insight}</p>
          </div>
        </motion.div>
      )}

      {/* Workforce KPIs */}
      <div>
        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2 flex items-center space-x-2">
          <span className="w-0.5 h-3 bg-emerald-400 rounded-full inline-block" />
          <span>Workforce Overview</span>
        </p>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {dbStats
            ? workforceKPIs.map((kpi, i) => <KPICard key={i} kpi={kpi} />)
            : Array.from({ length: 6 }).map((_, i) => <KPISkeleton key={i} />)
          }
        </div>
      </div>

      {/* Demand KPIs */}
      <div>
        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2 flex items-center space-x-2">
          <span className="w-0.5 h-3 bg-blue-400 rounded-full inline-block" />
          <span>Demand & Pipeline</span>
        </p>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {dbStats
            ? demandKPIs.map((kpi, i) => <KPICard key={i} kpi={kpi} />)
            : Array.from({ length: 6 }).map((_, i) => <KPISkeleton key={i} />)
          }
        </div>
      </div>

      {/* Charts + Agents + Actions */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">

        {/* Demand vs Bench monthly trend — 5 cols */}
        <div className="lg:col-span-5 bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
            <div>
              <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wide">Demand vs Bench (NE)</span>
              <p className="text-[9.5px] text-slate-400 mt-0.5">Monthly trend — active SOs opened vs bench headcount added</p>
            </div>
            <span className="text-[9.5px] font-bold px-2 py-0.5 rounded border bg-emerald-50 text-emerald-600 border-emerald-200">6M</span>
          </div>
          <div className="px-4 pt-3 pb-4">
            {trendData.length === 0 ? (
              <div className="h-[220px] flex items-center justify-center text-[11px] text-slate-400">Loading trend data…</div>
            ) : (
              <>
                <div className="flex items-center space-x-4 mb-3">
                  <span className="flex items-center text-[10.5px] font-medium text-slate-500">
                    <span className="w-2 h-2 rounded-full bg-blue-500 mr-1.5 inline-block" />Active Demands
                  </span>
                  <span className="flex items-center text-[10.5px] font-medium text-slate-500">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 mr-1.5 inline-block" />Bench (NE)
                  </span>
                </div>
                <div className="h-[210px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={trendData} barSize={16} barGap={3}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                      <XAxis dataKey="month" stroke="#cbd5e1" fontSize={10} tickLine={false} axisLine={false} dy={5} />
                      <YAxis stroke="#cbd5e1" fontSize={10} tickLine={false} axisLine={false} dx={-4} />
                      <Tooltip
                        cursor={{ fill: '#f8fafc' }}
                        contentStyle={{ backgroundColor: '#fff', borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 11, boxShadow: '0 4px 12px rgba(0,0,0,0.06)' }}
                        formatter={(val: number, name: string) => [val.toLocaleString(), name]}
                      />
                      <Bar dataKey="Demand"    fill="#3b82f6" radius={[3, 3, 0, 0]} name="Active Demands" />
                      <Bar dataKey="Bench (NE)" fill="#10b981" radius={[3, 3, 0, 0]} name="Bench (NE)" />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Active Agents — 4 cols */}
        <div className="lg:col-span-4 bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wide">Active Agents</span>
            <span className="text-[9.5px] font-bold px-2 py-0.5 rounded border bg-emerald-50 text-emerald-600 border-emerald-200 flex items-center space-x-1">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse inline-block" />
              <span>{activeAgents.filter(([, a]) => a.active).length} LIVE</span>
            </span>
          </div>
          <div className="p-2 space-y-0.5 overflow-y-auto max-h-[280px]">
            {[...activeAgents]
              .sort(([, a], [, b]) => (b.active ? 1 : 0) - (a.active ? 1 : 0))
              .map(([key, agent]) => (
                <button
                  key={key}
                  onClick={() => onNavigate('orchestrator')}
                  className="w-full flex items-center space-x-2.5 px-3 py-2.5 rounded-lg hover:bg-slate-50 transition-colors text-left group"
                >
                  <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${agent.color.replace('text-', 'bg-').replace('400', '100')} ${agent.color.replace('400', '600')}`}>
                    {React.cloneElement(agent.icon as React.ReactElement<any>, { size: 13 })}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-[12.5px] font-semibold text-slate-800 truncate">{agent.name}</p>
                    <p className="text-[10px] text-slate-400 truncate">{agent.desc}</p>
                  </div>
                  {agent.active ? (
                    <span className="text-[9.5px] font-bold px-2 py-0.5 rounded border bg-emerald-50 text-emerald-600 border-emerald-200 shrink-0 flex items-center space-x-0.5">
                      <span className="w-1 h-1 rounded-full bg-emerald-500 animate-pulse inline-block" />
                      <span>LIVE</span>
                    </span>
                  ) : (
                    <span className="text-[9.5px] font-bold px-2 py-0.5 rounded border bg-slate-50 text-slate-500 border-slate-200 shrink-0">SOON</span>
                  )}
                </button>
              ))}
          </div>
        </div>

        {/* Quick Actions — 3 cols */}
        <div className="lg:col-span-3 bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100">
            <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wide">Quick Actions</span>
          </div>
          <div className="p-2 space-y-0.5">
            {[
              { label: 'Run Talent Match', desc: 'Match demand to talent',  tab: 'orchestrator' },
              { label: 'Browse RIS',       desc: 'All employee records',    tab: 'directory'    },
              { label: 'Data Management',  desc: 'Upload or refresh data',  tab: 'integrations' },
            ].map(a => (
              <button
                key={a.tab}
                onClick={() => onNavigate(a.tab)}
                className="w-full flex items-center justify-between px-3 py-2.5 rounded-lg hover:bg-slate-50 transition-colors text-left group"
              >
                <div>
                  <p className="text-[12.5px] font-semibold text-slate-800">{a.label}</p>
                  <p className="text-[10px] text-slate-400">{a.desc}</p>
                </div>
                <ArrowUpRight size={13} className="text-slate-400 group-hover:text-slate-600 transition-colors shrink-0 ml-2" />
              </button>
            ))}
          </div>
        </div>

      </div>
    </div>
  );
};

export default Dashboard;

import React, { useState, useEffect } from 'react';
import { db } from '../services/db';
import { getInboxForUser, markInboxRead, closeInboxItem } from '../services/inbox';
import { Signal, User, AnalysisInboxItem } from '../types';
import {
  Zap, AlertCircle, CheckCircle2, AlertTriangle, ArrowUpRight, RefreshCw,
  Inbox, Mail, X, ShieldCheck, Activity, Download, Archive, CircleOff, Database,
} from 'lucide-react';

interface MySignalsProps {
  user: User;
  onNavigate: (tab: string) => void;
  defaultTab?: 'signals' | 'inbox' | 'closed';
}

type TabId = 'signals' | 'inbox' | 'closed';

const MySignals: React.FC<MySignalsProps> = ({ user, onNavigate, defaultTab = 'signals' }) => {
  const [tab, setTab] = useState<TabId>(defaultTab);
  const [signals, setSignals] = useState<Signal[]>([]);
  const [loading, setLoading] = useState(true);
  const [inboxItems, setInboxItems] = useState<AnalysisInboxItem[]>([]);
  const [expandedInboxId, setExpandedInboxId] = useState<string | null>(null);
  const [emailToast, setEmailToast] = useState<string | null>(null);
  const [closingId, setClosingId] = useState<string | null>(null);

  const loadAll = async () => {
    setLoading(true);
    const all = await db.signals.getAll();
    setSignals(all.filter(s => s.assignedTo === user.name || user.role === 'ADMIN'));
    setInboxItems(getInboxForUser(user.role, user.id));
    setLoading(false);
  };

  useEffect(() => { loadAll(); }, [user.name, user.role]);

  const mySignals = signals.filter(s => s.status !== 'CLOSED' && s.assignedTo === user.name);
  const closedSignals = signals.filter(s => s.status === 'CLOSED');
  const unreadCount = inboxItems.filter(i => i.status === 'UNREAD').length;

  const statusMeta: Record<string, { bg: string; text: string; border: string; label: string }> = {
    OPEN:        { bg: 'bg-blue-50',    text: 'text-blue-700',   border: 'border-blue-200',   label: 'Open'        },
    ASSIGNED:    { bg: 'bg-amber-50',   text: 'text-amber-700',  border: 'border-amber-200',  label: 'Assigned'    },
    IN_PROGRESS: { bg: 'bg-violet-50',  text: 'text-violet-700', border: 'border-violet-200', label: 'In Progress' },
    RESOLVED:    { bg: 'bg-emerald-50', text: 'text-emerald-700',border: 'border-emerald-200',label: 'Resolved'    },
    CLOSED:      { bg: 'bg-slate-50',   text: 'text-slate-500',  border: 'border-slate-200',  label: 'Closed'      },
  };

  const handleCloseFromInbox = async (item: AnalysisInboxItem) => {
    setClosingId(item.id);
    closeInboxItem(item.id);
    await db.signals.close(item.so_id);
    setInboxItems(prev => prev.map(i => i.id === item.id ? { ...i, status: 'CLOSED' } : i));
    setClosingId(null);
  };

  const handleEmailFromInbox = (item: AnalysisInboxItem) => {
    setEmailToast(item.id);
    setTimeout(() => setEmailToast(null), 3000);
  };

  const handleExpandInbox = (id: string) => {
    setExpandedInboxId(prev => prev === id ? null : id);
    // mark as read
    setInboxItems(prev => prev.map(i => i.id === id ? { ...i, status: i.status === 'UNREAD' ? 'READ' : i.status } : i));
    markInboxRead(id);
  };

  /** Normalise snapshot: supports both old (array) and new (object with candidates+data_sources) formats */
  const parseSnapshot = (snap: any) => {
    if (!snap) return { candidates: [], dataSources: {} as Record<string, any>, runAt: '' };
    if (Array.isArray(snap)) return { candidates: snap, dataSources: {}, runAt: '' };
    return {
      candidates: snap.candidates || [],
      dataSources: snap.data_sources || {},
      runAt: snap.run_at || '',
    };
  };

  const downloadInboxCSV = (item: AnalysisInboxItem) => {
    const rows: string[][] = [];
    rows.push(['WorkForge Inbox Analysis Export']);
    rows.push(['SO ID', item.so_id]);
    rows.push(['Role', item.so_title]);
    rows.push(['Agent', item.agent_name]);
    rows.push(['From', item.from_user]);
    rows.push(['RIS Verified', item.ris_verified ? 'Yes' : 'No']);
    rows.push(['Received', new Date(item.created_at).toLocaleString()]);
    rows.push(['Analysis Summary', item.analysis_summary]);
    rows.push([]);

    const { candidates, dataSources, runAt } = parseSnapshot(item.data_snapshot);

    // Data sources section
    if (Object.keys(dataSources).length > 0) {
      rows.push(['DATA SOURCES']);
      const dsLabels: Record<string, string> = { ris_employees: 'RIS Employees', so_demands: 'SO Ageing', employee_skills: 'Skills' };
      rows.push(['Source', 'File', 'Rows', 'Uploaded By', 'Uploaded At']);
      Object.entries(dataSources).forEach(([key, ds]: [string, any]) => {
        rows.push([dsLabels[key] || key, ds.file_name || '', String(ds.row_count || ''), ds.uploaded_by || '', ds.uploaded_at ? new Date(ds.uploaded_at).toLocaleString() : 'N/A']);
      });
      if (runAt) rows.push(['Run At', new Date(runAt).toLocaleString()]);
      rows.push([]);
    }

    // Candidates section
    if (candidates.length > 0) {
      rows.push(['MATCHED CANDIDATES']);
      rows.push(['#', 'Employee', 'ID', 'IS Grade', 'City', 'Location Cat', 'Tier', 'Match Score', 'Alloc %', 'Exact Skills', 'Close Skills', 'Missing Skills']);
      candidates.forEach((r: any, i: number) => rows.push([
        String(i + 1),
        r.employee_name || '',
        r.employee_id || '',
        r.normalized_grade || r.grade || '',
        r.city || '',
        r.location_category || '',
        r.task_type || '',
        String(r.match_score ?? r.score ?? 0),
        String(r.total_allocation_pct ?? r.allocation_percent ?? 0) + '%',
        (r.matched_skills || []).join('; '),
        (r.close_matched_skills || []).join('; '),
        (r.missing_skills || []).join('; '),
      ]));
    } else if (Array.isArray(item.data_snapshot) && item.data_snapshot.length > 0) {
      const snap = item.data_snapshot;
      if ('label' in snap[0]) {
        rows.push(['Metric', 'Value', 'Status']);
        snap.forEach((r: any) => rows.push([r.label || '', String(r.value || ''), r.status || '']));
      }
    }

    const csv = rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `WorkForge_Inbox_${item.so_id}_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const tabs: { id: TabId; label: string; count?: number }[] = [
    { id: 'signals', label: 'My Signals', count: mySignals.length },
    { id: 'inbox',   label: 'Inbox',      count: unreadCount > 0 ? unreadCount : undefined },
    { id: 'closed',  label: 'Closed SOs', count: closedSignals.length > 0 ? closedSignals.length : undefined },
  ];

  return (
    <div className="space-y-5 pb-8">

      {/* Page Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-bold text-slate-800">My Signals</h2>
          <p className="text-[11px] text-slate-400 mt-0.5">Service Orders assigned to you · {user.name}</p>
        </div>
        <button
          onClick={loadAll}
          disabled={loading}
          className="flex items-center space-x-1.5 bg-blue-600 hover:bg-blue-700 text-white text-[12px] font-bold px-4 py-2 rounded-lg transition-colors disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-4 gap-4">
        {[
          { label: 'Assigned',  value: loading ? '—' : mySignals.length,                                            sub: 'active signals' },
          { label: 'Inbox',     value: loading ? '—' : inboxItems.filter(i => i.status !== 'CLOSED').length,        sub: `${unreadCount} unread` },
          { label: 'Closed',    value: loading ? '—' : closedSignals.length,                                         sub: 'resolved SOs' },
          { label: 'Total',     value: loading ? '—' : signals.length,                                               sub: 'all time' },
        ].map((kpi, i) => (
          <div key={i} className="bg-white rounded-xl border border-slate-200 p-4">
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wide">{kpi.label}</p>
            <p className="text-2xl font-bold text-slate-900 mt-1">{kpi.value}</p>
            <p className="text-[10px] text-slate-400 mt-0.5">{kpi.sub}</p>
          </div>
        ))}
      </div>

      {/* Tab Bar */}
      <div className="flex border-b border-slate-200 gap-0">
        {tabs.map(t => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`flex items-center gap-2 px-4 py-2.5 text-[12px] font-semibold border-b-2 transition-colors ${
              tab === t.id
                ? 'border-blue-600 text-blue-600'
                : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            {t.label}
            {t.count !== undefined && (
              <span className={`text-[9px] font-bold min-w-[16px] h-4 px-1 rounded-full flex items-center justify-center ${
                t.id === 'inbox' && unreadCount > 0
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-200 text-slate-600'
              }`}>
                {t.count}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* ── MY SIGNALS TAB ── */}
      {tab === 'signals' && (
        loading ? (
          <div className="bg-white rounded-xl border border-slate-200 p-10 flex flex-col items-center justify-center text-slate-400">
            <RefreshCw className="w-6 h-6 animate-spin mb-3" />
            <p className="text-[12px] font-medium">Loading your signals...</p>
          </div>
        ) : mySignals.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200 py-16 flex flex-col items-center justify-center text-center">
            <Inbox className="w-10 h-10 text-slate-200 mb-3" />
            <p className="text-[13px] font-semibold text-slate-500">No active signals assigned to you</p>
            <p className="text-[11px] text-slate-400 mt-1">Signals will appear here once the Admin dispatches them to your queue.</p>
          </div>
        ) : (
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <Zap className="w-3.5 h-3.5 text-amber-500" />
                <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wide">Assigned Service Orders</span>
              </div>
              <span className="text-[10px] text-slate-400 font-medium">{mySignals.length} record{mySignals.length !== 1 ? 's' : ''}</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left min-w-[860px]">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>
                    {['SO ID', 'Role', 'Department', 'Primary Skill', 'Qty', 'Experience', 'Status', 'Created', 'Action'].map(h => (
                      <th key={h} className="px-4 py-2.5 text-[10px] font-bold text-slate-400 uppercase tracking-wider text-left">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {mySignals.map((sig) => {
                    const d = sig.demandData || {};
                    const meta = statusMeta[sig.status] ?? statusMeta.OPEN;
                    const soId = sig.id.replace('SIG-', '');
                    return (
                      <tr key={sig.id} className="border-b border-slate-100 hover:bg-slate-50/60 transition-colors">
                        <td className="px-4 py-2.5">
                          <span className="text-[11.5px] text-slate-700 font-mono font-bold">{soId}</span>
                          <p className="text-[9px] text-slate-400 mt-0.5">{sig.id}</p>
                        </td>
                        <td className="px-4 py-2.5"><p className="text-[11.5px] font-bold text-slate-800">{d.role || '—'}</p></td>
                        <td className="px-4 py-2.5 text-[11.5px] text-slate-700">{d.department || '—'}</td>
                        <td className="px-4 py-2.5">
                          {d.primary_skill ? (
                            <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded border bg-blue-50 text-blue-700 border-blue-200">{d.primary_skill}</span>
                          ) : <span className="text-[11.5px] text-slate-700">—</span>}
                        </td>
                        <td className="px-4 py-2.5 text-[11.5px] font-bold text-slate-700">{d.quantity ?? '—'}</td>
                        <td className="px-4 py-2.5 text-[11.5px] text-slate-700">{d.experience || '—'}</td>
                        <td className="px-4 py-2.5">
                          <span className={`text-[9.5px] font-bold px-2 py-0.5 rounded border inline-flex items-center ${meta.bg} ${meta.text} ${meta.border}`}>
                            {sig.status === 'RESOLVED' ? <CheckCircle2 size={10} className="mr-1" /> :
                             sig.status === 'IN_PROGRESS' ? <AlertTriangle size={10} className="mr-1" /> :
                             <AlertCircle size={10} className="mr-1" />}
                            {meta.label}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-[10px] text-slate-400">
                          {sig.createdAt ? new Date(sig.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'}
                        </td>
                        <td className="px-4 py-2.5">
                          <button
                            onClick={() => onNavigate('orchestrator')}
                            className="bg-blue-600 hover:bg-blue-700 text-white text-[10.5px] font-bold px-3 py-1 rounded-lg transition-colors inline-flex items-center space-x-1"
                          >
                            <span>Analyse</span>
                            <ArrowUpRight size={11} />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )
      )}

      {/* ── INBOX TAB ── */}
      {tab === 'inbox' && (
        inboxItems.filter(i => i.status !== 'CLOSED').length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200 py-16 flex flex-col items-center justify-center text-center">
            <Inbox className="w-10 h-10 text-slate-200 mb-3" />
            <p className="text-[13px] font-semibold text-slate-500">Inbox is empty</p>
            <p className="text-[11px] text-slate-400 mt-1">Shared analysis from your team will appear here.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {inboxItems.filter(i => i.status !== 'CLOSED').map(item => {
              const isUnread = item.status === 'UNREAD';
              const isExpanded = expandedInboxId === item.id;
              return (
                <div
                  key={item.id}
                  className={`bg-white rounded-xl border transition-all ${
                    isUnread ? 'border-blue-200 ring-1 ring-blue-50' : 'border-slate-200'
                  }`}
                >
                  {/* Header row */}
                  <button
                    className="w-full text-left px-4 py-3 flex items-center gap-3"
                    onClick={() => handleExpandInbox(item.id)}
                  >
                    <Activity size={14} className="text-violet-500 shrink-0" />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-0.5">
                        <span className="text-[12px] font-bold text-slate-800 truncate">{item.agent_name} — {item.so_title}</span>
                        {isUnread && (
                          <span className="text-[8.5px] font-bold bg-blue-600 text-white px-1.5 py-0.5 rounded shrink-0">NEW</span>
                        )}
                        {item.ris_verified && (
                          <span className="text-[8.5px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 px-1.5 py-0.5 rounded inline-flex items-center gap-0.5 shrink-0">
                            <ShieldCheck size={8} /> RIS Verified
                          </span>
                        )}
                      </div>
                      <p className="text-[10px] text-slate-400">
                        From <span className="font-semibold text-slate-600">{item.from_user}</span>
                        {' · '}{item.so_id}
                        {item.match_count !== undefined && ` · ${item.match_count} matches`}
                        {item.has_gap && <span className="text-amber-600 font-semibold"> · ⚠ Gap detected</span>}
                        {' · '}{new Date(item.created_at).toLocaleString()}
                      </p>
                    </div>
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className={`text-slate-400 shrink-0 transition-transform ${isExpanded ? 'rotate-180' : ''}`}><path d="m6 9 6 6 6-6"/></svg>
                  </button>

                  {/* Expanded body */}
                  {isExpanded && (() => {
                    const { candidates, dataSources, runAt } = parseSnapshot(item.data_snapshot);
                    const dsLabels: Record<string, string> = { ris_employees: 'RIS Employees', so_demands: 'SO Ageing', employee_skills: 'Skills' };
                    const dsIcons: Record<string, string> = { ris_employees: '👥', so_demands: '📋', employee_skills: '🎯' };
                    return (
                    <div className="px-4 pb-4 space-y-3 border-t border-slate-100">
                      {/* Summary */}
                      <div className="bg-slate-50 rounded-lg p-3 mt-3">
                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">Analysis Summary</p>
                        <p className="text-[11.5px] text-slate-700 leading-relaxed">{item.analysis_summary}</p>
                      </div>

                      {/* Data Sources */}
                      {Object.keys(dataSources).length > 0 && (
                        <div className="bg-blue-50/50 border border-blue-100 rounded-lg p-3">
                          <div className="flex items-center gap-1.5 mb-2">
                            <Database size={11} className="text-blue-500" />
                            <p className="text-[10px] font-bold text-blue-700 uppercase tracking-wider">Data Sources</p>
                            {runAt && <span className="text-[9px] text-blue-400 ml-auto">Run {new Date(runAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</span>}
                          </div>
                          <div className="space-y-1.5">
                            {Object.entries(dataSources).map(([key, ds]: [string, any]) => (
                              <div key={key} className="flex items-center justify-between text-[10.5px]">
                                <span className="font-semibold text-slate-700">{dsIcons[key] || '📁'} {dsLabels[key] || key}</span>
                                <div className="text-right">
                                  <span className="text-slate-500">{ds.file_name || '—'}</span>
                                  {ds.row_count != null && <span className="text-slate-400 ml-1.5">({ds.row_count.toLocaleString()} rows)</span>}
                                  <span className="text-slate-400 ml-2">
                                    {ds.uploaded_at ? new Date(ds.uploaded_at).toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' }) : 'N/A'}
                                  </span>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Candidates table */}
                      {candidates.length > 0 && (
                        <div>
                          <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">
                            Matched Candidates <span className="text-slate-300 font-normal">({candidates.length})</span>
                          </p>
                          <div className="overflow-x-auto rounded-lg border border-slate-200">
                            <table className="w-full text-left">
                              <thead className="bg-slate-50 border-b border-slate-200">
                                <tr>
                                  {['#', 'Employee', 'IS Grade', 'Location', 'Tier', 'Score', 'Skills'].map(h => (
                                    <th key={h} className="px-2 py-1.5 text-[9px] font-bold text-slate-400 uppercase tracking-wide whitespace-nowrap">{h}</th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody>
                                {candidates.map((c: any, idx: number) => (
                                  <tr key={idx} className="border-b border-slate-100 last:border-0 hover:bg-slate-50/60 transition-colors">
                                    <td className="px-2 py-1.5 text-[10px] text-slate-400 font-mono">{idx + 1}</td>
                                    <td className="px-2 py-1.5">
                                      <p className="text-[11px] font-semibold text-slate-800 whitespace-nowrap">{c.employee_name || '—'}</p>
                                      <p className="text-[9px] text-slate-400 font-mono">{c.employee_id}</p>
                                    </td>
                                    <td className="px-2 py-1.5 text-[11px] text-slate-700 font-mono whitespace-nowrap">{c.normalized_grade || c.grade || '—'}</td>
                                    <td className="px-2 py-1.5 text-[10.5px] text-slate-600 whitespace-nowrap">{c.city || c.location_category || '—'}</td>
                                    <td className="px-2 py-1.5">
                                      <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded uppercase ${
                                        c.task_type === 'NE' ? 'bg-emerald-50 text-emerald-700' :
                                        c.task_type === 'BE' ? 'bg-blue-50 text-blue-700' :
                                        'bg-slate-100 text-slate-600'
                                      }`}>{c.task_type || '—'}</span>
                                    </td>
                                    <td className="px-2 py-1.5 text-[11px] font-bold text-slate-800 whitespace-nowrap">
                                      {((c.match_score ?? c.score) || 0).toFixed(1)}
                                    </td>
                                    <td className="px-2 py-1.5">
                                      <div className="flex flex-wrap gap-0.5 max-w-[200px]">
                                        {(c.matched_skills || []).map((s: string) => (
                                          <span key={s} className="text-[9px] bg-emerald-50 text-emerald-700 border border-emerald-200 px-1 py-0.5 rounded">✓ {s}</span>
                                        ))}
                                        {(c.close_matched_skills || []).map((item: any, si: number) =>
                                          typeof item === 'string' ? (
                                            <span key={si} className="text-[9px] bg-amber-50 text-amber-700 border border-amber-200 px-1 py-0.5 rounded">≈ {item}</span>
                                          ) : (
                                            <React.Fragment key={si}>
                                              <span className="text-[9px] bg-rose-50 text-rose-700 border border-rose-200 px-1 py-0.5 rounded">✗ {item.required}</span>
                                              <span className="text-[9px] bg-amber-50 text-amber-700 border border-amber-200 px-1 py-0.5 rounded">≈ {item.actual}</span>
                                            </React.Fragment>
                                          )
                                        )}
                                        {(c.missing_skills || []).map((s: string) => (
                                          <span key={s} className="text-[9px] bg-rose-50 text-rose-700 border border-rose-200 px-1 py-0.5 rounded">✗ {s}</span>
                                        ))}
                                      </div>
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )}

                      {/* Actions */}
                      <div className="flex items-center gap-2 flex-wrap">
                        <button
                          onClick={() => downloadInboxCSV(item)}
                          className="flex items-center gap-1.5 text-[11px] font-bold px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 transition-colors"
                        >
                          <Download size={12} /> Download Excel
                        </button>
                        <button
                          onClick={() => handleEmailFromInbox(item)}
                          className="flex items-center gap-1.5 text-[11px] font-bold px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 transition-colors"
                        >
                          <Mail size={12} />
                          {emailToast === item.id ? 'Email Queued ✓' : 'Send Email'}
                        </button>
                        <button
                          onClick={() => handleCloseFromInbox(item)}
                          disabled={closingId === item.id}
                          className="flex items-center gap-1.5 text-[11px] font-bold px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white transition-colors disabled:opacity-50 ml-auto"
                        >
                          <Archive size={12} />
                          {closingId === item.id ? 'Closing…' : 'Close SO'}
                        </button>
                      </div>
                    </div>
                    );
                  })()}
                </div>
              );
            })}
          </div>
        )
      )}

      {/* ── CLOSED SOs TAB ── */}
      {tab === 'closed' && (
        closedSignals.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200 py-16 flex flex-col items-center justify-center text-center">
            <CircleOff className="w-10 h-10 text-slate-200 mb-3" />
            <p className="text-[13px] font-semibold text-slate-500">No closed SOs</p>
            <p className="text-[11px] text-slate-400 mt-1">SOs closed from the Inbox will appear here.</p>
          </div>
        ) : (
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <Archive className="w-3.5 h-3.5 text-slate-400" />
                <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wide">Closed Service Orders</span>
              </div>
              <span className="text-[10px] text-slate-400 font-medium">{closedSignals.length} record{closedSignals.length !== 1 ? 's' : ''}</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left min-w-[720px]">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>
                    {['SO ID', 'Role', 'Department', 'Primary Skill', 'Qty', 'Assigned To', 'Closed'].map(h => (
                      <th key={h} className="px-4 py-2.5 text-[10px] font-bold text-slate-400 uppercase tracking-wider text-left">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {closedSignals.map((sig) => {
                    const d = sig.demandData || {};
                    return (
                      <tr key={sig.id} className="border-b border-slate-100 hover:bg-slate-50/60 transition-colors opacity-70">
                        <td className="px-4 py-2.5">
                          <span className="text-[11.5px] text-slate-500 font-mono font-bold line-through">{sig.id.replace('SIG-', '')}</span>
                          <p className="text-[9px] text-slate-400 mt-0.5">{sig.id}</p>
                        </td>
                        <td className="px-4 py-2.5 text-[11.5px] text-slate-600">{d.role || '—'}</td>
                        <td className="px-4 py-2.5 text-[11.5px] text-slate-600">{d.department || '—'}</td>
                        <td className="px-4 py-2.5">
                          {d.primary_skill ? (
                            <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded border bg-slate-50 text-slate-500 border-slate-200">{d.primary_skill}</span>
                          ) : <span className="text-[11.5px] text-slate-600">—</span>}
                        </td>
                        <td className="px-4 py-2.5 text-[11.5px] text-slate-600">{d.quantity ?? '—'}</td>
                        <td className="px-4 py-2.5 text-[11.5px] text-slate-600">{sig.assignedTo || '—'}</td>
                        <td className="px-4 py-2.5">
                          <span className="text-[9.5px] font-bold px-2 py-0.5 rounded border bg-slate-50 text-slate-500 border-slate-200 inline-flex items-center gap-1">
                            <Archive size={9} /> Closed
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )
      )}
    </div>
  );
};

export default MySignals;

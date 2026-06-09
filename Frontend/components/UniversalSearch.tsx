import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Search, User, Radio, LayoutDashboard, X, SearchCheck } from 'lucide-react';
import { UserRole } from '../types';

interface SearchResult {
  type: 'person' | 'signal' | 'section' | 'shortcut';
  id: string;
  primary: string;
  secondary?: string;
  badge?: string;
  navTarget: string;
}

interface UniversalSearchProps {
  userRole: UserRole;
  userId: string;
  userName?: string;
  onNavigate: (tab: string) => void;
}

const SECTION_LABELS: Record<string, string> = {
  dashboard: 'Command Center',
  signal_assignment: 'Signal Dispatch',
  my_signals: 'My Signals & Inbox',
  employee_dashboard: 'My Dashboard',
  orchestrator: 'Live Operations',
  directory: 'RIS',
  builder: 'Analytics',
  talent_finder: 'Workforce Search',
  team: 'Team',
  integrations: 'Data Management',
};

function readLocalJson<T>(key: string): T[] {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

const UniversalSearch: React.FC<UniversalSearchProps> = ({ userRole, userId, userName, onNavigate }) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [selected, setSelected] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Cmd/Ctrl + K to open
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setOpen(true);
        setTimeout(() => inputRef.current?.focus(), 50);
      }
      if (e.key === 'Escape') { setOpen(false); setQuery(''); }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  // Click outside to close
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setQuery('');
      }
    };
    if (open) document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  const runSearch = useCallback((q: string) => {
    if (!q.trim()) { setResults([]); return; }
    const lq = q.toLowerCase();
    const hits: SearchResult[] = [];

    // ── Sections ──
    Object.entries(SECTION_LABELS).forEach(([id, label]) => {
      if (label.toLowerCase().includes(lq) || id.includes(lq)) {
        hits.push({ type: 'section', id, primary: label, secondary: 'Navigation', navTarget: id });
      }
    });

    // ── Employees (from local cache) ──
    const employees: any[] = readLocalJson('nexus_db_employees');
    employees.slice(0, 200).forEach(emp => {
      const haystack = [emp.name, emp.email, emp.department, emp.grade,
        ...(emp.skills || [])].filter(Boolean).join(' ').toLowerCase();
      if (haystack.includes(lq)) {
        hits.push({
          type: 'person',
          id: emp.id,
          primary: emp.name,
          secondary: `${emp.department} · ${emp.grade ?? ''}`.replace(/ · $/, ''),
          badge: emp.current_status === 'On Bench' ? 'Bench' : emp.current_status ?? '',
          navTarget: 'directory',
        });
      }
    });

    // ── Signals — only those assigned to this user (admin sees all) ──
    const signals: any[] = readLocalJson('nexus_db_signals');
    signals.forEach(sig => {
      // Non-admins only see their assigned SOs
      if (userRole !== UserRole.ADMIN && sig.assignedTo !== userName) return;
      const dd = sig.demandData || {};
      const haystack = [sig.id, sig.title, dd.role, dd.department, dd.primary_skill,
        dd.grade, sig.assignedTo].filter(Boolean).join(' ').toLowerCase();
      if (haystack.includes(lq)) {
        hits.push({
          type: 'signal',
          id: sig.id,
          primary: sig.id,
          secondary: `${dd.role ?? ''} · ${dd.department ?? ''}`.replace(/^ · | · $/, ''),
          badge: sig.status,
          navTarget: 'orchestrator',
        });
      }
    });

    // ── Workforce Search shortcut ──
    hits.push({
      type: 'shortcut',
      id: `ws-${q}`,
      primary: `Search "${q}" in Workforce Search`,
      secondary: 'Query across RIS, Skills, SOAgeing tables',
      navTarget: 'talent_finder',
    });

    setResults(hits.slice(0, 14));
    setSelected(0);
  }, [userRole, userName]);

  useEffect(() => { runSearch(query); }, [query, runSearch]);

  const commit = (r: SearchResult) => {
    onNavigate(r.navTarget);
    setOpen(false);
    setQuery('');
  };

  const handleKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setSelected(s => Math.min(s + 1, results.length - 1)); }
    if (e.key === 'ArrowUp')   { e.preventDefault(); setSelected(s => Math.max(s - 1, 0)); }
    if (e.key === 'Enter' && results[selected]) commit(results[selected]);
  };

  const TypeIcon = ({ type }: { type: SearchResult['type'] }) => {
    if (type === 'person')   return <User size={12} className="text-blue-500 shrink-0" />;
    if (type === 'signal')   return <Radio size={12} className="text-violet-500 shrink-0" />;
    if (type === 'shortcut') return <SearchCheck size={12} className="text-emerald-500 shrink-0" />;
    return <LayoutDashboard size={12} className="text-slate-400 shrink-0" />;
  };

  const badgeColor = (b?: string) => {
    if (!b) return '';
    if (b === 'Bench' || b === 'On Bench') return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    if (b === 'OPEN') return 'bg-blue-50 text-blue-700 border-blue-200';
    if (b === 'ASSIGNED') return 'bg-amber-50 text-amber-700 border-amber-200';
    return 'bg-slate-50 text-slate-600 border-slate-200';
  };

  // Group results by type for display
  const sections  = results.filter(r => r.type === 'section');
  const people    = results.filter(r => r.type === 'person');
  const signals   = results.filter(r => r.type === 'signal');
  const shortcuts = results.filter(r => r.type === 'shortcut');
  const groups = [
    { label: 'Sections',          items: sections  },
    { label: 'My Signals',        items: signals   },
    { label: 'People',            items: people    },
    { label: 'Workforce Search',  items: shortcuts },
  ].filter(g => g.items.length > 0);

  let flatIdx = 0;

  return (
    <div ref={containerRef} className="relative flex-1">
      {/* Search trigger / input */}
      <div
        onClick={() => { setOpen(true); setTimeout(() => inputRef.current?.focus(), 30); }}
        className="flex items-center space-x-2.5 px-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-white hover:border-slate-300 cursor-text transition-colors w-full"
      >
        <Search size={15} className="text-slate-400 shrink-0" />
        <input
          ref={inputRef}
          value={query}
          onChange={e => setQuery(e.target.value)}
          onFocus={() => setOpen(true)}
          onKeyDown={handleKey}
          placeholder="Search SOs, people, sections… (Ctrl+K)"
          className="flex-1 bg-transparent text-[13px] text-slate-700 placeholder:text-slate-400 outline-none font-medium"
        />
        {query ? (
          <button onClick={e => { e.stopPropagation(); setQuery(''); }} className="text-slate-400 hover:text-slate-600">
            <X size={12} />
          </button>
        ) : (
          <kbd className="hidden sm:flex items-center gap-0.5 px-1.5 py-0.5 rounded border border-slate-200 bg-white text-[9px] font-semibold text-slate-400 leading-none">
            Ctrl+K
          </kbd>
        )}
      </div>

      {/* Dropdown */}
      {open && query.trim() && (
        <div className="absolute top-full left-0 right-0 mt-1.5 bg-white rounded-xl border border-slate-200 shadow-xl shadow-slate-200/60 overflow-hidden z-50">
          {results.length === 0 ? (
            <div className="px-4 py-5 text-center text-[12px] text-slate-400 font-medium">
              No results for &ldquo;{query}&rdquo;
            </div>
          ) : (
            <div className="max-h-[340px] overflow-y-auto py-1.5">
              {groups.map(group => (
                <div key={group.label}>
                  <div className="px-3 pt-2 pb-1 text-[9.5px] font-bold text-slate-400 uppercase tracking-widest">
                    {group.label}
                  </div>
                  {group.items.map(r => {
                    const idx = flatIdx++;
                    const isActive = selected === idx;
                    return (
                      <button
                        key={`${r.type}-${r.id}`}
                        onMouseEnter={() => setSelected(idx)}
                        onClick={() => commit(r)}
                        className={`w-full flex items-center space-x-2.5 px-3 py-2 text-left transition-colors ${
                          isActive ? 'bg-blue-50' : 'hover:bg-slate-50'
                        }`}
                      >
                        <TypeIcon type={r.type} />
                        <div className="flex-1 min-w-0">
                          <p className="text-[12px] font-semibold text-slate-800 truncate">{r.primary}</p>
                          {r.secondary && (
                            <p className="text-[10px] text-slate-400 truncate">{r.secondary}</p>
                          )}
                        </div>
                        {r.badge && (
                          <span className={`shrink-0 text-[9px] font-bold px-1.5 py-0.5 rounded border ${badgeColor(r.badge)}`}>
                            {r.badge}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          )}
          <div className="border-t border-slate-100 px-3 py-1.5 flex items-center space-x-3 bg-slate-50/50">
            <span className="text-[9.5px] text-slate-400 font-medium">↑↓ navigate</span>
            <span className="text-[9.5px] text-slate-400 font-medium">Enter open</span>
            <span className="text-[9.5px] text-slate-400 font-medium">Esc close</span>
            <span className="text-[9.5px] text-slate-400 font-medium ml-auto">Ctrl+K to reopen</span>
          </div>
        </div>
      )}
    </div>
  );
};

export default UniversalSearch;

import React, { useState, useEffect } from 'react';
import { Send, BarChart2, Plus, X, MoreHorizontal, Trash2, Maximize2, Minimize2, PieChart as PieIcon, TrendingUp, BarChart as BarChartIcon, Activity, Loader2, Code2, Terminal, Database, Sparkles, AlertTriangle } from 'lucide-react';
import { db } from '../services/db';
import SmartPromptInput from './SmartPromptInput';
import { ChartConfig, DashboardWidget } from '../types';
import { ResponsiveContainer, BarChart, Bar, LineChart, Line, AreaChart, Area, PieChart, Pie, XAxis, YAxis, CartesianGrid, Tooltip, Cell } from 'recharts';
import { motion, AnimatePresence } from 'framer-motion';

const COLORS = ['#007AFF', '#34C759', '#FF9500', '#FF3B30', '#AF52DE'];

const DashboardBuilder: React.FC = () => {
  const [widgets, setWidgets] = useState<DashboardWidget[]>([]);
  const [loadingWidgets, setLoadingWidgets] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [input, setInput] = useState('');
  const [generatedConfig, setGeneratedConfig] = useState<ChartConfig | null>(null);
  const [mode, setMode] = useState<'prompt' | 'sql'>('prompt');
  const [genError, setGenError] = useState<string | null>(null);

  // Load Widgets from DB
  useEffect(() => {
    const fetchWidgets = async () => {
      setLoadingWidgets(true);
      const data = await db.widgets.getAll();
      setWidgets(data);
      setLoadingWidgets(false);
    };
    fetchWidgets();
  }, []);

  const resetModal = () => {
      setIsModalOpen(false);
      setGeneratedConfig(null);
      setInput('');
      setMode('prompt');
      setGenError(null);
  };

  // Widget Management
  const addWidget = async () => {
    if (generatedConfig) {
      const newWidget: DashboardWidget = {
        ...generatedConfig,
        id: Date.now().toString(),
        size: 'medium'
      };

      // Optimistic Update
      setWidgets(prev => [...prev, newWidget]);
      resetModal();

      // DB Update
      await db.widgets.add(newWidget);
    }
  };

  const removeWidget = async (id: string) => {
    setWidgets(prev => prev.filter(w => w.id !== id));
    await db.widgets.remove(id);
  };

  const updateWidgetSize = async (id: string, size: 'small' | 'medium' | 'large') => {
    setWidgets(prev => prev.map(w => w.id === id ? { ...w, size } : w));
    await db.widgets.update(id, { size });
  };

  const updateWidgetType = async (id: string, type: 'bar' | 'line' | 'area' | 'pie') => {
    setWidgets(prev => prev.map(w => w.id === id ? { ...w, type } : w));
    await db.widgets.update(id, { type });
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;
    setGenerating(true);
    setGenError(null);
    setGeneratedConfig(null);
    try {
      const endpoint = mode === 'sql' ? '/api/query/sql' : '/api/analytics/query';
      const body = mode === 'sql' ? { sql: input } : { prompt: input };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Query failed');

      const rawRows: any[] = data.rows || [];
      const columns: string[] = data.columns || [];
      const hint = data.chart_hint || {};
      if (rawRows.length === 0) throw new Error('Query returned no rows.');

      const xKey: string = hint.x_key || columns[0] || 'name';
      const yKey: string = hint.y_key || columns[1] || columns[0] || 'value';
      // Backend returns chart_type (not type) — handle both
      const rawType: string = hint.chart_type || hint.type || 'bar';
      const chartType: 'bar' | 'line' | 'area' | 'pie' =
        (['bar','line','area','pie'].includes(rawType) ? rawType : 'bar') as any;
      const title: string = hint.title || (mode === 'sql' ? 'SQL Result' : input.slice(0, 60));

      // API returns rows as array-of-arrays — convert to array-of-objects using column names
      // then coerce numeric strings → numbers so Recharts can plot them
      const rows = rawRows.map(rawRow => {
        const r: Record<string, any> = {};
        columns.forEach((col, i) => { r[col] = Array.isArray(rawRow) ? rawRow[i] : (rawRow as any)[col]; });
        if (r[yKey] !== undefined && r[yKey] !== null) {
          const n = Number(r[yKey]);
          if (!isNaN(n)) r[yKey] = n;
        }
        return r;
      });

      const config: ChartConfig = {
        title,
        type: chartType,
        sqlQuery: data.sql_generated || data.sql_used || input,
        xAxisKey: xKey,
        dataKey: yKey,
        explanation: data.explanation || `${rows.length} rows · ${columns.length} columns`,
        data: rows,
      };
      setGeneratedConfig(config);
    } catch (err: any) {
      setGenError(err.message || 'Generation failed');
    } finally {
      setGenerating(false);
    }
  };

  const WidgetCard: React.FC<{ widget: DashboardWidget }> = ({ widget }) => {
    const [showMenu, setShowMenu] = useState(false);
    const [showSql, setShowSql] = useState(false);

    const getSizeClass = () => {
      switch (widget.size) {
        case 'small': return 'col-span-1';
        case 'medium': return 'col-span-2';
        case 'large': return 'col-span-4';
        default: return 'col-span-2';
      }
    };

    const CommonAxis = () => (
      <>
        <CartesianGrid strokeDasharray="3 3" stroke="#E5E5EA" vertical={false} />
        <XAxis
            dataKey={widget.xAxisKey}
            stroke="#8E8E93"
            fontSize={10}
            tickLine={false}
            axisLine={false}
            dy={10}
            angle={-25}
            textAnchor="end"
            height={60}
            interval={0}
        />
        <YAxis
            stroke="#8E8E93"
            fontSize={10}
            tickLine={false}
            axisLine={false}
            dx={-10}
        />
        <Tooltip
           contentStyle={{ backgroundColor: 'rgba(255,255,255,0.9)', borderRadius: '12px', border: 'none', boxShadow: '0 4px 12px rgba(0,0,0,0.1)' }}
           itemStyle={{ color: '#1d1d1f', fontSize: '12px', fontWeight: 600 }}
        />
      </>
    );

    return (
      <motion.div
        layout
        className={`bg-white rounded-xl border border-slate-200 p-4 relative ${getSizeClass()} h-[400px] flex flex-col`}
      >
        {/* Remove button */}
        <button
          onClick={() => removeWidget(widget.id)}
          className="absolute top-2 right-2 w-6 h-6 bg-slate-100 hover:bg-red-50 hover:text-red-500 rounded-full flex items-center justify-center text-slate-400 transition-colors z-10"
          title="Remove widget"
        >
          <X className="w-3 h-3" />
        </button>

        <div className="flex justify-between items-start mb-3 pr-8">
          <div className="flex-1 min-w-0">
            <p className="text-[11px] font-bold text-slate-600 uppercase tracking-wide truncate">{widget.title}</p>
            <p className="text-[10.5px] text-slate-400 mt-0.5 truncate">{widget.explanation}</p>
          </div>

          <div className="flex items-center space-x-1 ml-2 shrink-0">
            {/* SQL toggle */}
            <button
               onClick={() => setShowSql(!showSql)}
               className={`p-1 rounded-md transition-colors ${showSql ? 'bg-blue-100 text-blue-600' : 'hover:bg-slate-100 text-slate-400'}`}
               title="View SQL Query"
            >
               <Code2 className="w-3.5 h-3.5" />
            </button>

            {/* Size + Type menu */}
            <div className="relative">
               <button
                 onClick={() => setShowMenu(!showMenu)}
                 className="p-1 hover:bg-slate-100 rounded-md transition-colors"
               >
                 <MoreHorizontal className="w-4 h-4 text-slate-400" />
               </button>

               {showMenu && (
                 <div
                   className="absolute right-0 top-7 bg-white border border-slate-200 shadow-lg rounded-xl p-2 z-20 w-44 flex flex-col gap-1"
                   onMouseLeave={() => setShowMenu(false)}
                 >
                   <div className="text-[9.5px] font-bold text-slate-400 uppercase tracking-wide px-2 py-1">Size</div>
                   <div className="flex bg-slate-100 rounded-lg p-1 mb-1.5">
                     <button
                       onClick={() => updateWidgetSize(widget.id, 'small')}
                       className={`flex-1 flex justify-center p-1 rounded-md transition-colors ${widget.size === 'small' ? 'bg-white shadow-sm text-slate-700' : 'text-slate-400'}`}
                     >
                       <Minimize2 className="w-3 h-3" />
                     </button>
                     <button
                       onClick={() => updateWidgetSize(widget.id, 'medium')}
                       className={`flex-1 flex justify-center p-1 rounded-md transition-colors ${widget.size === 'medium' ? 'bg-white shadow-sm text-slate-700' : 'text-slate-400'}`}
                     >
                       <Activity className="w-3 h-3" />
                     </button>
                     <button
                       onClick={() => updateWidgetSize(widget.id, 'large')}
                       className={`flex-1 flex justify-center p-1 rounded-md transition-colors ${widget.size === 'large' ? 'bg-white shadow-sm text-slate-700' : 'text-slate-400'}`}
                     >
                       <Maximize2 className="w-3 h-3" />
                     </button>
                   </div>

                   <div className="text-[9.5px] font-bold text-slate-400 uppercase tracking-wide px-2 py-1">Type</div>
                   <div className="flex flex-col gap-0.5">
                     <button
                       onClick={() => updateWidgetType(widget.id, 'bar')}
                       className="flex items-center px-2 py-1.5 hover:bg-slate-50 rounded-lg text-[11px] text-slate-600 transition-colors"
                     >
                       <BarChartIcon className="w-3 h-3 mr-2 text-slate-400" /> Bar
                     </button>
                     <button
                       onClick={() => updateWidgetType(widget.id, 'line')}
                       className="flex items-center px-2 py-1.5 hover:bg-slate-50 rounded-lg text-[11px] text-slate-600 transition-colors"
                     >
                       <TrendingUp className="w-3 h-3 mr-2 text-slate-400" /> Line
                     </button>
                     <button
                       onClick={() => updateWidgetType(widget.id, 'pie')}
                       className="flex items-center px-2 py-1.5 hover:bg-slate-50 rounded-lg text-[11px] text-slate-600 transition-colors"
                     >
                       <PieIcon className="w-3 h-3 mr-2 text-slate-400" /> Pie
                     </button>
                   </div>
                 </div>
               )}
            </div>
          </div>
        </div>

        <div className="flex-1 w-full min-h-0 relative">
          <AnimatePresence mode="wait">
            {showSql ? (
                <motion.div
                    initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                    className="absolute inset-0 bg-slate-900 rounded-lg p-3 overflow-auto flex flex-col"
                >
                    <div className="flex items-center text-slate-400 mb-2 text-[10px] font-mono border-b border-slate-700 pb-2 uppercase tracking-wider">
                        <Terminal className="w-3 h-3 mr-2" /> Generated SQL Query
                    </div>
                    <code className="text-[10.5px] font-mono text-slate-300 whitespace-pre-wrap leading-relaxed">
                        {widget.sqlQuery}
                    </code>
                </motion.div>
            ) : (
                <motion.div
                    initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                    className="w-full h-full pb-2"
                >
                    <ResponsiveContainer width="100%" height="100%">
                        {widget.type === 'bar' ? (
                        <BarChart data={widget.data} margin={{ top: 5, right: 5, left: -10, bottom: 5 }}>
                            <CommonAxis />
                            <Bar dataKey={widget.dataKey} fill="#007AFF" radius={[4, 4, 0, 0]} />
                        </BarChart>
                        ) : widget.type === 'line' ? (
                        <LineChart data={widget.data} margin={{ top: 5, right: 5, left: -10, bottom: 5 }}>
                            <CommonAxis />
                            <Line type="monotone" dataKey={widget.dataKey} stroke="#34C759" strokeWidth={3} dot={false} />
                        </LineChart>
                        ) : widget.type === 'area' ? (
                        <AreaChart data={widget.data} margin={{ top: 5, right: 5, left: -10, bottom: 5 }}>
                            <CommonAxis />
                            <Area type="monotone" dataKey={widget.dataKey} stroke="#AF52DE" fill="#AF52DE" fillOpacity={0.2} />
                        </AreaChart>
                        ) : (
                        <PieChart margin={{ top: 5, right: 5, left: 5, bottom: 5 }}>
                            <Pie
                            data={widget.data}
                            dataKey="value"
                            nameKey="name"
                            cx="50%"
                            cy="50%"
                            innerRadius={60}
                            outerRadius={80}
                            paddingAngle={5}
                            >
                            {widget.data.map((entry: any, index: number) => (
                                <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} stroke="none" />
                                ))}
                            </Pie>
                            <Tooltip contentStyle={{ backgroundColor: 'rgba(255,255,255,0.9)', borderRadius: '12px', border: 'none', boxShadow: '0 4px 12px rgba(0,0,0,0.1)' }} />
                        </PieChart>
                        )}
                    </ResponsiveContainer>
                </motion.div>
            )}
          </AnimatePresence>
        </div>
      </motion.div>
    );
  };

  return (
    <div className="space-y-5 pb-8">
      {/* Page Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-bold text-slate-800">Analytics</h2>
          <p className="text-[11px] text-slate-400 mt-0.5">Create custom dashboards using natural language or SQL.</p>
        </div>
        <div className="flex items-center space-x-3">
          {loadingWidgets && (
            <span className="text-[11px] text-slate-400 flex items-center">
              <Loader2 className="w-3 h-3 animate-spin mr-1" /> Syncing...
            </span>
          )}
          <button
            onClick={() => setIsModalOpen(true)}
            className="bg-blue-600 hover:bg-blue-700 text-white text-[12px] font-bold px-4 py-2 rounded-lg transition-colors flex items-center space-x-1.5"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>New Widget</span>
          </button>
        </div>
      </div>

      {/* Widget Grid */}
      <div className="grid grid-cols-4 gap-4">
        <AnimatePresence>
          {widgets.map(widget => (
             <WidgetCard key={widget.id} widget={widget} />
          ))}
        </AnimatePresence>

        {/* Add Widget Tile */}
        <motion.button
          whileHover={{ scale: 1.01 }}
          whileTap={{ scale: 0.99 }}
          onClick={() => setIsModalOpen(true)}
          className="col-span-1 h-[400px] bg-white rounded-xl border-2 border-dashed border-slate-200 hover:border-blue-300 hover:bg-blue-50/30 transition-colors flex flex-col items-center justify-center text-slate-400 hover:text-blue-500 group"
        >
          <div className="w-10 h-10 rounded-full bg-slate-100 group-hover:bg-blue-100 flex items-center justify-center mb-3 transition-colors">
            <Plus className="w-5 h-5" />
          </div>
          <span className="text-[12px] font-semibold">Create Widget</span>
        </motion.button>
      </div>

      {/* Creation Modal */}
      <AnimatePresence>
        {isModalOpen && (
          <div className="fixed inset-0 z-50 flex items-start justify-center p-4 overflow-y-auto bg-black/30 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="relative bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-4xl overflow-hidden my-8 flex flex-col max-h-[90vh]"
            >
              {/* Modal Header */}
              <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-white sticky top-0 z-10">
                <div>
                  <h3 className="text-[13px] font-bold text-slate-800">New Analytics Widget</h3>
                  <p className="text-[11px] text-slate-400 mt-0.5">Generate charts via AI prompt or SQL</p>
                </div>
                <div className="flex items-center space-x-3">
                  {/* NL / SQL Mode Tabs */}
                  <div className="flex space-x-1 bg-slate-100 p-1 rounded-lg w-fit">
                    <button
                      onClick={() => { setMode('prompt'); setInput(''); }}
                      className={`px-3 py-1.5 rounded-md text-[11.5px] font-semibold transition-colors flex items-center space-x-1.5 ${mode === 'prompt' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                    >
                      <Sparkles className="w-3 h-3" />
                      <span>Natural Language</span>
                    </button>
                    <button
                      onClick={() => { setMode('sql'); setInput(''); }}
                      className={`px-3 py-1.5 rounded-md text-[11.5px] font-semibold transition-colors flex items-center space-x-1.5 ${mode === 'sql' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                    >
                      <Database className="w-3 h-3" />
                      <span>SQL Query</span>
                    </button>
                  </div>
                  <button
                    onClick={resetModal}
                    className="w-7 h-7 flex items-center justify-center rounded-lg hover:bg-slate-100 text-slate-400 transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Scrollable Content */}
              <div className="p-5 space-y-5 overflow-y-auto flex-1">
                {/* Preview Area */}
                <div className="min-h-[280px] flex flex-col">
                  {!generatedConfig ? (
                    <div className="flex flex-col items-center justify-center flex-1 text-center py-12 bg-slate-50 rounded-xl border-2 border-dashed border-slate-200">
                      <BarChart2 className="w-12 h-12 mb-3 text-blue-400 opacity-30" />
                      <p className="text-[12.5px] font-bold text-slate-700">Visualization Preview</p>
                      <p className="text-[11px] text-slate-400 max-w-sm mx-auto mt-1.5 leading-relaxed">
                        Your chart will appear here after generation. Try asking a question or writing a query below.
                      </p>
                    </div>
                  ) : (
                    <div className="bg-white rounded-xl border border-slate-200 p-5">
                      <div className="flex justify-between items-center mb-4">
                        <p className="text-[12.5px] font-bold text-slate-800">{generatedConfig.title}</p>
                        <span className="text-[9.5px] font-bold px-2 py-0.5 rounded border bg-blue-50 text-blue-600 border-blue-200 uppercase tracking-wide">Preview</span>
                      </div>
                      <div className="h-72 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          {generatedConfig.type === 'bar' ? (
                            <BarChart data={generatedConfig.data} margin={{ bottom: 20 }}>
                              <XAxis dataKey={generatedConfig.xAxisKey} angle={-45} textAnchor="end" height={60} interval={0} fontSize={10} tickLine={false} axisLine={false} />
                              <YAxis fontSize={10} tickLine={false} axisLine={false} />
                              <Tooltip contentStyle={{ borderRadius: '8px' }} />
                              <Bar dataKey={generatedConfig.dataKey} fill="#007AFF" radius={[3, 3, 0, 0]} />
                            </BarChart>
                          ) : generatedConfig.type === 'line' ? (
                            <LineChart data={generatedConfig.data} margin={{ bottom: 20 }}>
                              <XAxis dataKey={generatedConfig.xAxisKey} angle={-45} textAnchor="end" height={60} interval={0} fontSize={10} tickLine={false} axisLine={false} />
                              <YAxis fontSize={10} tickLine={false} axisLine={false} />
                              <Tooltip contentStyle={{ borderRadius: '8px' }} />
                              <Line type="monotone" dataKey={generatedConfig.dataKey} stroke="#34C759" strokeWidth={3} />
                            </LineChart>
                          ) : generatedConfig.type === 'area' ? (
                            <AreaChart data={generatedConfig.data} margin={{ bottom: 20 }}>
                              <XAxis dataKey={generatedConfig.xAxisKey} angle={-45} textAnchor="end" height={60} interval={0} fontSize={10} tickLine={false} axisLine={false} />
                              <YAxis fontSize={10} tickLine={false} axisLine={false} />
                              <Tooltip contentStyle={{ borderRadius: '8px' }} />
                              <Area type="monotone" dataKey={generatedConfig.dataKey} fill="#AF52DE" stroke="#AF52DE" fillOpacity={0.2} />
                            </AreaChart>
                          ) : (
                            <PieChart>
                              <Pie data={generatedConfig.data} dataKey="value" cx="50%" cy="50%" outerRadius={100} fill="#8884d8">
                                {generatedConfig.data.map((entry, index) => (
                                  <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                                ))}
                              </Pie>
                              <Tooltip contentStyle={{ borderRadius: '8px' }} />
                            </PieChart>
                          )}
                        </ResponsiveContainer>
                      </div>

                      {/* SQL Preview in Modal */}
                      {generatedConfig.sqlQuery && (
                        <div className="mt-4 bg-slate-900 rounded-lg p-3 font-mono text-[10.5px] text-slate-300 leading-relaxed overflow-x-auto">
                          <div className="flex items-center text-slate-500 mb-1.5 uppercase text-[9.5px] tracking-wider font-bold">
                            <Terminal className="w-3 h-3 mr-1.5" /> Generated SQL
                          </div>
                          <code className="text-slate-300 whitespace-pre-wrap">{generatedConfig.sqlQuery}</code>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Error */}
                {genError && (
                  <div className="flex items-start space-x-2 bg-red-50 border border-red-200 rounded-lg px-3 py-2.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-red-500 shrink-0 mt-0.5" />
                    <p className="text-[11.5px] text-red-700 font-medium">{genError}</p>
                  </div>
                )}

                {/* Input Section */}
                <form onSubmit={handleGenerate} className="space-y-2.5">
                  {mode === 'prompt' ? (
                    <SmartPromptInput
                      value={input}
                      onChange={setInput}
                      placeholder="Ask a question about your workforce data... use $ for tables, @ for columns, # for values"
                      rows={2}
                      disabled={generating}
                    />
                  ) : (
                    <textarea
                      value={input}
                      onChange={(e) => setInput(e.target.value)}
                      placeholder="SELECT * FROM projects WHERE status = 'active'..."
                      className="w-full px-3 py-2 text-[12.5px] bg-slate-50 border border-slate-200 rounded-lg text-slate-700 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-400 focus:border-blue-400 font-mono h-24 resize-none"
                      autoFocus
                    />
                  )}
                  <div className="flex items-center justify-between">
                    <p className="text-[10.5px] text-slate-400">
                      {mode === 'prompt' ? 'AI converts your question to SQL and charts real data.' : 'Runs against live RIS, Skills & SO data.'}
                    </p>
                    <button
                      type="submit"
                      disabled={generating || !input.trim()}
                      className="bg-blue-600 hover:bg-blue-700 text-white text-[12px] font-bold px-4 py-2 rounded-lg transition-colors flex items-center space-x-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {generating ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Send className="w-3.5 h-3.5" />
                      )}
                      <span>{generating ? 'Generating...' : 'Generate Widget'}</span>
                    </button>
                  </div>
                </form>
              </div>

              {/* Modal Footer */}
              {generatedConfig && (
                <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-100 flex justify-end sticky bottom-0 z-10">
                  <div className="flex items-center space-x-2.5">
                    <button
                      onClick={resetModal}
                      className="border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 text-[12px] font-medium px-3 py-2 rounded-lg transition-colors"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={addWidget}
                      className="bg-blue-600 hover:bg-blue-700 text-white text-[12px] font-bold px-4 py-2 rounded-lg transition-colors flex items-center space-x-1.5"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Publish Widget</span>
                    </button>
                  </div>
                </div>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default DashboardBuilder;

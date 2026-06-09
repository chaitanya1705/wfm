import React, { useState, useMemo } from 'react';
import { BarChart2, Play, Loader2, AlertCircle, Sparkles, Code2, Save, Trash2, BarChart, LineChart, PieChart as PieIcon, Activity } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import {
    ResponsiveContainer, BarChart as ReBarChart, Bar, LineChart as ReLineChart, Line,
    AreaChart, Area, PieChart, Pie, Cell, XAxis, YAxis, CartesianGrid, Tooltip, Legend,
} from 'recharts';
import SmartPromptInput from './SmartPromptInput';
import {
    runAnalyticsQuery, runSqlQuery, saveQuery, getSavedQueries, deleteSavedQuery,
    AnalyticsResult, SqlResult, ChartHint, SavedQuery,
} from '../services/filterService';

const COLORS = ['#007AFF', '#34C759', '#FF9500', '#FF3B30', '#AF52DE', '#5AC8FA', '#FFCC00'];

type QueryMode = 'nl' | 'sql';
type ChartType = 'bar' | 'line' | 'area' | 'pie' | 'table';

const EXAMPLE_NL = [
    'Show bench employees by grade',
    'Top 10 skills by frequency across all employees',
    'Count of employees by Location Category',
    'Active demands by SL/IND_CLUSTER',
    'Employees on bench for more than 30 days',
];

const EXAMPLE_SQL = [
    'SELECT "Grade", COUNT(*) as count FROM ris_employees WHERE "Task Type" = \'NE\' GROUP BY "Grade" ORDER BY count DESC',
    'SELECT "Location Category", COUNT(*) as employees FROM ris_employees GROUP BY "Location Category"',
    'SELECT "Leaf Skill", COUNT(*) as frequency FROM employee_skills GROUP BY "Leaf Skill" ORDER BY frequency DESC LIMIT 15',
];

const AnalyticsBuilderView: React.FC = () => {
    const [mode, setMode] = useState<QueryMode>('nl');
    const [nlPrompt, setNlPrompt] = useState('');
    const [sqlText, setSqlText] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [result, setResult] = useState<AnalyticsResult | SqlResult | null>(null);
    const [chartType, setChartType] = useState<ChartType>('bar');
    const [savedQueries, setSavedQueries] = useState<SavedQuery[]>(getSavedQueries());

    const runQuery = async () => {
        setLoading(true);
        setError(null);
        setResult(null);
        try {
            if (mode === 'nl') {
                const res = await runAnalyticsQuery(nlPrompt);
                setResult(res);
                setChartType(res.chart_hint?.chart_type || 'bar');
            } else {
                const res = await runSqlQuery(sqlText);
                setResult(res);
                setChartType(res.chart_hint?.chart_type || 'bar');
            }
        } catch (e: any) {
            setError(e.message || 'Query failed');
        } finally {
            setLoading(false);
        }
    };

    const handleSave = () => {
        if (!result) return;
        const label = prompt('Enter a name for this query:');
        if (!label) return;
        const q = saveQuery({
            label,
            prompt: mode === 'nl' ? nlPrompt : undefined,
            sql: mode === 'sql' ? sqlText : undefined,
            mode,
        });
        setSavedQueries(getSavedQueries());
    };

    const handleDeleteSaved = (id: string) => {
        deleteSavedQuery(id);
        setSavedQueries(getSavedQueries());
    };

    const loadSaved = (q: SavedQuery) => {
        setMode(q.mode);
        if (q.mode === 'nl' && q.prompt) setNlPrompt(q.prompt);
        if (q.mode === 'sql' && q.sql) setSqlText(q.sql);
    };

    // Convert rows to recharts-compatible data
    const chartData = useMemo(() => {
        if (!result || !result.columns.length || !result.rows.length) return [];
        return result.rows.map(row => {
            const obj: Record<string, any> = {};
            result.columns.forEach((col, i) => { obj[col] = row[i]; });
            return obj;
        });
    }, [result]);

    const hint: ChartHint | null = result && 'chart_hint' in result ? result.chart_hint : null;
    const xKey = hint?.x_key || result?.columns[0] || '';
    const yKey = hint?.y_key || result?.columns[1] || '';

    const renderChart = () => {
        if (!chartData.length || chartType === 'table') return null;

        const commonProps = {
            data: chartData,
            margin: { top: 10, right: 20, left: 0, bottom: 40 },
        };

        const xAxis = <XAxis dataKey={xKey} stroke="#8E8E93" fontSize={11} tickLine={false} axisLine={false}
            angle={-25} textAnchor="end" height={60} />;
        const yAxis = <YAxis stroke="#8E8E93" fontSize={11} tickLine={false} axisLine={false} />;
        const grid = <CartesianGrid strokeDasharray="3 3" stroke="#E5E5EA" vertical={false} />;
        const tip = <Tooltip contentStyle={{ borderRadius: 10, border: 'none', boxShadow: '0 4px 24px rgba(0,0,0,0.08)' }} />;

        if (chartType === 'bar') return (
            <ResponsiveContainer width="100%" height={320}>
                <ReBarChart {...commonProps}>{grid}{xAxis}{yAxis}{tip}
                    <Bar dataKey={yKey} fill="#007AFF" radius={[4, 4, 0, 0]}>
                        {chartData.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                    </Bar>
                </ReBarChart>
            </ResponsiveContainer>
        );
        if (chartType === 'line') return (
            <ResponsiveContainer width="100%" height={320}>
                <ReLineChart {...commonProps}>{grid}{xAxis}{yAxis}{tip}
                    <Line type="monotone" dataKey={yKey} stroke="#007AFF" strokeWidth={2} dot={{ r: 3 }} />
                </ReLineChart>
            </ResponsiveContainer>
        );
        if (chartType === 'area') return (
            <ResponsiveContainer width="100%" height={320}>
                <AreaChart {...commonProps}>{grid}{xAxis}{yAxis}{tip}
                    <defs>
                        <linearGradient id="aGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#007AFF" stopOpacity={0.15} />
                            <stop offset="95%" stopColor="#007AFF" stopOpacity={0} />
                        </linearGradient>
                    </defs>
                    <Area type="monotone" dataKey={yKey} stroke="#007AFF" fill="url(#aGrad)" strokeWidth={2} />
                </AreaChart>
            </ResponsiveContainer>
        );
        if (chartType === 'pie') return (
            <ResponsiveContainer width="100%" height={320}>
                <PieChart>
                    <Pie data={chartData} dataKey={yKey} nameKey={xKey} cx="50%" cy="50%" outerRadius={120}
                        label={({ name, percent }) => `${name} (${(percent * 100).toFixed(0)}%)`}>
                        {chartData.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                    </Pie>
                    <Tooltip />
                    <Legend />
                </PieChart>
            </ResponsiveContainer>
        );
        return null;
    };

    return (
        <div className="h-full flex gap-4 p-6">
            {/* Left panel */}
            <div className="flex flex-col gap-4 w-72 flex-shrink-0">
                {/* Header */}
                <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-violet-500 to-purple-600 flex items-center justify-center">
                        <BarChart2 className="w-4 h-4 text-white" />
                    </div>
                    <div>
                        <h1 className="text-lg font-semibold text-gray-900">Analytics Builder</h1>
                        <p className="text-xs text-gray-500">Real data, real charts</p>
                    </div>
                </div>

                {/* Mode switcher */}
                <div className="apple-card p-1 flex gap-1">
                    {(['nl', 'sql'] as QueryMode[]).map(m => (
                        <button key={m} onClick={() => setMode(m)}
                            className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-medium transition-all
                                ${mode === m ? 'bg-white shadow text-gray-900' : 'text-gray-500 hover:text-gray-700'}`}>
                            {m === 'nl' ? <Sparkles className="w-3.5 h-3.5" /> : <Code2 className="w-3.5 h-3.5" />}
                            {m === 'nl' ? 'Natural Language' : 'SQL'}
                        </button>
                    ))}
                </div>

                {/* Input */}
                <div className="apple-card p-3 flex flex-col gap-3">
                    {mode === 'nl' ? (
                        <>
                            <SmartPromptInput value={nlPrompt} onChange={setNlPrompt} disabled={loading} rows={4}
                                placeholder="Ask a question about your workforce data…" />
                            <div className="flex flex-col gap-1">
                                {EXAMPLE_NL.map((ex, i) => (
                                    <button key={i} onClick={() => setNlPrompt(ex)}
                                        className="text-left text-xs px-2 py-1.5 rounded-lg bg-gray-50 hover:bg-gray-100 text-gray-600 border border-gray-200 truncate">
                                        {ex}
                                    </button>
                                ))}
                            </div>
                        </>
                    ) : (
                        <>
                            <textarea value={sqlText} onChange={e => setSqlText(e.target.value)} rows={6}
                                disabled={loading}
                                placeholder="SELECT grade, COUNT(*) FROM ris_employees GROUP BY grade"
                                className="w-full apple-input resize-none font-mono text-xs leading-relaxed" />
                            <div className="flex flex-col gap-1">
                                {EXAMPLE_SQL.map((ex, i) => (
                                    <button key={i} onClick={() => setSqlText(ex)}
                                        className="text-left text-xs px-2 py-1.5 rounded-lg bg-gray-50 hover:bg-gray-100 text-gray-600 border border-gray-200 truncate">
                                        {ex.slice(0, 60)}…
                                    </button>
                                ))}
                            </div>
                        </>
                    )}

                    <button onClick={runQuery} disabled={loading || !(mode === 'nl' ? nlPrompt.trim() : sqlText.trim())}
                        className="apple-button w-full flex items-center justify-center gap-2 py-2 text-sm">
                        {loading ? <><Loader2 className="w-4 h-4 animate-spin" />Running…</> : <><Play className="w-4 h-4" />Run Query</>}
                    </button>
                </div>

                {/* Saved queries */}
                {savedQueries.length > 0 && (
                    <div className="apple-card p-3 flex flex-col gap-2">
                        <span className="text-xs font-semibold text-gray-600">Saved Queries</span>
                        {savedQueries.slice(0, 8).map(q => (
                            <div key={q.id} className="flex items-center gap-1">
                                <button onClick={() => loadSaved(q)}
                                    className="flex-1 text-left text-xs px-2 py-1 rounded-lg bg-gray-50 hover:bg-gray-100 text-gray-700 truncate border border-gray-200">
                                    {q.label}
                                </button>
                                <button onClick={() => handleDeleteSaved(q.id)} className="p-1 text-gray-400 hover:text-red-500">
                                    <Trash2 className="w-3 h-3" />
                                </button>
                            </div>
                        ))}
                    </div>
                )}
            </div>

            {/* Right panel — chart + table */}
            <div className="flex-1 flex flex-col gap-4 min-w-0">
                {/* Error */}
                <AnimatePresence>
                    {error && (
                        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                            className="apple-card p-3 flex items-center gap-2 bg-red-50 border-red-200">
                            <AlertCircle className="w-4 h-4 text-red-500 flex-shrink-0" />
                            <span className="text-sm text-red-700">{error}</span>
                        </motion.div>
                    )}
                </AnimatePresence>

                <AnimatePresence>
                    {result && (
                        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
                            className="apple-card flex-1 flex flex-col overflow-hidden">
                            {/* Chart toolbar */}
                            <div className="flex items-center gap-2 p-3 border-b border-gray-100">
                                <span className="text-sm font-medium text-gray-700">
                                    {hint?.title || 'Query Results'} — {result.row_count} rows
                                </span>
                                <div className="ml-auto flex items-center gap-1 bg-gray-100 rounded-lg p-0.5">
                                    {(['bar', 'line', 'area', 'pie', 'table'] as ChartType[]).map(ct => (
                                        <button key={ct} onClick={() => setChartType(ct)}
                                            className={`p-1.5 rounded-md transition-all ${chartType === ct ? 'bg-white shadow text-blue-600' : 'text-gray-400 hover:text-gray-600'}`}
                                            title={ct}>
                                            {ct === 'bar' ? <BarChart className="w-3.5 h-3.5" /> :
                                             ct === 'line' ? <LineChart className="w-3.5 h-3.5" /> :
                                             ct === 'area' ? <Activity className="w-3.5 h-3.5" /> :
                                             ct === 'pie'  ? <PieIcon className="w-3.5 h-3.5" /> :
                                             <Code2 className="w-3.5 h-3.5" />}
                                        </button>
                                    ))}
                                </div>
                                {result && (
                                    <button onClick={handleSave}
                                        className="flex items-center gap-1 text-xs px-2 py-1.5 rounded-lg bg-gray-50 hover:bg-gray-100 border border-gray-200 text-gray-600">
                                        <Save className="w-3.5 h-3.5" /> Save
                                    </button>
                                )}
                            </div>

                            {/* SQL pill */}
                            {(result.sql_generated || ('sql_used' in result && result.sql_used)) && (
                                <details className="px-3 py-1.5 border-b border-gray-100 text-xs">
                                    <summary className="cursor-pointer text-gray-400 hover:text-gray-600 select-none">View SQL</summary>
                                    <pre className="mt-1 p-2 bg-gray-50 rounded-lg overflow-x-auto text-gray-700">
                                        {result.sql_generated || ('sql_used' in result ? result.sql_used : '')}
                                    </pre>
                                </details>
                            )}

                            {/* Chart */}
                            {chartType !== 'table' && chartData.length > 0 && (
                                <div className="p-4">
                                    {renderChart()}
                                </div>
                            )}

                            {/* Data table */}
                            {(chartType === 'table' || result.row_count > 0) && (
                                <div className="flex-1 overflow-auto border-t border-gray-100">
                                    <table className="w-full text-xs border-collapse">
                                        <thead className="bg-gray-50 sticky top-0">
                                            <tr>
                                                {result.columns.map(col => (
                                                    <th key={col} className="px-3 py-2 text-left font-semibold text-gray-600 whitespace-nowrap border-b border-gray-200">
                                                        {col}
                                                    </th>
                                                ))}
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {result.rows.slice(0, 200).map((row, ri) => (
                                                <tr key={ri} className="hover:bg-gray-50 border-b border-gray-100 last:border-0">
                                                    {row.map((cell, ci) => (
                                                        <td key={ci} className="px-3 py-1.5 text-gray-700 whitespace-nowrap max-w-xs truncate">
                                                            {cell === null ? <span className="text-gray-300 italic">null</span> : String(cell)}
                                                        </td>
                                                    ))}
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </motion.div>
                    )}
                </AnimatePresence>

                {/* Empty state */}
                {!result && !loading && !error && (
                    <div className="flex-1 flex flex-col items-center justify-center text-center p-12 text-gray-400">
                        <BarChart2 className="w-12 h-12 mb-3 opacity-20" />
                        <p className="text-sm font-medium">Run a query to see results</p>
                        <p className="text-xs mt-1">Use Natural Language or SQL to explore workforce data</p>
                    </div>
                )}
            </div>
        </div>
    );
};

export default AnalyticsBuilderView;

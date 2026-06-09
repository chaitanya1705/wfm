import React, { useState, useMemo } from 'react';
import { Filter, Play, Download, ChevronUp, ChevronDown, Loader2, AlertCircle, Search, X, Info } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import SmartPromptInput from './SmartPromptInput';
import { runFilterQuery, FilterResult, ParsedToken } from '../services/filterService';

const EXAMPLE_PROMPTS = [
    'Show people from $RIS whose @Grade is #IS5 and @Location Category is #Offshore',
    'List all employees from $RIS where @Task Type is #NE',
    'Find $RIS employees whose @SL/IND_CLUSTER is #COMP_SEC with @Total Experience above 5',
    'Show $Skills where @Leaf Skill contains Python',
];

type SortDir = 'asc' | 'desc';

const FilterBuilderView: React.FC = () => {
    const [prompt, setPrompt] = useState('');
    const [tokens, setTokens] = useState<ParsedToken[]>([]);
    const [loading, setLoading] = useState(false);
    const [result, setResult] = useState<FilterResult | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [sortCol, setSortCol] = useState<string>('');
    const [sortDir, setSortDir] = useState<SortDir>('asc');
    const [search, setSearch] = useState('');
    const [page, setPage] = useState(0);
    const PAGE_SIZE = 50;

    const handleRun = async () => {
        if (!prompt.trim()) return;
        setLoading(true);
        setError(null);
        setResult(null);
        setPage(0);
        try {
            const res = await runFilterQuery(prompt, tokens);
            setResult(res);
            if (res.columns.length > 0) setSortCol(res.columns[0]);
        } catch (e: any) {
            setError(e.message || 'Query failed');
        } finally {
            setLoading(false);
        }
    };

    const handleKeyDown = (e: React.KeyboardEvent) => {
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) handleRun();
    };

    const handleSort = (col: string) => {
        if (sortCol === col) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
        else { setSortCol(col); setSortDir('asc'); }
    };

    const filteredRows = useMemo(() => {
        if (!result) return [];
        let rows = result.rows;
        if (search.trim()) {
            const q = search.toLowerCase();
            rows = rows.filter(row => row.some(v => String(v ?? '').toLowerCase().includes(q)));
        }
        if (sortCol) {
            const colIdx = result.columns.indexOf(sortCol);
            if (colIdx >= 0) {
                rows = [...rows].sort((a, b) => {
                    const va = a[colIdx] ?? '';
                    const vb = b[colIdx] ?? '';
                    const cmp = String(va).localeCompare(String(vb), undefined, { numeric: true });
                    return sortDir === 'asc' ? cmp : -cmp;
                });
            }
        }
        return rows;
    }, [result, search, sortCol, sortDir]);

    const pageRows = filteredRows.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
    const totalPages = Math.ceil(filteredRows.length / PAGE_SIZE);

    const exportCsv = () => {
        if (!result) return;
        const header = result.columns.join(',');
        const body = filteredRows.map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
        const blob = new Blob([header + '\n' + body], { type: 'text/csv' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `filter_results_${Date.now()}.csv`;
        a.click();
    };

    return (
        <div className="h-full flex flex-col gap-4 p-6">
            {/* Header */}
            <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center">
                    <Filter className="w-4 h-4 text-white" />
                </div>
                <div>
                    <h1 className="text-lg font-semibold text-gray-900">Query Builder</h1>
                    <p className="text-xs text-gray-500">Query workforce data using natural language with smart token autocomplete</p>
                </div>
            </div>

            {/* Prompt panel */}
            <div className="apple-card p-4 flex flex-col gap-3">
                <div className="flex items-center gap-2 text-xs text-gray-500">
                    <Info className="w-3.5 h-3.5" />
                    Type <span className="font-mono font-bold text-blue-600">$</span> for tables,
                    <span className="font-mono font-bold text-purple-600 ml-1">@</span> for columns,
                    <span className="font-mono font-bold text-green-600 ml-1">#</span> for values
                    <span className="ml-auto text-gray-400">Ctrl+Enter to run</span>
                </div>

                <div onKeyDown={handleKeyDown}>
                    <SmartPromptInput
                        value={prompt}
                        onChange={setPrompt}
                        onTokensChange={setTokens}
                        disabled={loading}
                        rows={3}
                    />
                </div>

                {/* Example prompts */}
                <div className="flex flex-wrap gap-2">
                    {EXAMPLE_PROMPTS.map((ex, i) => (
                        <button key={i} onClick={() => setPrompt(ex)}
                            className="text-xs px-2 py-1 rounded-lg bg-gray-50 hover:bg-gray-100 text-gray-600 border border-gray-200 transition-colors truncate max-w-xs">
                            {ex.length > 50 ? ex.slice(0, 50) + '…' : ex}
                        </button>
                    ))}
                </div>

                <div className="flex items-center justify-between">
                    <button
                        onClick={() => { setPrompt(''); setResult(null); setError(null); setTokens([]); }}
                        className="text-xs text-gray-400 hover:text-gray-600 flex items-center gap-1">
                        <X className="w-3 h-3" /> Clear
                    </button>
                    <button
                        onClick={handleRun}
                        disabled={loading || !prompt.trim()}
                        className="apple-button flex items-center gap-2 px-4 py-2 text-sm">
                        {loading
                            ? <><Loader2 className="w-4 h-4 animate-spin" /> Running…</>
                            : <><Play className="w-4 h-4" /> Run Filter</>}
                    </button>
                </div>
            </div>

            {/* Error */}
            <AnimatePresence>
                {error && (
                    <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
                        className="apple-card p-3 flex items-center gap-2 border-red-200 bg-red-50">
                        <AlertCircle className="w-4 h-4 text-red-500 flex-shrink-0" />
                        <span className="text-sm text-red-700">{error}</span>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Results */}
            <AnimatePresence>
                {result && (
                    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
                        className="apple-card flex-1 flex flex-col overflow-hidden">
                        {/* Results toolbar */}
                        <div className="flex items-center gap-3 p-3 border-b border-gray-100">
                            <span className="text-sm font-medium text-gray-700">
                                {filteredRows.length.toLocaleString()} rows
                                {filteredRows.length !== result.row_count && ` (of ${result.row_count})`}
                            </span>
                            {result.explanation && (
                                <span className="text-xs text-gray-400 flex-1 truncate">{result.explanation}</span>
                            )}
                            <div className="relative ml-auto">
                                <Search className="w-3.5 h-3.5 absolute left-2 top-1/2 -translate-y-1/2 text-gray-400" />
                                <input value={search} onChange={e => { setSearch(e.target.value); setPage(0); }}
                                    placeholder="Search results…"
                                    className="apple-input pl-7 pr-3 py-1.5 text-xs w-48" />
                            </div>
                            <button onClick={exportCsv}
                                className="flex items-center gap-1 text-xs px-2 py-1.5 rounded-lg bg-gray-50 hover:bg-gray-100 border border-gray-200 text-gray-600">
                                <Download className="w-3.5 h-3.5" /> CSV
                            </button>
                        </div>

                        {/* SQL pill */}
                        {result.sql_generated && (
                            <details className="px-3 py-1.5 border-b border-gray-100 text-xs">
                                <summary className="cursor-pointer text-gray-400 hover:text-gray-600 select-none">
                                    View generated SQL
                                </summary>
                                <pre className="mt-1 p-2 bg-gray-50 rounded-lg overflow-x-auto text-gray-700 leading-relaxed">
                                    {result.sql_generated}
                                </pre>
                            </details>
                        )}

                        {/* Table */}
                        <div className="flex-1 overflow-auto">
                            <table className="w-full text-sm border-collapse">
                                <thead className="bg-gray-50 sticky top-0 z-10">
                                    <tr>
                                        {result.columns.map(col => (
                                            <th key={col} onClick={() => handleSort(col)}
                                                className="px-3 py-2 text-left text-xs font-semibold text-gray-600 cursor-pointer hover:bg-gray-100 whitespace-nowrap select-none border-b border-gray-200">
                                                <div className="flex items-center gap-1">
                                                    {col}
                                                    {sortCol === col && (
                                                        sortDir === 'asc'
                                                            ? <ChevronUp className="w-3 h-3" />
                                                            : <ChevronDown className="w-3 h-3" />
                                                    )}
                                                </div>
                                            </th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody>
                                    {pageRows.map((row, ri) => (
                                        <tr key={ri} className="hover:bg-gray-50 border-b border-gray-100 last:border-0">
                                            {row.map((cell, ci) => (
                                                <td key={ci} className="px-3 py-1.5 text-gray-700 whitespace-nowrap max-w-xs truncate">
                                                    {cell === null || cell === undefined ? (
                                                        <span className="text-gray-300 italic">null</span>
                                                    ) : String(cell)}
                                                </td>
                                            ))}
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>

                        {/* Pagination */}
                        {totalPages > 1 && (
                            <div className="flex items-center justify-between px-3 py-2 border-t border-gray-100 text-xs text-gray-500">
                                <button onClick={() => setPage(p => Math.max(p - 1, 0))} disabled={page === 0}
                                    className="px-2 py-1 rounded hover:bg-gray-100 disabled:opacity-30">← Prev</button>
                                <span>Page {page + 1} of {totalPages}</span>
                                <button onClick={() => setPage(p => Math.min(p + 1, totalPages - 1))} disabled={page >= totalPages - 1}
                                    className="px-2 py-1 rounded hover:bg-gray-100 disabled:opacity-30">Next →</button>
                            </div>
                        )}
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
};

export default FilterBuilderView;

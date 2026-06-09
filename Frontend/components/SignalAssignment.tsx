import React, { useState, useEffect } from 'react';
import { db } from '../services/db';
import { Signal } from '../types';
import { listUsers } from '../services/apiService';
import { Search, Filter, Zap, Users, ArrowRight, CheckCircle2, CircleDashed, CheckSquare, Square, Briefcase, Loader2, AlertTriangle, AlertCircle, Database, FileText, PieChart } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

const SignalAssignment: React.FC = () => {
    const [signals, setSignals] = useState<Signal[]>([]);
    const [loading, setLoading] = useState(true);
    const [selectedSignalIds, setSelectedSignalIds] = useState<Set<string>>(new Set());
    const [selectedManager, setSelectedManager] = useState<string>('');
    const [filterType, setFilterType] = useState<'ALL' | 'UNASSIGNED' | 'ASSIGNED'>('ALL');
    const [searchTerm, setSearchTerm] = useState('');
    const [assigning, setAssigning] = useState(false);
    const [successMessage, setSuccessMessage] = useState('');
    const [managers, setManagers] = useState<{ id: string, name: string, role: string }[]>([]);

    // New state for slide-over detail view
    const [selectedSignalDetail, setSelectedSignalDetail] = useState<Signal | null>(null);

    useEffect(() => {
        fetchSignals();
        fetchManagers();
    }, []);

    const fetchManagers = async () => {
        try {
            const res = await listUsers();
            const m = res.users.filter((u: any) => u.role === 'MANAGER' || u.role === 'ADMIN');
            setManagers(m.map((u: any) => ({ id: u.id.toString(), name: u.display_name, role: u.role })));
        } catch (err) {
            console.error("Failed to load managers", err);
        }
    };

    const fetchSignals = async () => {
        setLoading(true);
        const data = await db.signals.getAll();
        setSignals(data);
        setLoading(false);
    };

    const filteredSignals = signals.filter(s => {
        const matchesSearch = s.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
            s.description.toLowerCase().includes(searchTerm.toLowerCase());
        const matchesFilter = filterType === 'ALL' ? true :
            filterType === 'UNASSIGNED' ? s.status === 'OPEN' :
                s.status !== 'OPEN';
        return matchesSearch && matchesFilter;
    });

    const toggleSelection = (id: string) => {
        const newSet = new Set(selectedSignalIds);
        if (newSet.has(id)) {
            newSet.delete(id);
        } else {
            newSet.add(id);
        }
        setSelectedSignalIds(newSet);
    };

    const toggleSelectAll = () => {
        if (selectedSignalIds.size === filteredSignals.length) {
            setSelectedSignalIds(new Set());
        } else {
            setSelectedSignalIds(new Set(filteredSignals.map(s => s.id)));
        }
    };

    const handleAssign = async () => {
        if (!selectedManager || selectedSignalIds.size === 0) return;
        setAssigning(true);
        try {
            await db.signals.assign(Array.from(selectedSignalIds), selectedManager);
            await fetchSignals();
            setSuccessMessage(`Dispatch successful: ${selectedSignalIds.size} signal(s) sent to ${selectedManager}`);
            setSelectedSignalIds(new Set());
            setSelectedManager('');
            setTimeout(() => setSuccessMessage(''), 3000);
        } catch (err: any) {
            setSuccessMessage(`Error: ${err.message || 'Assignment failed'}`);
        } finally {
            setAssigning(false);
        }
    };

    const handleReassign = async (signal: Signal, newManager: string) => {
        if (!newManager || newManager === signal.assignedTo) return;
        try {
            await db.signals.assign([signal.id], newManager);
            await fetchSignals();
            setSelectedSignalDetail(prev => prev ? { ...prev, assignedTo: newManager, status: 'ASSIGNED' } : prev);
            setSuccessMessage(`Reassigned ${signal.id} to ${newManager}`);
            setTimeout(() => setSuccessMessage(''), 3000);
        } catch (err: any) {
            setSuccessMessage(`Error: ${err.message || 'Reassignment failed'}`);
        }
    };

    const getSourceIcon = (source: string) => {
        if (source.includes('SAP')) return <Database className="w-3 h-3 mr-1" />;
        if (source.includes('Talent')) return <Users className="w-3 h-3 mr-1" />;
        if (source.includes('Workday')) return <Briefcase className="w-3 h-3 mr-1" />;
        if (source.includes('Jira')) return <FileText className="w-3 h-3 mr-1" />;
        if (source.includes('Salesforce')) return <PieChart className="w-3 h-3 mr-1" />;
        return <Zap className="w-3 h-3 mr-1" />;
    };

    const getSourceBadgeClass = (source: string) => {
        if (source.includes('SAP')) return 'bg-blue-50 text-blue-700 border-blue-200';
        if (source.includes('Talent')) return 'bg-purple-50 text-purple-700 border-purple-200';
        if (source.includes('Workday')) return 'bg-teal-50 text-teal-700 border-teal-200';
        if (source.includes('Jira')) return 'bg-orange-50 text-orange-700 border-orange-200';
        if (source.includes('Salesforce')) return 'bg-sky-50 text-sky-700 border-sky-200';
        return 'bg-slate-50 text-slate-600 border-slate-200';
    };

    return (
        <div className="space-y-5 pb-8 relative h-full">

            {/* Page Header */}
            <div className="flex items-center justify-between">
                <div>
                    <h2 className="text-base font-bold text-slate-800">Signal Dispatch</h2>
                    <p className="text-[11px] text-slate-400 mt-0.5">Route workforce signals to specific managers for resolution.</p>
                </div>
                <AnimatePresence>
                    {successMessage && (
                        <motion.div
                            initial={{ opacity: 0, y: -8 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -8 }}
                            className="bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3 text-emerald-800 text-[12px] font-semibold flex items-center"
                        >
                            <CheckCircle2 className="w-4 h-4 mr-2" /> {successMessage}
                        </motion.div>
                    )}
                </AnimatePresence>
            </div>

            {/* Toolbar */}
            <div className="bg-white rounded-xl border border-slate-200 px-4 py-3 flex items-center gap-3 flex-wrap sticky top-0 z-20">
                {/* Search */}
                <div className="relative">
                    <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                    <input
                        type="text"
                        placeholder="Search signals..."
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        className="pl-8 pr-3 py-2 text-[12.5px] bg-slate-50 border border-slate-200 rounded-lg text-slate-700 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-400 focus:border-blue-400 w-56"
                    />
                </div>

                {/* Filter tabs */}
                <div className="flex space-x-1 bg-slate-100 p-1 rounded-lg">
                    {(['ALL', 'UNASSIGNED', 'ASSIGNED'] as const).map(f => (
                        <button
                            key={f}
                            onClick={() => setFilterType(f)}
                            className={`px-3 py-1.5 rounded-md text-[11px] font-semibold transition-colors ${filterType === f ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                        >
                            {f.charAt(0) + f.slice(1).toLowerCase()}
                        </button>
                    ))}
                </div>

                <div className="flex-1" />

                {/* Manager select */}
                <select
                    value={selectedManager}
                    onChange={(e) => setSelectedManager(e.target.value)}
                    className="text-[12px] border border-slate-200 bg-white rounded-lg px-3 py-2 text-slate-700 focus:outline-none focus:ring-1 focus:ring-blue-400 min-w-[180px]"
                >
                    <option value="">Select Manager</option>
                    {managers.map(m => (
                        <option key={m.id} value={m.name}>{m.name} ({m.role})</option>
                    ))}
                </select>

                {/* Dispatch button */}
                <button
                    onClick={handleAssign}
                    disabled={selectedSignalIds.size === 0 || !selectedManager || assigning}
                    className="bg-blue-600 hover:bg-blue-700 text-white text-[12px] font-bold px-4 py-2 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center"
                >
                    {assigning ? (
                        <><Loader2 className="w-3.5 h-3.5 mr-2 animate-spin" /> Assigning...</>
                    ) : (
                        <><ArrowRight className="w-3.5 h-3.5 mr-2" /> Dispatch {selectedSignalIds.size > 0 ? `(${selectedSignalIds.size})` : ''}</>
                    )}
                </button>
            </div>

            {/* Signal Table */}
            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                {loading ? (
                    <div className="flex flex-col items-center justify-center py-20 text-slate-400">
                        <Loader2 className="w-7 h-7 animate-spin mb-3" />
                        <p className="text-[12px] font-medium">Loading workforce signals...</p>
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-left min-w-[750px]">
                            <thead className="bg-slate-50 border-b border-slate-200">
                                <tr>
                                    <th className="px-4 py-2.5 w-10">
                                        <button onClick={toggleSelectAll} className="text-slate-400 hover:text-slate-600 flex items-center justify-center">
                                            {selectedSignalIds.size > 0 && selectedSignalIds.size === filteredSignals.length
                                                ? <CheckSquare className="w-3.5 h-3.5 text-blue-600" />
                                                : <Square className="w-3.5 h-3.5" />}
                                        </button>
                                    </th>
                                    <th className="px-4 py-2.5 text-[10px] font-bold text-slate-400 uppercase tracking-wider text-left">SO ID</th>
                                    <th className="px-4 py-2.5 text-[10px] font-bold text-slate-400 uppercase tracking-wider text-left">Role / Dept</th>
                                    <th className="px-4 py-2.5 text-[10px] font-bold text-slate-400 uppercase tracking-wider text-left">Status</th>
                                    <th className="px-4 py-2.5 text-[10px] font-bold text-slate-400 uppercase tracking-wider text-left">Source</th>
                                    <th className="px-4 py-2.5 text-[10px] font-bold text-slate-400 uppercase tracking-wider text-left">Assigned To</th>
                                </tr>
                            </thead>
                            <tbody>
                                {filteredSignals.map(s => {
                                    const isSelected = selectedSignalIds.has(s.id);
                                    return (
                                        <tr
                                            key={s.id}
                                            onClick={() => setSelectedSignalDetail(s)}
                                            className={`border-b border-slate-100 hover:bg-slate-50/60 transition-colors cursor-pointer ${isSelected ? 'bg-blue-50/60 border-blue-100' : ''}`}
                                        >
                                            <td className="px-4 py-2.5" onClick={(e) => e.stopPropagation()}>
                                                <button
                                                    onClick={() => toggleSelection(s.id)}
                                                    className="flex items-center justify-center text-slate-400 hover:text-blue-600"
                                                >
                                                    {isSelected
                                                        ? <CheckSquare className="w-3.5 h-3.5 text-blue-600" />
                                                        : <Square className="w-3.5 h-3.5" />}
                                                </button>
                                            </td>
                                            <td className="px-4 py-2.5">
                                                <span className="text-[11.5px] text-slate-700 font-mono">{s.id}</span>
                                            </td>
                                            <td className="px-4 py-2.5">
                                                <p className="text-[11.5px] text-slate-700 font-semibold leading-tight">{s.demandData?.role || s.title}</p>
                                                <p className="text-[10px] text-slate-400 mt-0.5">{s.demandData?.department || ''}</p>
                                            </td>
                                            <td className="px-4 py-2.5">
                                                {s.status === 'OPEN' ? (
                                                    <span className="text-[9.5px] font-bold px-2 py-0.5 rounded border bg-blue-50 text-blue-700 border-blue-200 inline-flex items-center">
                                                        <CircleDashed className="w-2.5 h-2.5 mr-1" /> OPEN
                                                    </span>
                                                ) : s.status === 'ASSIGNED' ? (
                                                    <span className="text-[9.5px] font-bold px-2 py-0.5 rounded border bg-amber-50 text-amber-700 border-amber-200 inline-flex items-center">
                                                        <CheckCircle2 className="w-2.5 h-2.5 mr-1" /> ASSIGNED
                                                    </span>
                                                ) : s.status === 'IN_PROGRESS' ? (
                                                    <span className="text-[9.5px] font-bold px-2 py-0.5 rounded border bg-violet-50 text-violet-700 border-violet-200 inline-flex items-center">
                                                        <AlertTriangle className="w-2.5 h-2.5 mr-1" /> IN PROGRESS
                                                    </span>
                                                ) : (
                                                    <span className="text-[9.5px] font-bold px-2 py-0.5 rounded border bg-emerald-50 text-emerald-700 border-emerald-200 inline-flex items-center">
                                                        <CheckCircle2 className="w-2.5 h-2.5 mr-1" /> {s.status}
                                                    </span>
                                                )}
                                            </td>
                                            <td className="px-4 py-2.5">
                                                <span className={`text-[9px] font-bold uppercase px-1.5 py-0.5 rounded border inline-flex items-center ${getSourceBadgeClass(s.triggerSource)}`}>
                                                    {getSourceIcon(s.triggerSource)}
                                                    {s.triggerSource}
                                                </span>
                                            </td>
                                            <td className="px-4 py-2.5 text-[11.5px] text-slate-700">
                                                {s.assignedTo ? (
                                                    <div className="flex items-center space-x-2">
                                                        <div className="w-5 h-5 rounded-full bg-indigo-100 flex items-center justify-center text-indigo-600 text-[10px] font-bold shrink-0">
                                                            {s.assignedTo.charAt(0)}
                                                        </div>
                                                        <span>{s.assignedTo}</span>
                                                    </div>
                                                ) : (
                                                    <span className="text-slate-400 italic flex items-center text-[11px]">
                                                        <AlertCircle className="w-3 h-3 mr-1" /> Pending
                                                    </span>
                                                )}
                                            </td>
                                        </tr>
                                    );
                                })}
                                {filteredSignals.length === 0 && (
                                    <tr>
                                        <td colSpan={6} className="px-6 py-16 text-center">
                                            <div className="flex flex-col items-center text-slate-400">
                                                <Briefcase className="w-8 h-8 mb-3 opacity-30" />
                                                <p className="text-[12px] font-medium">No signals match your filters.</p>
                                            </div>
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                )}

                {/* Table footer */}
                <div className="px-4 py-2 border-t border-slate-100 bg-slate-50/60 flex justify-between items-center">
                    <span className="text-[10px] text-slate-400">Selected: <span className="font-bold text-slate-600">{selectedSignalIds.size}</span></span>
                    <span className="text-[10px] text-slate-400">Total: <span className="font-bold text-slate-600">{signals.length}</span></span>
                </div>
            </div>

            {/* Overlay */}
            <AnimatePresence>
                {selectedSignalDetail && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        onClick={() => setSelectedSignalDetail(null)}
                        className="fixed inset-0 bg-black/20 z-40"
                    />
                )}
            </AnimatePresence>

            {/* Signal Detail Slide-over */}
            <AnimatePresence>
                {selectedSignalDetail && (
                    <motion.div
                        initial={{ x: '100%' }}
                        animate={{ x: 0 }}
                        exit={{ x: '100%' }}
                        transition={{ type: 'spring', damping: 25, stiffness: 200 }}
                        className="fixed right-0 top-0 h-full w-[420px] bg-white border-l border-slate-200 shadow-2xl z-50 flex flex-col"
                    >
                        {/* Panel header */}
                        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                            <div className="flex-1 min-w-0 mr-3">
                                <div className="flex items-center space-x-2 mb-1">
                                    <span className={`text-[9px] font-bold uppercase px-1.5 py-0.5 rounded border inline-flex items-center ${getSourceBadgeClass(selectedSignalDetail.triggerSource)}`}>
                                        {getSourceIcon(selectedSignalDetail.triggerSource)}
                                        {selectedSignalDetail.triggerSource}
                                    </span>
                                    <span className="text-[10px] text-slate-400 font-mono">{selectedSignalDetail.id}</span>
                                </div>
                                <h3 className="text-[13px] font-bold text-slate-800 leading-snug truncate">
                                    {selectedSignalDetail.title}
                                </h3>
                            </div>
                            <button
                                onClick={() => setSelectedSignalDetail(null)}
                                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors shrink-0"
                            >
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>
                            </button>
                        </div>

                        {/* Panel body */}
                        <div className="flex-1 overflow-y-auto p-5 space-y-4">

                            {/* Description */}
                            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                                <div className="px-4 py-3 border-b border-slate-100">
                                    <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wide">Description</span>
                                </div>
                                <p className="px-4 py-3 text-[12px] text-slate-600 leading-relaxed">
                                    {selectedSignalDetail.description}
                                </p>
                            </div>

                            {/* SO Details */}
                            {selectedSignalDetail.demandData ? (
                                <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                                    <div className="px-4 py-3 border-b border-slate-100">
                                        <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wide">Service Order Details</span>
                                    </div>
                                    <div className="p-4 grid grid-cols-2 gap-3">
                                        {[
                                            { label: 'SO ID', value: selectedSignalDetail.demandData.so_id },
                                            { label: 'Department', value: selectedSignalDetail.demandData.department },
                                            { label: 'Project Manager', value: selectedSignalDetail.demandData.manager_name },
                                            { label: 'Role', value: selectedSignalDetail.demandData.role },
                                            { label: 'Primary Skill', value: selectedSignalDetail.demandData.primary_skill },
                                            { label: 'Quantity', value: selectedSignalDetail.demandData.quantity },
                                            { label: 'Priority', value: selectedSignalDetail.demandData.priority },
                                            { label: 'Experience', value: selectedSignalDetail.demandData.experience },
                                            { label: 'Location', value: selectedSignalDetail.demandData.location },
                                        ].map((item, idx) => (
                                            <div key={idx} className="bg-slate-50 rounded-lg p-3 border border-slate-100">
                                                <span className="block text-[10px] text-slate-400 font-bold uppercase tracking-wide mb-0.5">{item.label}</span>
                                                <span className="block text-[12px] text-slate-800 font-semibold">{item.value || 'N/A'}</span>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            ) : (
                                <div className="flex flex-col items-center justify-center py-10 text-slate-400 bg-slate-50 rounded-xl border border-slate-200 border-dashed">
                                    <Database className="w-8 h-8 mb-2 opacity-40" />
                                    <p className="text-[11px] font-medium">No extended demand data available.</p>
                                </div>
                            )}
                        </div>

                        {/* Panel footer — reassign */}
                        <div className="px-5 py-4 border-t border-slate-100 bg-slate-50/60 space-y-3">
                            <div className="flex items-center justify-between">
                                <div className="flex items-center gap-2">
                                    {selectedSignalDetail.status === 'OPEN' ? (
                                        <span className="text-[9.5px] font-bold px-2 py-0.5 rounded border bg-blue-50 text-blue-700 border-blue-200">OPEN</span>
                                    ) : selectedSignalDetail.status === 'ASSIGNED' ? (
                                        <span className="text-[9.5px] font-bold px-2 py-0.5 rounded border bg-amber-50 text-amber-700 border-amber-200">ASSIGNED</span>
                                    ) : selectedSignalDetail.status === 'IN_PROGRESS' ? (
                                        <span className="text-[9.5px] font-bold px-2 py-0.5 rounded border bg-violet-50 text-violet-700 border-violet-200">IN PROGRESS</span>
                                    ) : (
                                        <span className="text-[9.5px] font-bold px-2 py-0.5 rounded border bg-emerald-50 text-emerald-700 border-emerald-200">{selectedSignalDetail.status}</span>
                                    )}
                                    {selectedSignalDetail.assignedTo && (
                                        <span className="text-[11px] text-slate-500">→ <span className="font-bold text-slate-700">{selectedSignalDetail.assignedTo}</span></span>
                                    )}
                                </div>
                            </div>
                            {/* Assign / Reassign row */}
                            <div className="flex items-center gap-2">
                                <select
                                    defaultValue=""
                                    onChange={e => {
                                        if (e.target.value) {
                                            handleReassign(selectedSignalDetail, e.target.value);
                                            e.target.value = '';
                                        }
                                    }}
                                    className="flex-1 text-[11.5px] border border-slate-200 bg-white rounded-lg px-2.5 py-1.5 text-slate-700 focus:outline-none focus:ring-1 focus:ring-blue-400"
                                >
                                    <option value="">{selectedSignalDetail.assignedTo ? 'Reassign to…' : 'Assign to…'}</option>
                                    {managers.map(m => (
                                        <option key={m.id} value={m.name}>{m.name} ({m.role})</option>
                                    ))}
                                </select>
                            </div>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
};

export default SignalAssignment;

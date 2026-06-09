import React, { useState, useEffect } from 'react';
import { getRisEmployees } from '../services/apiService';
import { Search, Filter, Briefcase, DollarSign, Activity, Loader2, ChevronLeft, ChevronRight, X, User, Building, MapPin, Calendar, FolderKanban, Coffee, PieChart, Circle, CheckCircle2, BrainCircuit, Zap } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

// Raw representation from backend (pandas to_dict)
interface RisRecord {
    'Emplid': string | null;
    'Employee Name': string | null;
    'Employee Email ID': string | null;
    'Grade': string | null;
    'Employee Status': string | null;
    'Department ID': string | null;
    'SL/IND_CLUSTER': string | null;
    'SSL/POD': string | null;
    'PSSL': string | null;
    '% Allocation': number | null;
    'Total Allocation %': number | null;
    'Task Type': string | null;
    'Bench aging': number | null;
    'Past Experience': number | null;
    'Current Experience': number | null;
    'Total Experience': number | null;
    'Project Id': string | null;
    'Project Name': string | null;
    'Project Role': string | null;
    'Hire Date': string | null;
    'Location Category': string | null;
    'Country': string | null;
    'City': string | null;
    'TalentX  - Core Skill': string | null;
    'TalentX  Primary & Seconday Skills': string | null;
    'Seniority': string | null;
}

const safeStr = (val: any, fallback = 'N/A') => {
    if (val === null || val === undefined || val === '') return fallback;
    return String(val);
};

const EmployeeDirectory: React.FC = () => {
    const [employees, setEmployees] = useState<RisRecord[]>([]);
    const [loading, setLoading] = useState(true);
    const [searchTerm, setSearchTerm] = useState('');
    const [filterRole, setFilterRole] = useState('All');

    // Pagination State
    const [currentPage, setCurrentPage] = useState(1);
    const itemsPerPage = 50;

    // Detail View State
    const [selectedEmployee, setSelectedEmployee] = useState<RisRecord | null>(null);

    useEffect(() => {
        const fetchEmployees = async () => {
            setLoading(true);
            try {
                const data = await getRisEmployees();
                setEmployees(data.employees || []);
            } catch (err: any) {
                console.error("Failed to load RIS employees", err);
            } finally {
                setLoading(false);
            }
        };
        fetchEmployees();
    }, []);

    const roles = ['All', ...Array.from(new Set(employees.map(e => safeStr(e['Project Role'])))).filter(r => r !== 'N/A')];

    const filteredEmployees = employees.filter(emp => {
        const nameStr = safeStr(emp['Employee Name']).toLowerCase();
        const idStr = safeStr(emp['Emplid']).toLowerCase();
        const emailStr = safeStr(emp['Employee Email ID']).toLowerCase();

        const searchLow = searchTerm.toLowerCase();
        const matchesSearch = nameStr.includes(searchLow) || idStr.includes(searchLow) || emailStr.includes(searchLow);

        const matchesRole = filterRole === 'All' || safeStr(emp['Project Role']) === filterRole;

        return matchesSearch && matchesRole;
    });

    // Pagination Logic
    const totalPages = Math.ceil(filteredEmployees.length / itemsPerPage);
    const paginatedEmployees = filteredEmployees.slice(
        (currentPage - 1) * itemsPerPage,
        currentPage * itemsPerPage
    );

    const handlePageChange = (newPage: number) => {
        if (newPage >= 1 && newPage <= totalPages) {
            setCurrentPage(newPage);
        }
    };

    const getAllocBadgeClasses = (alloc: number, isBench: boolean) => {
        if (isBench) return 'bg-sky-50 text-sky-700 border-sky-200';
        if (alloc >= 80) return 'bg-green-50 text-green-700 border-green-200';
        if (alloc >= 40) return 'bg-amber-50 text-amber-700 border-amber-200';
        return 'bg-red-50 text-red-600 border-red-200';
    };

    const getTalentXSkills = (emp: RisRecord) => {
        const core = safeStr(emp['TalentX  - Core Skill'], '');
        const primSec = safeStr(emp['TalentX  Primary & Seconday Skills'], '');

        let skills: string[] = [];
        if (core && core !== 'N/A') skills.push(core);
        if (primSec && primSec !== 'N/A') {
            skills = skills.concat(primSec.split(',').map(s => s.trim()).filter(Boolean));
        }
        // Return unique skills or empty
        return Array.from(new Set(skills)).filter(Boolean);
    };

    return (
        <div className="space-y-5 pb-8 relative h-full">

            {/* Page Header */}
            <div className="flex items-center justify-between">
                <div>
                    <h2 className="text-base font-bold text-slate-800">RIS</h2>
                    <p className="text-[11px] text-slate-400 mt-0.5">ITC Infotech Resource Information System</p>
                </div>
                <div className="flex items-center space-x-2">
                    <span className="bg-white border border-slate-200 text-slate-600 px-3 py-1.5 rounded-lg text-[11px] font-bold flex items-center">
                        <User size={11} className="mr-1.5" />
                        Total: {employees.length}
                    </span>
                    <span className="bg-green-50 border border-green-200 text-green-700 px-3 py-1.5 rounded-lg text-[11px] font-bold flex items-center">
                        <CheckCircle2 size={11} className="mr-1.5" />
                        Allocated: {employees.filter(e => (e['Total Allocation %'] || 0) > 0).length}
                    </span>
                    <span className="bg-sky-50 border border-sky-200 text-sky-700 px-3 py-1.5 rounded-lg text-[11px] font-bold flex items-center">
                        <Coffee size={11} className="mr-1.5" />
                        Bench: {employees.filter(e => (e['Total Allocation %'] || 0) === 0).length}
                    </span>
                </div>
            </div>

            {/* Toolbar */}
            <div className="flex flex-col md:flex-row gap-3 items-start md:items-center justify-between">
                <div className="relative w-full md:w-80">
                    <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                    <input
                        type="text"
                        placeholder="Search EmplID, Name, Email..."
                        value={searchTerm}
                        onChange={(e) => { setSearchTerm(e.target.value); setCurrentPage(1); }}
                        className="pl-8 pr-3 py-2 text-[12.5px] bg-slate-50 border border-slate-200 rounded-lg w-full focus:outline-none focus:ring-1 focus:ring-blue-300"
                    />
                </div>

                <div className="flex items-center space-x-2 overflow-x-auto no-scrollbar">
                    <Filter className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                    <div className="flex space-x-1.5">
                        {roles.slice(0, 6).map(role => (
                            <button
                                key={role}
                                onClick={() => { setFilterRole(role); setCurrentPage(1); }}
                                className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-all whitespace-nowrap border ${filterRole === role
                                        ? 'bg-blue-600 text-white border-blue-600'
                                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                                    }`}
                            >
                                {role}
                            </button>
                        ))}
                    </div>
                </div>
            </div>

            {/* Table */}
            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden flex flex-col min-h-[500px]">
                {loading ? (
                    <div className="flex flex-col items-center justify-center flex-1 text-slate-400 py-20">
                        <Loader2 className="w-7 h-7 animate-spin mb-3" />
                        <p className="text-[12px] font-medium">Loading RIS Database...</p>
                    </div>
                ) : (
                    <>
                        <div className="overflow-x-auto flex-1">
                            <table className="w-full text-left border-collapse">
                                <thead className="bg-slate-50 border-b border-slate-200">
                                    <tr>
                                        <th className="px-4 py-2.5 text-[10px] font-bold text-slate-400 uppercase tracking-wider text-left w-24">Empl ID</th>
                                        <th className="px-4 py-2.5 text-[10px] font-bold text-slate-400 uppercase tracking-wider text-left">Name / Email</th>
                                        <th className="px-4 py-2.5 text-[10px] font-bold text-slate-400 uppercase tracking-wider text-left">Grade</th>
                                        <th className="px-4 py-2.5 text-[10px] font-bold text-slate-400 uppercase tracking-wider text-left">Dept</th>
                                        <th className="px-4 py-2.5 text-[10px] font-bold text-slate-400 uppercase tracking-wider text-left">Cluster</th>
                                        <th className="px-4 py-2.5 text-[10px] font-bold text-slate-400 uppercase tracking-wider text-left">Alloc %</th>
                                        <th className="px-4 py-2.5 text-[10px] font-bold text-slate-400 uppercase tracking-wider text-left">Bench Status</th>
                                        <th className="px-4 py-2.5 text-[10px] font-bold text-slate-400 uppercase tracking-wider text-left">Skills</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {paginatedEmployees.length > 0 ? (
                                        paginatedEmployees.map((emp, idx) => {
                                            const alloc = emp['Total Allocation %'] || 0;
                                            const projName = safeStr(emp['Project Name']);
                                            const isBench = projName.toLowerCase() === 'bench' || emp['Task Type'] === 'NE' || alloc === 0;
                                            const allocBadgeClasses = getAllocBadgeClasses(alloc, isBench);
                                            const skills = getTalentXSkills(emp).slice(0, 2);

                                            return (
                                                <tr
                                                    key={idx}
                                                    onClick={() => setSelectedEmployee(emp)}
                                                    className="border-b border-slate-100 hover:bg-slate-50/60 transition-colors cursor-pointer"
                                                >
                                                    <td className="px-4 py-2.5 text-[11.5px] text-slate-700">
                                                        <span className="font-mono text-[10.5px] text-slate-500">{safeStr(emp['Emplid'])}</span>
                                                    </td>
                                                    <td className="px-4 py-2.5 text-[11.5px] text-slate-700">
                                                        <p className="font-semibold text-slate-800 text-[11.5px]">{safeStr(emp['Employee Name'])}</p>
                                                        <p className="text-[10px] text-slate-400">{safeStr(emp['Employee Email ID'])}</p>
                                                    </td>
                                                    <td className="px-4 py-2.5 text-[11.5px] text-slate-700">
                                                        <span className="text-[9.5px] font-bold px-2 py-0.5 rounded border bg-slate-50 text-slate-600 border-slate-200">
                                                            {safeStr(emp['Grade'])}
                                                        </span>
                                                    </td>
                                                    <td className="px-4 py-2.5 text-[11.5px] text-slate-700">
                                                        {safeStr(emp['Department ID'])}
                                                    </td>
                                                    <td className="px-4 py-2.5 text-[11.5px] text-slate-700 max-w-[120px] truncate" title={safeStr(emp['SL/IND_CLUSTER'])}>
                                                        {safeStr(emp['SL/IND_CLUSTER'])}
                                                    </td>
                                                    <td className="px-4 py-2.5 text-[11.5px] text-slate-700">
                                                        <div className="flex items-center space-x-2">
                                                            <div className="w-16 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                                                                <div
                                                                    className={`h-full rounded-full ${isBench ? 'bg-sky-400' : alloc >= 80 ? 'bg-green-500' : alloc >= 40 ? 'bg-amber-400' : 'bg-red-400'}`}
                                                                    style={{ width: `${Math.min(alloc, 100)}%` }}
                                                                />
                                                            </div>
                                                            <span className="text-[11px] font-semibold text-slate-600">{alloc}%</span>
                                                        </div>
                                                    </td>
                                                    <td className="px-4 py-2.5 text-[11.5px] text-slate-700">
                                                        {isBench ? (
                                                            <span className={`inline-flex items-center text-[9.5px] font-bold px-2 py-0.5 rounded border ${allocBadgeClasses}`}>
                                                                <Coffee className="w-2.5 h-2.5 mr-1" />
                                                                Bench
                                                            </span>
                                                        ) : (
                                                            <span className={`inline-flex items-center text-[9.5px] font-bold px-2 py-0.5 rounded border ${allocBadgeClasses}`}>
                                                                <Activity className="w-2.5 h-2.5 mr-1" />
                                                                Active
                                                            </span>
                                                        )}
                                                    </td>
                                                    <td className="px-4 py-2.5 text-[11.5px] text-slate-700">
                                                        <div className="flex flex-wrap gap-1">
                                                            {skills.length > 0 ? skills.map((s, i) => (
                                                                <span key={i} className="text-[9px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 border border-slate-200">
                                                                    {s}
                                                                </span>
                                                            )) : (
                                                                <span className="text-[10px] text-slate-300 italic">—</span>
                                                            )}
                                                        </div>
                                                    </td>
                                                </tr>
                                            );
                                        })
                                    ) : (
                                        <tr>
                                            <td colSpan={8} className="px-6 py-12 text-center text-slate-400 text-[12px]">
                                                No records found.
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>

                        {/* Pagination */}
                        <div className="px-4 py-3 border-t border-slate-100 flex items-center justify-between">
                            <span className="text-[11px] text-slate-400">
                                Showing {filteredEmployees.length === 0 ? 0 : (currentPage - 1) * itemsPerPage + 1}–{Math.min(currentPage * itemsPerPage, filteredEmployees.length)} of {filteredEmployees.length}
                            </span>
                            <div className="flex items-center space-x-1">
                                <button
                                    onClick={() => handlePageChange(currentPage - 1)}
                                    disabled={currentPage === 1}
                                    className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40"
                                >
                                    <ChevronLeft className="w-3.5 h-3.5 text-slate-600" />
                                </button>
                                <span className="px-2 text-[11px] text-slate-500 font-semibold">
                                    {currentPage} / {totalPages || 1}
                                </span>
                                <button
                                    onClick={() => handlePageChange(currentPage + 1)}
                                    disabled={currentPage === totalPages || totalPages === 0}
                                    className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40"
                                >
                                    <ChevronRight className="w-3.5 h-3.5 text-slate-600" />
                                </button>
                            </div>
                        </div>
                    </>
                )}
            </div>

            {/* Slide-Over Detail Panel */}
            <AnimatePresence>
                {selectedEmployee && (
                    <>
                        {/* Backdrop */}
                        <motion.div
                            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                            onClick={() => setSelectedEmployee(null)}
                            className="fixed inset-0 bg-black/20 z-40"
                        />

                        {/* Panel */}
                        <motion.div
                            initial={{ x: "100%" }} animate={{ x: 0 }} exit={{ x: "100%" }}
                            transition={{ type: "spring", stiffness: 300, damping: 30 }}
                            className="fixed right-0 top-0 h-full w-[480px] bg-white border-l border-slate-200 shadow-2xl z-50 flex flex-col"
                        >
                            {/* Panel Header */}
                            <div className="px-5 py-4 border-b border-slate-100 flex items-center space-x-3">
                                <div className="w-9 h-9 rounded-full bg-blue-100 flex items-center justify-center text-blue-700 text-sm font-bold border border-blue-200 shrink-0">
                                    {safeStr(selectedEmployee['Employee Name']).charAt(0)}
                                </div>
                                <div className="flex-1 min-w-0">
                                    <h2 className="text-sm font-bold text-slate-800 truncate">{safeStr(selectedEmployee['Employee Name'])}</h2>
                                    <p className="text-[10.5px] text-slate-400 font-mono">ID: {safeStr(selectedEmployee['Emplid'])}</p>
                                </div>
                                <button
                                    onClick={() => setSelectedEmployee(null)}
                                    className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 transition-colors shrink-0"
                                >
                                    <X className="w-4 h-4" />
                                </button>
                            </div>

                            {/* Panel Body */}
                            <div className="flex-1 overflow-y-auto p-5 space-y-5">

                                {/* Status badges row */}
                                <div className="flex items-center space-x-2 flex-wrap gap-y-1.5">
                                    <span className="text-[9.5px] font-bold px-2 py-0.5 rounded border bg-blue-50 text-blue-700 border-blue-200">
                                        {safeStr(selectedEmployee['Grade'])}
                                    </span>
                                    <span className="text-[9.5px] font-bold px-2 py-0.5 rounded border bg-emerald-50 text-emerald-700 border-emerald-200">
                                        {safeStr(selectedEmployee['Employee Status'])}
                                    </span>
                                    {safeStr(selectedEmployee['Seniority']) !== 'N/A' && (
                                        <span className="text-[9.5px] font-bold px-2 py-0.5 rounded border bg-violet-50 text-violet-700 border-violet-200">
                                            {safeStr(selectedEmployee['Seniority'])}
                                        </span>
                                    )}
                                </div>

                                {/* General Info */}
                                <div className="bg-slate-50 rounded-xl p-4 space-y-3">
                                    <div className="flex items-center space-x-1.5 mb-1">
                                        <User className="w-3.5 h-3.5 text-slate-400" />
                                        <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">General Info</p>
                                    </div>
                                    <div className="grid grid-cols-2 gap-3">
                                        <div>
                                            <p className="text-[9.5px] font-bold text-slate-400 uppercase tracking-wider">Email</p>
                                            <p className="text-[12px] font-semibold text-slate-800 truncate">{safeStr(selectedEmployee['Employee Email ID'])}</p>
                                        </div>
                                        <div>
                                            <p className="text-[9.5px] font-bold text-slate-400 uppercase tracking-wider">Hire Date</p>
                                            <p className="text-[12px] font-semibold text-slate-800">{safeStr(selectedEmployee['Hire Date'])}</p>
                                        </div>
                                        <div>
                                            <p className="text-[9.5px] font-bold text-slate-400 uppercase tracking-wider">Department ID</p>
                                            <p className="text-[12px] font-semibold text-slate-800">{safeStr(selectedEmployee['Department ID'])}</p>
                                        </div>
                                        <div>
                                            <p className="text-[9.5px] font-bold text-slate-400 uppercase tracking-wider">Service Line</p>
                                            <p className="text-[12px] font-semibold text-slate-800">{safeStr(selectedEmployee['SL/IND_CLUSTER'])}</p>
                                        </div>
                                        <div>
                                            <p className="text-[9.5px] font-bold text-slate-400 uppercase tracking-wider">Sub Service Line</p>
                                            <p className="text-[12px] font-semibold text-slate-800">{safeStr(selectedEmployee['SSL/POD'])}</p>
                                        </div>
                                        <div>
                                            <p className="text-[9.5px] font-bold text-slate-400 uppercase tracking-wider">PSSL</p>
                                            <p className="text-[12px] font-semibold text-slate-800">{safeStr(selectedEmployee['PSSL'])}</p>
                                        </div>
                                    </div>
                                </div>

                                {/* Skills & TalentX */}
                                <div className="bg-slate-50 rounded-xl p-4 space-y-3">
                                    <div className="flex items-center justify-between mb-1">
                                        <div className="flex items-center space-x-1.5">
                                            <BrainCircuit className="w-3.5 h-3.5 text-slate-400" />
                                            <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Skills & TalentX</p>
                                        </div>
                                        <span className="inline-flex items-center text-[9px] font-bold px-1.5 py-0.5 rounded border bg-violet-50 text-violet-700 border-violet-200">
                                            <Zap className="w-2.5 h-2.5 mr-0.5" />
                                            TalentX
                                        </span>
                                    </div>
                                    <div className="grid grid-cols-2 gap-3">
                                        <div>
                                            <p className="text-[9.5px] font-bold text-slate-400 uppercase tracking-wider">Core Skill</p>
                                            <p className="text-[12px] font-semibold text-slate-800">{safeStr(selectedEmployee['TalentX  - Core Skill'])}</p>
                                        </div>
                                        <div>
                                            <p className="text-[9.5px] font-bold text-slate-400 uppercase tracking-wider">Seniority</p>
                                            <p className="text-[12px] font-semibold text-slate-800">{safeStr(selectedEmployee['Seniority'])}</p>
                                        </div>
                                    </div>
                                    <div>
                                        <p className="text-[9.5px] font-bold text-slate-400 uppercase tracking-wider mb-2">All Skills</p>
                                        <div className="flex flex-wrap gap-1.5">
                                            {getTalentXSkills(selectedEmployee).length > 0 ? (
                                                getTalentXSkills(selectedEmployee).map((skill, index) => (
                                                    <span key={index} className="px-2.5 py-1 bg-white text-slate-700 text-[10.5px] font-semibold rounded-lg border border-slate-200">
                                                        {skill}
                                                    </span>
                                                ))
                                            ) : (
                                                <span className="text-slate-400 text-[11px] italic">No skills on record</span>
                                            )}
                                        </div>
                                    </div>
                                </div>

                                {/* Project Details */}
                                <div className="bg-slate-50 rounded-xl p-4 space-y-3">
                                    <div className="flex items-center space-x-1.5 mb-1">
                                        <FolderKanban className="w-3.5 h-3.5 text-slate-400" />
                                        <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Project Details</p>
                                    </div>
                                    <div className="grid grid-cols-2 gap-3">
                                        <div className="col-span-2">
                                            <p className="text-[9.5px] font-bold text-slate-400 uppercase tracking-wider">Project Name</p>
                                            <p className={`text-[12px] font-semibold flex items-center ${safeStr(selectedEmployee['Project Name']).toLowerCase() === 'bench' ? 'text-sky-700' : 'text-slate-800'}`}>
                                                {safeStr(selectedEmployee['Project Name']).toLowerCase() === 'bench' && <Coffee size={11} className="mr-1.5" />}
                                                {safeStr(selectedEmployee['Project Name'])}
                                            </p>
                                        </div>
                                        <div>
                                            <p className="text-[9.5px] font-bold text-slate-400 uppercase tracking-wider">Project ID</p>
                                            <p className="text-[12px] font-semibold text-slate-800 font-mono">{safeStr(selectedEmployee['Project Id'])}</p>
                                        </div>
                                        <div>
                                            <p className="text-[9.5px] font-bold text-slate-400 uppercase tracking-wider">Task Type</p>
                                            <p className="text-[12px] font-semibold text-slate-800">{safeStr(selectedEmployee['Task Type'])}</p>
                                        </div>
                                        <div className="col-span-2">
                                            <p className="text-[9.5px] font-bold text-slate-400 uppercase tracking-wider">Project Role</p>
                                            <p className="text-[12px] font-semibold text-slate-800">{safeStr(selectedEmployee['Project Role'])}</p>
                                        </div>
                                        <div>
                                            <p className="text-[9.5px] font-bold text-slate-400 uppercase tracking-wider">Allocation</p>
                                            <div className="flex items-center space-x-2 mt-0.5">
                                                <div className="w-20 h-1.5 bg-slate-200 rounded-full overflow-hidden">
                                                    <div
                                                        className={`h-full rounded-full ${(selectedEmployee['Total Allocation %'] || 0) === 0 ? 'bg-sky-400' : (selectedEmployee['Total Allocation %'] || 0) >= 80 ? 'bg-green-500' : (selectedEmployee['Total Allocation %'] || 0) >= 40 ? 'bg-amber-400' : 'bg-red-400'}`}
                                                        style={{ width: `${Math.min(selectedEmployee['Total Allocation %'] || 0, 100)}%` }}
                                                    />
                                                </div>
                                                <span className="text-[12px] font-semibold text-slate-800">{selectedEmployee['Total Allocation %'] || 0}%</span>
                                            </div>
                                        </div>
                                        <div>
                                            <p className="text-[9.5px] font-bold text-slate-400 uppercase tracking-wider">Bench Aging</p>
                                            <p className="text-[12px] font-semibold text-slate-800">
                                                {selectedEmployee['Bench aging'] != null ? `${selectedEmployee['Bench aging']} days` : 'N/A'}
                                            </p>
                                        </div>
                                    </div>
                                </div>

                                {/* Experience & Location */}
                                <div className="bg-slate-50 rounded-xl p-4 space-y-3">
                                    <div className="flex items-center space-x-1.5 mb-1">
                                        <MapPin className="w-3.5 h-3.5 text-slate-400" />
                                        <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Experience & Location</p>
                                    </div>
                                    <div className="grid grid-cols-2 gap-3">
                                        <div>
                                            <p className="text-[9.5px] font-bold text-slate-400 uppercase tracking-wider">Total Exp.</p>
                                            <p className="text-[12px] font-semibold text-slate-800">{selectedEmployee['Total Experience'] ?? 'N/A'} yrs</p>
                                        </div>
                                        <div>
                                            <p className="text-[9.5px] font-bold text-slate-400 uppercase tracking-wider">Current Exp.</p>
                                            <p className="text-[12px] font-semibold text-slate-800">{selectedEmployee['Current Experience'] ?? 'N/A'} yrs</p>
                                        </div>
                                        <div>
                                            <p className="text-[9.5px] font-bold text-slate-400 uppercase tracking-wider">Past Exp.</p>
                                            <p className="text-[12px] font-semibold text-slate-800">{selectedEmployee['Past Experience'] ?? 'N/A'} yrs</p>
                                        </div>
                                        <div>
                                            <p className="text-[9.5px] font-bold text-slate-400 uppercase tracking-wider">Location</p>
                                            <p className="text-[12px] font-semibold text-slate-800">{safeStr(selectedEmployee['City'])}</p>
                                        </div>
                                        <div>
                                            <p className="text-[9.5px] font-bold text-slate-400 uppercase tracking-wider">Country</p>
                                            <p className="text-[12px] font-semibold text-slate-800">{safeStr(selectedEmployee['Country'])}</p>
                                        </div>
                                        <div>
                                            <p className="text-[9.5px] font-bold text-slate-400 uppercase tracking-wider">Location Category</p>
                                            <p className="text-[12px] font-semibold text-slate-800">{safeStr(selectedEmployee['Location Category'])}</p>
                                        </div>
                                    </div>
                                </div>

                            </div>
                        </motion.div>
                    </>
                )}
            </AnimatePresence>
        </div>
    );
};

export default EmployeeDirectory;

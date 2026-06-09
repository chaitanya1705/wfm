import React, { useState, useEffect } from 'react';
import { db } from '../services/db';
import { UserRole, User, ApprovalRequest, EmployeeProfile } from '../types';
import { Check, X, AlertOctagon, ChevronDown, Activity, DollarSign, Briefcase, ShieldAlert, Lock, Loader2, UserPlus, UserCircle, Users, GraduationCap, Download } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

interface ApprovalsProps {
  user: User;
}

const Approvals: React.FC<ApprovalsProps> = ({ user }) => {
  const [approvals, setApprovals] = useState<ApprovalRequest[]>([]);
  const [employees, setEmployees] = useState<EmployeeProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  // State for Admin Override selection
  const [overrideCandidateId, setOverrideCandidateId] = useState<string | null>(null);

  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      const [approvalData, employeeData] = await Promise.all([
        db.approvals.getAll(),
        db.employees.getAll()
      ]);
      setApprovals(approvalData);
      setEmployees(employeeData);
      setLoading(false);
    };
    fetchData();
  }, []);

  const isAdmin = user.role === UserRole.ADMIN;
  const isManager = user.role === UserRole.MANAGER;

  const toggleExpand = (id: string) => {
    setExpandedId(expandedId === id ? null : id);
    setOverrideCandidateId(null); // Reset selection on toggle
  };

  const handleAction = async (id: string, action: 'APPROVED' | 'REJECTED' | 'ESCALATED') => {
    const req = approvals.find(r => r.id === id);
    // Use override name if selected, otherwise keep original
    const finalCandidateName = overrideCandidateId
      ? employees.find(e => e.id === overrideCandidateId)?.name
      : req?.candidateName;

    // Optimistic Update
    setApprovals(prev => prev.map(r =>
      r.id === id ? { ...r, status: action, candidateName: finalCandidateName } : r
    ));
    setExpandedId(null);
    setOverrideCandidateId(null);

    // DB Update
    await db.approvals.updateStatus(id, action, finalCandidateName);
  };

  const getEmployeeDetails = (req: ApprovalRequest) => {
    // If Admin selected an override, show that employee. Otherwise show the requested candidate.
    if (isAdmin && overrideCandidateId && expandedId === req.id) {
      return employees.find(e => e.id === overrideCandidateId) || employees[0];
    }
    return employees.find(e => e.name === req.candidateName) || employees[0] ||
      { name: 'Unknown', projectRole: 'N/A', avatar: '', percentAllocation: 0, costRate: 0 } as EmployeeProfile;
  };

  const downloadCSV = (shortlist: any[]) => {
    if (!shortlist || shortlist.length === 0) return;
    const headers = ['Name', 'Role', 'Score', 'Location'];
    const rows = shortlist.map(item => [item.name, item.role, item.score, item.location].map(val => `"${val}"`).join(','));
    const csvContent = "data:text/csv;charset=utf-8," + [headers.join(','), ...rows].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", "AI_Shortlist.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // STRICT VIEW FILTERING
  // Managers see PENDING.
  // Admins see ESCALATED.
  const visibleApprovals = approvals.filter(req => {
    if (isAdmin) return req.status === 'ESCALATED';
    if (isManager) return req.status === 'PENDING' && req.assignedTo === user.name;
    return false;
  });

  return (
    <div className="space-y-6 pb-20">
      <div className="flex justify-between items-center">
        <div>
          <h2 className="text-3xl font-bold tracking-tight text-gray-900">
            {isAdmin ? 'Admin Governance' : 'Manager Approvals'}
          </h2>
          <p className="text-gray-500 mt-1 font-medium">
            {isAdmin
              ? 'Review escalated requests. You may override assignments before final approval.'
              : 'Execute standard requests or escalate high-risk items.'}
          </p>
        </div>
        {loading && <div className="flex items-center text-xs text-gray-400"><Loader2 className="w-3 h-3 animate-spin mr-1" /> Syncing...</div>}
      </div>

      <div className="space-y-4">
        {loading ? (
          <div className="flex justify-center p-12"><Loader2 className="w-8 h-8 animate-spin text-gray-300" /></div>
        ) : visibleApprovals.length === 0 ? (
          <div className="apple-card p-10 flex flex-col items-center justify-center text-gray-400">
            <div className="w-16 h-16 bg-gray-50 rounded-full flex items-center justify-center mb-4">
              <Check className="w-8 h-8 text-green-500 opacity-50" />
            </div>
            <p className="text-lg font-medium">All Caught Up</p>
            <p className="text-sm">No {isAdmin ? 'escalated' : 'pending'} items in your queue.</p>
          </div>
        ) : (
          visibleApprovals.map((req) => {
            const isExpanded = expandedId === req.id;
            const employee = getEmployeeDetails(req);

            const showEscalate = isManager && req.status === 'PENDING';
            const showDirectExecute = isManager && req.status === 'PENDING';
            const showFinalApprove = isAdmin && req.status === 'ESCALATED';
            const showReject = true;

            return (
              <motion.div
                layout
                key={req.id}
                className={`apple-card overflow-hidden transition-all duration-300 ${isExpanded ? 'ring-2 ring-blue-500/30 shadow-xl' : 'hover:shadow-md'}`}
              >
                {/* Main Row */}
                <div
                  onClick={() => toggleExpand(req.id)}
                  className="p-6 cursor-pointer flex flex-col md:flex-row md:items-center justify-between gap-4"
                >
                  <div className="flex-1">
                    <div className="flex items-center space-x-3 mb-2">
                      <span className={`inline-flex items-center px-2.5 py-1 text-[10px] font-bold rounded-full uppercase tracking-wide
                         ${req.type === 'STAFFING' ? 'bg-blue-50 text-blue-600' :
                          req.type === 'HIRING' ? 'bg-purple-50 text-purple-600' : 'bg-orange-50 text-orange-600'}
                       `}>
                        {req.type === 'STAFFING' && <Users className="w-3 h-3 mr-1" />}
                        {req.type === 'HIRING' && <UserPlus className="w-3 h-3 mr-1" />}
                        {req.type === 'TRAINING' && <GraduationCap className="w-3 h-3 mr-1" />}
                        {req.type}
                      </span>
                      <span className={`flex items-center text-xs font-bold
                          ${req.riskLevel === 'HIGH' ? 'text-red-600' : req.riskLevel === 'MEDIUM' ? 'text-amber-600' : 'text-gray-500'}
                       `}>
                        <AlertOctagon className="w-3.5 h-3.5 mr-1" />
                        {req.riskLevel} RISK
                      </span>
                      {isAdmin && <span className="text-[10px] font-bold bg-amber-100 text-amber-700 px-2 py-0.5 rounded flex items-center"><Lock className="w-3 h-3 mr-1" /> ESCALATED</span>}
                    </div>

                    <h3 className="text-lg font-bold text-gray-900">{req.description}</h3>

                    <div className="mt-2 text-sm text-gray-500 flex items-center space-x-4 font-medium">
                      <span>From: {req.requester}</span>
                      {/* Show Assigned To if applicable */}
                      {req.assignedTo && (
                        <span className="flex items-center text-blue-600 bg-blue-50 px-2 py-0.5 rounded">
                          <UserCircle className="w-3 h-3 mr-1" /> Assigned: {req.assignedTo}
                        </span>
                      )}
                      <span className={req.impact.includes('-') ? 'text-red-600' : 'text-green-600'}>
                        {req.impact}
                      </span>
                    </div>
                  </div>

                  {/* Icon */}
                  <div className="flex items-center space-x-6">
                    <div className="flex items-center text-gray-400">
                      <span className="text-xs font-semibold mr-2">{isExpanded ? 'Hide Details' : 'View Details'}</span>
                      <ChevronDown className={`w-5 h-5 transform transition-transform duration-300 ${isExpanded ? 'rotate-180' : ''}`} />
                    </div>
                  </div>
                </div>

                {/* Expanded Details Panel */}
                <AnimatePresence>
                  {isExpanded && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      className="border-t border-gray-100 bg-gray-50/50"
                    >
                      <div className="p-8 grid grid-cols-1 md:grid-cols-2 gap-8">
                        {/* Agent Reasoning */}
                        <div>
                          <h4 className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-4">AI Reasoning</h4>
                          <div className="p-5 bg-white rounded-2xl border border-gray-100 text-sm text-gray-600 leading-relaxed shadow-sm">
                            <div className="flex items-center mb-3 text-blue-600 text-xs font-bold">
                              <Activity className="w-4 h-4 mr-2" /> Context Analysis
                            </div>
                            {req.agentReasoning}
                          </div>

                          {req.shortlist && req.shortlist.length > 0 && (
                            <div className="mt-4">
                              <button
                                onClick={(e) => { e.stopPropagation(); downloadCSV(req.shortlist!); }}
                                className="text-xs flex items-center text-blue-600 hover:text-blue-800 font-bold bg-blue-50 px-3 py-1.5 rounded-md transition-colors border border-blue-100 shadow-sm"
                              >
                                <Download className="w-3.5 h-3.5 mr-1.5" /> Export Recommended Shortlist (CSV)
                              </button>
                            </div>
                          )}

                          {/* Admin Assignee Override */}
                          {isAdmin && (
                            <div className="mt-6">
                              <h4 className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-2 flex items-center">
                                <UserPlus className="w-4 h-4 mr-2" />
                                Override Assignee
                              </h4>
                              <select
                                className="apple-input w-full p-3 text-sm"
                                value={overrideCandidateId || employee.id}
                                onChange={(e) => setOverrideCandidateId(e.target.value)}
                              >
                                <option value={employee.id}>Current: {employee.name} ({employee.projectRole})</option>
                                {employees.slice(0, 15).map(e => (
                                  <option key={e.id} value={e.id}>
                                    {e.name} - {e.projectRole} (Util: {e.percentAllocation}%)
                                  </option>
                                ))}
                              </select>
                              <p className="text-[10px] text-gray-400 mt-2">Select a different resource to assign for this request.</p>
                            </div>
                          )}
                        </div>

                        {/* Candidate/Context Snapshot */}
                        <div>
                          <h4 className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-4">
                            {isAdmin && overrideCandidateId ? 'New Selection Data' : 'Candidate Data'}
                          </h4>
                          <motion.div
                            key={employee.id} // Re-render animation on change
                            initial={{ opacity: 0.5 }}
                            animate={{ opacity: 1 }}
                            className="bg-white rounded-2xl border border-gray-100 p-5 shadow-sm"
                          >
                            <div className="flex items-center space-x-4 mb-6">
                              <img src={employee.avatar} alt="Avatar" className="w-12 h-12 rounded-full" />
                              <div>
                                <p className="text-gray-900 font-bold">{employee.name}</p>
                                <p className="text-xs text-gray-500 font-medium">{employee.projectRole} | {employee.grade}</p>
                              </div>
                              <div className="ml-auto text-right">
                                <div className="text-xs text-gray-400 font-medium mb-1">Match Score</div>
                                <div className="text-xl font-bold text-green-600">
                                  {isAdmin && overrideCandidateId ? 'Manual' : '98%'}
                                </div>
                              </div>
                            </div>
                            <div className="grid grid-cols-2 gap-3 text-xs">
                              <div className="p-3 bg-gray-50 rounded-xl flex items-center justify-between">
                                <span className="text-gray-500 font-medium flex items-center"><DollarSign className="w-3.5 h-3.5 mr-1" /> Cost Rate</span>
                                <span className="text-gray-900 font-bold">${employee.costRate}/hr</span>
                              </div>
                              <div className="p-3 bg-gray-50 rounded-xl flex items-center justify-between">
                                <span className="text-gray-500 font-medium flex items-center"><Briefcase className="w-3.5 h-3.5 mr-1" /> Allocation</span>
                                <span className="text-gray-900 font-bold">{employee.percentAllocation}%</span>
                              </div>
                            </div>
                          </motion.div>
                        </div>
                      </div>

                      {/* Action Footer */}
                      <div className="p-6 bg-white border-t border-gray-100 flex justify-end space-x-4">
                        {showReject && (
                          <button
                            onClick={() => handleAction(req.id, 'REJECTED')}
                            className="px-6 py-3 rounded-full border border-gray-200 text-gray-600 hover:bg-red-50 hover:text-red-600 hover:border-red-100 transition-colors text-sm font-bold flex items-center"
                          >
                            <X className="w-4 h-4 mr-2" /> Reject
                          </button>
                        )}

                        {showEscalate && (
                          <button
                            onClick={() => handleAction(req.id, 'ESCALATED')}
                            className="px-6 py-3 rounded-full border border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100 transition-colors text-sm font-bold flex items-center"
                          >
                            <ShieldAlert className="w-4 h-4 mr-2" /> Escalate to Admin
                          </button>
                        )}

                        {showDirectExecute && (
                          <button
                            onClick={() => handleAction(req.id, 'APPROVED')}
                            className="apple-button px-8 py-3 shadow-lg shadow-blue-500/20 flex items-center text-sm font-bold"
                          >
                            <Check className="w-4 h-4 mr-2" /> Execute
                          </button>
                        )}

                        {showFinalApprove && (
                          <button
                            onClick={() => handleAction(req.id, 'APPROVED')}
                            className="apple-button px-8 py-3 shadow-lg shadow-green-500/20 bg-green-600 hover:bg-green-700 flex items-center text-sm font-bold"
                          >
                            <Check className="w-4 h-4 mr-2" />
                            {overrideCandidateId ? 'Approve with Override' : 'Final Approval'}
                          </button>
                        )}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.div>
            );
          })
        )}
      </div>
    </div>
  );
};

export default Approvals;
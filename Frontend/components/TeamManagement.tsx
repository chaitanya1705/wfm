import React, { useState, useEffect, useCallback } from 'react';
import { UserPlus, Users, Shield, Trash2, Edit3, X, Check, Loader2, AlertCircle, Search, Eye, EyeOff, RefreshCw, Lock, Clock, CheckCircle2, XCircle, Mail, Building2, Zap, Plus, ChevronUp } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { listUsers, createUser, updateUser, deleteUser, UserRecord, getSignupRequests, approveSignupRequest, rejectSignupRequest, SignupRequest, getAllCredits, adjustUserCredits, getCreditRequests, approveCreditRequest, rejectCreditRequest, CreditUserInfo, CreditRequest } from '../services/apiService';
import { GRANTABLE_SECTIONS, SectionId, getPermissions, setPermissions } from '../services/permissions';
import Avatar from './Avatar';

const ROLES = [
  { value: 'MANAGER',   label: 'Manager',   color: 'bg-blue-50 text-blue-700 border-blue-200'   },
  { value: 'TEAM_LEAD', label: 'Team Lead', color: 'bg-violet-50 text-violet-700 border-violet-200' },
  { value: 'EMPLOYEE',  label: 'Employee',  color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
];

const roleBadge = (role: string) => {
  if (role === 'ADMIN') return 'bg-red-50 text-red-700 border-red-200';
  return ROLES.find(r => r.value === role)?.color ?? 'bg-slate-50 text-slate-600 border-slate-200';
};

// ── Access Requests Panel ─────────────────────────────────────────────────────

const AccessRequests: React.FC<{ onApprove: (req: SignupRequest) => void; onCountChange: (n: number) => void }> = ({ onApprove, onCountChange }) => {
  const [requests, setRequests] = useState<SignupRequest[]>([]);
  const [doneRequests, setDoneRequests] = useState<SignupRequest[]>([]);
  const [loadingReqs, setLoadingReqs] = useState(false);

  const reload = useCallback(async () => {
    setLoadingReqs(true);
    try {
      const [pendingRes, approvedRes, rejectedRes] = await Promise.all([
        getSignupRequests('pending'),
        getSignupRequests('approved'),
        getSignupRequests('rejected'),
      ]);
      setRequests(pendingRes.requests);
      setDoneRequests([...approvedRes.requests, ...rejectedRes.requests]);
      onCountChange(pendingRes.requests.length);
    } catch {
      // silently fail
    } finally {
      setLoadingReqs(false);
    }
  }, [onCountChange]);

  useEffect(() => { reload(); }, [reload]);

  const handleReject = async (id: number) => {
    try {
      await rejectSignupRequest(id);
      reload();
    } catch { /* ignore */ }
  };

  const pending = requests;
  const done = doneRequests;

  return (
    <div className="space-y-4">
      {!loadingReqs && pending.length === 0 && done.length === 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
          <CheckCircle2 className="w-8 h-8 text-slate-200 mx-auto mb-3" />
          <p className="text-[12px] font-semibold text-slate-500">No access requests yet</p>
          <p className="text-[11px] text-slate-400 mt-1">Sign-up requests from the login page will appear here.</p>
        </div>
      )}
      {loadingReqs && (
        <div className="flex items-center justify-center py-10 text-slate-400">
          <Loader2 className="w-4 h-4 animate-spin mr-2" />
          <span className="text-[12px]">Loading requests…</span>
        </div>
      )}

      {pending.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 bg-amber-50/60 flex items-center space-x-2">
            <Clock className="w-3.5 h-3.5 text-amber-600" />
            <p className="text-[11px] font-bold text-amber-700">{pending.length} Pending Request{pending.length !== 1 ? 's' : ''}</p>
          </div>
          <div className="divide-y divide-slate-100">
            {pending.map(req => (
              <div key={req.id} className="px-4 py-3.5 flex items-center justify-between gap-4">
                <div className="flex items-center space-x-3 min-w-0">
                  <Avatar name={req.full_name} size={34} />
                  <div className="min-w-0">
                    <p className="text-[12px] font-semibold text-slate-800 truncate">{req.full_name}</p>
                    <p className="text-[10px] text-slate-400 truncate flex items-center gap-2">
                      <span className="flex items-center gap-1"><Mail className="w-2.5 h-2.5" />{req.email}</span>
                      {req.department && <span className="flex items-center gap-1"><Building2 className="w-2.5 h-2.5" />{req.department}</span>}
                    </p>
                    <p className="text-[9px] text-slate-300 mt-0.5">{new Date(req.created_at).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</p>
                  </div>
                </div>
                <div className="flex items-center space-x-2 shrink-0">
                  <button
                    onClick={() => onApprove(req)}
                    className="flex items-center space-x-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-[12px] font-bold rounded-lg transition-colors"
                  >
                    <Check className="w-3 h-3" />
                    <span>Approve</span>
                  </button>
                  <button
                    onClick={() => handleReject(req.id)}
                    className="flex items-center space-x-1.5 px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white text-[12px] font-bold rounded-lg transition-colors"
                  >
                    <X className="w-3 h-3" />
                    <span>Reject</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {done.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-2.5 border-b border-slate-100 bg-slate-50">
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Processed Requests</p>
          </div>
          <div className="divide-y divide-slate-100">
            {done.map(req => (
              <div key={req.id} className="px-4 py-3 flex items-center justify-between gap-4 opacity-60">
                <div className="flex items-center space-x-3 min-w-0">
                  <Avatar name={req.full_name} size={30} />
                  <div className="min-w-0">
                    <p className="text-[11.5px] font-semibold text-slate-700 truncate">{req.full_name}</p>
                    <p className="text-[10px] text-slate-400 truncate">{req.email}</p>
                  </div>
                </div>
                <span className={`text-[9.5px] font-bold uppercase px-2 py-0.5 rounded border ${req.status === 'approved' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-red-50 text-red-700 border-red-200'}`}>
                  {req.status === 'approved' ? '✓ Approved' : '✕ Rejected'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

// ── Main Component ─────────────────────────────────────────────────────────────

const TeamManagement: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'team' | 'requests' | 'credits'>('team');
  const [users, setUsers] = useState<UserRecord[]>([]);

  // Credits tab state
  const [allCredits, setAllCredits] = useState<CreditUserInfo[]>([]);
  const [creditsLoading, setCreditsLoading] = useState(false);
  const [adjustingId, setAdjustingId] = useState<number | null>(null);
  const [creditRequests, setCreditRequests] = useState<CreditRequest[]>([]);
  const [creditReqLoading, setCreditReqLoading] = useState(false);
  const [pendingCreditCount, setPendingCreditCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [pendingCount, setPendingCount] = useState(0);

  // Selected user for permission panel
  const [selectedUser, setSelectedUser] = useState<UserRecord | null>(null);
  const [permissions, setLocalPermissions] = useState<SectionId[]>([]);
  const [permSaved, setPermSaved] = useState(false);

  // Edit inline
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editData, setEditData] = useState<any>({});

  // Add modal
  const [showAddModal, setShowAddModal] = useState(false);
  const [formData, setFormData] = useState({ username: '', password: '', display_name: '', role: 'MANAGER', email: '', department: '' });
  const [formError, setFormError] = useState('');
  const [formLoading, setFormLoading] = useState(false);
  const [showPwd, setShowPwd] = useState(false);

  // Approve request modal
  const [approveReq, setApproveReq] = useState<SignupRequest | null>(null);
  const [approveForm, setApproveForm] = useState({ username: '', password: '', role: 'MANAGER' });
  const [approveLoading, setApproveLoading] = useState(false);
  const [approveError, setApproveError] = useState('');

  const fetchUsers = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const res = await listUsers();
      setUsers(res.users);
    } catch (err: any) {
      setError(err.message || 'Failed to load users.');
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchCredits = useCallback(async () => {
    setCreditsLoading(true);
    try {
      const res = await getAllCredits();
      setAllCredits(res.credits);
    } catch { /* ignore */ } finally {
      setCreditsLoading(false);
    }
  }, []);

  const fetchCreditRequests = useCallback(async () => {
    setCreditReqLoading(true);
    try {
      const [pending, done] = await Promise.all([
        getCreditRequests('pending'),
        getCreditRequests('approved').then(r => r.requests).catch(() => [] as CreditRequest[]),
      ]);
      const rejected = await getCreditRequests('rejected').then(r => r.requests).catch(() => [] as CreditRequest[]);
      setPendingCreditCount(pending.requests.length);
      setCreditRequests([...pending.requests, ...done, ...rejected]);
    } catch { /* ignore */ } finally {
      setCreditReqLoading(false);
    }
  }, []);

  useEffect(() => { fetchUsers(); }, [fetchUsers]);

  useEffect(() => {
    if (activeTab === 'credits') {
      fetchCredits();
      fetchCreditRequests();
    }
  }, [activeTab, fetchCredits, fetchCreditRequests]);

  useEffect(() => {
    if (selectedUser) {
      setLocalPermissions(getPermissions(String(selectedUser.id)));
      setPermSaved(false);
    }
  }, [selectedUser]);

  const savePermissions = () => {
    if (!selectedUser) return;
    setPermissions(String(selectedUser.id), permissions);
    setPermSaved(true);
    setTimeout(() => setPermSaved(false), 2000);
  };

  const toggleSection = (id: SectionId) => {
    setLocalPermissions(prev => prev.includes(id) ? prev.filter(s => s !== id) : [...prev, id]);
    setPermSaved(false);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!formData.username || !formData.password || !formData.display_name) {
      setFormError('Username, password, and display name are required.');
      return;
    }
    setFormLoading(true);
    try {
      await createUser(formData);
      setShowAddModal(false);
      setFormData({ username: '', password: '', display_name: '', role: 'MANAGER', email: '', department: '' });
      fetchUsers();
    } catch (err: any) {
      setFormError(err.message || 'Failed to create user.');
    } finally {
      setFormLoading(false);
    }
  };

  const handleApproveRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!approveReq) return;
    setApproveLoading(true);
    setApproveError('');
    try {
      const result = await approveSignupRequest(approveReq.id, approveForm.role);
      setApproveReq(null);
      setApproveForm({ username: '', password: '', role: 'MANAGER' });
      fetchUsers();
      // Show temporary password to admin
      alert(`Account created!\nUsername: ${result.user.username}\nTemporary password: ${result.temp_password}\n\nShare these credentials with the user.`);
    } catch (err: any) {
      setApproveError(err.message || 'Failed to approve request.');
    } finally {
      setApproveLoading(false);
    }
  };

  const handleUpdate = async (id: number) => {
    try {
      await updateUser(id, editData);
      setEditingId(null); setEditData({});
      fetchUsers();
    } catch (err: any) { setError(err.message); }
  };

  const handleDeactivate = async (id: number) => {
    try {
      await deleteUser(id);
      if (selectedUser?.id === id) setSelectedUser(null);
      fetchUsers();
    } catch (err: any) { setError(err.message); }
  };

  const filtered = users.filter(u => {
    const q = searchQuery.toLowerCase();
    return u.display_name.toLowerCase().includes(q) || u.username.toLowerCase().includes(q) || u.role.toLowerCase().includes(q);
  });

  return (
    <div className="space-y-5 pb-8">

      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-bold text-slate-800">Team Management</h2>
          <p className="text-[11px] text-slate-400 mt-0.5">Manage platform users and their section access permissions</p>
        </div>
        {activeTab === 'team' && (
          <button
            onClick={() => setShowAddModal(true)}
            className="flex items-center space-x-1.5 bg-blue-600 hover:bg-blue-700 text-white text-[12px] font-bold px-4 py-2 rounded-lg transition-colors"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Add User</span>
          </button>
        )}
      </div>

      {/* Tabs */}
      <div className="flex space-x-1 border-b border-slate-200">
        {([
          { id: 'team',     label: 'Team Members',    icon: <Users className="w-3.5 h-3.5" />,  badge: 0 },
          { id: 'requests', label: 'Access Requests',  icon: <Clock className="w-3.5 h-3.5" />,  badge: pendingCount },
          { id: 'credits',  label: 'Credits',          icon: <Zap className="w-3.5 h-3.5" />,   badge: pendingCreditCount },
        ] as const).map(t => (
          <button
            key={t.id}
            onClick={() => setActiveTab(t.id)}
            className={`relative flex items-center space-x-1.5 px-4 py-2.5 text-[12px] font-semibold border-b-2 transition-colors ${activeTab === t.id ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-500 hover:text-slate-700'}`}
          >
            {t.icon}
            <span>{t.label}</span>
            {t.badge > 0 && (
              <span className="ml-1 min-w-[16px] h-4 px-1 bg-red-500 text-white text-[9px] font-bold rounded-full flex items-center justify-center">
                {t.badge}
              </span>
            )}
          </button>
        ))}
      </div>

      {error && (
        <div className="flex items-center space-x-2 text-red-600 text-[11.5px] bg-red-50 px-3 py-2.5 rounded-lg border border-red-200">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{error}</span>
          <button onClick={() => setError('')} className="ml-auto text-red-400 hover:text-red-600"><X className="w-3.5 h-3.5" /></button>
        </div>
      )}

      {/* ── TEAM TAB ── */}
      {activeTab === 'team' && (
        <>
          {/* Search & Stats bar */}
          <div className="bg-white border border-slate-200 rounded-xl px-4 py-2.5 flex items-center justify-between">
            <div className="flex items-center space-x-4">
              <div className="flex items-center space-x-1.5 text-[11px]">
                <Users className="w-3.5 h-3.5 text-slate-400" />
                <span className="font-bold text-slate-800">{users.length}</span>
                <span className="text-slate-400">total</span>
              </div>
              <div className="w-px h-4 bg-slate-200" />
              <div className="flex items-center space-x-1.5 text-[11px]">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 inline-block" />
                <span className="font-bold text-slate-800">{users.filter(u => u.is_active).length}</span>
                <span className="text-slate-400">active</span>
              </div>
            </div>
            <div className="flex items-center space-x-2">
              <div className="relative">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3 h-3 text-slate-400" />
                <input
                  type="text" value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  placeholder="Search users…"
                  className="pl-8 pr-3 py-2 text-[12.5px] bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-300 w-48"
                />
              </div>
              <button onClick={fetchUsers} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 transition-colors border border-slate-200">
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className={`grid gap-5 ${selectedUser ? 'grid-cols-5' : 'grid-cols-1'}`}>
            {/* User Table */}
            <div className={`bg-white rounded-xl border border-slate-200 overflow-hidden ${selectedUser ? 'col-span-3' : 'col-span-1'}`}>
              {loading ? (
                <div className="flex items-center justify-center py-16 text-slate-400">
                  <Loader2 className="w-5 h-5 animate-spin mr-2" />
                  <span className="text-[12px]">Loading users…</span>
                </div>
              ) : (
                <table className="w-full">
                  <thead className="bg-slate-50 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-2.5 text-[10px] font-bold text-slate-400 uppercase tracking-wider text-left">User</th>
                      <th className="px-4 py-2.5 text-[10px] font-bold text-slate-400 uppercase tracking-wider text-left">Role</th>
                      {!selectedUser && <th className="px-4 py-2.5 text-[10px] font-bold text-slate-400 uppercase tracking-wider text-left">Department</th>}
                      <th className="px-4 py-2.5 text-[10px] font-bold text-slate-400 uppercase tracking-wider text-left">Status</th>
                      <th className="px-4 py-2.5 text-[10px] font-bold text-slate-400 uppercase tracking-wider text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map(u => (
                      <tr
                        key={u.id}
                        onClick={() => u.username !== 'admin' && setSelectedUser(selectedUser?.id === u.id ? null : u)}
                        className={`border-b border-slate-100 transition-colors
                          ${u.username !== 'admin' ? 'cursor-pointer hover:bg-slate-50/60' : ''}
                          ${selectedUser?.id === u.id ? 'bg-blue-50/60' : ''}
                          ${!u.is_active ? 'opacity-50' : ''}
                        `}
                      >
                        <td className="px-4 py-2.5 text-[11.5px] text-slate-700">
                          <div className="flex items-center space-x-2.5">
                            <Avatar name={u.display_name} size={28} />
                            <div className="min-w-0">
                              <p className="font-semibold text-slate-800 text-[11.5px] truncate">{u.display_name}</p>
                              <p className="text-[10px] text-slate-400 truncate">{u.email || u.username}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-2.5 text-[11.5px] text-slate-700">
                          {editingId === u.id ? (
                            <select
                              value={editData.role || u.role}
                              onChange={e => setEditData({ ...editData, role: e.target.value })}
                              className="text-[12px] border border-slate-200 bg-white rounded-lg px-3 py-2 text-slate-700 focus:outline-none focus:ring-1 focus:ring-blue-300"
                              onClick={e => e.stopPropagation()}
                            >
                              {ROLES.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
                            </select>
                          ) : (
                            <span className={`text-[9.5px] font-bold px-2 py-0.5 rounded border ${roleBadge(u.role)}`}>
                              {u.role.replace('_', ' ')}
                            </span>
                          )}
                        </td>
                        {!selectedUser && (
                          <td className="px-4 py-2.5 text-[11.5px] text-slate-700">
                            {editingId === u.id ? (
                              <input
                                value={editData.department ?? u.department}
                                onChange={e => setEditData({ ...editData, department: e.target.value })}
                                className="text-[12px] border border-slate-200 rounded-lg px-3 py-2 w-28 bg-white focus:outline-none focus:ring-1 focus:ring-blue-300"
                                onClick={e => e.stopPropagation()}
                              />
                            ) : (
                              <span>{u.department || '—'}</span>
                            )}
                          </td>
                        )}
                        <td className="px-4 py-2.5 text-[11.5px] text-slate-700">
                          <span className={`flex items-center text-[9.5px] font-bold uppercase ${u.is_active ? 'text-emerald-700' : 'text-slate-400'}`}>
                            <span className={`w-1.5 h-1.5 rounded-full mr-1.5 ${u.is_active ? 'bg-emerald-500' : 'bg-slate-300'}`} />
                            {u.is_active ? 'Active' : 'Inactive'}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-[11.5px] text-slate-700">
                          <div className="flex items-center justify-end space-x-1" onClick={e => e.stopPropagation()}>
                            {u.username === 'admin' ? (
                              <span className="text-[9px] font-bold text-slate-400 bg-slate-50 px-2 py-1 rounded border border-slate-200">PROTECTED</span>
                            ) : editingId === u.id ? (
                              <>
                                <button onClick={() => handleUpdate(u.id)} className="p-1.5 rounded-lg bg-emerald-50 text-emerald-600 hover:bg-emerald-100 border border-emerald-200 transition-colors">
                                  <Check className="w-3 h-3" />
                                </button>
                                <button onClick={() => { setEditingId(null); setEditData({}); }} className="p-1.5 rounded-lg bg-slate-50 text-slate-400 hover:bg-slate-100 border border-slate-200 transition-colors">
                                  <X className="w-3 h-3" />
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  onClick={() => setSelectedUser(selectedUser?.id === u.id ? null : u)}
                                  className={`p-1.5 rounded-lg border transition-colors ${selectedUser?.id === u.id ? 'bg-blue-100 text-blue-600 border-blue-200' : 'hover:bg-blue-50 text-slate-400 hover:text-blue-600 border-slate-200'}`}
                                  title="Manage permissions"
                                >
                                  <Shield className="w-3 h-3" />
                                </button>
                                <button onClick={() => { setEditingId(u.id); setEditData({}); }} className="p-1.5 rounded-lg hover:bg-slate-50 text-slate-400 hover:text-slate-600 border border-slate-200 transition-colors" title="Edit">
                                  <Edit3 className="w-3 h-3" />
                                </button>
                                {u.is_active && (
                                  <button onClick={() => handleDeactivate(u.id)} className="p-1.5 rounded-lg hover:bg-red-50 text-slate-400 hover:text-red-500 border border-slate-200 transition-colors" title="Deactivate">
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                    {filtered.length === 0 && (
                      <tr>
                        <td colSpan={5} className="text-center py-10 text-slate-400 text-[12px]">
                          {searchQuery ? 'No users match your search.' : 'No users found.'}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              )}
            </div>

            {/* Permission Panel */}
            <AnimatePresence>
              {selectedUser && (
                <motion.div
                  initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 20 }}
                  transition={{ duration: 0.18 }}
                  className="col-span-2 bg-slate-50 rounded-xl border border-slate-200 p-4 flex flex-col overflow-hidden"
                >
                  {/* Permission Panel Header */}
                  <div className="flex items-center justify-between mb-3 pb-3 border-b border-slate-200">
                    <div className="flex items-center space-x-2.5 min-w-0">
                      <Avatar name={selectedUser.display_name} size={28} />
                      <div className="min-w-0">
                        <p className="text-[12px] font-bold text-slate-800 truncate">{selectedUser.display_name}</p>
                        <span className={`text-[9.5px] font-bold px-2 py-0.5 rounded border ${roleBadge(selectedUser.role)}`}>
                          {selectedUser.role.replace('_', ' ')}
                        </span>
                      </div>
                    </div>
                    <button onClick={() => setSelectedUser(null)} className="p-1 rounded-lg hover:bg-slate-200 text-slate-400 transition-colors shrink-0">
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="flex items-center space-x-1.5 mb-1">
                    <Shield className="w-3.5 h-3.5 text-blue-500" />
                    <p className="text-[11px] font-bold text-slate-700">Access Permissions</p>
                  </div>
                  <p className="text-[10px] text-slate-400 mb-3">Choose which sections this user can access in the navigation.</p>

                  <div className="flex-1 overflow-y-auto space-y-1.5">
                    {selectedUser.role === 'EMPLOYEE' ? (
                      <div className="flex items-center space-x-2 py-4 text-slate-400">
                        <Lock className="w-3.5 h-3.5 shrink-0" />
                        <p className="text-[11px]">Employees only access the My Dashboard view. No additional sections can be granted.</p>
                      </div>
                    ) : (
                      <>
                        {GRANTABLE_SECTIONS.filter(s => !('adminOnly' in s && s.adminOnly)).map(section => {
                          const checked = permissions.includes(section.id);
                          const isDefault = 'defaultOn' in section && section.defaultOn;
                          return (
                            <label
                              key={section.id}
                              className={`flex items-start space-x-2.5 p-2.5 rounded-lg border cursor-pointer transition-colors ${checked ? 'bg-blue-50 border-blue-200' : 'bg-white border-slate-200 hover:bg-slate-50'}`}
                            >
                              <input type="checkbox" checked={checked} onChange={() => toggleSection(section.id)}
                                className="mt-0.5 w-3.5 h-3.5 rounded accent-blue-600 shrink-0" />
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5">
                                  <p className={`text-[11px] font-semibold ${checked ? 'text-blue-700' : 'text-slate-700'}`}>{section.label}</p>
                                  {isDefault && (
                                    <span className="text-[8.5px] font-bold text-emerald-600 bg-emerald-50 border border-emerald-200 px-1 py-0.5 rounded">DEFAULT</span>
                                  )}
                                </div>
                                <p className="text-[10px] text-slate-400 leading-relaxed">{section.desc}</p>
                              </div>
                            </label>
                          );
                        })}

                        {/* Admin Privileges — highlighted section */}
                        {(() => {
                          const adminSection = GRANTABLE_SECTIONS.find(s => 'adminOnly' in s && s.adminOnly);
                          if (!adminSection) return null;
                          const checked = permissions.includes(adminSection.id);
                          return (
                            <div className="pt-1.5 mt-1 border-t border-orange-100">
                              <p className="text-[9px] font-bold text-orange-400 uppercase tracking-wider mb-1.5 flex items-center gap-1">
                                <Shield className="w-3 h-3" /> Elevated Access
                              </p>
                              <label
                                className={`flex items-start space-x-2.5 p-2.5 rounded-lg border cursor-pointer transition-colors ${
                                  checked
                                    ? 'bg-orange-50 border-orange-300 ring-1 ring-orange-200'
                                    : 'bg-white border-orange-200 hover:bg-orange-50/60'
                                }`}
                              >
                                <input type="checkbox" checked={checked} onChange={() => toggleSection(adminSection.id)}
                                  className="mt-0.5 w-3.5 h-3.5 rounded accent-orange-500 shrink-0" />
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5">
                                    <p className={`text-[11px] font-semibold ${checked ? 'text-orange-700' : 'text-orange-600'}`}>{adminSection.label}</p>
                                    <span className="text-[8.5px] font-bold text-orange-600 bg-orange-100 border border-orange-300 px-1 py-0.5 rounded">ADMIN ONLY</span>
                                  </div>
                                  <p className="text-[10px] text-slate-400 leading-relaxed">{adminSection.desc}</p>
                                </div>
                              </label>
                            </div>
                          );
                        })()}
                      </>
                    )}
                  </div>

                  {selectedUser.role !== 'EMPLOYEE' && (
                    <div className="pt-3 mt-2 border-t border-slate-200 flex items-center justify-between">
                      <span className="text-[10px] text-slate-400">{permissions.length} section{permissions.length !== 1 ? 's' : ''} enabled</span>
                      <button
                        onClick={savePermissions}
                        className={`flex items-center space-x-1.5 bg-blue-600 hover:bg-blue-700 text-white text-[12px] font-bold px-4 py-2 rounded-lg transition-colors ${permSaved ? '!bg-emerald-600 !hover:bg-emerald-700' : ''}`}
                      >
                        {permSaved ? <Check className="w-3 h-3" /> : <Shield className="w-3 h-3" />}
                        <span>{permSaved ? 'Saved!' : 'Save Permissions'}</span>
                      </button>
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </>
      )}

      {/* ── REQUESTS TAB ── */}
      {activeTab === 'requests' && (
        <AccessRequests
          onApprove={req => { setApproveReq(req); setApproveForm({ username: '', password: '', role: 'MANAGER' }); setApproveError(''); }}
          onCountChange={setPendingCount}
        />
      )}

      {/* ── CREDITS TAB ── */}
      {activeTab === 'credits' && (
        <div className="space-y-5">

          {/* Credit Requests panel */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 bg-slate-50 flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <Zap className="w-3.5 h-3.5 text-blue-500" />
                <p className="text-[11px] font-bold text-slate-700">Credit Requests</p>
                {pendingCreditCount > 0 && (
                  <span className="min-w-[16px] h-4 px-1 bg-amber-500 text-white text-[9px] font-bold rounded-full flex items-center justify-center">{pendingCreditCount}</span>
                )}
              </div>
              <button onClick={fetchCreditRequests} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 border border-slate-200 transition-colors">
                <RefreshCw className="w-3 h-3" />
              </button>
            </div>

            {creditReqLoading ? (
              <div className="flex items-center justify-center py-10 text-slate-400">
                <Loader2 className="w-4 h-4 animate-spin mr-2" />
                <span className="text-[12px]">Loading…</span>
              </div>
            ) : creditRequests.length === 0 ? (
              <div className="py-10 text-center text-[12px] text-slate-400">No credit requests yet.</div>
            ) : (
              <div className="divide-y divide-slate-100">
                {creditRequests.filter(r => r.status === 'pending').length > 0 && (
                  <>
                    <div className="px-4 py-2 bg-amber-50/60 flex items-center space-x-2">
                      <Clock className="w-3 h-3 text-amber-600" />
                      <p className="text-[10px] font-bold text-amber-700">Pending Approval</p>
                    </div>
                    {creditRequests.filter(r => r.status === 'pending').map(req => (
                      <div key={req.id} className="px-4 py-3.5 flex items-center justify-between gap-4">
                        <div className="flex items-center space-x-3 min-w-0">
                          <Avatar name={req.display_name} size={32} />
                          <div className="min-w-0">
                            <p className="text-[12px] font-semibold text-slate-800">{req.display_name}</p>
                            <p className="text-[10px] text-slate-400 truncate">
                              <span className="text-blue-600 font-semibold">+{req.amount} credits</span>
                              {req.reason && <> · {req.reason}</>}
                            </p>
                            <p className="text-[9px] text-slate-300 mt-0.5">{new Date(req.created_at).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</p>
                          </div>
                        </div>
                        <div className="flex items-center space-x-2 shrink-0">
                          <button
                            onClick={async () => {
                              await approveCreditRequest(req.id);
                              fetchCreditRequests(); fetchCredits();
                            }}
                            className="flex items-center space-x-1 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-[12px] font-bold rounded-lg transition-colors"
                          >
                            <Check className="w-3 h-3" /><span>Approve</span>
                          </button>
                          <button
                            onClick={async () => {
                              await rejectCreditRequest(req.id);
                              fetchCreditRequests();
                            }}
                            className="flex items-center space-x-1 px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white text-[12px] font-bold rounded-lg transition-colors"
                          >
                            <X className="w-3 h-3" /><span>Reject</span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </>
                )}
                {creditRequests.filter(r => r.status !== 'pending').length > 0 && (
                  <>
                    <div className="px-4 py-2 bg-slate-50">
                      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Processed</p>
                    </div>
                    {creditRequests.filter(r => r.status !== 'pending').map(req => (
                      <div key={req.id} className="px-4 py-3 flex items-center justify-between gap-4 opacity-55">
                        <div className="flex items-center space-x-3 min-w-0">
                          <Avatar name={req.display_name} size={28} />
                          <div className="min-w-0">
                            <p className="text-[11.5px] font-semibold text-slate-700 truncate">{req.display_name}</p>
                            <p className="text-[10px] text-slate-400 truncate">{req.reason || `+${req.amount} credits`}</p>
                          </div>
                        </div>
                        <span className={`text-[9.5px] font-bold uppercase px-2 py-0.5 rounded border ${req.status === 'approved' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-red-50 text-red-700 border-red-200'}`}>
                          {req.status === 'approved' ? '✓ Approved' : '✕ Rejected'}
                        </span>
                      </div>
                    ))}
                  </>
                )}
              </div>
            )}
          </div>

          {/* All Users Credit Balances */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 bg-slate-50 flex items-center justify-between">
              <p className="text-[11px] font-bold text-slate-700">User Credit Balances</p>
              <button onClick={fetchCredits} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 border border-slate-200 transition-colors">
                <RefreshCw className="w-3 h-3" />
              </button>
            </div>
            {creditsLoading ? (
              <div className="flex items-center justify-center py-10 text-slate-400">
                <Loader2 className="w-4 h-4 animate-spin mr-2" />
                <span className="text-[12px]">Loading…</span>
              </div>
            ) : (
              <table className="w-full">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-2.5 text-[10px] font-bold text-slate-400 uppercase tracking-wider text-left">User</th>
                    <th className="px-4 py-2.5 text-[10px] font-bold text-slate-400 uppercase tracking-wider text-left">Role</th>
                    <th className="px-4 py-2.5 text-[10px] font-bold text-slate-400 uppercase tracking-wider text-center">Balance</th>
                    <th className="px-4 py-2.5 text-[10px] font-bold text-slate-400 uppercase tracking-wider text-center">Usage</th>
                    <th className="px-4 py-2.5 text-[10px] font-bold text-slate-400 uppercase tracking-wider text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {allCredits.map(u => {
                    const pct = Math.min(100, Math.max(0, (u.current_credits / u.monthly_limit) * 100));
                    const isLow = u.current_credits <= 10;
                    const isEmpty = u.current_credits === 0;
                    return (
                      <tr key={u.id} className="border-b border-slate-100 hover:bg-slate-50/60 transition-colors">
                        <td className="px-4 py-3">
                          <div className="flex items-center space-x-2.5">
                            <Avatar name={u.display_name} size={28} />
                            <div>
                              <p className="text-[11.5px] font-semibold text-slate-800">{u.display_name}</p>
                              <p className="text-[10px] text-slate-400">{u.username}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`text-[9.5px] font-bold px-2 py-0.5 rounded border ${roleBadge(u.role)}`}>
                            {u.role.replace('_', ' ')}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-center">
                          <span className={`text-[12px] font-bold tabular-nums ${isEmpty ? 'text-red-600' : isLow ? 'text-amber-600' : 'text-emerald-600'}`}>
                            {u.current_credits}
                          </span>
                          <span className="text-[10px] text-slate-400"> / {u.monthly_limit}</span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="w-24 mx-auto h-1.5 bg-slate-200 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full ${isEmpty ? 'bg-red-500' : isLow ? 'bg-amber-500' : 'bg-emerald-500'}`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end">
                            <button
                              disabled={adjustingId === u.id}
                              onClick={async () => {
                                setAdjustingId(u.id);
                                try { await adjustUserCredits(u.id, 5); await fetchCredits(); }
                                catch { /* ignore */ }
                                finally { setAdjustingId(null); }
                              }}
                              className="flex items-center space-x-1 px-3 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-[11px] font-bold rounded-lg transition-colors disabled:opacity-50"
                              title="Add 5 credits"
                            >
                              {adjustingId === u.id
                                ? <Loader2 className="w-3 h-3 animate-spin" />
                                : <><Plus className="w-3 h-3" /><span>5 credits</span></>
                              }
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {allCredits.length === 0 && (
                    <tr><td colSpan={5} className="text-center py-10 text-slate-400 text-[12px]">No users found.</td></tr>
                  )}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* ── Add User Modal ── */}
      <AnimatePresence>
        {showAddModal && (
          <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/30 z-50 flex items-center justify-center p-4"
            onClick={() => setShowAddModal(false)}
          >
            <motion.div
              initial={{ scale: 0.96, y: 12 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.96, y: 12 }}
              className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md"
              onClick={e => e.stopPropagation()}
            >
              <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
                <div className="flex items-center space-x-2.5">
                  <div className="w-8 h-8 bg-blue-600 rounded-lg flex items-center justify-center">
                    <UserPlus className="w-4 h-4 text-white" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-800">Add New User</h3>
                    <p className="text-[10px] text-slate-400">Create a new platform account</p>
                  </div>
                </div>
                <button onClick={() => setShowAddModal(false)} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form onSubmit={handleCreate} className="px-6 py-5 space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1 block">Display Name *</label>
                    <input type="text" value={formData.display_name} onChange={e => setFormData({ ...formData, display_name: e.target.value })}
                      className="w-full px-3 py-2 text-[12.5px] bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-300" placeholder="Jane Smith" />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1 block">Username *</label>
                    <input type="text" value={formData.username} onChange={e => setFormData({ ...formData, username: e.target.value })}
                      className="w-full px-3 py-2 text-[12.5px] bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-300" placeholder="jsmith" />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1 block">Password *</label>
                    <div className="relative">
                      <input type={showPwd ? 'text' : 'password'} value={formData.password} onChange={e => setFormData({ ...formData, password: e.target.value })}
                        className="w-full px-3 py-2 pr-8 text-[12.5px] bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-300" placeholder="••••••" />
                      <button type="button" onClick={() => setShowPwd(!showPwd)} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400">
                        {showPwd ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1 block">Role *</label>
                    <select value={formData.role} onChange={e => setFormData({ ...formData, role: e.target.value })}
                      className="w-full text-[12px] border border-slate-200 bg-white rounded-lg px-3 py-2 text-slate-700 focus:outline-none focus:ring-1 focus:ring-blue-300">
                      {ROLES.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1 block">Email</label>
                    <input type="email" value={formData.email} onChange={e => setFormData({ ...formData, email: e.target.value })}
                      className="w-full px-3 py-2 text-[12.5px] bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-300" placeholder="jane@itcinfotech.com" />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1 block">Department</label>
                    <input type="text" value={formData.department} onChange={e => setFormData({ ...formData, department: e.target.value })}
                      className="w-full px-3 py-2 text-[12.5px] bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-300" placeholder="Engineering" />
                  </div>
                </div>
                {formError && (
                  <div className="flex items-center space-x-2 text-red-600 text-[11.5px] bg-red-50 px-3 py-2.5 rounded-lg border border-red-100">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{formError}</span>
                  </div>
                )}
              </form>
              <div className="px-6 py-4 border-t border-slate-100 flex justify-end space-x-3">
                <button type="button" onClick={() => setShowAddModal(false)} className="px-4 py-2 text-[12px] font-medium text-slate-500 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors">Cancel</button>
                <button
                  onClick={handleCreate as any}
                  disabled={formLoading}
                  className="flex items-center space-x-1.5 bg-blue-600 hover:bg-blue-700 text-white text-[12px] font-bold px-4 py-2 rounded-lg disabled:opacity-60 transition-colors"
                >
                  {formLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                  <span>Create User</span>
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Approve Request Modal ── */}
      <AnimatePresence>
        {approveReq && (
          <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/30 z-50 flex items-center justify-center p-4"
            onClick={() => setApproveReq(null)}
          >
            <motion.div
              initial={{ scale: 0.96, y: 12 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.96, y: 12 }}
              className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md"
              onClick={e => e.stopPropagation()}
            >
              <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
                <div className="flex items-center space-x-2.5">
                  <div className="w-8 h-8 bg-emerald-600 rounded-lg flex items-center justify-center">
                    <CheckCircle2 className="w-4 h-4 text-white" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-800">Approve Access Request</h3>
                    <p className="text-[10px] text-slate-400">Provision an account for {approveReq.full_name}</p>
                  </div>
                </div>
                <button onClick={() => setApproveReq(null)} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400">
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Pre-filled info */}
              <div className="px-6 py-3 bg-slate-50 border-b border-slate-100 flex items-center space-x-3">
                <Avatar name={approveReq.full_name} size={32} />
                <div>
                  <p className="text-[12px] font-semibold text-slate-800">{approveReq.full_name}</p>
                  <p className="text-[10px] text-slate-400">{approveReq.email}{approveReq.department ? ` · ${approveReq.department}` : ''}</p>
                </div>
              </div>

              <form onSubmit={handleApproveRequest} className="px-6 py-5 space-y-4">
                <p className="text-[11px] text-slate-500">The backend will auto-generate a username and temporary password. Select the role to assign:</p>
                <div>
                  <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1 block">Role *</label>
                  <select value={approveForm.role} onChange={e => setApproveForm({ ...approveForm, role: e.target.value })}
                    className="w-full text-[12px] border border-slate-200 bg-white rounded-lg px-3 py-2 text-slate-700 focus:outline-none focus:ring-1 focus:ring-blue-300">
                    {ROLES.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
                  </select>
                </div>
                {approveError && (
                  <div className="flex items-center space-x-2 text-red-600 text-[11.5px] bg-red-50 px-3 py-2.5 rounded-lg border border-red-100">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{approveError}</span>
                  </div>
                )}
              </form>
              <div className="px-6 py-4 border-t border-slate-100 flex justify-end space-x-3">
                <button type="button" onClick={() => setApproveReq(null)} className="px-4 py-2 text-[12px] font-medium text-slate-500 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors">Cancel</button>
                <button
                  onClick={handleApproveRequest as any}
                  disabled={approveLoading}
                  className="flex items-center space-x-1.5 bg-blue-600 hover:bg-blue-700 text-white text-[12px] font-bold px-4 py-2 rounded-lg disabled:opacity-60 transition-colors"
                >
                  {approveLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                  <span>Approve & Create Account</span>
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default TeamManagement;

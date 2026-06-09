/**
 * apiService.ts — HTTP client for the FastAPI backend.
 * Handles communication with the live agent pipeline + authentication.
 */

const API_BASE = '/api';
const TOKEN_KEY = 'nexus_token';

// ---------- Token Management ----------
export const getToken = (): string | null => localStorage.getItem(TOKEN_KEY);
export const setToken = (token: string) => localStorage.setItem(TOKEN_KEY, token);
export const clearToken = () => localStorage.removeItem(TOKEN_KEY);

async function request<T>(path: string, options?: RequestInit): Promise<T> {
    const token = getToken();
    const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        ...(options?.headers as Record<string, string> || {}),
    };
    if (token) {
        headers['Authorization'] = `Bearer ${token}`;
    }

    const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
    if (!res.ok) {
        if (res.status === 401) {
            clearToken();
        }
        let detail = '';
        try {
            const body = await res.json();
            detail = body.detail || JSON.stringify(body);
        } catch {
            detail = await res.text();
        }
        throw new Error(detail || `API ${res.status}`);
    }
    return res.json();
}

// ---------- Auth ----------
export interface AuthUser {
    id: number;
    username: string;
    display_name: string;
    role: string;
    email: string;
    department: string;
    token?: string;
}

export const login = async (username: string, password: string): Promise<AuthUser> => {
    const user = await request<AuthUser>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username, password }),
    });
    if (user.token) {
        setToken(user.token);
    }
    return user;
};

export const getMe = (): Promise<AuthUser> => request('/auth/me');

export const apiLogout = async (): Promise<void> => {
    try { await request('/auth/logout', { method: 'POST' }); } catch { }
    clearToken();
};

// ---------- User Management (Admin) ----------
export interface UserRecord {
    id: number;
    username: string;
    display_name: string;
    role: string;
    email: string;
    department: string;
    is_active: boolean;
    created_at: string;
    created_by: string;
}

export const listUsers = (): Promise<{ users: UserRecord[] }> => request('/users');

export const createUser = (data: {
    username: string; password: string; display_name: string;
    role: string; email?: string; department?: string;
}): Promise<UserRecord> => request('/users', { method: 'POST', body: JSON.stringify(data) });

export const updateUser = (id: number, data: {
    display_name?: string; role?: string; email?: string;
    department?: string; password?: string; is_active?: boolean;
}): Promise<UserRecord> => request(`/users/${id}`, { method: 'PUT', body: JSON.stringify(data) });

export const deleteUser = (id: number): Promise<{ status: string }> =>
    request(`/users/${id}`, { method: 'DELETE' });

// ---------- Agent Status ----------
export interface AgentStatusEntry {
    id: string;
    name: string;
    desc: string;
    active: boolean;
}

export interface AgentStatusResponse {
    agents: AgentStatusEntry[];
    active_count: number;
    total_count: number;
}

export const getAgentStatus = (): Promise<AgentStatusResponse> =>
    request('/agents/status');

// ---------- Agent Analysis ----------
export interface AgentAnalyzeRequest {
    agent_type: 'DEMAND_AGENT' | 'SKILL_GAP_AGENT';
    signal_title: string;
    signal_description: string;
    so_id?: string;
    mode?: 'so_analysis' | 'org_scan';
    demand_context?: Record<string, any>;
    candidates_context?: Record<string, any>[];
}

export interface AgentAnalyzeResponse {
    agent: string;
    status: 'success' | 'warning' | 'error';
    message: string;
    data: any;
    error: string;
}

export const runAgentAnalysis = (req: AgentAnalyzeRequest): Promise<AgentAnalyzeResponse> =>
    request('/agents/analyze', { method: 'POST', body: JSON.stringify(req) });

export const runSkillGapOrgScan = (): Promise<AgentAnalyzeResponse> =>
    request('/agents/skill-gap/org-scan', { method: 'POST' });

// ---------- Match Pipeline (Full Orchestrator) ----------
export interface MatchRequest {
    so_id?: string;
    raw_signal?: string;
    department_id?: string;
    domain_id?: string;
    priority_filter?: string;
}

const _pollJob = async (jobId: string): Promise<any> => {
    for (let i = 0; i < 60; i++) {
        await new Promise(r => setTimeout(r, 3000));
        const job = await request<any>(`/jobs/${jobId}`);
        if (job.status === 'done') return job.result ?? {};
        if (job.status === 'failed') throw new Error(job.error || 'Agent job failed');
        // still pending/running — keep polling
    }
    throw new Error('Agent run timed out after 3 minutes');
};

export const runMatch = async (req: MatchRequest): Promise<any> => {
    const resp = await request<any>('/match', { method: 'POST', body: JSON.stringify(req) });
    if (resp.job_id) return _pollJob(resp.job_id);
    return resp; // fallback if already synchronous
};

export const getHistory = (limit: number = 50): Promise<any> =>
    request(`/match-history?limit=${limit}`);

export interface DataSourceSnapshot {
    file_name: string;
    row_count: number;
    uploaded_by: string;
    uploaded_at: string | null;
}

export interface SoRunRecord {
    id: number;
    so_id: string;
    run_by: string;
    match_count: number;
    viable_count: number;
    has_gap: boolean;
    recommendation: string;
    urgency: string;
    department_id: string;
    created_at: string;
    data_sources: {
        ris_employees?: DataSourceSnapshot;
        so_demands?: DataSourceSnapshot;
        employee_skills?: DataSourceSnapshot;
    };
    candidates_snapshot: any[];
    execution_code: string;
}

export const getSoHistory = (soId: string): Promise<{ so_id: string; total_runs: number; history: SoRunRecord[] }> =>
    request(`/match-history/so/${encodeURIComponent(soId)}`);

export const getSoRunById = (runId: number): Promise<SoRunRecord> =>
    request(`/match-history/run/${runId}`);

export const getSoRunCount = (soId: string): Promise<{ so_id: string; count: number }> =>
    request(`/match-history/so/${encodeURIComponent(soId)}/count`);

// ---------- Stats ----------
export const getStats = (): Promise<any> => request('/stats');

// ---------- Demands ----------
export const getDemands = (params?: Record<string, string>): Promise<any> => {
    const qs = params ? '?' + new URLSearchParams(params).toString() : '';
    return request(`/demands${qs}`);
};

export const assignSignals = (soIds: string[], assignedTo: string): Promise<any> =>
    request('/signals/assign', {
        method: 'POST',
        body: JSON.stringify({ so_ids: soIds, assigned_to: assignedTo }),
    });

// ---------- RIS Employees ----------
export const getRisEmployees = (params?: Record<string, string>): Promise<any> => {
    const qs = params ? '?' + new URLSearchParams(params).toString() : '';
    return request(`/ris${qs}`);
};

// ---------- Data Freshness ----------
export interface TableFreshness {
    uploaded_at: string | null;
    file_name: string | null;
    row_count: number;
    uploaded_by: string | null;
    age_hours: number | null;
    is_stale: boolean;
}

export interface DataFreshnessResponse {
    freshness: {
        ris_employees: TableFreshness;
        so_demands: TableFreshness;
        employee_skills: TableFreshness;
    };
}

export const getDataFreshness = (): Promise<DataFreshnessResponse> =>
    request('/data/freshness');

// ---------- Signup Requests (backend-persisted) ----------
export interface SignupRequest {
    id: number;
    full_name: string;
    email: string;
    department: string;
    message: string;
    status: string;
    created_at: string;
}

export const getSignupRequests = (status = 'pending'): Promise<{ requests: SignupRequest[] }> =>
    request(`/auth/signup-requests?status=${status}`);

export const approveSignupRequest = (id: number, role = 'MANAGER'): Promise<{ user: any; temp_password: string }> =>
    request(`/auth/signup-requests/${id}/approve?role=${role}`, { method: 'POST' });

export const rejectSignupRequest = (id: number): Promise<{ status: string }> =>
    request(`/auth/signup-requests/${id}/reject`, { method: 'POST' });

// ---------- Credits / Usage Limits ----------
export interface CreditInfo {
    user_id: number;
    monthly_limit: number;
    current_credits: number;
    last_reset_at: string | null;
}

export interface CreditUserInfo extends CreditInfo {
    id: number;
    username: string;
    display_name: string;
    role: string;
    is_active: boolean;
}

export interface CreditRequest {
    id: number;
    user_id: number;
    amount: number;
    reason: string;
    status: 'pending' | 'approved' | 'rejected';
    reviewed_by: number | null;
    reviewed_at: string | null;
    created_at: string;
    display_name: string;
    username: string;
    role: string;
}

export const getMyCredits = (): Promise<CreditInfo> => request('/credits/me');

export const getAllCredits = (): Promise<{ credits: CreditUserInfo[] }> =>
    request('/credits/all');

export const adjustUserCredits = (userId: number, delta: number): Promise<CreditInfo> =>
    request('/credits/adjust', { method: 'POST', body: JSON.stringify({ user_id: userId, delta }) });

export const requestMoreCredits = (reason: string): Promise<CreditRequest> =>
    request('/credits/request', { method: 'POST', body: JSON.stringify({ reason }) });

export const getCreditRequests = (status?: string): Promise<{ requests: CreditRequest[] }> => {
    const qs = status ? `?status=${status}` : '';
    return request(`/credits/requests${qs}`);
};

export const approveCreditRequest = (id: number): Promise<any> =>
    request(`/credits/requests/${id}/approve`, { method: 'POST' });

export const rejectCreditRequest = (id: number): Promise<any> =>
    request(`/credits/requests/${id}/reject`, { method: 'POST' });

// ---------- Smart Demand Analyser ----------
export const smartAnalyseDemand = (soId: string): Promise<any> =>
    request(`/demands/${encodeURIComponent(soId)}/analyse`, { method: 'POST' });

// ---------- Schema (Filter & Analytics Builder) ----------
export const getSchemaInfo = (): Promise<any> => request('/schema/tables');
export const getSchemaColumns = (table: string): Promise<any> =>
    request(`/schema/columns?table=${encodeURIComponent(table)}`);
export const getSchemaValues = (table: string, column: string): Promise<any> =>
    request(`/schema/values?table=${encodeURIComponent(table)}&column=${encodeURIComponent(column)}`);

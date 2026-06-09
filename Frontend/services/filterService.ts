/**
 * filterService.ts — API client for the Filter Builder and Analytics Builder.
 */

const API_BASE = '/api';
const TOKEN_KEY = 'nexus_token';

function getToken(): string | null {
    return localStorage.getItem(TOKEN_KEY);
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
    const token = getToken();
    const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        ...(options?.headers as Record<string, string> || {}),
    };
    if (token) headers['Authorization'] = `Bearer ${token}`;
    const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
    if (!res.ok) {
        let detail = '';
        try { const b = await res.json(); detail = b.detail || JSON.stringify(b); } catch { detail = await res.text(); }
        throw new Error(detail || `API ${res.status}`);
    }
    return res.json();
}

// ---------------------------------------------------------------------------
// Schema types
// ---------------------------------------------------------------------------
export interface SchemaColumn {
    name: string;
    sample_values: string[];
}

export interface SchemaTable {
    name: string;
    display_name: string;
    columns: SchemaColumn[];
}

export interface SchemaResponse {
    tables: SchemaTable[];
}

export interface ColumnResponse {
    table: string;
    internal_table: string;
    columns: string[];
}

export interface ValueResponse {
    table: string;
    column: string;
    values: string[];
}

// ---------------------------------------------------------------------------
// Query result types
// ---------------------------------------------------------------------------
export interface QueryResult {
    columns: string[];
    rows: (string | number | null)[][];
    row_count: number;
    sql_generated?: string;
    sql_used?: string;
    explanation?: string;
    engine?: string;
}

export interface ChartHint {
    chart_type: 'bar' | 'line' | 'pie' | 'area' | 'table';
    x_key: string;
    y_key: string;
    title: string;
}

export interface AnalyticsResult extends QueryResult {
    prompt: string;
    chart_hint: ChartHint;
}

export interface FilterResult extends QueryResult {
    prompt: string;
}

export interface SqlResult extends QueryResult {
    chart_hint: ChartHint;
}

// ---------------------------------------------------------------------------
// Token type
// ---------------------------------------------------------------------------
export interface ParsedToken {
    type: 'table' | 'column' | 'value';
    raw: string;       // e.g. "$RIS"
    resolved: string;  // e.g. "ris_employees"
    position: number;
}

// ---------------------------------------------------------------------------
// API calls
// ---------------------------------------------------------------------------
export const getSchema = (): Promise<SchemaResponse> =>
    request('/schema/tables');

export const getColumns = (table: string): Promise<ColumnResponse> =>
    request(`/schema/columns?table=${encodeURIComponent(table)}`);

export const getValues = (table: string, column: string, limit = 20): Promise<ValueResponse> =>
    request(`/schema/values?table=${encodeURIComponent(table)}&column=${encodeURIComponent(column)}&limit=${limit}`);

export const runFilterQuery = (prompt: string, tokens: ParsedToken[] = []): Promise<FilterResult> =>
    request('/filter/query', {
        method: 'POST',
        body: JSON.stringify({ prompt, tokens }),
    });

export const runAnalyticsQuery = (prompt: string): Promise<AnalyticsResult> =>
    request('/analytics/query', {
        method: 'POST',
        body: JSON.stringify({ prompt }),
    });

export const runSqlQuery = (sql: string): Promise<SqlResult> =>
    request('/query/sql', {
        method: 'POST',
        body: JSON.stringify({ sql }),
    });

// ---------------------------------------------------------------------------
// Saved queries (localStorage)
// ---------------------------------------------------------------------------
const SAVED_KEY = 'nexus_saved_queries';

export interface SavedQuery {
    id: string;
    label: string;
    prompt?: string;
    sql?: string;
    mode: 'prompt' | 'sql';
    savedAt: string;
}

export function getSavedQueries(): SavedQuery[] {
    try { return JSON.parse(localStorage.getItem(SAVED_KEY) || '[]'); } catch { return []; }
}

export function saveQuery(q: Omit<SavedQuery, 'id' | 'savedAt'>): SavedQuery {
    const queries = getSavedQueries();
    const newQ: SavedQuery = { ...q, id: Date.now().toString(), savedAt: new Date().toISOString() };
    localStorage.setItem(SAVED_KEY, JSON.stringify([newQ, ...queries].slice(0, 50)));
    return newQ;
}

export function deleteSavedQuery(id: string): void {
    const queries = getSavedQueries().filter(q => q.id !== id);
    localStorage.setItem(SAVED_KEY, JSON.stringify(queries));
}

/**
 * ITCI Nexus — Workforce Orchestration System
 * Frontend Application Logic (Light Mode / Lucide Icons)
 */

// ═══════════════════════════════════════════════════════════════
// API Layer
// ═══════════════════════════════════════════════════════════════
const API = {
    async get(url) {
        const res = await fetch(url);
        if (!res.ok) {
            const err = await res.json().catch(() => ({ detail: res.statusText }));
            throw new Error(err.detail || 'Request failed');
        }
        return res.json();
    },
    async post(url, body) {
        const res = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
        });
        if (!res.ok) {
            const err = await res.json().catch(() => ({ detail: res.statusText }));
            throw new Error(err.detail || 'Request failed');
        }
        return res.json();
    },
    async postFormData(url, formData) {
        const res = await fetch(url, {
            method: 'POST',
            body: formData,
        });
        if (!res.ok) {
            const err = await res.json().catch(() => ({ detail: res.statusText }));
            throw new Error(err.detail || 'Request failed');
        }
        return res.json();
    },
    stats: () => API.get('/api/stats'),
    departments: () => API.get('/api/departments'),
    demands: (params) => API.get('/api/demands?' + new URLSearchParams(params)),
    demandDetail: (soId) => API.get(`/api/demands/${soId}`),
    match: (body) => API.post('/api/match', body),
    matchResult: (soId) => API.get(`/api/match/${soId}`),
    employees: (params) => API.get('/api/employees?' + new URLSearchParams(params)),
    history: () => API.get('/api/match-history'),
    previewData: (formData) => API.postFormData('/api/data/preview', formData),
    ingestData: (formData) => API.postFormData('/api/data/ingest', formData),
};

// ═══════════════════════════════════════════════════════════════
// Utilities
// ═══════════════════════════════════════════════════════════════
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);

function toast(message, type = 'info') {
    const container = $('#toast-container');
    const el = document.createElement('div');
    el.className = `toast ${type}`;

    let icon = 'info';
    if (type === 'success') icon = 'check-circle';
    if (type === 'error') icon = 'alert-circle';

    el.innerHTML = `<i data-lucide="${icon}"></i> ${message}`;
    container.appendChild(el);
    if (window.lucide) lucide.createIcons({ root: el });

    setTimeout(() => {
        el.style.opacity = '0';
        setTimeout(() => el.remove(), 300);
    }, 4000);
}

function scoreClass(score) {
    if (score >= 70) return 'high';
    if (score >= 50) return 'medium';
    return 'low';
}

function priorityBadge(p) {
    const cls = p === 'High' ? 'badge-high' : p === 'Medium' ? 'badge-medium' : 'badge-low';
    const icon = p === 'High' ? 'arrow-up-circle' : p === 'Medium' ? 'minus-circle' : 'arrow-down-circle';
    return `<span class="badge ${cls}"><i data-lucide="${icon}"></i> ${p}</span>`;
}

function benchBadge(isBench) {
    return isBench ? '<span class="badge badge-bench"><i data-lucide="user-check"></i> Bench</span>' : '<span class="badge badge-neutral">Allocated</span>';
}

function gapBadge(hasGap) {
    return hasGap
        ? '<span class="badge badge-gap"><i data-lucide="alert-triangle"></i> Gap</span>'
        : '<span class="badge badge-ok"><i data-lucide="check-circle"></i> OK</span>';
}

function truncate(str, len = 30) {
    if (!str) return '—';
    return str.length > len ? str.substring(0, len) + '…' : str;
}

function escapeHtml(str) {
    if (!str) return '';
    return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// ═══════════════════════════════════════════════════════════════
// Navigation
// ═══════════════════════════════════════════════════════════════
function initNav() {
    $$('.nav-tab').forEach(tab => {
        tab.addEventListener('click', () => {
            $$('.nav-tab').forEach(t => t.classList.remove('active'));
            tab.classList.add('active');
            $$('.section').forEach(s => s.classList.remove('active'));
            $(`#section-${tab.dataset.section}`).classList.add('active');

            // Lazy load sections
            const section = tab.dataset.section;
            if (section === 'demands') loadDemands();
            if (section === 'history') loadHistory();
        });
    });
}

// ═══════════════════════════════════════════════════════════════
// Dashboard
// ═══════════════════════════════════════════════════════════════
async function loadDashboard() {
    try {
        const stats = await API.stats();
        $('#kpi-total-emp').textContent = stats.total_employees;
        $('#kpi-dept-count').textContent = `Across ${stats.departments} departments`;
        $('#kpi-bench').textContent = stats.bench_employees;
        $('#kpi-demands').textContent = stats.active_demands;
        $('#kpi-high-pri').textContent = `${stats.high_priority_demands} high priority`;
        $('#kpi-avg-alloc').textContent = `${stats.avg_allocation_pct}%`;
        $('#kpi-skills').textContent = stats.unique_skills;
        $('#status-indicator').innerHTML = `<i data-lucide="check-circle" style="width:14px;height:14px;vertical-align:middle;margin-right:4px;"></i> ${stats.total_employees} employees loaded`;
        $('#status-indicator').style.color = 'var(--accent-emerald)';
        if (window.lucide) lucide.createIcons({ root: $('#app-header') });

        // Recent matches
        renderRecentMatches(stats.recent_matches || []);
    } catch (err) {
        toast('Failed to load dashboard: ' + err.message, 'error');
        $('#status-indicator').innerHTML = '<i data-lucide="alert-circle" style="width:14px;height:14px;vertical-align:middle;margin-right:4px;"></i> Error';
        $('#status-indicator').style.color = 'var(--accent-rose)';
        if (window.lucide) lucide.createIcons({ root: $('#app-header') });
    }
}

function renderRecentMatches(matches) {
    const container = $('#dashboard-recent');
    if (!matches.length) {
        container.innerHTML = '<div class="empty-state"><i data-lucide="clock" style="width:40px;height:40px;opacity:0.5;"></i><div>No match runs yet. Go to Match Engine to run your first match.</div></div>';
        if (window.lucide) lucide.createIcons({ root: container });
        return;
    }

    container.innerHTML = `
        <table class="data-table">
            <thead><tr>
                <th>SO ID</th><th>Department</th><th>Urgency</th><th>Matches</th><th>Gap</th><th>Recommendation</th><th>Run At</th>
            </tr></thead>
            <tbody>${matches.map(m => `
                <tr onclick="viewHistoryMatch('${m.so_id}')">
                    <td class="primary-col">${m.so_id}</td>
                    <td>${escapeHtml(m.department_id)}</td>
                    <td>${priorityBadge(m.urgency === 'HIGH' ? 'High' : m.urgency === 'LOW' ? 'Low' : 'Medium')}</td>
                    <td style="font-weight:600;">${m.match_count}</td>
                    <td>${gapBadge(m.has_critical_gap)}</td>
                    <td>${escapeHtml(truncate(m.recommendation, 40) || '—')}</td>
                    <td style="color:var(--text-muted);">${m.created_at ? new Date(m.created_at).toLocaleString() : '—'}</td>
                </tr>
            `).join('')}</tbody>
        </table>`;

    if (window.lucide) lucide.createIcons({ root: container });
}

// ═══════════════════════════════════════════════════════════════
// Departments (for dropdowns)
// ═══════════════════════════════════════════════════════════════
let allDepartments = [];

async function loadDepartments() {
    try {
        const data = await API.departments();
        allDepartments = data.departments || [];
        populateDeptDropdowns();
    } catch (err) {
        console.error('Failed to load departments:', err);
    }
}

function populateDeptDropdowns() {
    const selects = ['#demand-dept-filter', '#emp-dept-filter'];
    selects.forEach(sel => {
        const el = $(sel);
        if (!el) return;
        const current = el.value;
        el.innerHTML = '<option value="">All Departments</option>';
        allDepartments.slice(0, 80).forEach(d => {
            const opt = document.createElement('option');
            opt.value = d['SSL/POD'];
            opt.textContent = `${d['SSL/POD']} (${d.employee_count})`;
            el.appendChild(opt);
        });
        el.value = current;
    });
}

// ═══════════════════════════════════════════════════════════════
// Demands
// ═══════════════════════════════════════════════════════════════
let demandOffset = 0;
const DEMAND_LIMIT = 40;

async function loadDemands() {
    const container = $('#demand-table-container');
    container.innerHTML = '<div class="loading-overlay"><div class="loading-spinner"></div> Loading demands…</div>';

    try {
        const params = { limit: DEMAND_LIMIT, offset: demandOffset };
        const priority = $('#demand-priority-filter').value;
        const dept = $('#demand-dept-filter').value;
        if (priority) params.priority = priority;
        if (dept) params.department = dept;

        const data = await API.demands(params);
        renderDemandTable(data);
    } catch (err) {
        container.innerHTML = `<div class="empty-state"><i data-lucide="alert-circle" style="width:40px;height:40px;color:var(--accent-rose);"></i><div>${err.message}</div></div>`;
        if (window.lucide) lucide.createIcons({ root: container });
        toast('Failed to load demands', 'error');
    }
}

function renderDemandTable(data) {
    const container = $('#demand-table-container');
    const demands = data.demands || [];

    if (!demands.length) {
        container.innerHTML = '<div class="empty-state"><i data-lucide="clipboard-x" style="width:40px;height:40px;opacity:0.5;"></i><div>No demands match your filters</div></div>';
        if (window.lucide) lucide.createIcons({ root: container });
        return;
    }

    // Client-side search filter
    const search = ($('#demand-search').value || '').toLowerCase();
    let filtered = demands;
    if (search) {
        filtered = demands.filter(d =>
            String(d.so_id).includes(search) ||
            (d.primary_skill || '').toLowerCase().includes(search) ||
            (d.role || '').toLowerCase().includes(search) ||
            (d.customer || '').toLowerCase().includes(search) ||
            (d.department || '').toLowerCase().includes(search) ||
            (d.pm_name || '').toLowerCase().includes(search)
        );
    }

    container.innerHTML = `
        <table class="data-table">
            <thead><tr>
                <th>SO ID</th><th>Department</th><th>Project Manager</th><th>Role</th><th>Primary Skill</th>
                <th>Qty</th><th>Priority</th><th>Experience</th><th>Action</th>
            </tr></thead>
            <tbody>${filtered.map((d, i) => `
                <tr style="animation-delay:${i * 20}ms">
                    <td class="primary-col">${d.so_id}</td>
                    <td>${escapeHtml(d.department)}</td>
                    <td>
                        <div style="font-weight:500;">${escapeHtml(d.pm_name || '—')}</div>
                        <div style="font-size:0.75rem; color:var(--text-muted);">${escapeHtml(d.pm_psid || '')}</div>
                    </td>
                    <td>${escapeHtml(truncate(d.role, 20))}</td>
                    <td>${escapeHtml(truncate(d.primary_skill, 25))}</td>
                    <td style="font-weight:700; color:var(--text-primary);">${d.quantity}</td>
                    <td>${priorityBadge(d.priority)}</td>
                    <td>${escapeHtml(d.experience)} (${d.seniority})</td>
                    <td><button class="btn btn-sm btn-primary" onclick="quickMatch('${d.so_id}')"><i data-lucide="zap" class="btn-icon"></i> Match</button></td>
                </tr>
            `).join('')}</tbody>
        </table>`;

    // Pagination
    const pag = $('#demand-pagination');
    pag.innerHTML = `
        <span class="page-info">Showing ${data.offset + 1}–${Math.min(data.offset + DEMAND_LIMIT, data.total)} of ${data.total}</span>
        <div class="input-group">
            <button class="btn btn-sm" ${demandOffset === 0 ? 'disabled' : ''} onclick="demandPage(-1)"><i data-lucide="chevron-left" class="btn-icon"></i> Prev</button>
            <button class="btn btn-sm" ${data.offset + DEMAND_LIMIT >= data.total ? 'disabled' : ''} onclick="demandPage(1)">Next <i data-lucide="chevron-right" class="btn-icon"></i></button>
        </div>`;

    if (window.lucide) {
        lucide.createIcons({ root: container });
        lucide.createIcons({ root: pag });
    }
}

function demandPage(dir) {
    demandOffset = Math.max(0, demandOffset + dir * DEMAND_LIMIT);
    loadDemands();
}

function quickMatch(soId) {
    // Switch to matching tab and run
    $('#match-so-id').value = soId;
    $$('.nav-tab').forEach(t => t.classList.remove('active'));
    $('#tab-matching').classList.add('active');
    $$('.section').forEach(s => s.classList.remove('active'));
    $('#section-matching').classList.add('active');
    runSOMatch();
}

// ═══════════════════════════════════════════════════════════════
// Match Engine
// ═══════════════════════════════════════════════════════════════
async function runSOMatch() {
    const soId = $('#match-so-id').value.trim();
    if (!soId) { toast('Please enter an SO ID', 'error'); return; }

    showMatchLoading();
    try {
        const priorityOption = $('#match-priority-filter') ? $('#match-priority-filter').value : 'bench';
        const result = await API.match({ so_id: soId, priority_filter: priorityOption });
        renderMatchResults(result);
        toast(`Agentic match completed: ${result.viable_count || 0} viable candidates found`, 'success');
    } catch (err) {
        toast('Match failed: ' + err.message, 'error');
        hideMatchPanels();
    }
}

async function runRawMatch() {
    const signal = $('#match-raw-signal').value.trim();
    if (!signal) { toast('Please enter a demand signal', 'error'); return; }

    showMatchLoading();
    try {
        const priorityOption = $('#match-priority-filter') ? $('#match-priority-filter').value : 'bench';
        const result = await API.match({
            raw_signal: signal,
            department_id: $('#match-raw-dept').value.trim(),
            domain_id: $('#match-raw-domain').value.trim(),
            priority_filter: priorityOption
        });
        renderMatchResults(result);
        toast(`Agentic match completed: ${result.viable_count || 0} viable candidates found`, 'success');
    } catch (err) {
        toast('Match failed: ' + err.message, 'error');
        hideMatchPanels();
    }
}

function showMatchLoading() {
    $('#match-results-panel').style.display = 'block';
    $('#match-results-content').innerHTML = '<div class="loading-overlay"><div class="loading-spinner"></div> Running agentic pipeline (4 AI agents)…</div>';
    $('#gap-panel').style.display = 'none';
    $('#decoded-demand-panel').style.display = 'none';
}

function hideMatchPanels() {
    $('#match-results-panel').style.display = 'none';
    $('#gap-panel').style.display = 'none';
}

function renderMatchResults(result) {
    // Extract demand info from nested demand dict or top-level fields
    const demand = result.demand || {};
    const soId = result.so_id || demand.so_id || '—';
    const projectId = demand.project_id || demand.role || '—';
    const deptId = demand.department || result.department_id || '—';

    // Decoded demand summary
    const dp = $('#decoded-demand-panel');
    dp.style.display = 'block';
    dp.querySelector('#decoded-demand-content').innerHTML = `
        <div class="match-detail">
            <div class="detail-section">
                <h4><i data-lucide="tag"></i> SO / Role</h4>
                <div class="detail-value" style="font-weight:600;">${escapeHtml(soId)} <span style="color:var(--text-muted);margin:0 4px;">→</span> ${escapeHtml(projectId)}</div>
            </div>
            <div class="detail-section">
                <h4><i data-lucide="building"></i> Department</h4>
                <div class="detail-value">${escapeHtml(deptId)}</div>
            </div>
            <div class="detail-section">
                <h4><i data-lucide="git-pull-request"></i> Strategy</h4>
                <div class="detail-value" style="color:var(--accent-cyan); font-weight:600;">${escapeHtml(result.strategy || 'Agentic Pipeline')}</div>
            </div>
            <div class="detail-section">
                <h4><i data-lucide="users"></i> Candidates / Required</h4>
                <div class="detail-value flex-cell">
                    <span style="font-weight:700;">${result.viable_count || 0}</span> viable / <span style="font-weight:700;">${result.required_quantity || 1}</span> needed
                    ${result.is_cross_department ? '<span class="badge badge-medium" style="margin-left:8px;"><i data-lucide="shuffle"></i> Cross-Dept</span>' : ''}
                </div>
            </div>
        </div>
        ${result.demand_enrichment && result.demand_enrichment.length > 20 ? `
        <div style="margin-top:16px; padding:14px; border-radius:12px; background:rgba(2,132,199,0.06); border:1px solid rgba(2,132,199,0.2); border-left:4px solid var(--accent-cyan);">
            <div style="font-size:0.75rem; color:var(--accent-cyan); font-weight:700; margin-bottom:8px; display:flex; align-items:center; gap:6px;">
                <i data-lucide="bot" style="width:16px;height:16px;"></i> AI ENRICHMENT
            </div>
            <div style="font-size:0.85rem; color:var(--text-secondary); line-height:1.6;">${escapeHtml(result.demand_enrichment).substring(0, 400)}</div>
        </div>` : ''}
        ${result.executive_summary && result.executive_summary.length > 20 ? `
        <div style="margin-top:12px; padding:14px; border-radius:12px; background:rgba(124,58,237,0.06); border:1px solid rgba(124,58,237,0.2); border-left:4px solid var(--accent-secondary);">
            <div style="font-size:0.75rem; color:var(--accent-secondary); font-weight:700; margin-bottom:8px; display:flex; align-items:center; gap:6px;">
                <i data-lucide="bar-chart-2" style="width:16px;height:16px;"></i> EXECUTIVE SUMMARY
            </div>
            <div style="font-size:0.85rem; color:var(--text-secondary); line-height:1.6;">${escapeHtml(result.executive_summary).substring(0, 500)}</div>
        </div>` : ''}`;

    if (window.lucide) lucide.createIcons({ root: dp });

    // Match results table
    const panel = $('#match-results-panel');
    panel.style.display = 'block';
    const matches = result.candidates || result.matches || [];

    // Summary badges
    $('#match-summary-badges').innerHTML = `
        <span style="font-size:0.78rem; color:var(--text-muted); font-weight:500;">
            <i data-lucide="filter" style="width:14px;height:14px;vertical-align:text-bottom;"></i> ${result.total_evaluated || matches.length} evaluated
        </span>`;

    if (!matches.length) {
        $('#match-results-content').innerHTML = '<div class="empty-state"><i data-lucide="search-x" style="width:40px;height:40px;opacity:0.5;"></i><div>No candidates found</div></div>';
    } else {
        $('#match-results-content').innerHTML = `
            <div class="data-table-wrapper" style="max-height:500px; overflow-y:auto;">
                <table class="data-table">
                    <thead><tr>
                        <th>#</th><th>Employee</th><th>Score</th><th>Status</th>
                        <th>Alloc%</th><th>Seniority</th><th>Exp</th><th>Skills Match</th>
                    </tr></thead>
                    <tbody>${matches.map((m, i) => {
            const score = m.match_score || m.score || 0;
            const sc = scoreClass(score);
            return `
                        <tr class="fade-in" style="animation-delay:${i * 30}ms">
                            <td style="color:var(--text-muted);font-weight:500;">${i + 1}</td>
                            <td>
                                <div style="font-weight:600;color:var(--text-primary);">${escapeHtml(m.employee_name || m.name || '—')}</div>
                                <div style="font-size:0.72rem;color:var(--text-muted);margin-top:2px;">${m.employee_id || m.emplid || ''} · ${escapeHtml(m.grade || '')} · ${escapeHtml(m.department || '')}</div>
                            </td>
                            <td>
                                <div class="score-bar-container">
                                    <div class="score-bar"><div class="score-bar-fill ${sc}" style="width:${score}%"></div></div>
                                    <span class="score-value ${sc}">${score}</span>
                                </div>
                            </td>
                            <td>${benchBadge(m.bench_status || m.is_bench)}</td>
                            <td style="font-weight:600;">${m.allocation_percent || m.alloc_pct || 0}%</td>
                            <td>${m.seniority || '—'}</td>
                            <td>${m.total_experience || m.experience || 0}y</td>
                            <td>
                                <div class="skill-tags">
                                    ${(m.matched_skills || m.skills_matched || []).slice(0, 3).map(s => `<span class="skill-tag matched"><i data-lucide="check"></i> ${escapeHtml(s)}</span>`).join('')}
                                    ${(m.missing_skills || m.skills_missing || []).slice(0, 2).map(s => `<span class="skill-tag missing"><i data-lucide="x"></i> ${escapeHtml(s)}</span>`).join('')}
                                </div>
                            </td>
                        </tr>`;
        }).join('')}</tbody>
                </table>
            </div>`;
    }

    if (window.lucide) {
        lucide.createIcons({ root: panel });
        lucide.createIcons({ root: document.getElementById('match-summary-badges') });
    }

    // Gap analysis
    const gapPanel = $('#gap-panel');
    const hasGap = result.has_gap || (result.gap_analysis && result.gap_analysis.has_critical_gap);

    if (hasGap !== undefined) {
        gapPanel.style.display = 'block';
        const gapDetails = result.gap_details || (result.gap_analysis && result.gap_analysis.description) || '';
        const recommendation = result.primary_recommendation || (result.gap_analysis && result.gap_analysis.recommendation) || '';
        const gapTypes = (result.gap_analysis && result.gap_analysis.gap_types) || [];
        const shortfall = (result.gap_analysis && result.gap_analysis.shortfall) || (result.required_quantity - result.viable_count);

        $('#gap-content').innerHTML = `
            <div class="gap-panel ${hasGap ? '' : 'no-gap'}">
                <div style="margin-bottom:14px;">
                    ${hasGap
                ? `<span class="badge badge-gap"><i data-lucide="alert-circle"></i> Critical Gap — Shortfall: ${shortfall > 0 ? shortfall : 0}</span>`
                : '<span class="badge badge-ok"><i data-lucide="check-circle"></i> No Critical Gap</span>'}
                </div>
                
                <div style="margin-bottom:16px;">
                    ${gapTypes.map(g => `<div class="gap-type"><i data-lucide="corner-down-right"></i> ${escapeHtml(g)}</div>`).join('')}
                    ${gapDetails ? `<div style="margin-top:8px; font-size:0.85rem; color:var(--text-secondary); line-height:1.5;">${escapeHtml(gapDetails).substring(0, 300)}</div>` : ''}
                </div>
                
                <div class="recommendation-box">
                    <div class="recommendation-label"><i data-lucide="lightbulb"></i> Primary Recommendation</div>
                    <div class="recommendation-value">${escapeHtml(recommendation || 'No recommendation available')}</div>
                </div>
                
                ${result.recommendations && result.recommendations.length ? `
                <div style="margin-top:16px;">
                    <div style="font-size:0.75rem; color:var(--accent-cyan); font-weight:700; margin-bottom:8px; display:flex; align-items:center; gap:6px;">
                        <i data-lucide="bot" style="width:16px;height:16px;"></i> AI ACTION PLAN
                    </div>
                    ${result.recommendations.slice(0, 3).map(r => `
                        <div style="padding:10px 14px; margin:6px 0; border-radius:8px; border:1px solid var(--border-subtle); background:white; font-size:0.85rem;">
                            <strong style="color:var(--text-primary); display:block; margin-bottom:2px;">${escapeHtml(r.action || r.type || '')}</strong>
                            <span style="color:var(--text-secondary);">${escapeHtml(r.description || r.justification || '')}</span>
                        </div>`).join('')}
                </div>` : ''}
            </div>`;

        if (window.lucide) lucide.createIcons({ root: gapPanel });
    } else {
        gapPanel.style.display = 'none';
    }
}

// ═══════════════════════════════════════════════════════════════
// Employees
// ═══════════════════════════════════════════════════════════════
let empOffset = 0;
const EMP_LIMIT = 40;

async function loadEmployees() {
    const container = $('#emp-table-container');
    container.innerHTML = '<div class="loading-overlay"><div class="loading-spinner"></div> Loading employees…</div>';

    try {
        const params = { limit: EMP_LIMIT, offset: empOffset };
        const dept = $('#emp-dept-filter').value;
        const allocFilter = $('#emp-alloc-filter').value;
        if (dept) params.department = dept;
        if (allocFilter === 'bench') params.bench_only = 'true';
        if (allocFilter === 'partial') params.partial_only = 'true';

        const data = await API.employees(params);
        renderEmployeeTable(data);
    } catch (err) {
        container.innerHTML = `<div class="empty-state"><i data-lucide="alert-circle" style="width:40px;height:40px;color:var(--accent-rose);"></i><div>${err.message}</div></div>`;
        if (window.lucide) lucide.createIcons({ root: container });
    }
}

function renderEmployeeTable(data) {
    const container = $('#emp-table-container');
    const employees = data.employees || [];

    if (!employees.length) {
        container.innerHTML = '<div class="empty-state"><i data-lucide="users-x" style="width:40px;height:40px;opacity:0.5;"></i><div>No employees found</div></div>';
        if (window.lucide) lucide.createIcons({ root: container });
        return;
    }

    container.innerHTML = `
        <table class="data-table">
            <thead><tr>
                <th>Employee ID</th><th>Name</th><th>Grade</th><th>Department</th>
                <th>Seniority</th><th>Experience</th><th>Allocation</th><th>Status</th><th>Top Skills</th>
            </tr></thead>
            <tbody>${employees.map((e, i) => `
                <tr style="animation-delay:${i * 15}ms">
                    <td class="primary-col">${e.employee_id}</td>
                    <td style="font-weight:600; color:var(--text-primary);">${escapeHtml(e.name)}</td>
                    <td>${escapeHtml(e.grade)}</td>
                    <td>${escapeHtml(e.department)}</td>
                    <td>${e.seniority}</td>
                    <td>${e.total_experience}y</td>
                    <td style="font-weight:600;">${e.allocation_percent}%</td>
                    <td>${benchBadge(e.bench_status)}</td>
                    <td>
                        <div class="skill-tags">
                            ${(e.top_skills || []).slice(0, 3).map(s => `<span class="skill-tag neutral">${escapeHtml(s)}</span>`).join('')}
                        </div>
                    </td>
                </tr>
            `).join('')}</tbody>
        </table>`;

    // Pagination
    const pag = $('#emp-pagination');
    pag.innerHTML = `
        <span class="page-info">Showing ${data.offset + 1}–${Math.min(data.offset + EMP_LIMIT, data.total)} of ${data.total}</span>
        <div class="input-group">
            <button class="btn btn-sm" ${empOffset === 0 ? 'disabled' : ''} onclick="empPage(-1)"><i data-lucide="chevron-left" class="btn-icon"></i> Prev</button>
            <button class="btn btn-sm" ${data.offset + EMP_LIMIT >= data.total ? 'disabled' : ''} onclick="empPage(1)">Next <i data-lucide="chevron-right" class="btn-icon"></i></button>
        </div>`;

    if (window.lucide) {
        lucide.createIcons({ root: container });
        lucide.createIcons({ root: pag });
    }
}

function empPage(dir) {
    empOffset = Math.max(0, empOffset + dir * EMP_LIMIT);
    loadEmployees();
}

// ═══════════════════════════════════════════════════════════════
// History
// ═══════════════════════════════════════════════════════════════
async function loadHistory() {
    const container = $('#history-table-container');
    container.innerHTML = '<div class="loading-overlay"><div class="loading-spinner"></div> Loading history…</div>';

    try {
        const data = await API.history();
        const history = data.history || [];

        if (!history.length) {
            container.innerHTML = '<div class="empty-state"><i data-lucide="history" style="width:40px;height:40px;opacity:0.5;"></i><div>No match history yet</div></div>';
            if (window.lucide) lucide.createIcons({ root: container });
            return;
        }

        container.innerHTML = `
            <table class="data-table">
                <thead><tr>
                    <th>SO ID</th><th>Department</th><th>Urgency</th><th>Matches</th>
                    <th>Gap</th><th>Recommendation</th><th>Run At</th><th>Action</th>
                </tr></thead>
                <tbody>${history.map(h => `
                    <tr>
                        <td class="primary-col">${h.so_id}</td>
                        <td>${escapeHtml(h.department_id)}</td>
                        <td>${priorityBadge(h.urgency === 'HIGH' ? 'High' : h.urgency === 'LOW' ? 'Low' : 'Medium')}</td>
                        <td style="font-weight:600;">${h.match_count}</td>
                        <td>${gapBadge(h.has_critical_gap)}</td>
                        <td>${escapeHtml(truncate(h.recommendation, 40) || '—')}</td>
                        <td style="color:var(--text-muted);">${h.created_at ? new Date(h.created_at).toLocaleString() : '—'}</td>
                        <td><button class="btn btn-sm btn-primary" onclick="viewHistoryMatch('${h.so_id}')"><i data-lucide="eye" class="btn-icon"></i> View</button></td>
                    </tr>
                `).join('')}</tbody>
            </table>`;

        if (window.lucide) lucide.createIcons({ root: container });
    } catch (err) {
        container.innerHTML = `<div class="empty-state"><i data-lucide="alert-circle" style="width:40px;height:40px;color:var(--accent-rose);"></i><div>${err.message}</div></div>`;
        if (window.lucide) lucide.createIcons({ root: container });
    }
}

async function viewHistoryMatch(soId) {
    // Switch to match tab and show saved result
    $$('.nav-tab').forEach(t => t.classList.remove('active'));
    $('#tab-matching').classList.add('active');
    $$('.section').forEach(s => s.classList.remove('active'));
    $('#section-matching').classList.add('active');
    $('#match-so-id').value = soId;

    showMatchLoading();
    try {
        const result = await API.matchResult(soId);
        renderMatchResults(result);
    } catch (err) {
        // If no persisted result, run fresh match
        runSOMatch();
    }
}

// ═══════════════════════════════════════════════════════════════
// Data Upload
// ═══════════════════════════════════════════════════════════════
function getUploadFormData() {
    const formData = new FormData();
    const risFile = $('#upload-ris') ? $('#upload-ris').files[0] : null;
    const soageingFile = $('#upload-soageing') ? $('#upload-soageing').files[0] : null;
    const skillsFile = $('#upload-skills') ? $('#upload-skills').files[0] : null;

    if (risFile) formData.append('ris', risFile);
    if (soageingFile) formData.append('soageing', soageingFile);
    if (skillsFile) formData.append('skills', skillsFile);

    return formData;
}

async function previewData() {
    const formData = getUploadFormData();
    let count = 0;
    for (let key of formData.keys()) count++;

    if (count === 0) {
        toast('Please select at least one file to preview', 'error');
        return;
    }

    try {
        const btn = $('#btn-preview-data');
        btn.innerHTML = '<i data-lucide="loader" class="btn-icon"></i> Previewing...';
        btn.disabled = true;

        const result = await API.previewData(formData);

        const content = $('#preview-content');
        content.innerHTML = '';

        const labels = {
            'ris': 'RIS Data Columns',
            'soageing': 'SO Ageing Data Columns',
            'skills': 'Synthetic Skill Data Columns'
        };

        for (const [key, cols] of Object.entries(result.columns)) {
            const label = labels[key] || key;
            const colTags = cols.map(c => `<span class="skill-tag neutral" style="margin:2px;">${escapeHtml(c)}</span>`).join('');
            content.innerHTML += `
                <div style="margin-bottom: 16px;">
                    <h4 style="margin-bottom: 8px; font-size: 0.85rem; color: var(--text-secondary);">${label} (${cols.length} columns)</h4>
                    <div style="display:flex; flex-wrap:wrap;">${colTags}</div>
                </div>
            `;
        }

        $('#preview-panel').style.display = 'block';
        if (window.lucide) lucide.createIcons({ root: $('#preview-panel') });
        toast('Preview loaded successfully', 'success');
    } catch (err) {
        toast('Failed to preview data: ' + err.message, 'error');
    } finally {
        const btn = $('#btn-preview-data');
        btn.innerHTML = '<i data-lucide="eye" class="btn-icon"></i> Preview Columns';
        btn.disabled = false;
        if (window.lucide) lucide.createIcons({ root: btn });
    }
}

async function ingestData() {
    const formData = getUploadFormData();

    try {
        const btn = $('#btn-ingest-data');
        btn.innerHTML = '<i data-lucide="loader" class="btn-icon"></i> Ingesting...';
        btn.disabled = true;

        const result = await API.ingestData(formData);
        const totalRows = result.total_rows || 0;
        toast(`Successfully ingested ${totalRows} rows into the database. Data reloaded.`, 'success');

        // Refresh dashboard and clear inputs
        loadDashboard();
        if ($('#upload-ris')) $('#upload-ris').value = '';
        if ($('#upload-soageing')) $('#upload-soageing').value = '';
        if ($('#upload-skills')) $('#upload-skills').value = '';
        $('#preview-panel').style.display = 'none';

    } catch (err) {
        toast('Failed to ingest data: ' + err.message, 'error');
    } finally {
        const btn = $('#btn-ingest-data');
        btn.innerHTML = '<i data-lucide="database" class="btn-icon"></i> Confirm & Ingest';
        btn.disabled = false;
        if (window.lucide) lucide.createIcons({ root: btn });
    }
}

// ═══════════════════════════════════════════════════════════════
// Event Bindings
// ═══════════════════════════════════════════════════════════════
function initEvents() {
    // Match engine
    $('#match-so-btn').addEventListener('click', runSOMatch);
    $('#match-raw-btn').addEventListener('click', runRawMatch);

    // Enter key on SO ID input
    $('#match-so-id').addEventListener('keydown', (e) => {
        if (e.key === 'Enter') runSOMatch();
    });

    // Demands
    $('#demand-load-btn').addEventListener('click', () => { demandOffset = 0; loadDemands(); });
    $('#demand-search').addEventListener('input', () => { loadDemands(); });
    $('#demand-priority-filter').addEventListener('change', () => { demandOffset = 0; loadDemands(); });
    $('#demand-dept-filter').addEventListener('change', () => { demandOffset = 0; loadDemands(); });

    // Employees
    $('#emp-load-btn').addEventListener('click', () => { empOffset = 0; loadEmployees(); });

    // History
    $('#history-refresh-btn').addEventListener('click', loadHistory);

    // Upload Data
    const previewBtn = $('#btn-preview-data');
    if (previewBtn) previewBtn.addEventListener('click', previewData);

    const ingestBtn = $('#btn-ingest-data');
    if (ingestBtn) ingestBtn.addEventListener('click', ingestData);
}

// ═══════════════════════════════════════════════════════════════
// Initialization
// ═══════════════════════════════════════════════════════════════
document.addEventListener('DOMContentLoaded', async () => {
    initNav();
    initEvents();
    if (window.lucide) lucide.createIcons();
    await Promise.all([loadDashboard(), loadDepartments()]);
});

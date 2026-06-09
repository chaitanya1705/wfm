import React, { useState, useEffect, useRef } from 'react';
import { AGENT_CONFIG } from '../constants';
import { AgentType, SimulationStep, Signal, SimulationScenario, User, UserRole } from '../types';
import { db } from '../services/db';
import { runAgentAnalysis, runSkillGapOrgScan, runMatch, getHistory, listUsers, getDataFreshness, DataFreshnessResponse, getSoHistory, getSoRunById, SoRunRecord } from '../services/apiService';
import { Zap, Activity, ArrowRight, CheckCircle2, DollarSign, BrainCircuit, Play, CheckSquare, UserPlus, Users, ChevronDown, Bot, SlidersHorizontal, Plus, ArrowDown, X, PlayCircle, Layers, BarChart3, ShieldCheck, Search, Filter, AlertTriangle, RefreshCw, Loader2, Database, Circle, AlertCircle, Radio, Check, UserCheck, Download, Mail, Share2 } from 'lucide-react';
import { addInboxItem } from '../services/inbox';
import { motion, AnimatePresence } from 'framer-motion';

interface OrchestratorViewProps {
    user?: User;
}

const OrchestratorView: React.FC<OrchestratorViewProps> = ({ user }) => {
    const [scenarios, setScenarios] = useState<Signal[]>([]);
    const [selectedScenarioId, setSelectedScenarioId] = useState<string | null>(null);
    const [insights, setInsights] = useState<SimulationStep[]>([]);
    const [isProcessing, setIsProcessing] = useState(false);
    const [activeAgent, setActiveAgent] = useState<AgentType | null>(null);
    const [loading, setLoading] = useState(true);

    // Workflow Control
    const [workflowMode, setWorkflowMode] = useState<'ORCHESTRATOR' | 'MANUAL_BUILDER'>('MANUAL_BUILDER');

    // Manual Builder State
    const [manualChain, setManualChain] = useState<SimulationStep[]>([]);
    const [nextAgentSelection, setNextAgentSelection] = useState<AgentType | null>(null);
    const [requestSent, setRequestSent] = useState(false);

    // View state for the right column in Manual Mode
    const [builderView, setBuilderView] = useState<'SELECT_AGENT' | 'ANALYSIS' | 'HISTORY'>('SELECT_AGENT');

    // Signal Management
    const [signalSearch, setSignalSearch] = useState('');
    const [signalFilter, setSignalFilter] = useState<'ALL' | 'CRITICAL' | 'STAFFING' | 'FINANCE'>('ALL');

    // Assignment State
    const [assignedManager, setAssignedManager] = useState<string>('John Smith');

    // Post-analysis action state
    const [risVerified, setRisVerified] = useState(false);
    const [shareToast, setShareToast] = useState(false);
    const [emailToast, setEmailToast] = useState(false);

    // Share modal state
    const [showShareModal, setShowShareModal] = useState(false);
    const [pendingShareStep, setPendingShareStep] = useState<SimulationStep | null>(null);
    const [platformUsers, setPlatformUsers] = useState<any[]>([]);
    const [usersLoading, setUsersLoading] = useState(false);
    const [selectedUserIds, setSelectedUserIds] = useState<Set<string>>(new Set());
    const [userSearch, setUserSearch] = useState('');

    const insightsEndRef = useRef<HTMLDivElement>(null);

    /** Render a string that may contain **bold** markers as React elements. */
    const renderFormatted = (text: string) => {
        if (!text) return null;
        // Split on numbered list items (1. 2. 3.) and blank lines for paragraph breaks
        const paragraphs = text.split(/\n{2,}|\n(?=\d+\.\s)/);
        return (
            <>
                {paragraphs.map((para, pi) => {
                    // Convert **...** to bold spans
                    const parts = para.split(/\*\*(.+?)\*\*/g);
                    const inline = parts.map((part, i) =>
                        i % 2 === 1
                            ? <strong key={i} className="font-semibold text-slate-900">{part}</strong>
                            : part
                    );
                    return (
                        <p key={pi} className={pi > 0 ? 'mt-2' : ''}>
                            {inline}
                        </p>
                    );
                })}
            </>
        );
    };

    // Stale RIS data alert
    const [risStale, setRisStale] = useState(false);
    const [risUploadedAt, setRisUploadedAt] = useState<string | null>(null);
    const [staleDismissed, setStaleDismissed] = useState(false);

    // SO Run History
    const [soRunHistory, setSoRunHistory] = useState<SoRunRecord[]>([]);
    const [loadingSoHistory, setLoadingSoHistory] = useState(false);
    const [showHistory, setShowHistory] = useState(false);

    // Skill Gap mode selection
    const [skillGapMode, setSkillGapMode] = useState<'so_analysis' | 'org_scan' | null>(null);

    useEffect(() => {
        getDataFreshness().then(res => {
            const ris = res.freshness.ris_employees;
            setRisStale(ris.is_stale);
            setRisUploadedAt(ris.uploaded_at ? new Date(ris.uploaded_at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : null);
        }).catch(() => {});
    }, []);

    // Fetch SO run history when a signal is selected — auto-show latest run
    useEffect(() => {
        if (!selectedScenarioId) { setSoRunHistory([]); return; }
        const soId = selectedScenarioId.startsWith('SIG-')
            ? selectedScenarioId.replace('SIG-', '')
            : selectedScenarioId;
        setLoadingSoHistory(true);
        getSoHistory(soId)
            .then(res => {
                const history = res.history || [];
                setSoRunHistory(history);
                // Auto-show latest run in ANALYSIS view if no live run exists yet
                if (history.length > 0) {
                    const latest = history[0];
                    if (latest.candidates_snapshot && latest.candidates_snapshot.length > 0) {
                        const step: SimulationStep = {
                            agent: AgentType.DEMAND,
                            message: latest.recommendation || 'Full match analysis complete.',
                            status: latest.has_gap ? 'warning' : 'success',
                            dataSnapshot: latest.candidates_snapshot,
                            delay: 0,
                            so_id: selectedScenarioId,
                            match_count: latest.match_count,
                            has_critical_gap: latest.has_gap,
                            recommendation: latest.recommendation,
                            urgency: latest.urgency,
                            timestamp: latest.created_at,
                        };
                        setManualChain(prev => {
                            const alreadyHasLive = prev.some(r => r.so_id === selectedScenarioId && r.agent === AgentType.DEMAND);
                            return alreadyHasLive ? prev : [step, ...prev];
                        });
                        setNextAgentSelection(AgentType.DEMAND);
                        setBuilderView('ANALYSIS');
                    }
                }
            })
            .catch(() => setSoRunHistory([]))
            .finally(() => setLoadingSoHistory(false));
    }, [selectedScenarioId]);

    // New Required Agent Order
    const WORKFLOW_ORDER = [
        AgentType.CRM_PIPELINE,
        AgentType.WORKFORCE_INSIGHT,
        AgentType.DEMAND,
        AgentType.BENCH,
        AgentType.SKILL_GAP,
        AgentType.ATTRITION,
        AgentType.RAMP_DOWN,
        AgentType.RM_SERVICE,
        AgentType.PROJECT_STAFFING,
    ];

    useEffect(() => {
        const fetchSignals = async () => {
            setLoading(true);
            const data = await db.signals.getAll();
            setScenarios(data);
            setLoading(false);
        };
        fetchSignals();
    }, []);

    const scrollToBottom = () => {
        insightsEndRef.current?.scrollIntoView({ behavior: "smooth" });
    };

    useEffect(() => {
        if (workflowMode === 'ORCHESTRATOR') {
            scrollToBottom();
        }
    }, [insights, workflowMode]);

    const fetchMatchHistory = async () => {
        try {
            const res = await getHistory(50);
            if (res.history && Array.isArray(res.history)) {
                const mappedHistory: SimulationStep[] = res.history.map((h: any) => ({
                    agent: AgentType.DEMAND,
                    action: `Historical Run: ${h.so_id}`,
                    result: h.recommendation || 'Analysis completed.',
                    status: 'COMPLETED',
                    so_id: `SIG-${h.so_id}`,
                    department_id: h.department_id,
                    urgency: h.urgency,
                    match_count: h.match_count,
                    has_critical_gap: h.has_critical_gap,
                    recommendation: h.recommendation,
                    timestamp: h.created_at,
                    dataSnapshot: [] // Empty default as full snapshot isn't strictly loaded in simple list API
                }));
                // We keep existing manualChain items if they correspond to live runs in current session
                setManualChain(prev => {
                    const currentIds = new Set(prev.map(p => p.so_id));
                    const newItems = mappedHistory.filter(h => !currentIds.has(h.so_id));
                    return [...prev, ...newItems].sort((a, b) =>
                        new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime()
                    );
                });
            }
        } catch (err) {
            console.error("Failed to fetch match history:", err);
        }
    };

    useEffect(() => {
        if (workflowMode === 'MANUAL_BUILDER') {
            fetchMatchHistory();
        } else {
            setManualChain([]);
        }
        setNextAgentSelection(null);
        setInsights([]);
        setActiveAgent(null);
        setRequestSent(false);
        setBuilderView('SELECT_AGENT');
        setRisVerified(false);
        setShareToast(false);
        setEmailToast(false);
        setSkillGapMode(null);
    }, [workflowMode, selectedScenarioId]);

    // --- Filtering Logic ---
    const filteredScenarios = scenarios.filter(s => {
        const matchesSearch = s.title.toLowerCase().includes(signalSearch.toLowerCase()) ||
            s.description.toLowerCase().includes(signalSearch.toLowerCase()) ||
            s.triggerSource.toLowerCase().includes(signalSearch.toLowerCase());

        if (!matchesSearch) return false;

        if (signalFilter === 'ALL') return true;
        if (signalFilter === 'CRITICAL') return s.title.includes('Critical') || s.title.includes('Resignation');
        if (signalFilter === 'STAFFING') return s.title.includes('Deal') || s.title.includes('Staffing');
        if (signalFilter === 'FINANCE') return s.title.includes('Surge') || s.triggerSource === 'Finance';

        return true;
    });

    const visibleScenarios = user && user.role === 'MANAGER'
        ? filteredScenarios.filter(s => s.assignedTo === user.name)
        : filteredScenarios;

    const runAutoSimulation = async (scenario: Signal) => {
        if (isProcessing) return;

        setSelectedScenarioId(scenario.id);
        setIsProcessing(true);
        setInsights([]);
        setActiveAgent(null);

        await new Promise(r => setTimeout(r, 600));

        const stepsToRun = scenario.steps;

        for (const step of stepsToRun) {
            setActiveAgent(step.agent);
            await new Promise(r => setTimeout(r, step.delay || 1200));
            setInsights(prev => [...prev, step]);
        }

        setIsProcessing(false);
        setActiveAgent(null);
    };

    // --- Manual Builder Functions ---
    const generateDetailedAnalysis = (agent: AgentType, scenario: SimulationScenario): SimulationStep => {
        const isDeal = scenario.title.includes('Deal') || scenario.title.includes('Project');
        const isBenchScenario = scenario.id === 'SC-1'; // Specific check for the Bench Variance scenario
        const delay = 1500;

        switch (agent) {
            case AgentType.CRM_PIPELINE:
                if (isBenchScenario) {
                    return {
                        agent, status: 'success', delay,
                        message: "Pipeline Analysis: 'Target' account showing strong growth signals. 15 new opportunities in negotiation phase requiring Full Stack capabilities.",
                        dataSnapshot: [{ label: 'Account', value: 'Target', status: 'good' }, { label: 'Growth', value: '+15%', status: 'good' }]
                    };
                }
                return {
                    agent,
                    status: 'success',
                    message: `Pipeline analysis for "${scenario.title}" complete.`,
                    delay,
                    dataSnapshot: [
                        { label: 'Win Probability', value: isDeal ? '85%' : 'N/A', status: 'good' },
                        { label: 'Deal Value', value: isDeal ? '$1.2M' : 'N/A', status: 'neutral' },
                        { label: 'Start Date', value: '2024-06-15', status: 'neutral' },
                        { label: 'Stage', value: 'Negotiation', status: 'good' }
                    ]
                };
            case AgentType.WORKFORCE_INSIGHT:
                if (isBenchScenario) {
                    return {
                        agent,
                        status: 'warning',
                        message: "Today's bench is 320. This is 20% higher than the average bench value over the last 3 months. The unplanned releases from AON are high. We see larger demand for Full stack developers in Target account. It is suggested that the testers who are released from AON should be trained on these skills. Also suggest to stop hiring for all testing roles across the organization until the bench comes down.",
                        delay,
                        dataSnapshot: [
                            { label: 'Current Bench', value: '320', status: 'error' },
                            { label: '3-Month Avg', value: '266', status: 'neutral' },
                            { label: 'Variance', value: '+20%', status: 'error' },
                            { label: 'Action', value: 'Freeze Hiring', status: 'warning' }
                        ]
                    };
                }
                return {
                    agent,
                    status: 'success',
                    message: 'Market trend analysis completed against internal utilization metrics.',
                    delay,
                    dataSnapshot: [
                        { label: 'Market Demand', value: 'High', status: 'warning' },
                        { label: 'Rate Benchmarks', value: 'Competitive', status: 'good' },
                        { label: 'Internal Supply', value: 'Low', status: 'error' },
                        { label: 'Cost Trend', value: '+5%', status: 'warning' }
                    ]
                };
            case AgentType.DEMAND:
                if (isBenchScenario) {
                    return {
                        agent, status: 'success', delay,
                        message: "Demand Signal: Target Account has raised requisitions for 12 Full Stack Developers (Java/React).",
                        dataSnapshot: [{ label: 'Role', value: 'Full Stack Dev', status: 'neutral' }, { label: 'Qty', value: '12', status: 'warning' }]
                    };
                }
                return {
                    agent,
                    status: 'success',
                    message: 'Demand signal aggregated. Calculated net resource requirements.',
                    delay,
                    dataSnapshot: [
                        { label: 'Total Roles', value: '3 FTEs', status: 'neutral' },
                        { label: 'Start Priority', value: 'High', status: 'warning' },
                        { label: 'Duration', value: '6 Months', status: 'neutral' },
                        { label: 'Tech Stack', value: 'React, Java', status: 'neutral' }
                    ]
                };
            case AgentType.ATTRITION:
                return {
                    agent,
                    status: 'warning',
                    message: 'Attrition Risk Model run complete. Flagged high-risk individuals.',
                    delay,
                    dataSnapshot: [
                        { label: 'Flight Risk', value: 'High', status: 'error' },
                        { label: 'Impact', value: 'Critical Path', status: 'warning' },
                        { label: 'Sentiment', value: 'Negative', status: 'error' },
                        { label: 'Last Promo', value: '2y ago', status: 'neutral' }
                    ]
                };
            case AgentType.RAMP_DOWN:
                return {
                    agent,
                    status: 'success',
                    message: 'Identified resources rolling off projects in the next 30 days.',
                    delay,
                    dataSnapshot: [
                        { name: 'Dev A', role: 'Java', score: '14 Days', location: 'Roll-off' },
                        { name: 'Dev B', role: 'React', score: '21 Days', location: 'Roll-off' },
                    ]
                };
            case AgentType.BENCH:
                if (isBenchScenario) {
                    return {
                        agent, status: 'success', delay,
                        message: "Bench Composition: 320 Total. 45 Resources released from Project AON (Testing Stream) pending reallocation.",
                        dataSnapshot: [
                            { name: 'AON Tester 1', role: 'Manual Test', score: 'Bench (1d)', location: 'AON Release' },
                            { name: 'AON Tester 2', role: 'Manual Test', score: 'Bench (1d)', location: 'AON Release' },
                        ]
                    };
                }
                return {
                    agent,
                    status: 'success',
                    message: `Bench Agent search complete.`,
                    delay,
                    dataSnapshot: [
                        { name: 'Marcus J.', role: 'Sol. Architect', score: '98% Match', location: 'London' },
                        { name: 'Sarah L.', role: 'DevOps Lead', score: '95% Match', location: 'New York' },
                        { name: 'Elena R.', role: 'Backend Dev', score: '85% Match', location: 'Berlin' }
                    ]
                };
            case AgentType.RM_SERVICE:
                if (isBenchScenario) {
                    return {
                        agent, status: 'success', delay,
                        message: "Optimization Strategy: Initiate 6-week Full Stack Bootcamp for AON resources. Internal fulfillment is cheaper than hiring new Full Stack devs.",
                        dataSnapshot: [{ label: 'Plan', value: 'Upskill', status: 'good' }, { label: 'Savings', value: '$45k', status: 'good' }]
                    };
                }
                return {
                    agent,
                    status: 'success',
                    message: 'Resource allocation conflicts resolved. Fulfillment strategy ready.',
                    delay,
                    dataSnapshot: [
                        { label: 'Conflicts', value: '2 Resolved', status: 'good' },
                        { label: 'Fulfillment', value: 'Internal', status: 'neutral' },
                        { label: 'SLA Status', value: 'On Track', status: 'good' }
                    ]
                };
            case AgentType.PROJECT_STAFFING:
                return {
                    agent,
                    status: 'success',
                    message: `Staffing plan generated.`,
                    delay,
                    dataSnapshot: [
                        { name: 'Marcus J.', role: 'Sol. Architect', score: 'Allocated', location: 'London' },
                        { name: 'Sarah L.', role: 'DevOps Lead', score: 'Allocated', location: 'New York' },
                    ]
                };
            case AgentType.SKILL_GAP:
                if (isBenchScenario) {
                    return {
                        agent, status: 'warning', delay,
                        message: "Capability Analysis: The 45 resources from AON are Manual Testers. Target Account requires Java/React Full Stack. 85% Skill Gap identified.",
                        dataSnapshot: [
                            { label: 'Supply', value: 'Manual Test', status: 'error' },
                            { label: 'Demand', value: 'Java Full Stack', status: 'neutral' },
                            { label: 'Gap', value: 'Critical', status: 'error' }
                        ]
                    };
                }
                return {
                    agent,
                    status: 'success',
                    message: `TalentX Skill Graph scan complete. Identified best internal matches based on verified capabilities.`,
                    delay,
                    dataSnapshot: [
                        { name: 'Marcus J.', role: 'Sol. Architect', score: '98% Match', location: 'London' },
                        { name: 'Sarah L.', role: 'DevOps Lead', score: '95% Match', location: 'New York' },
                        { name: 'Elena R.', role: 'Backend Dev', score: '85% Match', location: 'Berlin' }
                    ]
                };
            default:
                return {
                    agent,
                    status: 'success',
                    message: `Analysis complete for ${scenario.title}.`,
                    delay: 1000
                };
        }
    };

    const executeManualStep = async (agentOverride?: AgentType) => {
        const agentToRun = agentOverride ?? nextAgentSelection;
        if (!agentToRun || !selectedScenarioId) return;

        setIsProcessing(true);
        const scenario = scenarios.find(s => s.id === selectedScenarioId);
        const agentCfg = AGENT_CONFIG[agentToRun];

        setActiveAgent(agentToRun);

        // If agent is LIVE, call the real backend
        if (agentCfg?.active && agentCfg?.backendId) {
            try {
                let liveStep: SimulationStep;

                if (agentCfg.backendId === 'DEMAND_AGENT') {
                    // Combine the flow and call runMatch
                    const res = await runMatch({
                        so_id: scenario?.id && scenario.id.startsWith('SIG-') ? scenario.id.replace('SIG-', '') : undefined,
                        raw_signal: scenario?.title ? `${scenario.title}: ${scenario.description}` : '',
                    });

                    if (res.error) throw new Error(res.error);

                    const candidatesList = (res.candidates || []).map((c: any, i: number) => ({
                        id: i + 1,
                        employee_name: c.employee_name || c.name || 'Unknown Candidate',
                        employee_id: c.employee_id || c.emplid || '',
                        grade: c.grade || '',
                        normalized_grade: c.normalized_grade || c.grade || '',
                        department: c.department || '',
                        match_score: c.match_score || c.score || 0,
                        bench_status: c.bench_status || c.is_bench,
                        priority_tier: c.priority_tier || null,
                        allocation_percent: c.allocation_percent || c.alloc_pct || 0,
                        city: c.city || '',
                        location_category: c.location_category || '',
                        country: c.country || '',
                        seniority: c.seniority || '—',
                        matched_skills: c.matched_skills || c.skills_matched || [],
                        close_matched_skills: c.close_matched_skills || [],
                        missing_skills: c.missing_skills || c.skills_missing || []
                    }));

                    liveStep = {
                        agent: agentToRun,
                        message: res.executive_summary || res.demand_validation || 'Full match analysis complete.',
                        status: res.has_gap ? 'warning' : 'success',
                        dataSnapshot: candidatesList.length > 0 ? candidatesList : undefined,
                        demandData: res.demand || null,
                        delay: 0,
                        so_id: scenario?.id || 'Unknown',
                        department_id: scenario?.department || 'Unknown',
                        urgency: scenario?.urgency || 'MEDIUM',
                        match_count: candidatesList.length,
                        has_critical_gap: res.has_gap || candidatesList.length === 0,
                        recommendation: res.executive_summary ? res.executive_summary.substring(0, 50) + '...' : 'BENCH_DEPLOY',
                        timestamp: new Date().toISOString(),
                    };
                } else if (agentCfg.backendId === 'SKILL_GAP_AGENT') {
                    // Skill Gap: support org scan mode or SO analysis
                    let res: any;
                    if (skillGapMode === 'org_scan') {
                        res = await runSkillGapOrgScan();
                    } else {
                        // SO analysis: pass candidates + demand context from the prior demand run.
                        // Fallback demand context: build from scenario.demandData (the SO record
                        // already loaded in the signal queue) so the backend always has the
                        // correct role/grade/skills even when no Demand Agent run preceded this.
                        const demandRun = manualChain
                            .filter(s => s.so_id === selectedScenarioId)
                            .find(r => r.agent === AgentType.DEMAND);
                        const candidatesCtx = demandRun?.dataSnapshot && 'employee_name' in (demandRun.dataSnapshot[0] || {})
                            ? (demandRun.dataSnapshot as any[])
                            : undefined;
                        const demandCtx: any = demandRun?.demandData || (
                            scenario?.demandData ? {
                                so_id: scenario.id?.replace('SIG-', ''),
                                department_id: scenario.demandData.department || '',
                                requirements: [{
                                    role:     scenario.demandData.role || '',
                                    grade:    scenario.demandData.grade || '',
                                    skills:   scenario.demandData.primary_skill
                                                ? [scenario.demandData.primary_skill]
                                                : [],
                                    quantity: scenario.demandData.quantity || 1,
                                }],
                            } : undefined
                        );
                        res = await runAgentAnalysis({
                            agent_type: 'SKILL_GAP_AGENT',
                            signal_title: scenario?.title || '',
                            signal_description: scenario?.description || '',
                            so_id: selectedScenarioId || undefined,
                            mode: 'so_analysis',
                            ...(candidatesCtx ? { candidates_context: candidatesCtx } : {}),
                            ...(demandCtx ? { demand_context: demandCtx } : {}),
                        });
                    }

                    liveStep = {
                        agent: agentToRun,
                        message: res.message || 'Gap analysis complete.',
                        status: res.status === 'error' ? 'error' : res.status === 'warning' ? 'warning' : 'success',
                        // Store full gap data for rich rendering
                        dataSnapshot: res.data ? [
                            { label: 'Mode', value: skillGapMode === 'org_scan' ? 'Org-Level Scan' : 'SO Analysis', status: 'neutral' },
                            ...(res.data.trigger_external_hire !== undefined ? [{
                                label: 'External Hire Needed',
                                value: res.data.trigger_external_hire ? 'YES — Trigger Hire' : 'NO — Internal Supply',
                                status: res.data.trigger_external_hire ? 'error' : 'good',
                            }] : []),
                            ...(res.data.primary_recommendation ? [{ label: 'Recommendation', value: res.data.primary_recommendation, status: 'neutral' }] : []),
                            ...(res.data.candidates_analyzed !== undefined ? [{ label: 'Candidates Analyzed', value: String(res.data.candidates_analyzed), status: 'neutral' }] : []),
                            ...(res.data.viable_count !== undefined ? [{ label: 'Viable', value: String(res.data.viable_count), status: res.data.viable_count > 0 ? 'good' : 'error' }] : []),
                        ] : undefined,
                        // Store upskill plans and org scan data for the detail panel
                        gapData: res.data,
                        delay: 0,
                        so_id: selectedScenarioId,
                        timestamp: new Date().toISOString(),
                    };
                } else {
                    const res = await runAgentAnalysis({
                        agent_type: agentCfg.backendId as 'DEMAND_AGENT' | 'SKILL_GAP_AGENT',
                        signal_title: scenario?.title || '',
                        signal_description: scenario?.description || '',
                    });

                    liveStep = {
                        agent: agentToRun,
                        message: res.message || 'Analysis complete.',
                        status: res.status === 'error' ? 'error' : res.status === 'warning' ? 'warning' : 'success',
                        dataSnapshot: res.data ? Object.entries(res.data)
                            .filter(([k, v]) => v !== null && v !== '' && v !== undefined && !(Array.isArray(v) && v.length === 0))
                            .slice(0, 6)
                            .map(([k, v]) => ({
                                label: k.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase()),
                                value: Array.isArray(v) ? (v as any[]).slice(0, 3).join(', ') + ((v as any[]).length > 3 ? '…' : '') :
                               typeof v === 'object' ? Object.values(v as object).slice(0, 2).join(' / ') : String(v),
                                status: res.status === 'warning' ? 'warning' : 'good',
                            })) : undefined,
                        delay: 0,
                        so_id: selectedScenarioId,
                        timestamp: new Date().toISOString(),
                    };
                }

                setManualChain(prev => [liveStep, ...prev]);
            } catch (err: any) {
                const errorStep: SimulationStep = {
                    agent: agentToRun,
                    message: `Backend error: ${err.message || 'Unknown error'}`,
                    status: 'error',
                    delay: 0,
                    so_id: selectedScenarioId,
                    timestamp: new Date().toISOString(),
                };
                setManualChain(prev => [errorStep, ...prev]);
            }
        } else {
            // Fallback: use mock simulation for inactive agents
            const step = { ...generateDetailedAnalysis(agentToRun, scenario!), so_id: selectedScenarioId, timestamp: new Date().toISOString() };
            await new Promise(r => setTimeout(r, step.delay));
            setManualChain(prev => [step, ...prev]);
        }

        // Keep nextAgentSelection so the result card renders immediately
        setIsProcessing(false);
        setActiveAgent(null);

        // Auto-refresh SO run history so the new run appears in the History panel
        if (selectedScenarioId) {
            const soId = selectedScenarioId.startsWith('SIG-')
                ? selectedScenarioId.replace('SIG-', '')
                : selectedScenarioId;
            getSoHistory(soId)
                .then(res => setSoRunHistory(res.history || []))
                .catch(() => {});
        }
    };

    const rerunAgent = () => {
        if (!nextAgentSelection || !selectedScenarioId) return;
        // Skill Gap in SO analysis mode: re-run directly (same as other agents).
        // Only reset to mode picker when no mode has been chosen yet (org_scan vs so_analysis).
        if (nextAgentSelection === AgentType.SKILL_GAP && !skillGapMode) {
            setBuilderView('SELECT_AGENT');
            return;
        }
        // All agents (including Skill Gap once mode is set): clear prior result and re-execute.
        setManualChain(prev => prev.filter(r => !(r.so_id === selectedScenarioId && r.agent === nextAgentSelection)));
        executeManualStep(nextAgentSelection);
    };

    const loadHistoryRun = (record: SoRunRecord) => {
        const step: SimulationStep = {
            agent: AgentType.DEMAND,
            message: record.recommendation || 'Full match analysis complete.',
            status: record.has_gap ? 'warning' : 'success',
            dataSnapshot: record.candidates_snapshot || [],
            delay: 0,
            so_id: selectedScenarioId,
            match_count: record.match_count,
            has_critical_gap: record.has_gap,
            recommendation: record.recommendation,
            urgency: record.urgency,
            timestamp: record.created_at,
        };
        setManualChain(prev => [step, ...prev.filter(r => !(r.so_id === selectedScenarioId && r.agent === AgentType.DEMAND))]);
        setNextAgentSelection(AgentType.DEMAND);
        setBuilderView('ANALYSIS');
    };

    const shareHistoryRun = async (record: SoRunRecord) => {
        const scenario = scenarios.find(s => s.id === selectedScenarioId);
        const step: SimulationStep = {
            agent: AgentType.DEMAND,
            message: record.recommendation || 'Full match analysis complete.',
            status: record.has_gap ? 'warning' : 'success',
            // Include both candidates + data sources so inbox recipients get the full picture
            dataSnapshot: {
                candidates: record.candidates_snapshot || [],
                data_sources: record.data_sources || {},
                run_at: record.created_at,
                match_count: record.match_count,
                viable_count: record.viable_count,
                has_gap: record.has_gap,
                so_id: record.so_id,
                so_title: scenario?.title || record.so_id,
            },
            delay: 0,
            so_id: selectedScenarioId,
            match_count: record.match_count,
            has_critical_gap: record.has_gap,
            recommendation: record.recommendation,
            urgency: record.urgency,
            timestamp: record.created_at,
        };
        setPendingShareStep(step);
        setShowShareModal(true);
        setSelectedUserIds(new Set());
        setUserSearch('');
        setUsersLoading(true);
        try {
            const res = await listUsers();
            setPlatformUsers((res.users || []).filter((u: any) => u.is_active));
        } catch {
            setPlatformUsers([]);
        }
        setUsersLoading(false);
    };

    const submitManualWorkflow = async () => {
        if (!selectedScenarioId || manualChain.length === 0) return;

        setIsProcessing(true);
        const scenario = scenarios.find(s => s.id === selectedScenarioId);

        setIsProcessing(false);
        setRequestSent(true);
        setTimeout(() => {
            setRequestSent(false);
            setManualChain([]);
            setNextAgentSelection(null);
        }, 2500);
    };

    const removeManualStep = (index: number) => {
        setManualChain(prev => prev.filter((_, i) => i !== index));
    };


    // --- Post-Analysis Helpers ---

    const downloadCSV = (step: SimulationStep) => {
        const scenario = scenarios.find(s => s.id === selectedScenarioId);
        const dd = scenario?.demandData || {};
        const rows: string[][] = [];

        // Metadata header
        rows.push(['WorkForge Analysis Export']);
        rows.push(['SO ID', selectedScenarioId || '']);
        rows.push(['Role', dd.role || '']);
        rows.push(['Department', dd.department || '']);
        rows.push(['Primary Skill', dd.primary_skill || '']);
        rows.push(['Qty Required', String(dd.quantity || '')]);
        rows.push(['Experience Required', dd.experience || '']);
        rows.push(['Agent', AGENT_CONFIG[step.agent]?.name || step.agent]);
        rows.push(['Status', step.status]);
        rows.push(['Analysis Summary', step.message]);
        rows.push(['Exported At', new Date().toLocaleString()]);
        rows.push([]);

        const snap = step.dataSnapshot;
        if (Array.isArray(snap) && snap.length > 0) {
            if ('employee_name' in snap[0]) {
                rows.push(['#', 'Employee Name', 'Employee ID', 'Grade', 'IS Grade', 'Department', 'Match Score', 'Priority Tier', 'Allocation %', 'Seniority', 'Exact Skills', 'Close Skills', 'Missing Skills']);
                snap.forEach((r: any, i: number) => {
                    const tierLabel = r.priority_tier === 1 ? 'P1-Bench' : r.priority_tier === 2 ? 'P2-SoonFree' : r.priority_tier === 3 ? 'P3-Internal' : (r.bench_status ? 'Bench' : 'Allocated');
                    rows.push([
                        String(i + 1), r.employee_name || '', r.employee_id || '', r.grade || '',
                        r.normalized_grade || r.grade || '',
                        r.department || '', String(r.score || 0), tierLabel,
                        String(r.allocation_percent || 0) + '%', r.seniority || '',
                        (r.matched_skills || []).join('; '),
                        (r.close_matched_skills || []).join('; '),
                        (r.missing_skills || []).join('; '),
                    ]);
                });
            } else if ('label' in snap[0]) {
                rows.push(['Metric', 'Value', 'Status']);
                snap.forEach((r: any) => rows.push([r.label || '', String(r.value || ''), r.status || '']));
            } else if ('name' in snap[0]) {
                rows.push(['Name', 'Role', 'Score / Status', 'Location']);
                snap.forEach((r: any) => rows.push([r.name || '', r.role || '', r.score || '', r.location || '']));
            }
        }

        const csv = rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `WorkForge_${selectedScenarioId}_${AGENT_CONFIG[step.agent]?.name?.replace(/\s+/g, '_') || 'Analysis'}_${new Date().toISOString().slice(0, 10)}.csv`;
        a.click();
        URL.revokeObjectURL(url);
    };

    const openShareModal = async (step: SimulationStep) => {
        if (!risVerified) return;
        setPendingShareStep(step);
        setShowShareModal(true);
        setSelectedUserIds(new Set());
        setUserSearch('');
        setUsersLoading(true);
        try {
            const res = await listUsers();
            setPlatformUsers((res.users || []).filter((u: any) => u.is_active));
        } catch {
            setPlatformUsers([]);
        }
        setUsersLoading(false);
    };

    const confirmShare = () => {
        if (!pendingShareStep || !selectedScenarioId) return;
        const scenario = scenarios.find(s => s.id === selectedScenarioId);
        selectedUserIds.forEach(userId => {
            const target = platformUsers.find((u: any) => String(u.id) === userId);
            if (!target) return;
            addInboxItem({
                so_id: selectedScenarioId,
                so_title: scenario?.demandData?.role || selectedScenarioId,
                agent_name: AGENT_CONFIG[pendingShareStep.agent]?.name || pendingShareStep.agent,
                analysis_summary: pendingShareStep.message,
                match_count: pendingShareStep.match_count,
                has_gap: pendingShareStep.has_critical_gap,
                from_user: user?.name || 'Unknown',
                from_role: user?.role || 'MANAGER',
                to_role: target.role,
                to_user_id: String(target.id),
                ris_verified: true,
                data_snapshot: pendingShareStep.dataSnapshot,
                status: 'UNREAD',
            });
        });
        setShowShareModal(false);
        setShareToast(true);
        setTimeout(() => setShareToast(false), 3500);
    };

    const toggleUserSelection = (userId: string) => {
        setSelectedUserIds(prev => {
            const next = new Set(prev);
            next.has(userId) ? next.delete(userId) : next.add(userId);
            return next;
        });
    };

    const sendEmail = () => {
        setEmailToast(true);
        setTimeout(() => setEmailToast(false), 3000);
    };

    // --- Render Helpers ---

    const renderInsightCard = (step: SimulationStep, idx: number, isManualView = false) => {
        const agentInfo = AGENT_CONFIG[step.agent];
        const isError = step.status === 'error';
        const isWarning = step.status === 'warning';

        const wrapperProps = {
            initial: { opacity: 0, y: 20 },
            animate: { opacity: 1, y: 0 },
            className: isManualView ? 'w-full' : 'mb-4'
        };

        const isListSnapshot = Array.isArray(step.dataSnapshot) && step.dataSnapshot.length > 0 && ('grade' in step.dataSnapshot[0] || 'role' in step.dataSnapshot[0]);
        const isKeyValueSnapshot = Array.isArray(step.dataSnapshot) && step.dataSnapshot.length > 0 && 'label' in step.dataSnapshot[0];

        // ── Skill Gap rich card ─────────────────────────────────────────────
        if (step.agent === AgentType.SKILL_GAP && step.gapData) {
            const gd = step.gapData;
            const plans: any[] = gd.upskill_plans || [];
            const recs: any[] = gd.recommendations || [];
            const orgScan = gd.top_skill_gaps !== undefined;
            const tb = gd.tier_breakdown || {};
            const strategy: string = tb.strategy || (gd.trigger_external_hire ? 'EXTERNAL_HIRE' : 'BENCH_DEPLOY');
            const strategyMeta: Record<string, { label: string; cls: string }> = {
                BENCH_DEPLOY:    { label: '✓ Bench Deploy',     cls: 'bg-emerald-50 text-emerald-700 border-emerald-300' },
                HYBRID_PIPELINE: { label: '⚡ Hybrid Pipeline',  cls: 'bg-violet-50 text-violet-700 border-violet-300' },
                EXTERNAL_HIRE:   { label: '⚠ External Hire',    cls: 'bg-red-50 text-red-700 border-red-300' },
            };
            const sm = strategyMeta[strategy] || strategyMeta.EXTERNAL_HIRE;
            return (
                <motion.div {...wrapperProps}>
                    <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
                        {/* Header */}
                        <div className={`px-4 py-3 border-b flex items-center justify-between ${isWarning ? 'bg-amber-50 border-amber-100' : 'bg-emerald-50 border-emerald-100'}`}>
                            <div className="flex items-center gap-2">
                                {agentInfo.icon}
                                <span className="text-xs font-bold text-gray-700 uppercase">{agentInfo.name} — {orgScan ? 'Org Scan' : 'SO Analysis'}</span>
                            </div>
                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded border ${sm.cls}`}>{sm.label}</span>
                        </div>
                        <div className="p-4 space-y-4">
                            {/* Summary */}
                            <div className="text-[12px] text-slate-700 leading-relaxed">{renderFormatted(step.message)}</div>

                            {/* Staffing breakdown (SO analysis only) */}
                            {!orgScan && (
                                <div className="grid grid-cols-4 gap-3">
                                    {[
                                        { label: 'Required',          val: tb.ne_count != null ? (gd.candidates_analyzed ?? '—') : (gd.candidates_analyzed ?? '—'), sub: 'total candidates' },
                                        { label: 'Bench Ready (NE)',  val: tb.ne_count ?? gd.viable_count ?? '—', sub: 'deploy now', cls: 'text-emerald-600' },
                                        { label: 'Pipeline (BE+NI)',  val: tb.pipeline_count ?? '—', sub: 'upskill track', cls: 'text-violet-600' },
                                        { label: 'Ext. Hire Needed',  val: tb.external_hire_needed ?? '—', sub: 'open positions', cls: tb.external_hire_needed > 0 ? 'text-red-600' : 'text-slate-500' },
                                    ].map((m, i) => (
                                        <div key={i} className="bg-slate-50 rounded-lg p-2.5">
                                            <p className="text-[9px] font-bold text-slate-400 uppercase">{m.label}</p>
                                            <p className={`text-[15px] font-bold mt-0.5 ${(m as any).cls || 'text-slate-800'}`}>{m.val}</p>
                                            <p className="text-[9px] text-slate-400">{m.sub}</p>
                                        </div>
                                    ))}
                                </div>
                            )}

                            {/* Hybrid pipeline explanation */}
                            {strategy === 'HYBRID_PIPELINE' && !orgScan && (
                                <div className="bg-violet-50 border border-violet-200 rounded-lg px-3 py-2 text-[11px] text-violet-800">
                                    <span className="font-bold">Hybrid Pipeline:</span> Hire <span className="font-bold">{tb.external_hire_needed} externally</span> to fill the immediate gap, while running a parallel upskill track for the <span className="font-bold">{tb.pipeline_count} BE/NI candidates</span> below — they become deployment-ready once trained.
                                </div>
                            )}

                            {/* Org scan top gaps */}
                            {orgScan && gd.top_skill_gaps && (
                                <div>
                                    <p className="text-[10px] font-bold text-slate-500 uppercase mb-1.5">Top Org-Level Skill Gaps</p>
                                    <div className="flex flex-wrap gap-1.5">
                                        {(gd.top_skill_gaps as any[]).map((g: any, i: number) => (
                                            <span key={i} className={`text-[10px] font-semibold px-2 py-0.5 rounded border ${
                                                g.severity === 'Critical' ? 'bg-red-50 text-red-700 border-red-200' :
                                                g.severity === 'High' ? 'bg-amber-50 text-amber-700 border-amber-200' :
                                                'bg-slate-50 text-slate-600 border-slate-200'
                                            }`}>{g.skill} ({g.so_count} SOs)</span>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {/* Recommendations */}
                            {recs.length > 0 && (
                                <div>
                                    <p className="text-[10px] font-bold text-slate-500 uppercase mb-1.5">Recommendations</p>
                                    <div className="space-y-1">
                                        {recs.slice(0, 4).map((r: any, i: number) => (
                                            <div key={i} className="flex items-start gap-2 text-[11px]">
                                                <span className={`shrink-0 text-[9px] font-bold px-1.5 py-0.5 rounded ${
                                                    r.priority === 'High' ? 'bg-red-50 text-red-700' :
                                                    r.priority === 'Medium' ? 'bg-amber-50 text-amber-700' :
                                                    'bg-slate-50 text-slate-500'
                                                }`}>{r.action}</span>
                                                <span className="text-slate-600">{r.target} · {r.timeline}</span>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {/* Individual upskilling maps — collapsible per candidate */}
                            {plans.length > 0 && (
                                <div>
                                    <p className="text-[10px] font-bold text-slate-500 uppercase mb-2">
                                        Pipeline Upskilling Roadmaps
                                        <span className="ml-1.5 text-[9px] font-normal text-slate-400 normal-case">({plans.length} candidates — click to expand)</span>
                                    </p>
                                    <div className="space-y-1.5">
                                        {plans.map((plan: any, i: number) => (
                                            <details key={i} className={`group border rounded-lg overflow-hidden ${
                                                plan.tier === 'BE'
                                                    ? 'border-amber-200'
                                                    : 'border-violet-200'
                                            }`}>
                                                {/* Collapsed header — always visible */}
                                                <summary className={`flex items-center justify-between px-3 py-2 cursor-pointer select-none list-none ${
                                                    plan.tier === 'BE' ? 'bg-amber-50/70' : 'bg-violet-50/70'
                                                }`}>
                                                    <div className="flex items-center gap-2 min-w-0">
                                                        {/* Chevron */}
                                                        <svg className="w-3 h-3 shrink-0 text-slate-400 transition-transform group-open:rotate-90" viewBox="0 0 12 12" fill="none">
                                                            <path d="M4 2l4 4-4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                                                        </svg>
                                                        <p className="text-[11.5px] font-bold text-slate-800 truncate">{plan.employee_name}</p>
                                                        <span className={`shrink-0 text-[8.5px] font-bold px-1.5 py-0.5 rounded uppercase border ${
                                                            plan.tier === 'BE'
                                                                ? 'bg-amber-100 text-amber-700 border-amber-300'
                                                                : 'bg-violet-100 text-violet-700 border-violet-300'
                                                        }`}>{plan.tier === 'BE' ? 'Future Bench' : 'Non-Billable'}</span>
                                                    </div>
                                                    <div className="flex items-center gap-1.5 shrink-0 ml-2">
                                                        <span className="text-[9px] font-bold text-blue-700 bg-blue-100 border border-blue-200 px-1.5 py-0.5 rounded">
                                                            {plan.readiness_weeks}w to ready
                                                        </span>
                                                        <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded border ${
                                                            plan.confidence === 'High'   ? 'bg-emerald-50 text-emerald-700 border-emerald-200' :
                                                            plan.confidence === 'Medium' ? 'bg-amber-50 text-amber-700 border-amber-200' :
                                                            'bg-red-50 text-red-700 border-red-200'
                                                        }`}>{plan.confidence}</span>
                                                        <span className="text-[9px] text-slate-400 font-medium">
                                                            {plan.training_plan?.length || 0} modules
                                                        </span>
                                                    </div>
                                                </summary>

                                                {/* Expanded body */}
                                                <div className={`px-3 pb-3 pt-2 space-y-2 ${
                                                    plan.tier === 'BE' ? 'bg-amber-50/30' : 'bg-violet-50/30'
                                                }`}>
                                                    {/* Bridge skills */}
                                                    {plan.bridge_skills?.length > 0 && (
                                                        <div>
                                                            <p className="text-[9px] font-bold text-slate-400 uppercase mb-1">Fast-Track via Bridge Skills</p>
                                                            <div className="flex flex-wrap gap-1">
                                                                {plan.bridge_skills.map((b: string, bi: number) => (
                                                                    <span key={bi} className="text-[9px] bg-teal-50 text-teal-700 border border-teal-200 px-1.5 py-0.5 rounded">⚡ {b}</span>
                                                                ))}
                                                            </div>
                                                        </div>
                                                    )}
                                                    {/* Missing skills */}
                                                    {plan.missing_skills?.length > 0 && (
                                                        <div>
                                                            <p className="text-[9px] font-bold text-slate-400 uppercase mb-1">Skills Needed from Scratch</p>
                                                            <div className="flex flex-wrap gap-1">
                                                                {plan.missing_skills.map((s: string, si: number) => (
                                                                    <span key={si} className="text-[9px] bg-rose-50 text-rose-600 border border-rose-200 px-1.5 py-0.5 rounded">{s}</span>
                                                                ))}
                                                            </div>
                                                        </div>
                                                    )}
                                                    {/* Training plan table */}
                                                    {plan.training_plan?.length > 0 && (
                                                        <div>
                                                            <p className="text-[9px] font-bold text-slate-400 uppercase mb-1">Training Roadmap</p>
                                                            <div className="border border-slate-100 rounded overflow-hidden">
                                                                <table className="w-full text-left border-collapse">
                                                                    <thead>
                                                                        <tr className="bg-slate-50 border-b border-slate-100">
                                                                            <th className="px-2 py-1 text-[8.5px] font-bold text-slate-400 uppercase">Skill</th>
                                                                            <th className="px-2 py-1 text-[8.5px] font-bold text-slate-400 uppercase">Course</th>
                                                                            <th className="px-2 py-1 text-[8.5px] font-bold text-slate-400 uppercase text-center">Weeks</th>
                                                                            <th className="px-2 py-1 text-[8.5px] font-bold text-slate-400 uppercase text-center">Priority</th>
                                                                        </tr>
                                                                    </thead>
                                                                    <tbody>
                                                                        {(plan.training_plan as any[]).map((t: any, j: number) => (
                                                                            <tr key={j} className="border-b border-slate-100 last:border-0">
                                                                                <td className="px-2 py-1">
                                                                                    <span className="text-[10px] font-semibold text-slate-800">{t.skill}</span>
                                                                                    {t.fast_track && <span className="ml-1 text-[8px] text-teal-600 font-bold">⚡</span>}
                                                                                </td>
                                                                                <td className="px-2 py-1 text-[9.5px] text-slate-600">{t.course}</td>
                                                                                <td className="px-2 py-1 text-[9.5px] text-slate-500 text-center">{t.duration_weeks}w</td>
                                                                                <td className="px-2 py-1 text-center">
                                                                                    <span className={`text-[8.5px] font-bold px-1 py-0.5 rounded ${
                                                                                        t.priority === 'High'   ? 'bg-red-50 text-red-600' :
                                                                                        t.priority === 'Medium' ? 'bg-amber-50 text-amber-600' :
                                                                                        'bg-slate-50 text-slate-400'
                                                                                    }`}>{t.priority}</span>
                                                                                </td>
                                                                            </tr>
                                                                        ))}
                                                                    </tbody>
                                                                </table>
                                                            </div>
                                                        </div>
                                                    )}
                                                </div>
                                            </details>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                </motion.div>
            );
        }

        if (isListSnapshot) {
            const snap = step.dataSnapshot as any[];
            const neRows = snap.filter(r => r.priority_tier === 1);
            const beRows = snap.filter(r => r.priority_tier === 2);
            const niRows = snap.filter(r => r.priority_tier === 3);
            const ungrouped = snap.filter(r => !r.priority_tier);
            const hasTiers = neRows.length > 0 || beRows.length > 0 || niRows.length > 0;

            // Always show all 3 tiers so users can see each category was evaluated
            const tierGroups = hasTiers ? [
                { label: 'NE — Available Bench', sublabel: 'Immediately deployable (0% allocation)', rows: neRows, emptyMsg: 'No bench employees available right now', headerCls: 'bg-sky-50 border-sky-200 text-sky-800', badgeCls: 'bg-sky-100 text-sky-700 border-sky-300' },
                { label: 'BE — Future Bench', sublabel: 'Releasing within 30 days', rows: beRows, emptyMsg: 'No employees releasing within the next 30 days', headerCls: 'bg-amber-50 border-amber-200 text-amber-800', badgeCls: 'bg-amber-100 text-amber-700 border-amber-300' },
                { label: 'NI — Non-Billable Internal', sublabel: 'Active but available for redeployment', rows: niRows, emptyMsg: 'No non-billable internal matches found', headerCls: 'bg-violet-50 border-violet-200 text-violet-800', badgeCls: 'bg-violet-100 text-violet-700 border-violet-300' },
            ] : [];

            const renderCandidateRow = (row: any, i: number) => {
                const scoreNum = parseFloat(row.match_score ?? row.score) || 0;
                const barColor = scoreNum >= 70 ? 'bg-emerald-500' : scoreNum >= 50 ? 'bg-amber-500' : 'bg-rose-500';
                const scoreTextColor = scoreNum >= 70 ? 'text-emerald-600' : scoreNum >= 50 ? 'text-amber-600' : 'text-rose-500';
                const locationLabel = [row.city, row.location_category].filter(Boolean).join(' · ') || row.country || '—';
                const isGrade = row.normalized_grade || row.grade || '—';
                return (
                    <tr key={i} className="border-b border-gray-100 hover:bg-slate-50/60 transition-colors">
                        <td className="px-2 py-2 text-[11px] font-medium text-gray-400 text-center">{i + 1}</td>
                        <td className="px-2 py-2">
                            <div className="text-[12px] font-semibold text-gray-900 leading-tight">{row.employee_name}</div>
                            <div className="text-[10px] text-gray-400 mt-0.5">{row.employee_id} · {row.department}</div>
                        </td>
                        <td className="px-2 py-2">
                            <div className="flex items-center gap-1.5">
                                <div className="h-1.5 w-12 bg-gray-100 rounded-full overflow-hidden shrink-0">
                                    <div className={`h-full rounded-full ${barColor}`} style={{ width: `${Math.min(scoreNum, 100)}%` }} />
                                </div>
                                <span className={`text-[11px] font-bold ${scoreTextColor}`}>{scoreNum}</span>
                            </div>
                        </td>
                        <td className="px-2 py-2 text-[11px] font-semibold text-gray-700 text-center">{row.allocation_percent}%</td>
                        <td className="px-2 py-2 text-[10.5px] text-gray-500">{locationLabel}</td>
                        <td className="px-2 py-2 text-[11px] font-semibold text-slate-700 text-center">{isGrade}</td>
                        <td className="px-2 py-2">
                            <div className="flex flex-wrap gap-1">
                                {/* Exact match → green ✓ */}
                                {(row.matched_skills || []).map((s: string, si: number) => (
                                    <span key={`e${si}`} className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9.5px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-300">
                                        <Check size={8} /> {s}
                                    </span>
                                ))}
                                {/* Close match → ✗ required skill (red) + ≈ actual employee skill (yellow) */}
                                {(row.close_matched_skills || []).map((item: any, si: number) => {
                                    if (typeof item === 'string') {
                                        // backward compat with old snapshots
                                        return (
                                            <span key={`c${si}`} className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9.5px] font-semibold bg-amber-50 text-amber-700 border border-amber-300">
                                                ≈ {item}
                                            </span>
                                        );
                                    }
                                    return (
                                        <React.Fragment key={`c${si}`}>
                                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9.5px] font-semibold bg-rose-50 text-rose-600 border border-rose-200">
                                                <X size={8} /> {item.required}
                                            </span>
                                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9.5px] font-semibold bg-amber-50 text-amber-700 border border-amber-300">
                                                ≈ {item.actual}
                                            </span>
                                        </React.Fragment>
                                    );
                                })}
                                {/* No match at all → red ✗ */}
                                {(row.missing_skills || []).map((s: string, si: number) => (
                                    <span key={`m${si}`} className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9.5px] font-semibold bg-rose-50 text-rose-600 border border-rose-200">
                                        <X size={8} /> {s}
                                    </span>
                                ))}
                            </div>
                        </td>
                    </tr>
                );
            };

            const tableHead = (
                <thead>
                    <tr className="bg-gray-50 border-b border-gray-200">
                        <th className="px-2 py-2 text-[9.5px] font-bold text-gray-400 uppercase tracking-wider text-center w-6">#</th>
                        <th className="px-2 py-2 text-[9.5px] font-bold text-gray-400 uppercase tracking-wider">Employee</th>
                        <th className="px-2 py-2 text-[9.5px] font-bold text-gray-400 uppercase tracking-wider">Score</th>
                        <th className="px-2 py-2 text-[9.5px] font-bold text-gray-400 uppercase tracking-wider text-center">Current Alloc%</th>
                        <th className="px-2 py-2 text-[9.5px] font-bold text-gray-400 uppercase tracking-wider">Location</th>
                        <th className="px-2 py-2 text-[9.5px] font-bold text-gray-400 uppercase tracking-wider text-center">IS Grade</th>
                        <th className="px-2 py-2 text-[9.5px] font-bold text-gray-400 uppercase tracking-wider">Skills</th>
                    </tr>
                </thead>
            );

            return (
                <motion.div {...wrapperProps}>
                    <div className="bg-white rounded-xl shadow-sm border border-gray-200 flex flex-col overflow-hidden">
                        <div className="bg-gray-50 border-b border-gray-100 px-3 py-2 flex items-center justify-between">
                            <div className="flex items-center gap-1.5">
                                {agentInfo.icon}
                                <span className="text-[10.5px] font-bold text-gray-700 uppercase tracking-wide">{agentInfo.name} Findings</span>
                            </div>
                            {hasTiers && (
                                <div className="flex items-center gap-1.5 text-[9.5px] font-bold">
                                    {neRows.length > 0 && <span className="px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 border border-sky-200">NE: {neRows.length}</span>}
                                    {beRows.length > 0 && <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">BE: {beRows.length}</span>}
                                    {niRows.length > 0 && <span className="px-2 py-0.5 rounded-full bg-violet-50 text-violet-700 border border-violet-200">NI: {niRows.length}</span>}
                                </div>
                            )}
                        </div>

                        <div className="flex flex-col overflow-x-auto">
                            {hasTiers ? (
                                tierGroups.map(group => (
                                    <div key={group.label}>
                                        <div className={`px-3 py-1.5 border-b flex items-center gap-2 ${group.headerCls}`}>
                                            <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full border ${group.badgeCls}`}>{group.rows.length}</span>
                                            <span className="text-[10.5px] font-bold">{group.label}</span>
                                            <span className="text-[9.5px] opacity-60">{group.sublabel}</span>
                                        </div>
                                        {group.rows.length === 0 ? (
                                            <div className="px-4 py-3 text-[10.5px] text-slate-400 italic">
                                                {group.emptyMsg}
                                            </div>
                                        ) : (
                                        <table className="w-full text-left border-collapse">
                                            {tableHead}
                                            <tbody>
                                                {group.rows.map((row, i) => renderCandidateRow(row, i))}
                                            </tbody>
                                        </table>
                                        )}
                                    </div>
                                ))
                            ) : (
                                <table className="w-full text-left border-collapse">
                                    {tableHead}
                                    <tbody>
                                        {ungrouped.map((row, i) => renderCandidateRow(row, i))}
                                    </tbody>
                                </table>
                            )}
                            <div className="px-3 py-2 bg-gray-50 text-[10.5px] text-gray-500 italic border-t border-gray-100">
                                {renderFormatted(step.message)}
                            </div>
                        </div>
                    </div>
                </motion.div>
            );
        }

        // Key-Value Metrics
        if (isKeyValueSnapshot) {
            return (
                <motion.div {...wrapperProps}>
                    <div className="bg-white rounded-xl shadow-sm border border-gray-200 flex flex-col overflow-hidden">
                        <div className="bg-gray-50 border-b border-gray-100 p-3 flex justify-between items-center">
                            <div className="flex items-center space-x-2">
                                {agentInfo.icon}
                                <span className="text-xs font-bold text-gray-700 uppercase">{agentInfo.name} Analysis</span>
                            </div>
                        </div>

                        <div className="p-4 grid grid-cols-2 gap-4">
                            {step.dataSnapshot.map((item: any, i: number) => (
                                <div key={i} className="flex flex-col">
                                    <span className="text-[10px] uppercase text-gray-400 font-bold tracking-wider mb-1">{item.label}</span>
                                    <div className="flex items-center">
                                        <span className={`text-sm font-bold flex items-center ${item.status === 'good' ? 'text-green-600' :
                                            item.status === 'warning' ? 'text-amber-600' :
                                                item.status === 'error' ? 'text-red-600' : 'text-gray-900'
                                            }`}>
                                            {item.status === 'good' && <CheckCircle2 size={12} className="mr-1" />}
                                            {item.status === 'warning' && <AlertTriangle size={12} className="mr-1" />}
                                            {item.status === 'error' && <X size={12} className="mr-1" />}
                                            {item.value}
                                        </span>
                                    </div>
                                </div>
                            ))}
                        </div>
                        <div className="px-4 pb-3 pt-0 text-xs text-gray-500 leading-relaxed">
                            {renderFormatted(step.message)}
                        </div>
                    </div>
                </motion.div>
            );
        }

        // Fallback
        return (
            <motion.div {...wrapperProps}>
                <div className={`rounded-xl border shadow-sm overflow-hidden
             ${isError ? 'bg-red-50 border-red-200' :
                        isWarning ? 'bg-amber-50 border-amber-200' :
                            'bg-white border-gray-200'}
          `}>
                    <div className={`px-4 py-2.5 border-b flex items-center gap-2
                        ${isError ? 'bg-red-100/60 border-red-200' : isWarning ? 'bg-amber-100/60 border-amber-200' : 'bg-gray-50 border-gray-100'}`}>
                        <span className={isError ? 'text-red-500' : isWarning ? 'text-amber-500' : agentInfo.color}>
                            {agentInfo.icon}
                        </span>
                        <span className={`text-[11px] font-bold uppercase tracking-wide ${isError ? 'text-red-700' : isWarning ? 'text-amber-700' : 'text-gray-700'}`}>
                            {agentInfo.name}
                        </span>
                        <span className={`ml-auto text-[9px] font-bold px-2 py-0.5 rounded-full border ${isError ? 'bg-red-100 text-red-600 border-red-200' : isWarning ? 'bg-amber-100 text-amber-600 border-amber-200' : 'bg-emerald-50 text-emerald-600 border-emerald-200'}`}>
                            {isError ? 'ERROR' : isWarning ? 'WARNING' : 'SUCCESS'}
                        </span>
                    </div>
                    <div className="p-4">
                        <div className={`text-sm leading-relaxed ${isError ? 'text-red-700' : isWarning ? 'text-amber-800' : 'text-gray-700'}`}>
                            {renderFormatted(step.message)}
                        </div>
                    </div>
                </div>
            </motion.div>
        );
    };

    const getSignalIcon = (s: Signal) => {
        if (s.title.includes('Critical') || s.title.includes('Risk') || s.title.includes('Resignation')) return <AlertTriangle className="w-3 h-3 mr-1" />;
        if (s.triggerSource === 'Finance' || s.title.includes('Margin')) return <DollarSign className="w-3 h-3 mr-1" />;
        return <Zap className="w-3 h-3 mr-1" />;
    };

    return (
        <>
        <div className="h-full flex flex-col gap-4 pb-6">
            {/* Page header */}
            <div className="flex items-center justify-between shrink-0">
                <div>
                    <h2 className="text-base font-bold text-slate-800">Live Operations</h2>
                    <p className="text-[11px] text-slate-400 mt-0.5">SO-centric AI pipeline · End-to-end traceability per signal</p>
                </div>
                <div className="flex items-center space-x-2 text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                    <div className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    <span>Agent Driven</span>
                </div>
            </div>

            {/* Stale RIS data alert */}
            {risStale && !staleDismissed && (
                <div className="shrink-0 flex items-start gap-3 px-4 py-3 bg-amber-50 border border-amber-200 rounded-xl">
                    <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                    <div className="flex-1 min-w-0">
                        <p className="text-[11.5px] font-semibold text-amber-800">RIS data may be outdated</p>
                        <p className="text-[10.5px] text-amber-700 mt-0.5">
                            {risUploadedAt
                                ? `RIS was last uploaded on ${risUploadedAt} — more than 24 hours ago. RIS is generated daily; results may not reflect today's bench and allocation status.`
                                : 'RIS data has never been uploaded. Results may be incomplete.'}
                            {' '}Please ask your admin to upload the latest RIS file in Data Management.
                        </p>
                    </div>
                    <button onClick={() => setStaleDismissed(true)} className="shrink-0 p-1 text-amber-400 hover:text-amber-600">
                        <X className="w-3.5 h-3.5" />
                    </button>
                </div>
            )}

            {/* Main grid */}
            <div className="flex-1 grid grid-cols-12 gap-4 min-h-0">

                {/* ── SO Queue ── */}
                <div className="col-span-4 flex flex-col bg-white rounded-xl border border-slate-200 overflow-hidden min-h-0">
                    {/* Header */}
                    <div className="px-3 py-2.5 border-b border-slate-100 flex items-center justify-between shrink-0">
                        <span className="text-[10.5px] font-bold text-slate-600 uppercase tracking-wide flex items-center">
                            <Radio size={10} className="mr-1.5 text-blue-500" /> Signal Queue
                        </span>
                        <span className="text-[10px] text-slate-400 font-medium">{visibleScenarios.length} signals</span>
                    </div>
                    {/* Search */}
                    <div className="px-2.5 py-2 border-b border-slate-100 shrink-0">
                        <div className="relative">
                            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3 h-3 text-slate-400" />
                            <input
                                type="text"
                                placeholder="Search ID, role, dept…"
                                value={signalSearch}
                                onChange={(e) => setSignalSearch(e.target.value)}
                                className="w-full pl-7 pr-3 py-1.5 text-[11.5px] bg-slate-50 border border-slate-200 rounded-lg text-slate-700 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-400 focus:border-blue-400"
                            />
                        </div>
                    </div>
                    {/* Signal list */}
                    <div className="flex-1 overflow-y-auto">
                        {loading ? (
                            <div className="flex items-center justify-center h-32 text-slate-400 text-[11px]">
                                <Loader2 className="w-4 h-4 animate-spin mr-2" /> Loading signals…
                            </div>
                        ) : visibleScenarios.length === 0 ? (
                            <div className="flex flex-col items-center justify-center h-32 text-slate-400">
                                <Search className="w-6 h-6 mb-1.5 opacity-40" />
                                <p className="text-[11px]">No signals found</p>
                            </div>
                        ) : (
                            <div className="p-1.5 space-y-1">
                                {visibleScenarios.map(scenario => {
                                    const dd = scenario.demandData || {};
                                    const isSelected = selectedScenarioId === scenario.id;
                                    const runCount = manualChain.filter(s => s.so_id === scenario.id).length;
                                    return (
                                        <button
                                            key={scenario.id}
                                            onClick={() => { if (!isProcessing) { setSelectedScenarioId(scenario.id); setBuilderView('SELECT_AGENT'); setNextAgentSelection(null); } }}
                                            className={`w-full text-left p-2.5 rounded-lg border transition-all ${isSelected
                                                ? 'bg-blue-50 border-blue-200 ring-1 ring-blue-100'
                                                : 'bg-white border-slate-100 hover:border-slate-200 hover:bg-slate-50'
                                            }`}
                                        >
                                            <div className="flex items-center justify-between mb-1">
                                                <span className="font-mono text-[10px] font-bold text-slate-400">{scenario.id}</span>
                                                <div className="flex items-center space-x-1.5">
                                                    {runCount > 0 && (
                                                        <span className="text-[8.5px] font-bold text-violet-600 bg-violet-50 border border-violet-200 px-1 py-0.5 rounded">
                                                            {runCount} run{runCount !== 1 ? 's' : ''}
                                                        </span>
                                                    )}
                                                    <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded border ${
                                                        scenario.status === 'ASSIGNED'
                                                            ? 'bg-amber-50 text-amber-700 border-amber-200'
                                                            : 'bg-slate-50 text-slate-500 border-slate-200'
                                                    }`}>{scenario.status}</span>
                                                </div>
                                            </div>
                                            <p className={`text-[12px] font-semibold truncate ${isSelected ? 'text-blue-900' : 'text-slate-800'}`}>
                                                {dd.role || 'Unknown Role'}
                                            </p>
                                            <p className="text-[10px] text-slate-400 truncate mt-0.5">
                                                {[dd.department, dd.quantity && `${dd.quantity} req`, dd.grade].filter(Boolean).join(' · ')}
                                            </p>
                                            <div className="mt-1.5 flex items-center">
                                                {scenario.assignedTo ? (
                                                    <span className="text-[9.5px] text-blue-600 font-semibold flex items-center">
                                                        <UserCheck size={9} className="mr-0.5" /> {scenario.assignedTo}
                                                    </span>
                                                ) : (
                                                    <span className="text-[9.5px] text-amber-500 font-semibold flex items-center">
                                                        <AlertCircle size={9} className="mr-0.5" /> Unassigned
                                                    </span>
                                                )}
                                            </div>
                                        </button>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                </div>

                {/* ── Workspace ── */}
                <div className="col-span-8 flex flex-col gap-3 min-h-0">
                    {!selectedScenarioId ? (
                        <div className="flex-1 flex flex-col items-center justify-center bg-white rounded-xl border border-slate-200 text-slate-400">
                            <Zap className="w-10 h-10 mb-3 opacity-25" />
                            <p className="text-[13px] font-semibold text-slate-500">Select a signal to begin analysis</p>
                            <p className="text-[11px] mt-1">Choose an SO from the queue to run agents and trace fulfilment</p>
                        </div>
                    ) : (() => {
                        const scenario = scenarios.find(s => s.id === selectedScenarioId);
                        if (!scenario) return null;
                        const dd = scenario.demandData || {};
                        const soRuns = manualChain.filter(s => s.so_id === selectedScenarioId);
                        const currentSOAgentRun = nextAgentSelection ? soRuns.find(r => r.agent === nextAgentSelection) : undefined;

                        return (
                            <>
                                {/* SO Context Header */}
                                <div className="bg-white rounded-xl border border-slate-200 px-4 py-3 shrink-0">
                                    <div className="flex items-start justify-between mb-2">
                                        <div className="flex items-center space-x-2">
                                            <span className="font-mono text-[10.5px] font-bold text-slate-400 bg-slate-100 px-2 py-0.5 rounded">{scenario.id}</span>
                                            <span className={`text-[9.5px] font-bold px-2 py-0.5 rounded border ${scenario.status === 'ASSIGNED' ? 'bg-amber-50 text-amber-700 border-amber-200' : 'bg-blue-50 text-blue-700 border-blue-200'}`}>
                                                {scenario.status}
                                            </span>
                                            {scenario.assignedTo && (
                                                <span className="text-[9.5px] text-blue-600 font-semibold flex items-center">
                                                    <UserCheck size={10} className="mr-0.5" /> {scenario.assignedTo}
                                                </span>
                                            )}
                                        </div>
                                        <span className="text-[9.5px] text-slate-400 font-medium">{soRuns.length} agent run{soRuns.length !== 1 ? 's' : ''} on this SO</span>
                                    </div>
                                    <p className="text-[15px] font-bold text-slate-800 mb-2">{dd.role || 'Unknown Role'}</p>
                                    <div className="flex flex-wrap gap-x-6 gap-y-1.5">
                                        {[
                                            { label: 'Department',    value: dd.department },
                                            { label: 'Primary Skill', value: dd.primary_skill },
                                            { label: 'Qty Required',  value: dd.quantity },
                                            { label: 'Grade',         value: dd.grade },
                                            { label: 'Experience',    value: dd.experience },
                                            { label: 'Start Date',    value: dd.start_date ? new Date(dd.start_date).toLocaleDateString() : null },
                                            { label: 'Account',       value: dd.account || dd.client },
                                        ].filter(f => f.value != null && f.value !== '').map((f, i) => (
                                            <div key={i}>
                                                <span className="text-[8.5px] font-bold text-slate-400 uppercase tracking-wider block">{f.label}</span>
                                                <span className="text-[11.5px] font-semibold text-slate-700">{f.value}</span>
                                            </div>
                                        ))}
                                    </div>
                                </div>

                                {/* Agent Workspace — full width, trace history in header */}
                                <div className="flex-1 flex flex-col bg-white rounded-xl border border-slate-200 overflow-hidden min-h-0">

                                    {/* Header: back button + title + trace history chips */}
                                    <div className="px-3 py-2 border-b border-slate-100 shrink-0 flex items-center gap-2 flex-wrap">
                                        {builderView !== 'SELECT_AGENT' && (
                                            <button
                                                onClick={() => { setBuilderView('SELECT_AGENT'); setNextAgentSelection(null); }}
                                                className="p-1 hover:bg-slate-100 rounded text-slate-400 hover:text-slate-600 transition shrink-0"
                                            >
                                                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="m15 18-6-6 6-6"/></svg>
                                            </button>
                                        )}
                                        <span className="text-[10.5px] font-bold text-slate-600 uppercase tracking-wide shrink-0">
                                            {builderView === 'SELECT_AGENT'
                                                ? 'Run Agent'
                                                : builderView === 'HISTORY'
                                                    ? 'SO Run History'
                                                    : nextAgentSelection
                                                        ? (AGENT_CONFIG[nextAgentSelection]?.name ?? 'Agent')
                                                        : 'Agent Workspace'
                                            }
                                        </span>

                                        <div className="flex items-center gap-2 ml-auto">
                                            {/* Trace history chips — hidden when in history view */}
                                            {builderView !== 'HISTORY' && soRuns.length > 0 && (
                                                <div className="flex items-center gap-1.5 overflow-x-auto">
                                                    <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider shrink-0 flex items-center gap-1">
                                                        <Activity size={9} className="text-violet-400" /> Trace:
                                                    </span>
                                                    {soRuns.map((run, idx) => {
                                                        const cfg = AGENT_CONFIG[run.agent];
                                                        const isActive = nextAgentSelection === run.agent && builderView === 'ANALYSIS';
                                                        const isErr = run.status === 'error';
                                                        const isWarn = run.status === 'warning';
                                                        return (
                                                            <button
                                                                key={idx}
                                                                onClick={() => { setNextAgentSelection(run.agent); setBuilderView('ANALYSIS'); }}
                                                                className={`shrink-0 flex items-center gap-1 text-[9px] font-bold px-2 py-0.5 rounded border transition-colors ${
                                                                    isActive ? 'bg-blue-100 text-blue-700 border-blue-300' :
                                                                    isErr ? 'bg-red-50 text-red-600 border-red-200 hover:bg-red-100' :
                                                                    isWarn ? 'bg-amber-50 text-amber-600 border-amber-200 hover:bg-amber-100' :
                                                                    'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                                                                }`}
                                                            >
                                                                {cfg?.name ?? run.agent}
                                                                {run.timestamp && (
                                                                    <span className="text-[8px] opacity-60 ml-0.5">
                                                                        {new Date(run.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                                                    </span>
                                                                )}
                                                            </button>
                                                        );
                                                    })}
                                                </div>
                                            )}

                                            {/* History toggle button */}
                                            <button
                                                onClick={() => setBuilderView(builderView === 'HISTORY' ? 'SELECT_AGENT' : 'HISTORY')}
                                                className={`shrink-0 flex items-center gap-1 text-[10px] font-bold px-2 py-1 rounded-lg border transition-colors ${
                                                    builderView === 'HISTORY'
                                                        ? 'bg-violet-100 text-violet-700 border-violet-200'
                                                        : 'bg-white text-slate-500 border-slate-200 hover:bg-violet-50 hover:text-violet-600 hover:border-violet-200'
                                                }`}
                                            >
                                                <Activity size={9} />
                                                <span>History</span>
                                                {soRunHistory.length > 0 && (
                                                    <span className="ml-0.5 min-w-[14px] h-3.5 bg-violet-500 text-white text-[8px] font-bold px-1 rounded-full flex items-center justify-center">
                                                        {soRunHistory.length}
                                                    </span>
                                                )}
                                            </button>
                                        </div>
                                    </div>

                                    {/* Workspace body */}
                                    <div className="flex-1 overflow-y-auto">
                                        {/* SELECT AGENT GRID */}
                                        {builderView === 'SELECT_AGENT' && (
                                            <div className="p-3 grid grid-cols-3 gap-2">
                                                {Object.values(AgentType).filter(t => t !== AgentType.ORCHESTRATOR && AGENT_CONFIG[t]?.active).map(type => {
                                                    const cfg = AGENT_CONFIG[type];
                                                    const ranOnSO = soRuns.some(r => r.agent === type);
                                                    return (
                                                        <button
                                                            key={type}
                                                            onClick={() => { setNextAgentSelection(type); setBuilderView('ANALYSIS'); setSkillGapMode(null); }}
                                                            className="p-3 rounded-lg border border-slate-100 text-left bg-white hover:border-blue-200 hover:bg-blue-50/40 transition-all group relative"
                                                        >
                                                            <div className="flex items-center justify-between mb-2.5">
                                                                <span className="flex items-center text-[8px] font-extrabold uppercase px-1 py-0.5 rounded bg-green-50 text-green-700 border border-green-200">
                                                                    <Radio size={7} className="mr-0.5" /> LIVE
                                                                </span>
                                                                {ranOnSO && (
                                                                    <span className="text-[8px] font-bold text-violet-600 bg-violet-50 border border-violet-200 px-1 py-0.5 rounded">Ran</span>
                                                                )}
                                                            </div>
                                                            <div className="flex items-center space-x-2 mb-1">
                                                                <span className="text-blue-500 group-hover:scale-110 transition-transform">{cfg.icon}</span>
                                                                <span className="text-[11px] font-bold text-slate-800">{cfg.name}</span>
                                                            </div>
                                                            <p className="text-[9.5px] text-slate-500 leading-relaxed">{cfg.desc}</p>
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                        )}

                                        {/* HISTORY VIEW */}
                                        {builderView === 'HISTORY' && (
                                            <div className="p-4">
                                                {loadingSoHistory ? (
                                                    <div className="flex items-center justify-center py-12 text-slate-400">
                                                        <Loader2 className="w-4 h-4 animate-spin mr-2" />
                                                        <span className="text-[12px]">Loading history…</span>
                                                    </div>
                                                ) : soRunHistory.length === 0 ? (
                                                    <div className="flex flex-col items-center justify-center py-12 text-slate-400">
                                                        <Activity className="w-8 h-8 mb-2 opacity-30" />
                                                        <p className="text-[12px] font-semibold text-slate-500">No run history yet</p>
                                                        <p className="text-[11px] mt-1">Run an agent analysis to start tracking history for this SO.</p>
                                                    </div>
                                                ) : (
                                                    <div className="space-y-2">
                                                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-3">
                                                            {soRunHistory.length} run{soRunHistory.length !== 1 ? 's' : ''} recorded for {selectedScenarioId}
                                                        </p>
                                                        {soRunHistory.map(record => (
                                                            <div key={record.id} className="bg-white border border-slate-200 rounded-lg p-3 hover:border-slate-300 transition-colors">
                                                                <div className="flex items-start justify-between gap-3">
                                                                    <div className="min-w-0 flex-1">
                                                                        <div className="flex items-center gap-2 mb-1.5 flex-wrap">
                                                                            <span className="text-[10px] text-slate-400">
                                                                                {new Date(record.created_at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
                                                                            </span>
                                                                            {record.run_by && (
                                                                                <span className="text-[9.5px] font-semibold text-violet-600 bg-violet-50 border border-violet-200 px-1.5 py-0.5 rounded flex items-center gap-1">
                                                                                    <UserCheck size={9} /> {record.run_by}
                                                                                </span>
                                                                            )}
                                                                            {record.urgency && (
                                                                                <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded border ${
                                                                                    record.urgency === 'CRITICAL' ? 'bg-red-50 text-red-700 border-red-200' :
                                                                                    record.urgency === 'HIGH' ? 'bg-amber-50 text-amber-700 border-amber-200' :
                                                                                    'bg-slate-50 text-slate-600 border-slate-200'
                                                                                }`}>{record.urgency}</span>
                                                                            )}
                                                                        </div>
                                                                        <div className="flex items-center gap-4 text-[11px] mb-1">
                                                                            <span className={`font-bold ${record.has_gap ? 'text-amber-600' : 'text-emerald-600'}`}>
                                                                                {record.has_gap ? '⚠ Gap Found' : '✓ Viable'}
                                                                            </span>
                                                                            <span className="text-slate-500">{record.match_count} matched · {record.viable_count} viable</span>
                                                                        </div>
                                                                        {record.recommendation && (
                                                                            <p className="text-[10.5px] text-slate-500 leading-relaxed line-clamp-2">{record.recommendation}</p>
                                                                        )}

                                                                        {/* Data sources log */}
                                                                        {record.data_sources && Object.keys(record.data_sources).length > 0 && (
                                                                            <div className="mt-2 pt-2 border-t border-slate-100">
                                                                                <p className="text-[9px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">Data Sources Used</p>
                                                                                <div className="space-y-0.5">
                                                                                    {([
                                                                                        ['ris_employees', 'RIS'],
                                                                                        ['so_demands', 'SO Ageing'],
                                                                                        ['employee_skills', 'Skills'],
                                                                                    ] as [string, string][]).map(([key, label]) => {
                                                                                        const src = record.data_sources[key as keyof typeof record.data_sources];
                                                                                        if (!src) return null;
                                                                                        return (
                                                                                            <div key={key} className="flex items-center gap-2 text-[10px]">
                                                                                                <span className="w-1.5 h-1.5 rounded-full bg-slate-300 shrink-0" />
                                                                                                <span className="font-semibold text-slate-600 w-16 shrink-0">{label}</span>
                                                                                                <span className="text-slate-400">{src.row_count.toLocaleString()} rows</span>
                                                                                                <span className="text-slate-300">·</span>
                                                                                                <span className="text-slate-400 truncate">{src.file_name}</span>
                                                                                                {src.uploaded_at && (
                                                                                                    <>
                                                                                                        <span className="text-slate-300">·</span>
                                                                                                        <span className="text-slate-400 shrink-0">
                                                                                                            {new Date(src.uploaded_at).toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' })}
                                                                                                        </span>
                                                                                                    </>
                                                                                                )}
                                                                                            </div>
                                                                                        );
                                                                                    })}
                                                                                </div>
                                                                            </div>
                                                                        )}

                                                                    </div>
                                                                    <div className="flex flex-col gap-1.5 shrink-0">
                                                                        {/* View this run's candidates */}
                                                                        <button
                                                                            onClick={() => loadHistoryRun(record)}
                                                                            disabled={!record.candidates_snapshot?.length}
                                                                            className="flex items-center gap-1.5 text-[11px] font-bold px-3 py-1.5 bg-violet-600 hover:bg-violet-700 text-white rounded-lg transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                                                                        >
                                                                            <Activity size={11} />
                                                                            View
                                                                        </button>
                                                                        {/* Share this run to inbox */}
                                                                        <button
                                                                            onClick={() => shareHistoryRun(record)}
                                                                            disabled={!record.candidates_snapshot?.length}
                                                                            className="flex items-center gap-1.5 text-[11px] font-bold px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                                                                        >
                                                                            <Share2 size={11} />
                                                                            Share
                                                                        </button>
                                                                        {/* Re-run this analysis */}
                                                                        <button
                                                                            onClick={() => {
                                                                                setNextAgentSelection(AgentType.DEMAND);
                                                                                setBuilderView('ANALYSIS');
                                                                                setManualChain(prev => prev.filter(r => !(r.so_id === selectedScenarioId && r.agent === AgentType.DEMAND)));
                                                                                executeManualStep(AgentType.DEMAND);
                                                                            }}
                                                                            disabled={isProcessing}
                                                                            className="flex items-center gap-1.5 text-[11px] font-bold px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors disabled:opacity-50"
                                                                        >
                                                                            <RefreshCw size={11} />
                                                                            Re-run
                                                                        </button>
                                                                    </div>
                                                                </div>
                                                            </div>
                                                        ))}
                                                    </div>
                                                )}
                                            </div>
                                        )}

                                        {/* ANALYSIS / RESULT VIEW */}
                                        {builderView === 'ANALYSIS' && nextAgentSelection && (
                                            <div className="p-4 flex flex-col min-h-[200px]">
                                                {isProcessing ? (
                                                    <div className="flex items-center justify-center flex-col py-16">
                                                        <div className="w-10 h-10 border-4 border-purple-200 border-t-purple-500 rounded-full animate-spin mb-3" />
                                                        <p className="text-[12px] text-slate-600 font-bold">Processing…</p>
                                                        <p className="text-[10px] text-slate-400 mt-0.5">Running {AGENT_CONFIG[nextAgentSelection]?.name} on {selectedScenarioId}</p>
                                                    </div>
                                                ) : requestSent ? (
                                                    <div className="flex items-center justify-center flex-col py-16">
                                                        <div className="w-12 h-12 bg-green-100 rounded-full flex items-center justify-center mb-3">
                                                            <CheckCircle2 className="w-6 h-6 text-green-600" />
                                                        </div>
                                                        <p className="text-[13px] font-bold text-slate-800">Submitted</p>
                                                        <p className="text-[10.5px] text-slate-500 mt-0.5">Sent to {assignedManager} for review</p>
                                                    </div>
                                                ) : currentSOAgentRun ? (
                                                    <div className="flex flex-col gap-4">
                                                        {/* Result card */}
                                                        {renderInsightCard(currentSOAgentRun, 0, true)}

                                                        {/* Re-run button */}
                                                        <div className="flex justify-end">
                                                            <button
                                                                onClick={rerunAgent}
                                                                disabled={isProcessing}
                                                                className="flex items-center gap-1.5 text-[11px] font-bold px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-amber-50 hover:border-amber-300 hover:text-amber-700 transition-colors disabled:opacity-50"
                                                            >
                                                                <RefreshCw size={12} />
                                                                Re-run Analysis
                                                            </button>
                                                        </div>

                                                        {/* Post-analysis actions */}
                                                        <div className="bg-slate-50 rounded-xl border border-slate-200 p-4 space-y-3">
                                                            {/* Row 1: Download + Email */}
                                                            <div className="flex items-center justify-between">
                                                                <span className="text-[11px] font-bold text-slate-600">Export & Share</span>
                                                                <div className="flex items-center gap-2">
                                                                    <button
                                                                        onClick={() => downloadCSV(currentSOAgentRun)}
                                                                        className="flex items-center gap-1.5 text-[11px] font-bold px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 transition-colors"
                                                                    >
                                                                        <Download size={12} /> Download Excel
                                                                    </button>
                                                                    <button
                                                                        onClick={sendEmail}
                                                                        className="flex items-center gap-1.5 text-[11px] font-bold px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 transition-colors"
                                                                    >
                                                                        <Mail size={12} /> Send Email
                                                                    </button>
                                                                </div>
                                                            </div>

                                                            {/* Row 2: RIS Verification checkbox */}
                                                            <label className="flex items-center gap-2.5 cursor-pointer select-none">
                                                                <input
                                                                    type="checkbox"
                                                                    checked={risVerified}
                                                                    onChange={e => setRisVerified(e.target.checked)}
                                                                    className="w-3.5 h-3.5 accent-blue-600 cursor-pointer"
                                                                />
                                                                <ShieldCheck size={13} className={risVerified ? 'text-emerald-500' : 'text-slate-400'} />
                                                                <span className={`text-[11.5px] font-semibold ${risVerified ? 'text-emerald-700' : 'text-slate-600'}`}>
                                                                    Data verified with RIS
                                                                </span>
                                                                {risVerified && (
                                                                    <span className="text-[9px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 px-1.5 py-0.5 rounded ml-1">VERIFIED</span>
                                                                )}
                                                            </label>

                                                            {/* Row 3: Share (only when RIS verified) */}
                                                            {risVerified && (
                                                                <div className="flex items-center gap-2 pt-1 border-t border-slate-200">
                                                                    <button
                                                                        onClick={() => openShareModal(currentSOAgentRun)}
                                                                        disabled={shareToast}
                                                                        className="flex items-center gap-1.5 text-[11px] font-bold px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors disabled:opacity-60"
                                                                    >
                                                                        <Share2 size={12} />
                                                                        {shareToast ? 'Shared ✓' : 'Share Analysis'}
                                                                    </button>
                                                                    {shareToast && (
                                                                        <span className="text-[10.5px] text-emerald-600 font-semibold">
                                                                            Analysis sent to selected users.
                                                                        </span>
                                                                    )}
                                                                    {emailToast && (
                                                                        <span className="text-[10.5px] text-blue-600 font-semibold">
                                                                            Email queued for dispatch.
                                                                        </span>
                                                                    )}
                                                                </div>
                                                            )}
                                                        </div>
                                                    </div>
                                                ) : (
                                                    <div className="flex flex-col items-center justify-center text-center py-10">
                                                        <div className="w-12 h-12 bg-blue-50 text-blue-500 rounded-xl flex items-center justify-center border border-blue-100 mb-4">
                                                            {AGENT_CONFIG[nextAgentSelection].icon}
                                                        </div>
                                                        <h4 className="text-[13px] font-bold text-slate-800 mb-1">{AGENT_CONFIG[nextAgentSelection].name}</h4>
                                                        <p className="text-[11px] text-slate-500 max-w-sm mb-5 leading-relaxed">{AGENT_CONFIG[nextAgentSelection].desc}</p>

                                                        {/* Skill Gap: mode selector */}
                                                        {nextAgentSelection === AgentType.SKILL_GAP && (
                                                            <div className="w-full max-w-sm mb-5">
                                                                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">Analysis Mode</p>
                                                                <div className="grid grid-cols-2 gap-2">
                                                                    <button
                                                                        onClick={() => setSkillGapMode('so_analysis')}
                                                                        className={`p-3 rounded-xl border text-left transition-all ${skillGapMode === 'so_analysis' ? 'bg-blue-50 border-blue-300 ring-1 ring-blue-200' : 'bg-white border-slate-200 hover:border-blue-200 hover:bg-blue-50/40'}`}
                                                                    >
                                                                        <p className="text-[11px] font-bold text-slate-800 mb-0.5">SO Analysis</p>
                                                                        <p className="text-[10px] text-slate-500 leading-snug">Deep skill gap + upskill plans for this SO's candidates</p>
                                                                        {soRuns.some(r => r.agent === AgentType.DEMAND) && (
                                                                            <span className="mt-1 inline-flex items-center gap-1 text-[9px] font-bold text-emerald-600 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded">
                                                                                <Check size={8} /> Demand data available
                                                                            </span>
                                                                        )}
                                                                    </button>
                                                                    <button
                                                                        onClick={() => setSkillGapMode('org_scan')}
                                                                        className={`p-3 rounded-xl border text-left transition-all ${skillGapMode === 'org_scan' ? 'bg-violet-50 border-violet-300 ring-1 ring-violet-200' : 'bg-white border-slate-200 hover:border-violet-200 hover:bg-violet-50/40'}`}
                                                                    >
                                                                        <p className="text-[11px] font-bold text-slate-800 mb-0.5">Org Scan</p>
                                                                        <p className="text-[10px] text-slate-500 leading-snug">Systemic skill gaps across all SOs — external hire trigger</p>
                                                                    </button>
                                                                </div>
                                                            </div>
                                                        )}

                                                        <button
                                                            onClick={() => {
                                                                if (nextAgentSelection === AgentType.SKILL_GAP && !skillGapMode) {
                                                                    setSkillGapMode('so_analysis');
                                                                }
                                                                executeManualStep();
                                                            }}
                                                            disabled={nextAgentSelection === AgentType.SKILL_GAP && !skillGapMode}
                                                            className="px-6 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-[12px] font-bold rounded-xl transition-colors flex items-center space-x-2 shadow-sm"
                                                        >
                                                            <PlayCircle size={15} />
                                                            <span>
                                                                {nextAgentSelection === AgentType.SKILL_GAP
                                                                    ? (skillGapMode === 'org_scan' ? 'Run Org Scan' : 'Run SO Gap Analysis')
                                                                    : 'Run Agent Analysis'
                                                                }
                                                            </span>
                                                        </button>
                                                    </div>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </>
                        );
                    })()}
                </div>
            </div>
        </div>

        {/* ── Share Modal ── */}
        {showShareModal && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
                <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md mx-4 flex flex-col max-h-[80vh]">
                    {/* Header */}
                    <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between shrink-0">
                        <div className="flex items-center gap-2">
                            <Share2 size={15} className="text-blue-600" />
                            <span className="text-[13px] font-bold text-slate-800">Share Analysis</span>
                        </div>
                        <button onClick={() => setShowShareModal(false)} className="p-1 rounded hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition">
                            <X size={14} />
                        </button>
                    </div>

                    {/* Search */}
                    <div className="px-4 py-3 border-b border-slate-100 shrink-0">
                        <div className="relative">
                            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                            <input
                                type="text"
                                placeholder="Search by name, role, department…"
                                value={userSearch}
                                onChange={e => setUserSearch(e.target.value)}
                                autoFocus
                                className="w-full pl-8 pr-3 py-2 text-[12px] bg-slate-50 border border-slate-200 rounded-lg text-slate-700 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-400 focus:border-blue-400"
                            />
                        </div>
                    </div>

                    {/* User list */}
                    <div className="flex-1 overflow-y-auto px-2 py-2">
                        {usersLoading ? (
                            <div className="flex items-center justify-center py-10 text-slate-400">
                                <Loader2 size={18} className="animate-spin mr-2" />
                                <span className="text-[12px]">Loading users…</span>
                            </div>
                        ) : platformUsers.length === 0 ? (
                            <div className="flex flex-col items-center justify-center py-10 text-slate-400">
                                <Users size={28} className="mb-2 opacity-30" />
                                <p className="text-[12px] font-medium">No users available</p>
                                <p className="text-[10px] mt-0.5">Platform user list requires Admin access</p>
                            </div>
                        ) : (
                            platformUsers
                                .filter(u =>
                                    !userSearch ||
                                    u.display_name?.toLowerCase().includes(userSearch.toLowerCase()) ||
                                    u.role?.toLowerCase().includes(userSearch.toLowerCase()) ||
                                    u.department?.toLowerCase().includes(userSearch.toLowerCase())
                                )
                                .map((u: any) => {
                                    const uid = String(u.id);
                                    const isSelected = selectedUserIds.has(uid);
                                    const roleColors: Record<string, string> = {
                                        ADMIN: 'bg-red-50 text-red-600 border-red-200',
                                        MANAGER: 'bg-amber-50 text-amber-700 border-amber-200',
                                        TEAM_LEAD: 'bg-violet-50 text-violet-700 border-violet-200',
                                        EMPLOYEE: 'bg-slate-50 text-slate-600 border-slate-200',
                                    };
                                    const roleColor = roleColors[u.role] || roleColors.EMPLOYEE;
                                    return (
                                        <button
                                            key={uid}
                                            onClick={() => toggleUserSelection(uid)}
                                            className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl mb-1 text-left transition-all border ${
                                                isSelected ? 'bg-blue-50 border-blue-200 ring-1 ring-blue-100' : 'border-transparent hover:bg-slate-50'
                                            }`}
                                        >
                                            {/* Avatar */}
                                            <div className={`w-8 h-8 rounded-full flex items-center justify-center text-white text-[12px] font-bold shrink-0 ${
                                                isSelected ? 'bg-blue-600' : 'bg-slate-400'
                                            }`}>
                                                {(u.display_name || u.username || '?')[0].toUpperCase()}
                                            </div>
                                            <div className="flex-1 min-w-0">
                                                <div className="flex items-center gap-1.5">
                                                    <span className="text-[12px] font-semibold text-slate-800 truncate">{u.display_name || u.username}</span>
                                                    <span className={`text-[8.5px] font-bold px-1.5 py-0.5 rounded border shrink-0 ${roleColor}`}>{u.role}</span>
                                                </div>
                                                {u.department && (
                                                    <p className="text-[10px] text-slate-400 truncate">{u.department}</p>
                                                )}
                                            </div>
                                            <div className={`w-4 h-4 rounded border-2 flex items-center justify-center shrink-0 transition-colors ${
                                                isSelected ? 'bg-blue-600 border-blue-600' : 'border-slate-300'
                                            }`}>
                                                {isSelected && <Check size={10} className="text-white" />}
                                            </div>
                                        </button>
                                    );
                                })
                        )}
                    </div>

                    {/* Footer */}
                    <div className="px-4 py-3 border-t border-slate-100 flex items-center justify-between shrink-0">
                        <span className="text-[11px] text-slate-500">
                            {selectedUserIds.size === 0 ? 'Select recipients' : `${selectedUserIds.size} recipient${selectedUserIds.size !== 1 ? 's' : ''} selected`}
                        </span>
                        <div className="flex items-center gap-2">
                            <button
                                onClick={() => setShowShareModal(false)}
                                className="text-[11px] font-bold px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 transition-colors"
                            >
                                Cancel
                            </button>
                            <button
                                onClick={confirmShare}
                                disabled={selectedUserIds.size === 0}
                                className="flex items-center gap-1.5 text-[11px] font-bold px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors disabled:opacity-50"
                            >
                                <Share2 size={12} /> Send to {selectedUserIds.size || '…'}
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        )}
        </>
    );
};

export default OrchestratorView;
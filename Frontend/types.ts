import React from 'react';

export enum UserRole {
  ADMIN = 'ADMIN',
  MANAGER = 'MANAGER',
  TEAM_LEAD = 'TEAM_LEAD',
  EMPLOYEE = 'EMPLOYEE'
}

export interface User {
  id: string;
  name: string;
  role: UserRole;
  avatar: string;
}

export enum AgentType {
  ORCHESTRATOR = 'CENTRAL_ORCHESTRATOR',
  BENCH = 'BENCH_AGENT',
  DEMAND = 'DEMAND_AGENT',
  SKILL_GAP = 'SKILL_GAP_AGENT',
  ATTRITION = 'ATTRITION_BACKFILL_AGENT',
  RAMP_DOWN = 'RAMP_DOWN_AGENT',
  CRM_PIPELINE = 'CRM_PIPELINE_AGENT',
  PROJECT_STAFFING = 'PROJECT_STAFFING_AGENT',
  WORKFORCE_INSIGHT = 'WORKFORCE_INSIGHT_AGENT',
  RM_SERVICE = 'RM_SERVICE_AGENT'
}

export interface Metric {
  label: string;
  value: string | number;
  trend: number; // positive is good, negative is bad
  unit?: string;
}

export interface Opportunity {
  id: string;
  client: string;
  project: string;
  value: number;
  probability: number;
  startDate: string;
  requiredRoles: string[];
  status: 'ANALYZING' | 'STAFFING' | 'BLOCKED' | 'READY_FOR_APPROVAL' | 'EXECUTED';
  margin: number;
  complianceChecks: boolean;
}

export interface IntegrationStatus {
  id: string;
  name: string;
  type: string;
  connected: boolean;
  lastSync: string;
  icon: string | React.ReactNode;
}

export interface ApprovalRequest {
  id: string;
  type: 'STAFFING' | 'HIRING' | 'TRAINING';
  description: string;
  requester: string;
  riskLevel: 'LOW' | 'MEDIUM' | 'HIGH';
  impact: string; // e.g., "Margin -2%"
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'ESCALATED';
  agentReasoning: string;
  candidateId?: string; // Link to employee DB
  candidateName?: string;
  assignedTo?: string; // Name of the manager assigned to this trigger
  shortlist?: any[]; // For CSV Download option
}

// ITC RIS Specific Employee Profile
export interface EmployeeProfile {
  // Core Identifiers
  id: string; // Mapped to Emplid
  emplId: string;
  name: string;
  email: string;

  // HR Data
  grade: string;
  status: string;
  hireDate: string;
  pastExperience: number;
  currentExperience: number;
  totalExperience: number;

  // Location
  locationCategory: string;
  country: string;
  city: string;

  // Organization
  poolDescription: string;
  departmentId: string;
  businessUnit: string;

  // Project Details
  projectCategory: string; // BILL / NON-BILL
  slIndCluster: string;
  customer: string;
  sslPod: string;
  projectId: string;
  projectName: string;
  projectType: string;
  billingType: string;
  projectStatus: string;
  projectRole: string; // TEAMMEMBER, LEAD, MANAGER
  role: string; // Alias for UI compatibility (mapped to projectRole)

  // Allocation
  taskType: string;
  actionReason: string;
  establishmentDate: string;
  resourceStartDate: string;
  resourceEndDate: string;
  percentAllocation: number;

  // Supervisor
  supervisorId: string;
  supervisorName: string;
  supervisorEmail: string;

  // Legacy/UI Compatibility Fields
  skills: string[];
  availability: string;
  utilization: number;
  costRate: number;
  avatar: string;
}

export interface SimulationStep {
  agent: AgentType;
  message: string;
  status: 'thinking' | 'success' | 'warning' | 'error';
  dataSnapshot?: any; // To show what data the agent found
  gapData?: any;      // Rich gap advisor output (upskill plans, recommendations, org scan)
  demandData?: any;   // Parsed demand dict from demand agent (role, grade, skills) — for gap agent context
  delay: number; // in ms
  so_id?: string;
  department_id?: string;
  urgency?: string;
  match_count?: number;
  has_critical_gap?: boolean;
  recommendation?: string;
  timestamp?: string;
}

export interface SimulationScenario {
  id: string;
  title: string;
  triggerSource: string;
  description: string;
  steps: SimulationStep[];
}

export interface Signal extends SimulationScenario {
  assignedTo: string | null; // Manager ID or Name
  status: 'OPEN' | 'ASSIGNED' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED';
  createdAt: string;
  demandData?: any; // Full SO API payload
}

export interface AnalysisInboxItem {
  id: string;
  so_id: string;
  so_title: string;
  agent_name: string;
  analysis_summary: string;
  match_count?: number;
  has_gap?: boolean;
  from_user: string;
  from_role: string;
  to_role: string;         // Role-based targeting ('ADMIN', 'MANAGER', 'TEAM_LEAD', 'EMPLOYEE')
  to_user_id?: string;     // Direct targeting by backend user ID (optional)
  ris_verified: boolean;
  data_snapshot?: any;
  status: 'UNREAD' | 'READ' | 'CLOSED';
  created_at: string;
}

export interface ManagerProfile {
  id: string;
  name: string;
  role: string;
  avatar: string;
}

// Dashboard Builder Types
export interface ChartConfig {
  title: string;
  type: 'bar' | 'line' | 'area' | 'pie';
  data: any[];
  xAxisKey: string;
  dataKey: string;
  sqlQuery: string; // The simulated SQL generated
  explanation: string;
}

export interface DashboardWidget extends ChartConfig {
  id: string;
  size: 'small' | 'medium' | 'large'; // span 1, 2, or 4 cols
}
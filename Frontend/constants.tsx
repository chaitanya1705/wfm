import { AgentType, IntegrationStatus, Metric, Opportunity, ApprovalRequest, EmployeeProfile, SimulationScenario, ManagerProfile } from './types';
import { Users, TrendingUp, BrainCircuit, Activity, UserMinus, ArrowDownRight, BarChart3, Briefcase, Target, Lightbulb, UserCog } from 'lucide-react';
import React from 'react';

export const AGENT_CONFIG: Record<string, { name: string; icon: React.ReactNode; color: string; desc: string; active: boolean; backendId?: string }> = {
  [AgentType.ORCHESTRATOR]: { name: 'Central Brain', icon: <Activity className="w-5 h-5" />, color: 'text-gray-900', desc: 'Directs traffic & strategic intent', active: false },
  [AgentType.CRM_PIPELINE]: { name: 'CRM Pipeline Agent', icon: <Target className="w-5 h-5" />, color: 'text-blue-500', desc: 'Analyzes sales stages & win probability', active: false },
  [AgentType.WORKFORCE_INSIGHT]: { name: 'Workforce Insight', icon: <Lightbulb className="w-5 h-5" />, color: 'text-pink-500', desc: 'Predictive analytics & market trends', active: false },
  [AgentType.DEMAND]: { name: 'Demand Agent', icon: <TrendingUp className="w-5 h-5" />, color: 'text-indigo-500', desc: 'Aggregates total resource needs', active: true, backendId: 'DEMAND_AGENT' },
  [AgentType.BENCH]: { name: 'Bench Agent', icon: <Users className="w-5 h-5" />, color: 'text-green-500', desc: 'Manages available talent pool', active: false },
  [AgentType.SKILL_GAP]: { name: 'Skill Gap Agent', icon: <BrainCircuit className="w-5 h-5" />, color: 'text-purple-500', desc: 'Identifies missing capabilities', active: true, backendId: 'SKILL_GAP_AGENT' },
  [AgentType.ATTRITION]: { name: 'Attrition & Backfill', icon: <UserMinus className="w-5 h-5" />, color: 'text-red-500', desc: 'Predicts flight risk & fills voids', active: false },
  [AgentType.RAMP_DOWN]: { name: 'Ramp Down Agent', icon: <ArrowDownRight className="w-5 h-5" />, color: 'text-teal-500', desc: 'Manages roll-offs & extensions', active: false },
  [AgentType.RM_SERVICE]: { name: 'RM Service Agent', icon: <UserCog className="w-5 h-5" />, color: 'text-cyan-500', desc: 'Fulfillment & conflict resolution', active: false },
  [AgentType.PROJECT_STAFFING]: { name: 'Project Staffing Agent', icon: <Briefcase className="w-5 h-5" />, color: 'text-orange-500', desc: 'Executes allocations & bookings', active: false },
};



// --- GENERATED MOCK DATA ---
const generateEmployees = (): EmployeeProfile[] => {
  const employees: EmployeeProfile[] = [];

  const firstNames = ['Aarav', 'Vivaan', 'Aditya', 'Vihaan', 'Arjun', 'Sai', 'Reyansh', 'Ayaan', 'Krishna', 'Ishaan', 'Diya', 'Saanvi', 'Ananya', 'Aadhya', 'Kiara', 'Pari', 'Riya', 'Anika', 'Myra', 'Prisha'];
  const lastNames = ['Sharma', 'Verma', 'Patel', 'Reddy', 'Rao', 'Nair', 'Singh', 'Das', 'Kumar', 'Mehta', 'Iyer', 'Chopra', 'Gupta', 'Malhotra', 'Bhat', 'Saxena'];
  const cities = ['Bangalore', 'Guntur', 'Kolkata', 'Pune', 'Hyderabad', 'Gurgaon', 'Coimbatore'];
  const grades = ['IS1', 'IS2', 'IS3', 'IS4', 'IS5', 'IS6'];
  const customers = ['ITC', 'Unilever', 'Daimler', 'Apple', 'Citi', 'Barclays', 'Amex'];
  const bus = ['ITCSMG', 'DX', 'DATA', 'ADM', 'ERP'];

  const supervisors = [
    { name: 'Padam Thapa', id: '0357', email: 'padam.thapa@itc.in' },
    { name: 'Rajiv Menon', id: '0488', email: 'rajiv.menon@itc.in' },
    { name: 'Sneha Kapoor', id: '0922', email: 'sneha.kapoor@itc.in' }
  ];

  const projectRoles = ['TEAMMEMBER', 'TECH LEAD', 'PROJECT MANAGER', 'ARCHITECT', 'CONSULTANT'];
  const skillsPool = ['Java', 'React', 'SAP S/4', 'Python', 'AWS', 'Azure', 'Golang', 'Kubernetes', 'Data Science', 'Angular', 'Node.js', 'Scrum Master', 'DevOps', 'Terraform', 'Kafka', 'Machine Learning', 'GenAI', 'Cybersecurity'];

  for (let i = 1; i <= 500; i++) {
    const fn = firstNames[Math.floor(Math.random() * firstNames.length)];
    const ln = lastNames[Math.floor(Math.random() * lastNames.length)];
    const name = `${fn} ${ln}`;
    const emplId = (1000 + i).toString();
    const city = cities[Math.floor(Math.random() * cities.length)];
    const grade = grades[Math.floor(Math.random() * grades.length)];
    const bu = bus[Math.floor(Math.random() * bus.length)];
    const rawCustomer = customers[Math.floor(Math.random() * customers.length)];
    const supervisor = supervisors[Math.floor(Math.random() * supervisors.length)];
    const projRole = projectRoles[Math.floor(Math.random() * projectRoles.length)];

    // Derived values
    const pastExp = parseFloat((Math.random() * 5).toFixed(2));
    const currExp = parseFloat((Math.random() * 15).toFixed(2));
    const totalExp = parseFloat((pastExp + currExp).toFixed(2));
    const alloc = [0, 50, 80, 100][Math.floor(Math.random() * 4)];
    const isBench = alloc === 0;

    const projectCategory = isBench ? 'NON-BILL' : 'BILL';
    const util = alloc;

    // Bench Logic
    const projectName = isBench ? 'Bench' : `${rawCustomer}_Project_${String.fromCharCode(65 + (i % 26))}`;
    const customer = isBench ? 'Internal' : rawCustomer;
    const projectStatus = isBench ? 'Unassigned' : 'A';

    // Generate realistic Hire Date
    const startYear = 2005;
    const endYear = 2023;
    const year = Math.floor(Math.random() * (endYear - startYear + 1)) + startYear;
    const month = Math.floor(Math.random() * 12) + 1;
    const day = Math.floor(Math.random() * 28) + 1;
    const hireDate = `${month.toString().padStart(2, '0')}/${day.toString().padStart(2, '0')}/${year}`;

    employees.push({
      id: emplId,
      emplId: emplId,
      name: name,
      email: `${fn.toLowerCase()}.${ln.toLowerCase()}@itcinfotech.com`,
      grade: grade,
      status: 'Employee',
      hireDate: hireDate,
      pastExperience: pastExp,
      currentExperience: currExp,
      totalExperience: totalExp,
      locationCategory: 'Offshore',
      country: 'India',
      city: city,
      poolDescription: `Bench for ${bu}`, // Use key word Bench
      departmentId: bu,
      businessUnit: bu,
      projectCategory: projectCategory,
      slIndCluster: 'I3LKN',
      customer: customer,
      sslPod: 'ITC_IT',
      projectId: isBench ? '9999' : (9000 + i).toString(),
      projectName: projectName,
      projectType: isBench ? 'NON-BILL' : 'BILL',
      billingType: isBench ? 'N/A' : 'T&M',
      projectStatus: projectStatus,
      projectRole: projRole,
      role: projRole,
      taskType: 'BE',
      actionReason: 'DCR',
      establishmentDate: hireDate,
      resourceStartDate: '05/01/2023',
      resourceEndDate: '03/31/2026',
      percentAllocation: alloc,
      supervisorId: supervisor.id,
      supervisorName: supervisor.name,
      supervisorEmail: supervisor.email,

      // UI / Compatibility fields - Simulating TalentX verified skills
      skills: skillsPool.sort(() => 0.5 - Math.random()).slice(0, Math.floor(Math.random() * 4) + 2),
      availability: isBench ? 'On Bench' : 'Fully Booked', // Use key word Bench
      utilization: util,
      costRate: 40 + Math.floor(Math.random() * 100),
      avatar: `https://i.pravatar.cc/150?u=${emplId}`
    });
  }

  return employees;
};
export const EMPLOYEE_DB = generateEmployees();

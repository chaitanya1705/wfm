import { EMPLOYEE_DB } from '../constants';
import { EmployeeProfile, DashboardWidget, Signal, AgentType } from '../types';
import { getDemands, assignSignals as apiAssignSignals } from './apiService';

const KEYS = {
  EMPLOYEES: 'nexus_db_employees',
  WIDGETS: 'nexus_db_widgets',
  SIGNALS: 'nexus_db_signals',
  INIT: 'nexus_db_initialized_v8'
};

// Simulate network delay for realism
const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

export const db = {
  // Initialize DB with seed data if empty
  init: () => {
    // Check if we need to initialize or re-seed
    if (!localStorage.getItem(KEYS.INIT)) {
      console.log('--- SEEDING DATABASE ---');
      localStorage.setItem(KEYS.EMPLOYEES, JSON.stringify(EMPLOYEE_DB));

      if (!localStorage.getItem(KEYS.WIDGETS)) {
        localStorage.setItem(KEYS.WIDGETS, JSON.stringify([]));
      }

      if (!localStorage.getItem(KEYS.SIGNALS)) {
        localStorage.setItem(KEYS.SIGNALS, JSON.stringify([]));
      }

      localStorage.setItem(KEYS.INIT, 'true');
    }
  },

  employees: {
    getAll: async (): Promise<EmployeeProfile[]> => {
      await delay(300);
      const data = localStorage.getItem(KEYS.EMPLOYEES);
      return data ? JSON.parse(data) : [];
    },
    getById: async (id: string): Promise<EmployeeProfile | undefined> => {
      await delay(100);
      const data = localStorage.getItem(KEYS.EMPLOYEES);
      const list: EmployeeProfile[] = data ? JSON.parse(data) : [];
      return list.find(e => e.id === id);
    }
  },

  widgets: {
    getAll: async (): Promise<DashboardWidget[]> => {
      await delay(300);
      const data = localStorage.getItem(KEYS.WIDGETS);
      return data ? JSON.parse(data) : [];
    },
    add: async (widget: DashboardWidget) => {
      await delay(400);
      const items: DashboardWidget[] = JSON.parse(localStorage.getItem(KEYS.WIDGETS) || '[]');
      items.push(widget);
      localStorage.setItem(KEYS.WIDGETS, JSON.stringify(items));
    },
    remove: async (id: string) => {
      await delay(200);
      const items: DashboardWidget[] = JSON.parse(localStorage.getItem(KEYS.WIDGETS) || '[]');
      const newItems = items.filter(i => i.id !== id);
      localStorage.setItem(KEYS.WIDGETS, JSON.stringify(newItems));
    },
    update: async (id: string, updates: Partial<DashboardWidget>) => {
      await delay(200);
      const items: DashboardWidget[] = JSON.parse(localStorage.getItem(KEYS.WIDGETS) || '[]');
      const newItems = items.map(i => i.id === id ? { ...i, ...updates } : i);
      localStorage.setItem(KEYS.WIDGETS, JSON.stringify(newItems));
    }
  },

  signals: {
    getAll: async (): Promise<Signal[]> => {
      try {
        const res = await getDemands({ status: 'Active', limit: '50' });
        const demands = res.demands || [];

        return demands.map((d: any) => {
          // Assignment state comes from the backend (signal_assignments table)
          const assignedTo: string | null = d.assigned_to || null;
          const signalStatus = (d.signal_status as any) || (assignedTo ? 'ASSIGNED' : 'OPEN');

          return {
            id: `SIG-${d.so_id}`,
            title: `SO Ageing Alert: ${d.role} (${d.quantity} open)`,
            triggerSource: 'SOAgeing.csv',
            description: `SO ${d.so_id} for ${d.role} in ${d.department} requires ${d.quantity} resource(s). Primary Skill: ${d.primary_skill}.`,
            createdAt: d.start_date ? new Date(d.start_date).toISOString() : new Date().toISOString(),
            assignedTo,
            status: signalStatus,
            steps: [
              { agent: AgentType.ORCHESTRATOR, message: `Signal: Processing demand ${d.so_id} for ${d.role}.`, status: 'thinking', delay: 1000 },
              { agent: AgentType.DEMAND, message: `Demand Source: Extracting open positions from SOAgeing.csv for ${d.department}.`, status: 'success', delay: 1500 },
              { agent: AgentType.SKILL_GAP, message: `Analyzing required skills (Primary: ${d.primary_skill}). Required experience: ${d.experience}.`, status: 'success', delay: 1000 },
              { agent: AgentType.BENCH, message: 'Searching internal bench for available matches...', status: 'thinking', delay: 1200 },
              {
                agent: AgentType.RM_SERVICE,
                message: `Recommendation: Search completed. Pending manual AI shortlisting for ${d.so_id}.`,
                status: 'success', delay: 1500,
                dataSnapshot: []
              }
            ],
            demandData: d
          };
        });
      } catch (err) {
        console.error("Failed to fetch demands for signals", err);
        return [];
      }
    },
    assign: async (signalIds: string[], managerName: string) => {
      // Strip the SIG- prefix — backend stores raw SO IDs
      const soIds = signalIds.map(id => id.startsWith('SIG-') ? id.slice(4) : id);
      await apiAssignSignals(soIds, managerName);
    }
  }
};
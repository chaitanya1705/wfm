const PERM_KEY = 'nexus_rbac_permissions';

export const GRANTABLE_SECTIONS = [
  { id: 'orchestrator',      label: 'Live Operations',   desc: 'Run AI agent pipeline on active SOs' },
  { id: 'talent_finder',     label: 'Workforce Search',  desc: 'Natural-language filter & search across RIS', defaultOn: true },
  { id: 'directory',         label: 'RIS',               desc: 'Browse all employee records' },
  { id: 'builder',           label: 'Analytics',         desc: 'Custom dashboard & chart builder' },
  { id: 'signal_assignment', label: 'Signal Dispatch',   desc: 'Route workforce signals to managers' },
  { id: 'my_signals',        label: 'My Signals',        desc: 'View signals assigned to this user' },
  { id: 'inbox',             label: 'Inbox',             desc: 'Receive and act on internal notifications' },
  { id: 'integrations',      label: 'Data Management',   desc: 'Upload and refresh CSV / Excel data files' },
  { id: 'admin_privileges',  label: 'Admin Privileges',  desc: 'Full system access: user management, all run histories, and platform settings', adminOnly: true },
] as const;

export type SectionId = typeof GRANTABLE_SECTIONS[number]['id'];

type PermStore = Record<string, SectionId[]>;

const load = (): PermStore => {
  try { return JSON.parse(localStorage.getItem(PERM_KEY) || '{}'); }
  catch { return {}; }
};

/** Returns stored permissions, defaulting to ['talent_finder'] for new users. */
export const getPermissions = (userId: string): SectionId[] => {
  const store = load();
  if (store[userId] !== undefined) return store[userId];
  return ['talent_finder'];
};

export const setPermissions = (userId: string, sections: SectionId[]) => {
  const store = load();
  store[userId] = sections;
  localStorage.setItem(PERM_KEY, JSON.stringify(store));
};

export const hasPermission = (userId: string, section: string): boolean =>
  (load()[userId] || []).includes(section as SectionId);

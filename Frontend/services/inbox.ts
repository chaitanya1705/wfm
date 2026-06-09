import { AnalysisInboxItem } from '../types';

const KEY = 'nexus_analysis_inbox';

const load = (): AnalysisInboxItem[] => {
  try { return JSON.parse(localStorage.getItem(KEY) || '[]'); }
  catch { return []; }
};

const save = (items: AnalysisInboxItem[]) =>
  localStorage.setItem(KEY, JSON.stringify(items));

/** Items visible to a user based on role and/or direct user ID targeting */
export const getInboxForUser = (role: string, userId?: string): AnalysisInboxItem[] => {
  const all = load();
  return all.filter(i => {
    if (userId && i.to_user_id === userId) return true;      // direct user targeting
    if (!i.to_user_id && i.to_role === role) return true;   // role-based (no specific user)
    return false;
  });
};

/** Backward-compat alias */
export const getInboxForRole = (role: string): AnalysisInboxItem[] => getInboxForUser(role);

/** Count unread items for a user */
export const getInboxUnreadCount = (role: string, userId?: string): number =>
  getInboxForUser(role, userId).filter(i => i.status === 'UNREAD').length;

/** Add a new analysis share */
export const addInboxItem = (
  item: Omit<AnalysisInboxItem, 'id' | 'created_at'>
): void => {
  const items = load();
  items.unshift({
    ...item,
    id: Date.now().toString(),
    created_at: new Date().toISOString(),
  });
  save(items);
};

/** Mark as read */
export const markInboxRead = (id: string): void =>
  save(load().map(i => i.id === id ? { ...i, status: 'READ' as const } : i));

/** Close an inbox item */
export const closeInboxItem = (id: string): void =>
  save(load().map(i => i.id === id ? { ...i, status: 'CLOSED' as const } : i));

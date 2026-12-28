/**
 * Durable offline pending-actions queue for shared-server mode.
 *
 * When the LAN/online server is unreachable, edits are captured here as
 * coalesced state patches with the server revision they were based on. They
 * survive closing the app and are replayed in order once connectivity returns.
 * If another device saved a newer revision while this device was offline, the
 * queue reports a conflict instead of silently overwriting the other device.
 */
import { getServerRevision } from './transport.ts';

export const PENDING_QUEUE_KEY = 'AmirableHM_pendingSync';
const COALESCE_WINDOW_MS = 700;
const MAX_ACTIONS = 80;

export interface PendingSyncAction {
  id: string;
  queuedAt: string;
  keys: string[];
  patch: Record<string, unknown>;
  baseRevision: number;
}

export interface PendingSyncConflict {
  serverRevision: number;
  message: string;
}

export function safeParseQueue(raw: string | null): PendingSyncAction[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((a: any) =>
      a && typeof a.id === 'string' && typeof a.queuedAt === 'string' &&
      Array.isArray(a.keys) && a.patch && typeof a.patch === 'object'
    ) as PendingSyncAction[];
  } catch {
    return [];
  }
}

export function loadPendingActions(storage: Pick<Storage, 'getItem'> = localStorage): PendingSyncAction[] {
  try {
    return safeParseQueue(storage.getItem(PENDING_QUEUE_KEY));
  } catch {
    return [];
  }
}

export function savePendingActions(
  actions: PendingSyncAction[],
  storage: Pick<Storage, 'setItem' | 'removeItem'> = localStorage
): void {
  try {
    if (!actions.length) storage.removeItem(PENDING_QUEUE_KEY);
    else storage.setItem(PENDING_QUEUE_KEY, JSON.stringify(actions));
  } catch (e) {
    console.error('Could not persist the offline sync queue', e);
  }
}

export function clearPendingActions(
  storage: Pick<Storage, 'removeItem'> = localStorage
): void {
  try { storage.removeItem(PENDING_QUEUE_KEY); } catch { /* ignore */ }
}

/**
 * Pure queue reducer. Rapid writes within COALESCE_WINDOW_MS merge into one
 * pending action so a single user operation stays a single sync entry.
 */
export function enqueuePendingAction(
  actions: PendingSyncAction[],
  key: string,
  value: unknown,
  baseRevision: number,
  now = Date.now(),
  windowMs = COALESCE_WINDOW_MS
): PendingSyncAction[] {
  const last = actions[actions.length - 1];
  if (last && now - Date.parse(last.queuedAt) <= windowMs && last.baseRevision === baseRevision) {
    const merged = {
      ...last,
      queuedAt: new Date(now).toISOString(),
      keys: last.keys.includes(key) ? last.keys : [...last.keys, key],
      patch: { ...last.patch, [key]: value }
    };
    return [...actions.slice(0, -1), merged];
  }
  const action: PendingSyncAction = {
    id: `${now}-${Math.random().toString(36).slice(2, 8)}`,
    queuedAt: new Date(now).toISOString(),
    keys: [key],
    patch: { [key]: value },
    baseRevision
  };
  return [...actions, action].slice(-MAX_ACTIONS);
}

/** Merge every queued patch in order into one full state snapshot. */
export function mergePendingPatches(
  baseState: Record<string, unknown>,
  actions: PendingSyncAction[]
): Record<string, unknown> {
  return actions.reduce((acc, a) => ({ ...acc, ...a.patch }), { ...baseState });
}

export function queueOfflineSave(key: string, value: unknown): PendingSyncAction[] {
  const actions = enqueuePendingAction(loadPendingActions(), key, value, getServerRevision());
  savePendingActions(actions);
  return actions;
}

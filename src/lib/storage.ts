import Papa from 'papaparse';
import { useSyncStore } from '../store/syncStore';
import { RoomCategory, RolePermissions } from '../types';
import { SaveQueue } from './saveQueue.ts';
import {
  isServerMode, fetchServerState, saveServerState, serverFetch,
  serverCreateBackup, serverRestoreBackup, getServerToken
} from './transport.ts';
import {
  clearPendingActions, loadPendingActions,
  queueOfflineSave, type PendingSyncAction
} from './offlineQueue.ts';
import { migrateLegacyDiscounts } from './migrateDiscounts.ts';

let flushingPending = false;

function publishPendingState(actions: PendingSyncAction[]): void {
  const sync = useSyncStore.getState();
  sync.setPendingSync(
    actions.length,
    actions.length ? actions[actions.length - 1].queuedAt : null,
    actions.length ? Array.from(new Set(actions.flatMap(a => a.keys))) : []
  );
  if (actions.length > 0) sync.setPendingConflict(null);
}

/**
 * Replay queued offline edits onto the shared server in order.
 * Refuses to overwrite a newer revision from another device unless `force`
 * is explicitly chosen by the user in the conflict banner.
 */
export async function flushPendingSync(options: { force?: boolean } = {}): Promise<{
  ok: boolean;
  conflict: boolean;
  count: number;
}> {
  if (!isServerMode() || !getServerToken()) return { ok: true, conflict: false, count: 0 };
  if (flushingPending) return { ok: false, conflict: false, count: loadPendingActions().length };
  const actions = loadPendingActions();
  publishPendingState(actions);
  if (actions.length === 0) return { ok: true, conflict: false, count: 0 };

  flushingPending = true;
  try {
    const { data, revision } = await fetchServerState();
    const baseRevision = actions[0].baseRevision;
    if (revision !== baseRevision && !options.force) {
      const conflict = {
        serverRevision: revision,
        message: `Another device saved revision ${revision} while this device had ${actions.length} offline change(s) based on revision ${baseRevision}.`
      };
      useSyncStore.getState().setPendingConflict(conflict);
      useSyncStore.getState().markSaveError(conflict.message);
      return { ok: false, conflict: true, count: actions.length };
    }

    let cumulative: Record<string, unknown> = { ...data };
    let rev = revision;
    for (const action of actions) {
      cumulative = { ...cumulative, ...action.patch };
      rev = await saveServerState(cumulative, rev);
    }
    clearPendingActions();
    publishPendingState([]);
    _saveQueue.seed(cumulative as Record<string, any>);
    useSyncStore.getState().markSaved(Date.now());
    useSyncStore.getState().markSynced(Date.now());
    useSyncStore.getState().clearSaveError();
    return { ok: true, conflict: false, count: actions.length };
  } catch (e) {
    const message = (e as Error)?.message || 'Server unreachable';
    useSyncStore.getState().markSaveError(
      `Offline changes are queued on this device (${actions.length}) and will sync when the server is reachable. ${message}`
    );
    return { ok: false, conflict: false, count: loadPendingActions().length };
  } finally {
    flushingPending = false;
  }
}

/** Discard local offline edits and adopt the authoritative server state. */
export async function discardPendingSync(): Promise<void> {
  clearPendingActions();
  publishPendingState([]);
  useSyncStore.getState().setPendingConflict(null);
  useSyncStore.getState().clearSaveError();
  await loadAllFromBackend();
}

const STORAGE_PREFIX = 'AmirableHM_';
let hydrating = false;

/** Apply store updates during hydration without queuing them back as saves. */
export function runSilently(fn: () => void): void {
  hydrating = true;
  try { fn(); } finally { hydrating = false; }
}

// --- Tauri detection and invoke wrapper ---

let tauriInvoke: ((cmd: string, args?: Record<string, unknown>) => Promise<unknown>) | null = null;

export function isTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

useSyncStore.getState().setBackendMode(isServerMode() ? 'server' : isTauri() ? 'tauri' : 'browser');

async function getInvoke(): Promise<(cmd: string, args?: Record<string, unknown>) => Promise<unknown>> {
  if (tauriInvoke) return tauriInvoke;
  if (isTauri()) {
    try {
      const mod = await import('@tauri-apps/api/core');
      tauriInvoke = mod.invoke;
      return tauriInvoke!;
    } catch {
      // Fall through to localStorage
    }
  }
  // In browser mode, provide a no-op invoke that returns null
  tauriInvoke = async () => null;
  return tauriInvoke;
}

// --- Async load/save via Tauri SQLite backend ---

const _saveQueue = new SaveQueue<Record<string, any>>({
  send: async (full) => {
    if (isServerMode()) {
      await saveServerState(full);
      return;
    }
    const invoke = await getInvoke();
    await invoke('save_state', { data: JSON.stringify(full) });
  },
  onSaved: (ts) => useSyncStore.getState().markSaved(ts),
  onError: (msg) => useSyncStore.getState().markSaveError(
    isServerMode()
      ? 'Could not save to the server. Your changes are still pending — retry or export a backup.'
      : msg
  ),
});

/** Seed the save queue with authoritative data (called after server login/hydration). */
export function seedSaveQueue(full: Record<string, any>): void {
  _saveQueue.seed(full);
}

/** Load ALL state from the shared server or the Tauri SQLite backend. */
export async function loadAllFromBackend(): Promise<Record<string, any> | null> {
  if (isServerMode()) {
    if (!getServerToken()) return null;
    try {
      const { data } = await fetchServerState();
      _saveQueue.seed(data);
      publishPendingState(loadPendingActions());
      useSyncStore.getState().setBackendMode('server');
      useSyncStore.getState().setHydrated(true);
      return data;
    } catch (e) {
      console.error('Failed to load state from server', e);
      useSyncStore.getState().markSaveError('Could not read data from the server. Sign in again to reconnect.');
      return null;
    }
  }
  if (!isTauri()) return null;
  try {
    const invoke = await getInvoke();
    const json = await invoke('load_state') as string;
    const parsed = JSON.parse(json) as Record<string, any>;
    // Seed the queue cache so subsequent saves preserve every loaded key,
    // then allow saves. Until this completes, queueSave is blocked so the
    // store's default/empty values can never overwrite the existing SQLite DB.
    _saveQueue.seed(parsed);
    useSyncStore.getState().setHydrated(true);
    return parsed;
  } catch (e) {
    console.error('Failed to load state from Tauri backend', e);
    useSyncStore.getState().markSaveError(
      'Could not read the SQLite database. Saves are paused to protect your data.'
    );
    return null;
  }
}

/** Queue a save to the offline sync queue (server mode) or Tauri SQLite backend. */
function queueSave(key: string, data: any): void {
  if (hydrating) return;
  if (!isServerMode() && !isTauri()) return;
  if (!useSyncStore.getState().hydrated) return;
  if (isServerMode()) {
    const actions = queueOfflineSave(key, data);
    publishPendingState(actions);
    void flushPendingSync();
    return;
  }
  _saveQueue.enqueue(key, data);
}

/**
 * Atomically replace the entire persisted state (used by backup restore).
 * Writes every key to localStorage in browser mode, performs a single
 * transactional save_state call in Tauri mode, or a server-side atomic restore.
 */
export async function replaceAllState(full: Record<string, unknown>): Promise<void> {
  for (const [key, value] of Object.entries(full)) {
    try {
      localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(value));
    } catch (e) {
      console.error('Failed to write ' + key + ' to local storage', e);
    }
  }
  if (isServerMode()) {
    await serverRestoreBackup({
      format: 'amirable-hm-backup',
      schemaVersion: 1,
      appVersion: '1.1.2',
      exportedAt: new Date().toISOString(),
      data: full
    });
    clearPendingActions();
    publishPendingState([]);
    useSyncStore.getState().setPendingConflict(null);
    _saveQueue.seed(full as Record<string, any>);
    return;
  }
  if (isTauri()) {
    await _saveQueue.replaceAll(full);
  } else {
    useSyncStore.getState().markSaved(Date.now());
  }
}

/** Manually retry a failed server sync or SQLite save flush. */
export async function retryPendingSave(): Promise<boolean> {
  if (isServerMode()) {
    const result = await flushPendingSync();
    return result.ok;
  }
  if (!isTauri()) return true;
  useSyncStore.getState().clearSaveError();
  const ok = await _saveQueue.flush();
  if (!ok && !useSyncStore.getState().saveError) {
    useSyncStore.getState().markSaveError('Save retry failed. Your changes are still in memory — export a JSON backup now.');
  }
  return ok;
}

/** Invoke a native Tauri command or its shared-server REST equivalent. */
export async function invokeNative<T = unknown>(cmd: string, args?: Record<string, unknown>): Promise<T | null> {
  if (isServerMode()) {
    if (cmd === 'append_audit') {
      await serverFetch('/api/audit', { method: 'POST', body: JSON.stringify({ entry: args }) });
      return null;
    }
    if (cmd === 'read_audit') {
      const r = await serverFetch('/api/audit?limit=' + Number(args?.limit || 200));
      return JSON.stringify(r.entries || []) as T;
    }
    if (cmd === 'backup_db_auto' || cmd === 'backup_db') {
      return await serverCreateBackup() as T;
    }
    return null;
  }
  if (!isTauri()) return null;
  const invoke = await getInvoke();
  return invoke(cmd, args) as Promise<T>;
}


// --- Original localStorage functions (unchanged, used for browser mode and initial state) ---

export function loadJSON<T>(key: string, defaultValue: T): T {
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + key);
    if (raw !== null) {
      const parsed = JSON.parse(raw);
      if (parsed === null || parsed === undefined) return defaultValue;
      // Legacy discount repair also applies to browser-mode localStorage data,
      // which has no backend hydration pass.
      if (key === 'folios' && Array.isArray(parsed)) {
        return migrateLegacyDiscounts(parsed as any[]).folios as T;
      }
      return parsed as T;
    }
  } catch (e) {
    console.error('Failed to load ' + key, e);
  }
  return defaultValue;
}

export function saveJSON<T>(key: string, data: T): void {
  try {
    localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(data));
    useSyncStore.getState().markSaved(Date.now());
  } catch (e) {
    console.error('Failed to save ' + key, e);
    useSyncStore.getState().markSaveError('Could not write to local storage.');
  }
  // Also queue for Tauri backend if running in Tauri mode
  queueSave(key, data);
}

// Master lookup stores
export function getCategories(): RoomCategory[] {
  return loadJSON<RoomCategory[]>('categories', [
    { id: 1, name: 'Block Annex', base_rate: 40000 },
    { id: 2, name: 'Main', base_rate: 30000 },
    { id: 3, name: 'Standard', base_rate: 20000 },
    { id: 4, name: 'Bronx', base_rate: 25000 }
  ]);
}

export function getNationalities(): string[] {
  const d = loadJSON<any[]>('nationalities', ['NIGERIAN', 'AMERICAN', 'BRITISH', 'GHANAIAN', 'INDIAN', 'OTHER']);
  return d.map(item => (typeof item === 'string' ? item : item.name || ''));
}

export function getDesignations(): string[] {
  const d = loadJSON<any[]>('designations', ['MR', 'MRS', 'MS', 'DR', 'PROF', 'CHIEF', 'ALHAJI', 'HAJIA']);
  return d.map(item => (typeof item === 'string' ? item : item.name || ''));
}

export function getDepartments(): string[] {
  const d = loadJSON<any[]>('departments', ['Front Desk', 'Housekeeping', 'Kitchen', 'Restaurant', 'Bar']);
  return d.map(item => (typeof item === 'string' ? item : item.name || ''));
}

export function getPOSCategories(): string[] {
  const d = loadJSON<any[]>('posCategories', ['Food', 'Drinks', 'Snacks', 'Bar']);
  return d.map(item => (typeof item === 'string' ? item : item.name || ''));
}

export function getStockCategories(): string[] {
  const d = loadJSON<any[]>('stockCategories', ['Food Supplies', 'Beverages', 'Cleaning', 'Linen', 'Toiletries', 'Office']);
  return d.map(item => (typeof item === 'string' ? item : item.name || ''));
}

export function getPaymentMethods(): string[] {
  const d = loadJSON<any[]>('paymentMethods', ['Cash', 'Cheque', 'POS', 'Transfer', 'Other']);
  return d.map(item => (typeof item === 'string' ? item : item.name || ''));
}

export function getPaymentDetails(): string[] {
  const d = loadJSON<any[]>('paymentDetails', ['ADD PAYMENT', 'REFUND', 'DEPOSIT', 'ADVANCE']);
  return d.map(item => (typeof item === 'string' ? item : item.name || ''));
}

export function getBillToOptions(): string[] {
  const d = loadJSON<any[]>('billToOptions', ['Self', 'Company', 'Group']);
  return d.map(item => (typeof item === 'string' ? item : item.name || ''));
}

export function getSexOptions(): string[] {
  const d = loadJSON<any[]>('sexOptions', ['M', 'F']);
  return d.map(item => (typeof item === 'string' ? item : item.name || ''));
}

export function getCleaningItems(): string[] {
  const d = loadJSON<any[]>('cleaningItems', ['Bathroom', 'Beds', 'Floor', 'Windows', 'AC', 'Minibar', 'Desk', 'Curtains']);
  return d.map(item => (typeof item === 'string' ? item : item.name || ''));
}

export function getRoles(): string[] {
  const d = loadJSON<any[]>('roles', ['Admin', 'Manager', 'Front Desk', 'Accountant']);
  return d.map(item => (typeof item === 'string' ? item : item.name || ''));
}

export const DEFAULT_PERMISSIONS_MATRIX: RolePermissions = {
  Admin: [
    'whitney-board', 'checkout-page', 'guest-list', 'guest-checks', 'company-payments', 'account-status',
    'room-transfer-page', 'sales-report', 'shift-report', 'occupancy', 'room-data', 'new-reservation',
    'reservation-list', 'night-audit', 'chart-accounts', 'journal-entries', 'city-ledger', 'receipts', 'audit-trail', 'employees',
    'process-payroll', 'pos', 'menu-items', 'stock-items', 'stock-movement', 'file-maintenance',
    'user-management', 'transfer-void-guest', 'transfer-void-group', 'room-rebate', 'debit-credit-notes',
    'system-settings', 'role-settings', 'export-data', 'about-app'
  ],
  Manager: [
    'whitney-board', 'checkout-page', 'guest-list', 'guest-checks', 'company-payments', 'account-status',
    'room-transfer-page', 'sales-report', 'shift-report', 'occupancy', 'room-data', 'new-reservation',
    'reservation-list', 'night-audit', 'city-ledger', 'receipts', 'employees', 'pos', 'stock-items', 'stock-movement',
    'file-maintenance', 'transfer-void-guest', 'transfer-void-group', 'room-rebate', 'debit-credit-notes',
    'export-data', 'about-app'
  ],
  'Front Desk': [
    'whitney-board', 'checkout-page', 'guest-list', 'guest-checks', 'company-payments', 'account-status',
    'room-transfer-page', 'sales-report', 'shift-report', 'occupancy', 'room-data', 'new-reservation',
    'reservation-list', 'receipts', 'pos', 'about-app'
  ],
  Accountant: [
    'sales-report', 'shift-report', 'occupancy', 'guest-checks', 'company-payments', 'account-status',
    'chart-accounts', 'journal-entries', 'city-ledger', 'receipts', 'process-payroll', 'export-data', 'about-app'
  ]
};

export function getRolePermissions(): RolePermissions {
  const saved = loadJSON<RolePermissions | null>('rolePermissions', null);
  if (saved) return saved;
  return JSON.parse(JSON.stringify(DEFAULT_PERMISSIONS_MATRIX));
}

export function saveRolePermissions(perms: RolePermissions): void {
  saveJSON('rolePermissions', perms);
}

// --- Billing calculations (pure functions, exported here for existing imports) ---
export {
  calcNightsBetween,
  rebillFolio,
  calcFolioBalance,
  buildCheckInDiscount,
  discountLabel,
  todayStr,
  formatCurrency
} from './billing.ts';
export type { FolioRebill } from './billing.ts';

// CSV Helpers
export function exportToCSV(filename: string, rows: any[]): void {
  const csv = Papa.unparse(rows);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

/**
 * Store-facing backup export/restore helpers.
 * Keeps UI components thin while centralising safety backups and atomic restore.
 */
import { useDataStore } from '../store/dataStore';
import { useAuthStore } from '../store/authStore';
import { buildBackupSnapshot, type BackupEnvelope } from './backup';
import { invokeNative, replaceAllState, isTauri, todayStr } from './storage';
import { migrateLegacyPasswords } from './crypto';
import { migrateLegacyDiscounts } from './migrateDiscounts';
import { isServerMode, serverCreateBackup, serverFetch } from './transport';

export interface BackupFileInfo {
  name: string;
  size: number;
  modifiedAt: string;
}

export interface BackupStatus {
  mode: 'server' | 'tauri' | 'browser';
  scheduled: boolean;
  intervalHours: number;
  lastBackupAt: string | null;
  nextBackupAt: string | null;
  files: BackupFileInfo[];
  path: string | null;
  detail: string;
}

const SCHEDULE_HOURS = 6;
const SCHEDULE_CHECK_KEY = 'AmirableHM_lastScheduledBackupCheck';

function intervalMs(hours: number): number { return hours * 60 * 60 * 1000; }

/** Read automatic rolling backup status from the server, Tauri SQLite, or browser. */
export async function readBackupStatus(): Promise<BackupStatus> {
  if (isServerMode()) {
    try {
      const r = await serverFetch<{
        enabled: boolean; intervalHours: number; lastBackupAt: string | null;
        nextBackupAt: string | null; files: BackupFileInfo[]; path: string | null;
      }>('/api/backup/status');
      return {
        mode: 'server',
        scheduled: !!r.enabled,
        intervalHours: r.intervalHours || SCHEDULE_HOURS,
        lastBackupAt: r.lastBackupAt,
        nextBackupAt: r.nextBackupAt,
        files: r.files || [],
        path: r.path,
        detail: 'Shared server creates rolling SQLite safety copies every 6 hours (last 5 kept).'
      };
    } catch {
      return {
        mode: 'server', scheduled: true, intervalHours: SCHEDULE_HOURS,
        lastBackupAt: null, nextBackupAt: null, files: [], path: null,
        detail: 'Could not read server backup status. Admin permission is required.'
      };
    }
  }
  if (isTauri()) {
    try {
      const raw = await invokeNative<string>('backup_status');
      const files = JSON.parse(raw || '[]') as BackupFileInfo[];
      const last = files[0]?.modifiedAt || null;
      return {
        mode: 'tauri',
        scheduled: true,
        intervalHours: SCHEDULE_HOURS,
        lastBackupAt: last,
        nextBackupAt: last ? new Date(Date.parse(last) + intervalMs(SCHEDULE_HOURS)).toISOString() : null,
        files,
        path: files[0] ? files[0].name : null,
        detail: 'Desktop creates rolling SQLite safety copies every 6 hours and before every restore (last 5 kept).'
      };
    } catch {
      return {
        mode: 'tauri', scheduled: true, intervalHours: SCHEDULE_HOURS,
        lastBackupAt: null, nextBackupAt: null, files: [], path: null,
        detail: 'Could not read the local backup folder status.'
      };
    }
  }
  const last = useDataStore.getState().settings?.lastBackupAt || null;
  return {
    mode: 'browser',
    scheduled: false,
    intervalHours: 0,
    lastBackupAt: last,
    nextBackupAt: null,
    files: [],
    path: null,
    detail: 'Browser mode has no scheduled backups. Export a JSON backup regularly; a safety snapshot is kept before each restore.'
  };
}

/** Desktop-only scheduled check: create a rolling copy when none exists in 6 hours. */
export async function runScheduledBackupCheck(): Promise<BackupStatus> {
  const status = await readBackupStatus();
  if (!isTauri()) return status;
  const checkedAt = Number(localStorage.getItem(SCHEDULE_CHECK_KEY) || '0');
  if (Date.now() - checkedAt < intervalMs(1)) return status;
  localStorage.setItem(SCHEDULE_CHECK_KEY, String(Date.now()));
  const stale = !status.lastBackupAt || Date.now() - Date.parse(status.lastBackupAt) >= intervalMs(SCHEDULE_HOURS);
  if (stale) {
    try { await createNativeDbBackup(); } catch { /* keep previous status */ }
    return readBackupStatus();
  }
  return status;
}

let restoring = false;
let restoreGeneration = 0;

/** App.tsx persistence subscription checks this so a restore isn't overwritten mid-flight. */
export function isRestoreInProgress(): boolean {
  return restoring;
}

/** Increments after every successful restore so App can resync its audit baseline. */
export function getRestoreGeneration(): number {
  return restoreGeneration;
}

/** Build a versioned backup of the live in-memory state. */
export function buildCurrentBackup(): BackupEnvelope {
  return buildBackupSnapshot(useDataStore.getState(), !useAuthStore.getState().isFirstRun);
}

/** Download a versioned JSON backup (used by Utilities and the save-error banner). */
export function downloadCurrentBackup(prefix = 'AmirableHM_Backup'): void {
  const json = JSON.stringify(buildCurrentBackup(), null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${prefix}_${todayStr()}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Create a safety backup before applying a restore.
 * In Tauri mode this is an automatic rolling SQLite backup in <app_data>/backups.
 * In browser mode it stores a JSON snapshot under AmirableHM_preRestoreBackup.
 * Throws if the Tauri safety backup fails, so a restore is never attempted unprotected.
 */
export async function createAutoBackupBeforeRestore(): Promise<string | null> {
  if (isServerMode()) {
    try {
      return await serverCreateBackup();
    } catch (e) {
      console.error('Automatic pre-restore server backup failed', e);
      throw new Error('Could not create a safety backup before restoring. Restore aborted.');
    }
  }
  if (isTauri()) {
    let path: string | null = null;
    try {
      path = await invokeNative<string>('backup_db_auto');
    } catch (e) {
      console.error('Automatic pre-restore database backup failed', e);
      throw new Error('Could not create a safety backup before restoring. Restore aborted.');
    }
    return path;
  }
  try {
    localStorage.setItem('AmirableHM_preRestoreBackup', JSON.stringify(buildCurrentBackup()));
    return 'browser local safety snapshot (AmirableHM_preRestoreBackup)';
  } catch {
    return null;
  }
}

/** Create an on-demand native SQLite backup and return its file path. */
export async function createNativeDbBackup(): Promise<string | null> {
  if (isServerMode()) return serverCreateBackup();
  if (!isTauri()) return null;
  return invokeNative<string>('backup_db_auto');
}

const STATE_SETTERS: Record<string, (value: any) => void> = {
  settings: (v) => useDataStore.getState().setSettings(v),
  categories: (v) => useDataStore.getState().setCategories(v),
  rooms: (v) => useDataStore.getState().setRooms(v),
  guests: (v) => useDataStore.getState().setGuests(v),
  folios: (v) => useDataStore.getState().setFolios(v),
  folioCharges: (v) => useDataStore.getState().setCharges(v),
  paymentsLog: (v) => useDataStore.getState().setPayments(v),
  companies: (v) => useDataStore.getState().setCompanies(v),
  chartAccounts: (v) => useDataStore.getState().setAccounts(v),
  reservations: (v) => useDataStore.getState().setReservations(v),
  menuItems: (v) => useDataStore.getState().setMenuItems(v),
  stockItems: (v) => useDataStore.getState().setStockItems(v),
  stockMovements: (v) => useDataStore.getState().setMovements(v),
  employees: (v) => useDataStore.getState().setEmployees(v),
  payrollRecords: (v) => useDataStore.getState().setPayrollRecords(v),
  users: (v) => useDataStore.getState().setUsers(v),
  journalEntries: (v) => useDataStore.getState().setTransactions(v),
  nightAuditRuns: (v) => useDataStore.getState().setNightAuditRuns(v),
  rolePermissions: (v) => useDataStore.getState().setRolePermissions(v)
};

/**
 * Apply every key in a validated snapshot to the stores and persist atomically.
 * Returns the number of state sections restored.
 */
export async function applyBackupSnapshot(snapshot: Record<string, unknown>): Promise<number> {
  restoring = true;
  try {
    const d = useDataStore.getState();
    let applied = 0;
    // Older backups predate nightAuditRuns; normalize so stale runs never
    // survive a restore of an older snapshot.
    const hasRuns = Array.isArray(snapshot.nightAuditRuns);
    let effective = hasRuns
      ? snapshot
      : { ...snapshot, nightAuditRuns: [] };
    for (const [key, value] of Object.entries(effective)) {
      const setter = STATE_SETTERS[key];
      if (!setter) continue;
      if (!hasRuns && key === 'nightAuditRuns') {
        setter(value); // clear legacy runs without counting as a restored section
        continue;
      }
      setter(value);
      applied++;
    }

    if (typeof snapshot.firstRunCompleted === 'boolean') {
      useAuthStore.getState().setIsFirstRun(!snapshot.firstRunCompleted);
    }

    // Migrate any legacy plaintext passwords contained in older backups.
    if (Array.isArray(snapshot.users)) {
      try {
        const { users: migrated, changed } = await migrateLegacyPasswords(snapshot.users as any[]);
        if (changed) {
          d.setUsers(migrated as any[]);
          effective = { ...effective, users: migrated };
        }
      } catch (e) {
        console.error('Password migration during restore failed', e);
      }
    }

    // Repair legacy folios whose fixed naira discount was stored as a rounded
    // whole percentage (same idempotent pass as app startup).
    if (Array.isArray(snapshot.folios)) {
      const repair = migrateLegacyDiscounts(snapshot.folios as any[]);
      if (repair.changed > 0) {
        d.setFolios(repair.folios as any[]);
        effective = { ...effective, folios: repair.folios };
      }
    }

    await replaceAllState(effective);

    // Sign out if the current account is no longer present in the restored users.
    const current = useAuthStore.getState().currentUser;
    if (current) {
      const restoredUsers = Array.isArray(snapshot.users) ? snapshot.users as any[] : [];
      const stillValid = restoredUsers.some(u => u.id === current.id && u.username === current.username);
      if (!stillValid) useAuthStore.getState().logout();
    }

    restoreGeneration++;
    return applied;
  } finally {
    restoring = false;
  }
}

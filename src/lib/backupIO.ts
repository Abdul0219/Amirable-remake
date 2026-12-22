/**
 * Store-facing backup export/restore helpers.
 * Keeps UI components thin while centralising safety backups and atomic restore.
 */
import { useDataStore } from '../store/dataStore';
import { useAuthStore } from '../store/authStore';
import { buildBackupSnapshot, type BackupEnvelope } from './backup';
import { invokeNative, replaceAllState, isTauri } from './storage';
import { migrateLegacyPasswords } from './crypto';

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

/**
 * Create a safety backup before applying a restore.
 * In Tauri mode this is an automatic rolling SQLite backup in <app_data>/backups.
 * In browser mode it stores a JSON snapshot under AmirableHM_preRestoreBackup.
 * Throws if the Tauri safety backup fails, so a restore is never attempted unprotected.
 */
export async function createAutoBackupBeforeRestore(): Promise<string | null> {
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
    for (const [key, value] of Object.entries(snapshot)) {
      const setter = STATE_SETTERS[key];
      if (!setter) continue;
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
          snapshot = { ...snapshot, users: migrated };
        }
      } catch (e) {
        console.error('Password migration during restore failed', e);
      }
    }

    await replaceAllState(snapshot);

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

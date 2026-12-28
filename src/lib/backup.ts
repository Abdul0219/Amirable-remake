/**
 * Backup format, schema versioning, validation and migration.
 * Kept free of DOM / store imports so it can be fully unit-tested in Node.
 */

export const BACKUP_FORMAT = 'amirable-hm-backup' as const;
export const SCHEMA_VERSION = 1;
export const APP_VERSION = '1.1.1';

/** Canonical persisted state keys (matches App.tsx persistKeys). */
export const BACKUP_KEYS = [
  'settings',
  'categories',
  'rooms',
  'guests',
  'folios',
  'folioCharges',
  'paymentsLog',
  'companies',
  'chartAccounts',
  'reservations',
  'menuItems',
  'stockItems',
  'stockMovements',
  'employees',
  'payrollRecords',
  'users',
  'journalEntries',
  'nightAuditRuns',
  'rolePermissions',
  'firstRunCompleted'
] as const;

export type BackupKey = typeof BACKUP_KEYS[number];

type ExpectedType = 'array' | 'object' | 'boolean';

const KEY_TYPES: Record<BackupKey, ExpectedType> = {
  settings: 'object',
  categories: 'array',
  rooms: 'array',
  guests: 'array',
  folios: 'array',
  folioCharges: 'array',
  paymentsLog: 'array',
  companies: 'array',
  chartAccounts: 'array',
  reservations: 'array',
  menuItems: 'array',
  stockItems: 'array',
  stockMovements: 'array',
  employees: 'array',
  payrollRecords: 'array',
  users: 'array',
  journalEntries: 'array',
  nightAuditRuns: 'array',
  rolePermissions: 'object',
  firstRunCompleted: 'boolean'
};

/** Old in-memory store names used by pre-Phase-2 JSON exports. */
const LEGACY_KEY_ALIASES: Record<string, BackupKey> = {
  charges: 'folioCharges',
  payments: 'paymentsLog',
  accounts: 'chartAccounts',
  movements: 'stockMovements',
  transactions: 'journalEntries'
};

/** Structural shape of the dataStore fields captured in a backup. */
export interface DataStoreSnapshot {
  settings: unknown;
  categories: unknown;
  rooms: unknown;
  guests: unknown;
  folios: unknown;
  charges: unknown;
  payments: unknown;
  companies: unknown;
  accounts: unknown;
  reservations: unknown;
  menuItems: unknown;
  stockItems: unknown;
  movements: unknown;
  employees: unknown;
  payrollRecords: unknown;
  users: unknown;
  transactions: unknown;
  nightAuditRuns?: unknown;
  rolePermissions: unknown;
}

export interface BackupEnvelope {
  format: typeof BACKUP_FORMAT;
  schemaVersion: number;
  appVersion: string;
  exportedAt: string;
  data: Record<string, unknown>;
}

export type ValidationResult =
  | { ok: true; snapshot: Record<string, unknown>; migratedFrom: number | null }
  | { ok: false; error: string };

/** Build a versioned backup envelope from the current in-memory state. */
export function buildBackupSnapshot(
  state: DataStoreSnapshot,
  firstRunCompleted: boolean,
  now = new Date()
): BackupEnvelope {
  return {
    format: BACKUP_FORMAT,
    schemaVersion: SCHEMA_VERSION,
    appVersion: APP_VERSION,
    exportedAt: now.toISOString(),
    data: {
      settings: state.settings,
      categories: state.categories,
      rooms: state.rooms,
      guests: state.guests,
      folios: state.folios,
      folioCharges: state.charges,
      paymentsLog: state.payments,
      companies: state.companies,
      chartAccounts: state.accounts,
      reservations: state.reservations,
      menuItems: state.menuItems,
      stockItems: state.stockItems,
      stockMovements: state.movements,
      employees: state.employees,
      payrollRecords: state.payrollRecords,
      users: state.users,
      journalEntries: state.transactions,
      nightAuditRuns: state.nightAuditRuns ?? [],
      rolePermissions: state.rolePermissions,
      firstRunCompleted
    }
  };
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

/** Map legacy field names to canonical keys and drop anything unrecognised. */
export function migrateSnapshot(raw: Record<string, unknown>, fromVersion: number): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw)) {
    const canonical = LEGACY_KEY_ALIASES[key] || (BACKUP_KEYS.includes(key as BackupKey) ? key as BackupKey : null);
    if (canonical && !(canonical in out)) out[canonical] = value;
  }
  // Future schema migrations (fromVersion < N) go here.
  void fromVersion;
  return out;
}

/**
 * Validate a parsed backup before it is allowed anywhere near live state.
 * Rejects non-objects, unknown formats, future schema versions and wrong field types.
 */
export function validateBackup(raw: unknown): ValidationResult {
  if (!isPlainObject(raw)) {
    return { ok: false, error: 'Backup file must contain a JSON object.' };
  }

  const tagged = raw.format === BACKUP_FORMAT;
  let version: number;

  if (tagged) {
    if (typeof raw.schemaVersion !== 'number' || !Number.isInteger(raw.schemaVersion)) {
      return { ok: false, error: 'Backup is missing a valid schema version.' };
    }
    version = raw.schemaVersion;
    if (version > SCHEMA_VERSION) {
      return {
        ok: false,
        error: `Backup was created by a newer app version (schema ${version}; this build supports ${SCHEMA_VERSION}). Update the app before restoring.`
      };
    }
    if (version < 1) return { ok: false, error: 'Invalid backup schema version.' };
    if (!isPlainObject(raw.data)) {
      return { ok: false, error: 'Backup is missing its data section.' };
    }
  } else {
    // Pre-Phase-2 untagged exports: accept only if they clearly look like an Amirable dump.
    const recognized = Object.keys(raw).filter(
      k => k in KEY_TYPES || k in LEGACY_KEY_ALIASES
    ).length;
    if (recognized < 3) {
      return { ok: false, error: 'Unrecognised backup format — this does not look like an Amirable HM backup.' };
    }
    version = 0;
  }

  const source = tagged ? raw.data as Record<string, unknown> : raw;
  const snapshot = migrateSnapshot(source, version);

  const knownKeys = BACKUP_KEYS.filter(k => k in snapshot);
  if (knownKeys.length === 0) {
    return { ok: false, error: 'Backup contains no recognised application data.' };
  }

  for (const key of knownKeys) {
    const value = snapshot[key];
    const expected = KEY_TYPES[key];
    if (expected === 'array' && !Array.isArray(value)) {
      return { ok: false, error: `Backup field "${key}" must be a list.` };
    }
    if (expected === 'object' && !isPlainObject(value)) {
      return { ok: false, error: `Backup field "${key}" must be an object.` };
    }
    if (expected === 'boolean' && typeof value !== 'boolean') {
      return { ok: false, error: `Backup field "${key}" must be true or false.` };
    }
  }

  return {
    ok: true,
    snapshot,
    migratedFrom: version < SCHEMA_VERSION ? version : null
  };
}

export interface RestoreSectionDiff {
  key: BackupKey;
  label: string;
  current: string;
  incoming: string;
  status: 'same' | 'changed' | 'added' | 'removed';
}

export interface RestorePreview {
  appVersion: string | null;
  exportedAt: string | null;
  schemaVersion: number | null;
  sections: RestoreSectionDiff[];
  changedCount: number;
}

const SECTION_LABELS: Record<BackupKey, string> = {
  settings: 'Hotel settings',
  categories: 'Room categories',
  rooms: 'Rooms',
  guests: 'Guests',
  folios: 'Folios',
  folioCharges: 'Folio charges',
  paymentsLog: 'Payments',
  companies: 'Company accounts',
  chartAccounts: 'Chart of accounts',
  reservations: 'Reservations',
  menuItems: 'POS menu items',
  stockItems: 'Stock items',
  stockMovements: 'Stock movements',
  employees: 'Employees',
  payrollRecords: 'Payroll records',
  users: 'Users',
  journalEntries: 'Journal entries',
  nightAuditRuns: 'Night audit runs',
  rolePermissions: 'Role permissions',
  firstRunCompleted: 'Setup completed'
};

/** Human-readable summary of one state section for the restore preview. */
export function summarizeSection(key: BackupKey, value: unknown): string {
  if (value === undefined || value === null) return 'Not present';
  if (Array.isArray(value)) {
    const n = value.length;
    const noun = SECTION_LABELS[key].toLowerCase();
    if (key === 'rooms') {
      const occupied = value.filter(r => (r as any)?.status === 'OCCUPIED').length;
      return `${n} ${noun} (${occupied} occupied)`;
    }
    if (key === 'folioCharges' || key === 'paymentsLog') {
      const total = value.reduce((s, row) => s + (Number((row as any)?.amount) || 0), 0);
      return `${n} ${noun} (total ${Math.round(total).toLocaleString()})`;
    }
    return `${n} ${noun}`;
  }
  if (key === 'settings' && isPlainObject(value)) {
    return typeof value.hotel_name === 'string' && value.hotel_name
      ? value.hotel_name
      : `${Object.keys(value).length} settings`;
  }
  if (key === 'rolePermissions' && isPlainObject(value)) {
    return `${Object.keys(value).length} roles`;
  }
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  return isPlainObject(value) ? `${Object.keys(value).length} entries` : String(value);
}

/**
 * Compare a validated backup snapshot against current state so the user can
 * see exactly which sections will change before any data is overwritten.
 */
export function previewRestore(
  current: Record<string, unknown>,
  snapshot: Record<string, unknown>,
  envelope?: Partial<BackupEnvelope>
): RestorePreview {
  const sections: RestoreSectionDiff[] = [];
  for (const key of BACKUP_KEYS) {
    const hasCurrent = current[key] !== undefined;
    const hasIncoming = snapshot[key] !== undefined;
    if (!hasCurrent && !hasIncoming) continue;
    const status: RestoreSectionDiff['status'] = !hasCurrent
      ? 'added'
      : !hasIncoming
        ? 'removed'
        : JSON.stringify(current[key]) === JSON.stringify(snapshot[key])
          ? 'same'
          : 'changed';
    sections.push({
      key,
      label: SECTION_LABELS[key],
      current: summarizeSection(key, current[key]),
      incoming: summarizeSection(key, snapshot[key]),
      status
    });
  }
  return {
    appVersion: envelope?.appVersion ?? null,
    exportedAt: envelope?.exportedAt ?? null,
    schemaVersion: envelope?.schemaVersion ?? null,
    sections,
    changedCount: sections.filter(s => s.status !== 'same').length
  };
}

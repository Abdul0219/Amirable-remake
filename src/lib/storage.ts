import Papa from 'papaparse';
import { useSyncStore } from '../store/syncStore';
import {
  Room,
  RoomCategory,
  Guest,
  Folio,
  FolioCharge,
  Payment,
  ChartOfAccount,
  GLTransaction,
  Reservation,
  MenuItem,
  StockItem,
  StockMovement,
  Employee,
  User,
  Company,
  CityLedgerEntry,
  CleaningLog,
  SystemSettings,
  RolePermissions
} from '../types';

const STORAGE_PREFIX = 'AmirableHM_';

// --- Tauri detection and invoke wrapper ---

let tauriInvoke: ((cmd: string, args?: Record<string, unknown>) => Promise<unknown>) | null = null;

export function isTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

useSyncStore.getState().setBackendMode(isTauri() ? 'tauri' : 'browser');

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

let _stateCache: Record<string, any> | null = null;

/** Load ALL state from the Tauri SQLite backend (called once on mount). */
export async function loadAllFromBackend(): Promise<Record<string, any> | null> {
  if (!isTauri()) return null;
  try {
    const invoke = await getInvoke();
    const json = await invoke('load_state') as string;
    _stateCache = JSON.parse(json);
    return _stateCache;
  } catch (e) {
    console.error('Failed to load state from Tauri backend', e);
    return null;
  }
}

/** Queue a save to the Tauri SQLite backend. Uses debouncing via microtask. */
let _pendingSave: Record<string, any> | null = null;
let _saveScheduled = false;

export function queueSave(key: string, data: any): void {
  if (!isTauri()) return;
  if (!_pendingSave) _pendingSave = {};
  _pendingSave[key] = data;
  if (!_saveScheduled) {
    _saveScheduled = true;
    // Flush on next microtask — useEffect triggers many saves in one tick
    Promise.resolve().then(() => flushSave());
  }
}

async function flushSave(): Promise<void> {
  _saveScheduled = false;
  if (!_pendingSave) return;
  const batch = { ..._pendingSave };
  _pendingSave = null;
  try {
    // Merge with cache to preserve keys not in this batch
    const full = _stateCache ? { ..._stateCache, ...batch } : batch;
    const invoke = await getInvoke();
    await invoke('save_state', { data: JSON.stringify(full) });
    _stateCache = full;
    useSyncStore.getState().markSaved(Date.now());
  } catch (e) {
    console.error('Failed to save state batch to Tauri backend', e);
    useSyncStore.getState().markSaveError('Could not write to the SQLite database.');
  }
}

// --- Original localStorage functions (unchanged, used for browser mode and initial state) ---

export function loadJSON<T>(key: string, defaultValue: T): T {
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + key);
    if (raw !== null) {
      const parsed = JSON.parse(raw);
      if (parsed === null || parsed === undefined) return defaultValue;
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

export function getRoomTypes(): string[] {
  const d = loadJSON<any[]>('roomTypes', []);
  return d.map(item => (typeof item === 'string' ? item : item.name || ''));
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

export function getChartAccounts(): ChartOfAccount[] {
  return loadJSON<ChartOfAccount[]>('chartAccounts', [
    { code: '1203', name: 'Cash-in-hand', type: 'ASSET' },
    { code: '1204', name: 'Bank Account', type: 'ASSET' },
    { code: '1205', name: 'POS Receivable', type: 'ASSET' },
    { code: '4101', name: 'Room Revenue', type: 'REVENUE' }
  ]);
}

export const DEFAULT_PERMISSIONS_MATRIX: RolePermissions = {
  Admin: [
    'whitney-board', 'checkout-page', 'guest-list', 'guest-checks', 'company-payments', 'account-status',
    'room-transfer-page', 'sales-report', 'shift-report', 'occupancy', 'room-data', 'new-reservation',
    'reservation-list', 'night-audit', 'chart-accounts', 'journal-entries', 'city-ledger', 'employees',
    'process-payroll', 'pos', 'menu-items', 'stock-items', 'stock-movement', 'file-maintenance',
    'user-management', 'transfer-void-guest', 'transfer-void-group', 'room-rebate', 'debit-credit-notes',
    'system-settings', 'role-settings', 'export-data', 'about-app'
  ],
  Manager: [
    'whitney-board', 'checkout-page', 'guest-list', 'guest-checks', 'company-payments', 'account-status',
    'room-transfer-page', 'sales-report', 'shift-report', 'occupancy', 'room-data', 'new-reservation',
    'reservation-list', 'night-audit', 'city-ledger', 'employees', 'pos', 'stock-items', 'stock-movement',
    'file-maintenance', 'transfer-void-guest', 'transfer-void-group', 'room-rebate', 'debit-credit-notes',
    'export-data', 'about-app'
  ],
  'Front Desk': [
    'whitney-board', 'checkout-page', 'guest-list', 'guest-checks', 'company-payments', 'account-status',
    'room-transfer-page', 'sales-report', 'shift-report', 'occupancy', 'room-data', 'new-reservation',
    'reservation-list', 'pos', 'about-app'
  ],
  Accountant: [
    'sales-report', 'shift-report', 'occupancy', 'guest-checks', 'company-payments', 'account-status',
    'chart-accounts', 'journal-entries', 'city-ledger', 'process-payroll', 'export-data', 'about-app'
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

// Single Source of Truth for Balance Calculations
export function calcFolioBalance(folio: Folio, charges: FolioCharge[], payments: Payment[]): number {
  if (!folio) return 0;
  const roomCharge = (folio.rate_per_night || 0) * (folio.nights || 1);
  const disc = folio.discount_amount || 0;

  // Room-type charges (posted by the night audit) are already represented by the
  // base room charge (rate_per_night * nights), so exclude them to avoid double counting.
  const folioChargesList = charges.filter(c => c.folio_id === folio.id && c.charge_type !== 'ROOM');
  const extraCharges = folioChargesList.reduce((acc, c) => acc + (c.amount || 0), 0);

  const folioPaymentsList = payments.filter(p => p.folio_id === folio.id);
  const totalPaid = folioPaymentsList.reduce((acc, p) => acc + (p.amount || 0), 0);

  return roomCharge - disc + extraCharges - totalPaid;
}

export function todayStr(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = ('0' + (d.getMonth() + 1)).slice(-2);
  const dd = ('0' + d.getDate()).slice(-2);
  return `${y}-${m}-${dd}`;
}

export function formatCurrency(amount: number): string {
  if (amount === undefined || amount === null || isNaN(amount)) return '₦0.00';
  return '₦' + amount.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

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

/**
 * Apply authoritative server state to the client stores.
 * Kept separate from transport.ts so storage.ts -> transport.ts never
 * forms a circular import with the Zustand stores.
 */
import { migrateLegacyPasswords } from './crypto.ts';
import { migrateLegacyDiscounts } from './migrateDiscounts.ts';
import { useDataStore } from '../store/dataStore';
import { useAuthStore } from '../store/authStore';
import { useSyncStore } from '../store/syncStore';

export async function hydrateStoresFromData(data: Record<string, unknown>): Promise<void> {
  let migratedUsers: any[] | undefined;
  if (Array.isArray(data.users)) {
    try {
      migratedUsers = (await migrateLegacyPasswords(data.users as any)).users;
    } catch {
      migratedUsers = data.users as any[];
    }
  }
  const d = useDataStore.getState();
  if (Array.isArray(data.categories)) d.setCategories(data.categories as any);
  if (Array.isArray(data.rooms)) d.setRooms(data.rooms as any);
  if (Array.isArray(data.guests)) d.setGuests(data.guests as any);
  if (Array.isArray(data.folios)) {
    const repair = migrateLegacyDiscounts(data.folios as any);
    d.setFolios(repair.folios as any);
  }
  if (Array.isArray(data.folioCharges)) d.setCharges(data.folioCharges as any);
  if (Array.isArray(data.paymentsLog)) d.setPayments(data.paymentsLog as any);
  if (Array.isArray(data.companies)) d.setCompanies(data.companies as any);
  if (Array.isArray(data.chartAccounts)) d.setAccounts(data.chartAccounts as any);
  if (Array.isArray(data.reservations)) d.setReservations(data.reservations as any);
  if (Array.isArray(data.menuItems)) d.setMenuItems(data.menuItems as any);
  if (Array.isArray(data.stockItems)) d.setStockItems(data.stockItems as any);
  if (Array.isArray(data.stockMovements)) d.setMovements(data.stockMovements as any);
  if (Array.isArray(data.employees)) d.setEmployees(data.employees as any);
  if (Array.isArray(data.payrollRecords)) d.setPayrollRecords(data.payrollRecords as any);
  if (migratedUsers) d.setUsers(migratedUsers);
  if (Array.isArray(data.journalEntries)) d.setTransactions(data.journalEntries as any);
  if (Array.isArray(data.nightAuditRuns)) d.setNightAuditRuns(data.nightAuditRuns as any);
  if (data.rolePermissions && typeof data.rolePermissions === 'object') d.setRolePermissions(data.rolePermissions as any);
  if (data.settings && typeof data.settings === 'object') d.setSettings(data.settings as any);
  if (typeof data.firstRunCompleted === 'boolean') useAuthStore.getState().setIsFirstRun(!data.firstRunCompleted);
  useSyncStore.getState().setHydrated(true);
}

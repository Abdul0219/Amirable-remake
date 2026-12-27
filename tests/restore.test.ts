import test from 'node:test';
import assert from 'node:assert/strict';

// Minimal browser globals so Zustand stores + storage.ts can be imported in Node.
class MemoryStorage {
  private map = new Map<string, string>();
  getItem(k: string) { return this.map.has(k) ? this.map.get(k)! : null; }
  setItem(k: string, v: string) { this.map.set(k, String(v)); }
  removeItem(k: string) { this.map.delete(k); }
  clear() { this.map.clear(); }
  key(i: number) { return [...this.map.keys()][i] ?? null; }
  get length() { return this.map.size; }
}
(globalThis as any).localStorage = new MemoryStorage();
(globalThis as any).window = {};

const { useDataStore } = await import('../src/store/dataStore.ts');
const { useAuthStore } = await import('../src/store/authStore.ts');
const { buildCurrentBackup, applyBackupSnapshot, getRestoreGeneration, isRestoreInProgress } =
  await import('../src/lib/backupIO.ts');
const { validateBackup } = await import('../src/lib/backup.ts');
const { replaceAllState } = await import('../src/lib/storage.ts');

function seedRichState() {
  const d = useDataStore.getState();
  d.setSettings({ hotel_name: 'Amirable Test', hotel_address: 'Yola', hotel_phone: '000', currency: 'NAIRA', footer_text: '' } as any);
  d.setCategories([{ id: 1, name: 'Main', base_rate: 30000 }]);
  d.setRooms([{ id: 1, room_number: '101', category_id: 1, status: 'Occupied' } as any]);
  d.setGuests([{ id: 1, name: 'Bello', phone: '123' } as any]);
  d.setFolios([{ id: 1, folio_number: 'F-1', guest_id: 1, arrival_date: '2026-12-01', departure_date: '2026-12-03', nights: 2, rate_per_night: 30000 } as any]);
  d.setCharges([{ id: 1, folio_id: 1, charge_type: 'ROOM', amount: 60000, description: 'Room' } as any]);
  d.setPayments([{ id: 1, folio_id: 1, amount: 20000, method: 'Cash' } as any]);
  d.setCompanies([{ id: 1, name: 'Acme Ltd' } as any]);
  d.setAccounts([{ code: '1203', name: 'Cash-in-hand', type: 'ASSET' } as any]);
  d.setReservations([{ id: 1, guest_name: 'Doe' } as any]);
  d.setMenuItems([{ id: 1, name: 'Jollof', price: 2500 } as any]);
  d.setStockItems([{ id: 1, name: 'Rice', quantity: 10 } as any]);
  d.setMovements([{ id: 1, item_id: 1, quantity: -2 } as any]);
  d.setEmployees([{ id: 1, name: 'Aisha', role: 'Reception' } as any]);
  d.setPayrollRecords([{ id: 1, employee_id: 1, amount: 50000 } as any]);
  d.setUsers([{ id: 1, username: 'admin', passwordHash: 'pbkdf2_sha256$310000$aa$bb', role: 'Admin', status: 'Active', failedAttempts: 0 } as any]);
  d.setTransactions([{ id: 1, reference: 'JV-1', amount: 1000 } as any]);
  d.setNightAuditRuns([{
    id: 99, auditDate: '2026-12-01', status: 'POSTED', actor: 'admin',
    roomsCharged: 1, totalPosted: 30000,
    entries: [{ folioId: 1, roomId: 1, amount: 30000 }],
    createdAt: '2026-12-02T00:00:00.000Z'
  }]);
  d.setRolePermissions({ Admin: ['whitney-board'] } as any);
  useAuthStore.getState().setIsFirstRun(false);
}

test('backup -> restore round-trip preserves every state section', async () => {
  seedRichState();
  const backup = buildCurrentBackup();
  assert.equal(backup.schemaVersion, 1);
  assert.equal(Object.keys(backup.data).length, 20);

  // Wipe every section to simulate a fresh/damaged machine
  const d = useDataStore.getState();
  d.setRooms([]); d.setGuests([]); d.setFolios([]); d.setCharges([]); d.setPayments([]);
  d.setCompanies([]); d.setAccounts([]); d.setReservations([]); d.setMenuItems([]);
  d.setStockItems([]); d.setMovements([]); d.setEmployees([]); d.setPayrollRecords([]);
  d.setTransactions([]); d.setNightAuditRuns([]); d.setCategories([]); d.setUsers([]); d.setRolePermissions({} as any);
  useAuthStore.getState().setIsFirstRun(true);

  const genBefore = getRestoreGeneration();
  const count = await applyBackupSnapshot(backup.data);
  assert.equal(count, 19); // 19 store setters + firstRunCompleted handled separately
  assert.equal(getRestoreGeneration(), genBefore + 1);
  assert.equal(isRestoreInProgress(), false);

  const s = useDataStore.getState();
  assert.equal(s.settings.hotel_name, 'Amirable Test');
  assert.equal(s.categories[0].base_rate, 30000);
  assert.equal(s.rooms[0].room_number, '101');
  assert.equal(s.guests[0].name, 'Bello');
  assert.equal(s.folios[0].folio_number, 'F-1');
  assert.equal(s.charges[0].amount, 60000);
  assert.equal(s.payments[0].amount, 20000);
  assert.equal(s.companies[0].name, 'Acme Ltd');
  assert.equal(s.accounts[0].code, '1203');
  assert.equal(s.reservations[0].guest_name, 'Doe');
  assert.equal(s.menuItems[0].name, 'Jollof');
  assert.equal(s.stockItems[0].name, 'Rice');
  assert.equal(s.movements[0].quantity, -2);
  assert.equal(s.employees[0].name, 'Aisha');
  assert.equal(s.payrollRecords[0].amount, 50000);
  assert.equal(s.users[0].username, 'admin');
  assert.equal(s.transactions[0].reference, 'JV-1');
  assert.equal(s.nightAuditRuns[0].auditDate, '2026-12-01');
  assert.deepEqual(s.rolePermissions, { Admin: ['whitney-board'] });
  assert.equal(useAuthStore.getState().isFirstRun, false);
});

test('restore from legacy untagged export migrates old key names', async () => {
  const legacy = {
    settings: { hotel_name: 'Legacy Hotel' },
    rooms: [{ id: 9, room_number: '909' }],
    charges: [{ id: 5, amount: 1500 }],
    payments: [{ id: 6, amount: 700 }],
    accounts: [{ code: '4101', name: 'Room Revenue', type: 'REVENUE' }],
    movements: [{ id: 2, quantity: 3 }],
    transactions: [{ id: 3, reference: 'OLD-JV' }],
    users: [],
  };
  const check = validateBackup(legacy);
  assert.equal(check.ok, true);
  if (!check.ok) return;
  await applyBackupSnapshot(check.snapshot);
  const s = useDataStore.getState();
  assert.equal(s.settings.hotel_name, 'Legacy Hotel');
  assert.equal(s.charges[0].amount, 1500);
  assert.equal(s.payments[0].amount, 700);
  assert.equal(s.accounts[0].code, '4101');
  assert.equal(s.movements[0].quantity, 3);
  assert.equal(s.transactions[0].reference, 'OLD-JV');
  assert.deepEqual(s.nightAuditRuns, []); // stale runs cleared when restoring an older backup
});

test('restore signs out the current session when the account is absent from the backup', async () => {
  const admin: any = { id: 1, username: 'admin', passwordHash: 'pbkdf2_sha256$310000$aa$bb', role: 'Admin', status: 'Active', failedAttempts: 0 };
  useAuthStore.getState().login(admin);
  assert.equal(useAuthStore.getState().isAuthenticated, true);

  await applyBackupSnapshot({ users: [{ id: 99, username: 'someoneelse', passwordHash: 'x' }] });
  assert.equal(useAuthStore.getState().isAuthenticated, false);
  assert.equal(useAuthStore.getState().currentUser, null);
});

test('replaceAllState writes canonical keys with storage prefix', async () => {
  await replaceAllState({ rooms: [{ id: 77 }], firstRunCompleted: true });
  assert.deepEqual(JSON.parse(localStorage.getItem('AmirableHM_rooms')!), [{ id: 77 }]);
  assert.equal(JSON.parse(localStorage.getItem('AmirableHM_firstRunCompleted')!), true);
});

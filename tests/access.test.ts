import test from 'node:test';
import assert from 'node:assert/strict';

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
(globalThis as any).window = { setTimeout, clearTimeout };

const { useDataStore, } = await import('../src/store/dataStore.ts');
const { useAuthStore } = await import('../src/store/authStore.ts');
const { useUIStore } = await import('../src/store/uiStore.ts');
const { DEFAULT_PERMISSIONS_MATRIX } = await import('../src/lib/storage.ts');

test('setCurrentPage blocks pages outside the active role permission matrix', () => {
  useDataStore.getState().setRolePermissions(JSON.parse(JSON.stringify(DEFAULT_PERMISSIONS_MATRIX)));
  useAuthStore.getState().login({
    id: 1, username: 'desk', passwordHash: 'pbkdf2_sha256$310000$aa$bb',
    fullname: 'Front Desk', role: 'Front Desk', status: 'Active', failedAttempts: 0
  });

  useUIStore.getState().setCurrentPage('whitney-board');
  assert.equal(useUIStore.getState().currentPage, 'whitney-board');

  const blocked = useUIStore.getState().setCurrentPage('user-management');
  assert.equal(blocked, false);
  assert.equal(useUIStore.getState().currentPage, 'whitney-board');
  assert.equal(useUIStore.getState().toastMsg?.type, 'error');

  // Admin can open any page
  useAuthStore.getState().login({
    id: 2, username: 'admin', passwordHash: 'pbkdf2_sha256$310000$aa$bb',
    fullname: 'Admin', role: 'Admin', status: 'Active', failedAttempts: 0
  });
  assert.equal(useUIStore.getState().setCurrentPage('user-management'), true);
  assert.equal(useUIStore.getState().currentPage, 'user-management');
});

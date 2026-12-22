import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BACKUP_FORMAT,
  BACKUP_KEYS,
  SCHEMA_VERSION,
  buildBackupSnapshot,
  validateBackup,
  migrateSnapshot,
} from '../src/lib/backup.ts';

function sampleState(): any {
  return {
    settings: { hotel_name: 'Amirable' },
    categories: [{ id: 1, name: 'Main' }],
    rooms: [{ id: 1 }],
    guests: [],
    folios: [{ id: 1 }],
    charges: [{ id: 1, amount: 5000 }],
    payments: [{ id: 1, amount: 2000 }],
    companies: [],
    accounts: [],
    reservations: [],
    menuItems: [],
    stockItems: [],
    movements: [],
    employees: [],
    payrollRecords: [],
    users: [{ id: 1, username: 'admin' }],
    transactions: [],
    rolePermissions: { Admin: ['whitney-board'] },
  };
}

test('buildBackupSnapshot includes metadata and every canonical key', () => {
  const envelope = buildBackupSnapshot(sampleState(), true, new Date('2026-12-22T00:00:00Z'));
  assert.equal(envelope.format, BACKUP_FORMAT);
  assert.equal(envelope.schemaVersion, SCHEMA_VERSION);
  assert.equal(envelope.exportedAt, '2026-12-22T00:00:00.000Z');
  for (const key of BACKUP_KEYS) assert.ok(key in envelope.data, `missing key ${key}`);
  assert.deepEqual(envelope.data.folioCharges, [{ id: 1, amount: 5000 }]);
  assert.deepEqual(envelope.data.paymentsLog, [{ id: 1, amount: 2000 }]);
  assert.equal(envelope.data.firstRunCompleted, true);
});

test('validateBackup accepts a current-version backup', () => {
  const envelope = buildBackupSnapshot(sampleState(), true);
  const result = validateBackup(envelope);
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.migratedFrom, null);
    assert.equal(result.snapshot.schemaVersion, undefined);
    assert.deepEqual(result.snapshot.paymentsLog, [{ id: 1, amount: 2000 }]);
  }
});

test('validateBackup rejects malformed and non-JSON-object inputs', () => {
  for (const bad of [null, 42, 'text', [], {}, { format: BACKUP_FORMAT, schemaVersion: 1 }]) {
    assert.equal(validateBackup(bad).ok, false, `should reject ${JSON.stringify(bad)}`);
  }
});

test('validateBackup rejects a backup from a newer schema version', () => {
  const envelope = buildBackupSnapshot(sampleState(), true);
  const result = validateBackup({ ...envelope, schemaVersion: SCHEMA_VERSION + 1 });
  assert.equal(result.ok, false);
  if (!result.ok) assert.match(result.error, /newer app version/);
});

test('validateBackup rejects wrong field types', () => {
  const envelope = buildBackupSnapshot(sampleState(), true);
  assert.equal(validateBackup({ ...envelope, data: { ...envelope.data, folios: {} } }).ok, false);
  assert.equal(validateBackup({ ...envelope, data: { ...envelope.data, settings: [] } }).ok, false);
  assert.equal(validateBackup({ ...envelope, data: { ...envelope.data, firstRunCompleted: 'yes' } }).ok, false);
});

test('validateBackup migrates legacy untagged exports (old in-memory key names)', () => {
  const legacy = {
    settings: { hotel_name: 'Old' },
    rooms: [{ id: 1 }],
    charges: [{ id: 1, amount: 5000 }],
    payments: [{ id: 1, amount: 2000 }],
    accounts: [{ code: '1203' }],
    movements: [{ id: 1 }],
    transactions: [],
    users: [],
  };
  const result = validateBackup(legacy);
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.migratedFrom, 0);
    assert.deepEqual(result.snapshot.folioCharges, legacy.charges);
    assert.deepEqual(result.snapshot.paymentsLog, legacy.payments);
    assert.deepEqual(result.snapshot.chartAccounts, legacy.accounts);
    assert.deepEqual(result.snapshot.stockMovements, legacy.movements);
    assert.deepEqual(result.snapshot.journalEntries, []);
    assert.equal(result.snapshot.charges, undefined);
  }
});

test('migrateSnapshot drops unknown keys and preserves canonical ones', () => {
  const out = migrateSnapshot({ rooms: [1], charges: [2], widgetGremlins: [3] }, 0);
  assert.deepEqual(Object.keys(out).sort(), ['folioCharges', 'rooms']);
});

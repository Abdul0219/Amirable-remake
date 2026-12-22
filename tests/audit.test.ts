import test from 'node:test';
import assert from 'node:assert/strict';
import { diffAudit } from '../src/lib/audit.ts';

const NOW = '2026-12-22T12:00:00.000Z';

test('diffAudit emits create for new financial records', () => {
  const prev = { payments: [] };
  const next = { payments: [{ id: 10, amount: 5000 }] };
  const deltas = diffAudit(prev, next, NOW);
  assert.equal(deltas.length, 1);
  assert.deepEqual(deltas[0], {
    ts: NOW,
    action: 'create',
    entity: 'payments',
    entityId: '10',
    before: null,
    after: JSON.stringify({ id: 10, amount: 5000 }),
  });
});

test('diffAudit emits update with before/after for modified records', () => {
  const prev = { folios: [{ id: 1, balance: 1000 }] };
  const next = { folios: [{ id: 1, balance: 2500 }] };
  const deltas = diffAudit(prev, next, NOW);
  assert.equal(deltas.length, 1);
  assert.equal(deltas[0].action, 'update');
  assert.equal(deltas[0].entityId, '1');
  assert.equal(JSON.parse(deltas[0].before!).balance, 1000);
  assert.equal(JSON.parse(deltas[0].after!).balance, 2500);
});

test('diffAudit emits delete for removed records', () => {
  const deltas = diffAudit({ charges: [{ id: 7, amount: 900 }] }, { charges: [] }, NOW);
  assert.equal(deltas.length, 1);
  assert.equal(deltas[0].action, 'delete');
  assert.equal(deltas[0].entityId, '7');
  assert.equal(deltas[0].after, null);
});

test('diffAudit redacts password fields in user changes', () => {
  const prev = { users: [{ id: 1, username: 'admin', passwordHash: 'pbkdf2_sha256$OLD' }] };
  const next = { users: [{ id: 1, username: 'admin', passwordHash: 'pbkdf2_sha256$NEW' }] };
  const deltas = diffAudit(prev, next, NOW);
  assert.equal(deltas.length, 1);
  assert.equal(deltas[0].entity, 'users');
  assert.ok(!deltas[0].before!.includes('pbkdf2'));
  assert.ok(!deltas[0].after!.includes('pbkdf2'));
  assert.ok(deltas[0].after!.includes('[redacted]'));
});

test('diffAudit emits change for settings object updates and ignores unrelated keys', () => {
  const prev = { settings: { hotel_name: 'A' }, uiNoise: 1 };
  const next = { settings: { hotel_name: 'B' }, uiNoise: 2 };
  const deltas = diffAudit(prev, next, NOW);
  assert.equal(deltas.length, 1);
  assert.equal(deltas[0].action, 'change');
  assert.equal(deltas[0].entity, 'settings');
  assert.equal(deltas[0].entityId, null);
});

test('diffAudit returns no entries for identical state', () => {
  const state = { rooms: [{ id: 1 }], settings: { hotel_name: 'A' } };
  assert.deepEqual(diffAudit(state, JSON.parse(JSON.stringify(state)), NOW), []);
});

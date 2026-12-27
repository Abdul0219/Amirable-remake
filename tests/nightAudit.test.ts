import test from 'node:test';
import assert from 'node:assert/strict';
import { runNightAudit, reverseNightAudit, latestPostedRun } from '../src/lib/nightAudit.ts';
import type { Folio, FolioCharge, NightAuditRun, Payment, Room } from '../src/types.ts';

const rooms: Room[] = [
  { id: 1, room_number: '101', category_id: 1, status: 'OCCUPIED', rate: 40000 },
  { id: 2, room_number: '102', category_id: 1, status: 'VACANT_CLEAN', rate: 40000 }
];

const folios: Folio[] = [{
  id: 10, folio_number: 'F-10', guest_id: 1, room_id: 1,
  arrival_date: '2026-12-25', departure_date: '2026-12-28', nights: 3,
  rate_per_night: 40000, balance: 0, status: 'ACTIVE'
}];

const charges: FolioCharge[] = [
  { id: 20, folio_id: 10, description: 'Old legacy room charge', amount: 40000, charge_type: 'ROOM' },
  { id: 21, folio_id: 10, description: 'Dinner', amount: 5000, charge_type: 'FOOD' }
];

const payments: Payment[] = [
  { id: 30, folio_id: 10, amount: 10000, payment_method: 'Cash', payment_type: 'ADD PAYMENT', doc_date: '2026-12-25' }
];

test('runNightAudit records an immutable run and reconciles balance without ROOM charges', () => {
  const result = runNightAudit({
    auditDate: '2026-12-25',
    actor: 'e2eadmin',
    rooms, folios, charges, payments, runs: []
  });
  assert.equal(result.ok, true);
  assert.equal(result.roomsCharged, 1);
  assert.equal(result.totalPosted, 40000);
  assert.ok(result.run);
  assert.equal(result.run!.status, 'POSTED');
  assert.equal(result.run!.actor, 'e2eadmin');
  assert.equal(result.run!.entries.length, 1);
  assert.equal(result.run!.entries[0].folioId, 10);
  // rate 40000 * 3 booked nights + 5000 food - 10000 paid = 115000
  assert.equal(result.updatedFolios[0].balance, 115000);
  assert.equal(charges.length, 2); // no duplicate ROOM charge posted
});

test('runNightAudit is idempotent by audit date, not charge description', () => {
  const first = runNightAudit({
    auditDate: '2026-12-25', actor: 'admin', rooms, folios, charges, payments, runs: []
  });
  const second = runNightAudit({
    auditDate: '2026-12-25', actor: 'admin', rooms, folios, charges, payments,
    runs: [first.run!]
  });
  assert.equal(second.ok, false);
  assert.equal(second.reason, 'DUPLICATE_DATE');
  assert.equal(second.run, undefined);
});

test('runNightAudit rejects invalid dates and rooms without active folios', () => {
  const invalid = runNightAudit({
    auditDate: 'not-a-date', actor: 'admin', rooms, folios, charges, payments, runs: []
  });
  assert.equal(invalid.reason, 'INVALID_DATE');

  const none = runNightAudit({
    auditDate: '2026-12-25', actor: 'admin', rooms: [rooms[1]], folios, charges, payments, runs: []
  });
  assert.equal(none.reason, 'NO_OCCUPIED_ROOMS');
});

test('reverseNightAudit marks the run REVERSED and preserves its history', () => {
  const first = runNightAudit({
    auditDate: '2026-12-25', actor: 'admin', rooms, folios, charges, payments, runs: []
  });
  const runs: NightAuditRun[] = [first.run!];
  const reversed = reverseNightAudit(first.run!.id, runs, first.updatedFolios, charges, payments, 'manager');
  assert.equal(reversed.ok, true);
  assert.equal(reversed.run!.status, 'REVERSED');
  assert.equal(reversed.run!.reversedBy, 'manager');
  assert.ok(reversed.run!.reversedAt);
  assert.equal(reversed.updatedFolios[0].balance, 115000);
  assert.equal(runs[0].status, 'POSTED'); // original record untouched (immutable input)

  const again = reverseNightAudit(first.run!.id, [reversed.run!], folios, charges, payments, 'manager');
  assert.equal(again.reason, 'ALREADY_REVERSED');
  assert.equal(latestPostedRun([reversed.run!]), null);
});

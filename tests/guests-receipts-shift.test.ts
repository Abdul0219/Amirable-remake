import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Guest, Payment } from '../src/types.ts';
import { findDuplicateGuestGroups, findGuestMatches, planGuestMerge } from '../src/lib/guests.ts';
import { buildRefundPayment, isActivePayment, isVoidedPayment, nextReceiptNumber, voidPayment } from '../src/lib/receipts.ts';
import { createShiftClosing, summarizeCollections, summarizeOpenShift } from '../src/lib/shift.ts';
import { rebillFolio, todayStr } from '../src/lib/billing.ts';

const guest = (id: number, firstname: string, surname: string, phone = ''): Guest => ({
  id, guest_id: `G${id}`, firstname, surname, phone, sex: 'M',
  nationality: 'NIGERIAN', designations: 'MR', created_at: '2026-01-01'
} as Guest);

const payment = (id: number, amount: number, extra: Partial<Payment> = {}): Payment => ({
  id, folio_id: 10, amount, payment_method: 'Cash', payment_type: 'ADD PAYMENT',
  receipt_no: `RCPT-${id}`, doc_date: todayStr(), posted_at: todayStr(), ...extra
} as Payment);

describe('guest duplicate detection and merge', () => {
  const guests = [
    guest(1, 'Musa', 'Bello', '08012345678'),
    guest(2, 'MUSA', '  BELLO ', ''),
    guest(3, 'Ada', 'Okafor', '08012345678'),
    guest(4, 'John', 'Doe', '09099999999')
  ];

  it('finds matches by guest id, phone and normalized name', () => {
    assert.equal(findGuestMatches(guests, { guest_id: 'G1' })[0]?.guest.id, 1);
    assert.equal(findGuestMatches(guests, { phone: '08012345678' }).length, 2);
    assert.equal(findGuestMatches(guests, { firstname: 'musa', surname: 'bello' })[0]?.reason, 'exact-name');
    assert.equal(findGuestMatches(guests, { firstname: 'Zara', surname: 'Ali' }).length, 0);
  });

  it('groups duplicate profiles by name or phone', () => {
    const groups = findDuplicateGuestGroups(guests);
    assert.ok(groups.some(g => g.map(x => x.id).includes(1) && g.map(x => x.id).includes(2)));
    assert.ok(groups.some(g => g.map(x => x.id).includes(1) && g.map(x => x.id).includes(3)));
  });

  it('merges duplicates while filling blank fields and remapping folios', () => {
    const result = planGuestMerge(guests, 1, [2]);
    assert.equal(result.guests.length, 3);
    assert.equal(result.remap[2], 1);
    assert.equal(result.guests.find(g => g.id === 1)?.phone, '08012345678');
    assert.equal(result.guests.some(g => g.id === 2), false);
  });
});

describe('receipt numbers, void and refund', () => {
  it('issues sequential daily numbers per prefix', () => {
    const a = nextReceiptNumber(undefined, '2026-12-28', 'RCPT');
    assert.equal(a.number, 'RCPT-20261228-0001');
    const b = nextReceiptNumber(a.counters, '2026-12-28', 'RCPT');
    assert.equal(b.number, 'RCPT-20261228-0002');
    const c = nextReceiptNumber(b.counters, '2026-12-28', 'CORP');
    assert.equal(c.number, 'CORP-20261228-0001');
  });

  it('voids a payment without deleting its history and rebills correctly', () => {
    const folio = { id: 10, balance: 0 } as any;
    const charges = [{ id: 1, folio_id: 10, amount: 5000, posted_at: '2026-12-28' }] as any;
    const payments = [payment(1, 2000)];
    assert.equal(rebillFolio(folio, charges, payments, '2026-12-28').balance, 3000);

    const voided = voidPayment(payments, 1, 'Duplicate entry', 'admin');
    assert.ok(voided);
    assert.equal(voided.affectedFolioId, 10);
    assert.equal(voided.payments.length, 1);
    assert.equal(isVoidedPayment(voided.payments[0]), true);
    assert.equal(voided.payments[0].voided_by, 'admin');
    assert.equal(isActivePayment(voided.payments[0]), false);
    assert.equal(rebillFolio(folio, charges, voided.payments, '2026-12-28').balance, 5000);
    assert.equal(voidPayment(voided.payments, 1, 'again', 'admin'), null);
  });

  it('builds a negative counter-entry refund that reduces rebilled balance', () => {
    const original = payment(1, 2000);
    const refund = buildRefundPayment({ id: 2, original, amount: 500, receiptNo: 'RFND-1', reason: 'Overcharge', actor: 'admin' });
    assert.equal(refund.amount, -500);
    assert.equal(refund.payment_type, 'REFUND');
    const folio = { id: 10, balance: 0 } as any;
    const charges = [{ id: 1, folio_id: 10, amount: 5000, posted_at: '2026-12-28' }] as any;
    const rebill = rebillFolio(folio, charges, [original, refund], '2026-12-28');
    assert.equal(rebill.balance, 3500);
  });
});

describe('shift collections and reconciliation', () => {
  const payments = [
    payment(1, 1000, { payment_method: 'Cash' }),
    payment(2, 2000, { payment_method: 'POS' }),
    payment(3, 500, { payment_method: 'Cash', payment_type: 'WRITE_OFF' }),
    payment(4, 300, { payment_method: 'Cash', payment_type: 'REFUND', amount: -300 }),
    payment(5, 700, { payment_method: 'Cash', payment_type: 'VOID' })
  ];

  it('sums only real collections and filters by method', () => {
    const all = summarizeCollections(payments);
    assert.equal(all.total, 3000);
    assert.equal(all.count, 2);
    assert.equal(all.byMethod.Cash, 1000);
    assert.equal(summarizeCollections(payments, { method: 'POS' }).total, 2000);
  });

  it('creates a shift closing with cash variance and scopes the next open shift', () => {
    const closing = createShiftClosing({
      id: 1, payments, closings: [], closedBy: 'admin', countedCash: 950, notes: 'Short by 50'
    });
    assert.equal(closing.byMethod.Cash, 1000);
    assert.equal(closing.total, 3000);
    assert.equal(closing.variance, -50);
    assert.equal(closing.closedBy, 'admin');

    const nextOpen = summarizeOpenShift(payments, [closing]);
    assert.equal(nextOpen.total, 3000); // same-day closing; next shift starts same date
  });
});

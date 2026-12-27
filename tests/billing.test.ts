import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  calcNightsBetween,
  rebillFolio,
  calcFolioBalance,
  formatCurrency
} from '../src/lib/billing.ts';
import type { Folio, FolioCharge, Payment } from '../src/types.ts';

function makeFolio(overrides: Partial<Folio> = {}): Folio {
  return {
    id: 1,
    folio_number: 'F-001',
    guest_id: 1,
    room_id: 1,
    arrival_date: '2026-01-01',
    departure_date: '2026-01-03',
    nights: 2,
    rate_per_night: 30000,
    balance: 0,
    status: 'ACTIVE',
    ...overrides
  };
}

const charges: FolioCharge[] = [
  { id: 1, folio_id: 1, description: 'Room', amount: 9999, charge_type: 'ROOM' },
  { id: 2, folio_id: 1, description: 'Dinner', amount: 5000, charge_type: 'FOOD' },
  { id: 3, folio_id: 2, description: 'Other folio', amount: 7000, charge_type: 'FOOD' }
];

const payments: Payment[] = [
  { id: 1, folio_id: 1, amount: 25000, payment_method: 'Cash', payment_type: 'ADD PAYMENT', doc_date: '2026-01-02' },
  { id: 2, folio_id: 2, amount: 9000, payment_method: 'POS', payment_type: 'ADD PAYMENT', doc_date: '2026-01-02' }
];

test('calcNightsBetween counts nights and rejects invalid ranges', () => {
  assert.equal(calcNightsBetween('2026-01-01', '2026-01-04'), 3);
  assert.equal(calcNightsBetween('2026-01-01', '2026-01-01'), 0);
  assert.equal(calcNightsBetween('2026-01-04', '2026-01-01'), 0);
  assert.equal(calcNightsBetween('', ''), 0);
});

test('rebillFolio bills the booked departure even when asked earlier', () => {
  const result = rebillFolio(
    makeFolio({ discount_pct: 10 }),
    charges,
    payments,
    '2026-01-02'
  );

  assert.deepEqual(result, {
    nights: 2,
    roomCharge: 60000,
    discountAmount: 6000,
    extraCharges: 5000,
    totalCharges: 59000,
    totalPaid: 25000,
    balance: 34000
  });
});

test('rebillFolio bills extra stayed nights and ignores ROOM charges', () => {
  const result = rebillFolio(
    makeFolio({ discount_pct: 10 }),
    charges,
    payments,
    '2026-01-05'
  );

  assert.equal(result.nights, 4);
  assert.equal(result.roomCharge, 120000);
  assert.equal(result.discountAmount, 12000);
  assert.equal(result.extraCharges, 5000);
  assert.equal(result.balance, 88000);
});

test('rebillFolio falls back to a fixed discount amount', () => {
  const result = rebillFolio(
    makeFolio({ discount_amount: 2000 }),
    charges,
    payments,
    '2026-01-03'
  );

  assert.equal(result.discountAmount, 2000);
  assert.equal(result.totalCharges, 63000);
  assert.equal(result.balance, 38000);
});

test('rebillFolio tolerates a missing folio', () => {
  const result = rebillFolio(null as unknown as Folio, charges, payments, '2026-01-03');
  assert.equal(result.balance, 0);
  assert.equal(result.nights, 0);
});

test('rebillFolio caps closed folios at departure instead of accruing extra nights', () => {
  const closed = makeFolio({ status: 'CHECKED_OUT', balance: 0 });
  const result = rebillFolio(closed, charges, payments, '2026-12-25');
  assert.equal(result.nights, 2);
  assert.equal(result.roomCharge, 60000);
  assert.equal(result.totalCharges, 65000);
  assert.equal(result.balance, 40000);
});

test('calcFolioBalance matches the rebill balance', () => {
  const folio = makeFolio({ discount_pct: 10 });
  assert.equal(
    calcFolioBalance(folio, charges, payments, '2026-01-04'),
    rebillFolio(folio, charges, payments, '2026-01-04').balance
  );
});

test('formatCurrency formats naira and handles invalid input', () => {
  assert.equal(formatCurrency(1234.5), '₦1,234.50');
  assert.equal(formatCurrency(0), '₦0.00');
  assert.equal(formatCurrency(NaN), '₦0.00');
});

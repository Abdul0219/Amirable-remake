import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  calcNightsBetween,
  rebillFolio,
  calcFolioBalance,
  buildCheckInDiscount,
  discountLabel,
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

test('rebillFolio uses the exact fixed amount when both fields are stored', () => {
  // Legacy check-in rows wrote a rounded percent alongside the typed amount.
  // The percent must win, but as a percentage — and a clean one.
  const legacy = makeFolio({ discount_pct: 33, discount_amount: 50000 });
  const result = rebillFolio(legacy, [], [], '2026-01-03');
  assert.equal(result.nights, 2);
  assert.equal(result.roomCharge, 60000);
  assert.equal(result.discountAmount, 19800);
  assert.equal(result.balance, 40200);
});

test('rebillFolio caps a discount at the accommodation charge', () => {
  const overDiscounted = makeFolio({ discount_amount: 999999 });
  const result = rebillFolio(overDiscounted, [], [], '2026-01-03');
  assert.equal(result.roomCharge, 60000);
  assert.equal(result.discountAmount, 60000);
  assert.equal(result.totalCharges, 0);
  assert.equal(result.balance, 0);
});

test('a fixed per-night discount is never rounded into a percentage and repeats every night', () => {
  const stored = buildCheckInDiscount(20000, 100000, 'per_night', false, 3);
  assert.deepEqual(stored, { discount_pct: 0, discount_per_night: 20000, discount_amount: 60000 });

  const folio = makeFolio({ rate_per_night: 100000, nights: 3, ...stored });
  const booked = rebillFolio(folio, [], [], '2026-01-04');
  assert.equal(booked.nights, 3);
  assert.equal(booked.roomCharge, 300000);
  assert.equal(booked.discountAmount, 60000);
  assert.equal(booked.balance, 240000);

  // Extended nights receive the same per-night concession.
  const extended = rebillFolio(folio, [], [], '2026-01-06');
  assert.equal(extended.nights, 5);
  assert.equal(extended.roomCharge, 500000);
  assert.equal(extended.discountAmount, 100000);
  assert.equal(extended.balance, 400000);
});

test('buildCheckInDiscount keeps a clean percentage exact across extensions', () => {
  const stored = buildCheckInDiscount(10, 50000, 'percent', false, 3);
  assert.deepEqual(stored, { discount_pct: 10, discount_per_night: 5000, discount_amount: 15000 });

  const folio = makeFolio({ rate_per_night: 50000, nights: 3, ...stored });
  assert.equal(rebillFolio(folio, [], [], '2026-01-04').discountAmount, 15000);
  const extended = rebillFolio(folio, [], [], '2026-01-06');
  assert.equal(extended.discountAmount, 25000);
  assert.equal(extended.balance, 225000);
});

test('buildCheckInDiscount treats a complimentary stay as 100% for every night', () => {
  const stored = buildCheckInDiscount(0, 50000, 'per_night', true, 3);
  assert.deepEqual(stored, { discount_pct: 100, discount_per_night: 50000, discount_amount: 150000 });

  const folio = makeFolio({ rate_per_night: 50000, nights: 3, ...stored });
  assert.equal(rebillFolio(folio, [], [], '2026-01-06').balance, 0);
});

test('buildCheckInDiscount clamps the per-night amount to the room rate', () => {
  assert.deepEqual(buildCheckInDiscount(200000, 50000, 'per_night', false, 3), {
    discount_pct: 0,
    discount_per_night: 50000,
    discount_amount: 150000
  });
});

test('discountLabel describes percent, per-night and legacy fixed discounts honestly', () => {
  assert.equal(discountLabel(makeFolio({ discount_pct: 10 })), '10%');
  assert.equal(discountLabel(makeFolio({ discount_pct: 100 })), '100%');
  assert.equal(discountLabel(makeFolio({ discount_pct: 12.5 })), '12.5%');
  assert.equal(discountLabel(makeFolio({ discount_per_night: 20000 })), '₦20,000.00 / night');
  assert.equal(discountLabel(makeFolio({ discount_pct: 0, discount_amount: 25000 })), '₦25,000.00');
  assert.equal(discountLabel(makeFolio({ discount_pct: 0, discount_amount: 0 })), '');
});

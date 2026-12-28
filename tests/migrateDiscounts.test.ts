import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  isLegacyRoundedDiscount,
  migrateLegacyDiscounts,
  isPercentageDiscount
} from '../src/lib/migrateDiscounts.ts';
import { rebillFolio } from '../src/lib/billing.ts';
import type { Folio } from '../src/types.ts';

function makeFolio(overrides: Partial<Folio> = {}): Folio {
  return {
    id: 1,
    folio_number: 'F-001',
    guest_id: 1,
    room_id: 1,
    arrival_date: '2026-01-01',
    departure_date: '2026-01-04',
    nights: 3,
    rate_per_night: 50000,
    balance: 0,
    status: 'ACTIVE',
    ...overrides
  };
}

test('detects the old rounded-percentage fingerprint', () => {
  // ₦50,000 typed on ₦150,000 was stored as 33% + 50000.
  const legacy = makeFolio({ discount_pct: 33, discount_amount: 50000 });
  assert.equal(isLegacyRoundedDiscount(legacy), true);

  // ₦25,000 typed on ₦150,000 -> 17% (17% of 150,000 = 25,500).
  const legacy2 = makeFolio({ discount_pct: 17, discount_amount: 25000 });
  assert.equal(isLegacyRoundedDiscount(legacy2), true);
});

test('leaves exact percentage discounts alone', () => {
  // 10% of 150,000 is exactly 15,000.
  const exact = makeFolio({ discount_pct: 10, discount_amount: 15000 });
  assert.equal(isLegacyRoundedDiscount(exact), false);
});

test('leaves pure percentage folios (no stored amount) alone', () => {
  const pctOnly = makeFolio({ discount_pct: 10 });
  assert.equal(isLegacyRoundedDiscount(pctOnly), false);
});

test('leaves fixed-amount folios (zero pct) alone', () => {
  const fixed = makeFolio({ discount_pct: 0, discount_amount: 50000 });
  assert.equal(isLegacyRoundedDiscount(fixed), false);
});

test('leaves complimentary stays (100%) alone', () => {
  const comp = makeFolio({ discount_pct: 100, discount_amount: 150000 });
  assert.equal(isLegacyRoundedDiscount(comp), false);
});

test('leaves no-discount folios alone', () => {
  assert.equal(isLegacyRoundedDiscount(makeFolio()), false);
  assert.equal(isLegacyRoundedDiscount(makeFolio({ discount_pct: 0, discount_amount: 0 })), false);
});

test('migration rewrites only mismatched rows and preserves their amount', () => {
  const legacy = makeFolio({ id: 1, discount_pct: 33, discount_amount: 50000 });
  const exact = makeFolio({ id: 2, discount_pct: 10, discount_amount: 15000 });
  const fixed = makeFolio({ id: 3, discount_pct: 0, discount_amount: 20000 });

  const result = migrateLegacyDiscounts([legacy, exact, fixed]);

  assert.equal(result.changed, 1);
  assert.deepEqual(result.changedIds, [1]);
  assert.deepEqual(result.folios[0], { ...legacy, discount_pct: 0, discount_amount: 50000 });
  assert.equal(result.folios[1], exact);
  assert.equal(result.folios[2], fixed);
});

test('migrated legacy folio now rebills at the exact typed amount', () => {
  const legacy = makeFolio({ discount_pct: 33, discount_amount: 50000 });
  // Before the repair, 33% of 150,000 was billed: 150,000 - 49,500 = 100,500.
  const before = rebillFolio(legacy, [], [], '2026-01-04');
  assert.equal(before.discountAmount, 49500);
  assert.equal(before.balance, 100500);

  const repaired = migrateLegacyDiscounts([legacy]).folios[0];
  const after = rebillFolio(repaired, [], [], '2026-01-04');
  assert.equal(after.discountAmount, 50000);
  assert.equal(after.balance, 100000);
});

test('migration is idempotent', () => {
  const folios = [
    makeFolio({ id: 1, discount_pct: 33, discount_amount: 50000 }),
    makeFolio({ id: 2, discount_pct: 17, discount_amount: 25000 })
  ];
  const first = migrateLegacyDiscounts(folios);
  assert.equal(first.changed, 2);

  const second = migrateLegacyDiscounts(first.folios);
  assert.equal(second.changed, 0);
  assert.deepEqual(second.folios, first.folios);
});

test('migration tolerates empty and malformed input', () => {
  assert.equal(migrateLegacyDiscounts([]).changed, 0);
  assert.equal(migrateLegacyDiscounts(null as unknown as Folio[]).changed, 0);
});

test('isPercentageDiscount identifies deliberate percentage folios', () => {
  assert.equal(isPercentageDiscount(makeFolio({ discount_pct: 10 })), true);
  assert.equal(isPercentageDiscount(makeFolio({ discount_pct: 10, discount_amount: 15000 })), false);
  assert.equal(isPercentageDiscount(makeFolio({ discount_pct: 0 })), false);
});

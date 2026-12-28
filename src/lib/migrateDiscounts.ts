/**
 * One-time, idempotent repair for folios created by the old check-in form.
 *
 * That form converted the typed naira discount into a rounded whole
 * percentage (`Math.round(amount / base * 100)`) and stored BOTH fields.
 * `rebillFolio()` prefers `discount_pct` whenever it is non-zero, so a legacy
 * folio re-bills at the rounded percentage instead of the amount the front
 * desk actually quoted (e.g. ₦50,000 on ₦150,000 became 33% = ₦49,500).
 *
 * `migrateLegacyDiscounts()` rewrites only the rows that are demonstrably
 * rounded approximations: the stored amount differs from what the stored
 * percentage yields. Exact percentages (10% -> ₦15,000), clean-to-the-naira
 * amounts, and 100% comps are left untouched.
 */
import type { Folio } from '../types.ts';

/** Currency tolerance: anything below this is rounding noise, not a mismatch. */
const EPSILON = 0.5;

export interface LegacyDiscountMigrationResult {
  /** Folios whose discount was repaired. */
  folios: Folio[];
  /** Number of folios rewritten. */
  changed: number;
  /** The new values keyed by folio id, for auditing. */
  changedIds: number[];
}

/**
 * True when a folio carries the legacy rounded-percentage fingerprint: a
 * non-zero percentage AND a stored amount that disagrees with it. Percentages
 * without an amount are a deliberate percentage discount and are never
 * converted.
 */
export function isLegacyRoundedDiscount(folio: Folio): boolean {
  const pct = folio.discount_pct ?? 0;
  const amount = folio.discount_amount ?? 0;
  if (!Number.isFinite(pct) || !Number.isFinite(amount)) return false;
  if (pct <= 0 || pct >= 100) return false;
  if (amount <= 0) return false;

  const base = (folio.rate_per_night || 0) * (folio.nights || 1);
  if (!Number.isFinite(base) || base <= 0) return false;

  // How much the stored percentage would actually bill.
  const pctImplied = base * (pct / 100);
  // Only a genuine currency disagreement is a mismatch; sub-naira noise is not.
  if (Math.abs(pctImplied - amount) <= EPSILON) return false;

  // The old form rounded the entered amount to the nearest whole percent, so a
  // legacy row sits within half a percentage point of a whole number. Anything
  // else is a deliberately stored fractional percentage and is preserved.
  const implied = (amount / base) * 100;
  if (!Number.isFinite(implied)) return false;
  return Math.abs(implied - Math.round(implied)) <= 0.5;
}

/**
 * Idempotent migration: rewrites legacy rounded-amount folios to store the
 * exact naira amount and zero percentage. Running it twice is a no-op.
 */
export function migrateLegacyDiscounts(folios: Folio[]): LegacyDiscountMigrationResult {
  if (!Array.isArray(folios) || folios.length === 0) {
    return { folios: folios ?? [], changed: 0, changedIds: [] };
  }
  const changedIds: number[] = [];
  const out = folios.map(f => {
    if (!f || !isLegacyRoundedDiscount(f)) return f;
    changedIds.push(f.id);
    return { ...f, discount_pct: 0, discount_amount: f.discount_amount };
  });
  return { folios: out, changed: changedIds.length, changedIds };
}

/**
 * True when a folio looks like a deliberately stored percentage:
 * a non-zero percentage with no stored naira amount. Used to decide whether a
 * clean percentage row (10% -> ₦15,000) is allowed to keep scaling with stay.
 */
export function isPercentageDiscount(folio: Folio): boolean {
  const pct = folio?.discount_pct ?? 0;
  return pct > 0 && pct <= 100 && !(folio?.discount_amount);
}

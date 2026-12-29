import type { Folio, FolioCharge, Payment } from '../types.ts';

/**
 * Number of nights between an arrival date and an "as of" date.
 * Invalid or reversed ranges return zero.
 */
export function calcNightsBetween(arrival: string, asOf: string): number {
  const a = new Date((arrival || asOf) + 'T00:00:00').getTime();
  const e = new Date((asOf || arrival) + 'T00:00:00').getTime();
  if (isNaN(a) || isNaN(e) || e < a) return 0;
  return Math.round((e - a) / 86400000);
}

export interface FolioRebill {
  nights: number;
  roomCharge: number;
  discountAmount: number;
  extraCharges: number;
  totalCharges: number;
  totalPaid: number;
  balance: number;
}

/**
 * Single source of truth for folio balances.
 *
 * Rebills the folio dynamically to the length of stay: the guest is billed for
 * the nights up to the later of the booked departure date and the as-of date,
 * so booked nights are honoured and additional stayed nights are billed.
 * ROOM-type charges posted by the night audit are excluded because room
 * accommodation is represented by rate_per_night * billedNights.
 */
/** Optional pre-indexed folio lookups to avoid O(all charges + all payments) per folio. */
export interface FolioRebillIndexes {
  chargesByFolio?: Map<number, FolioCharge[]>;
  paymentsByFolio?: Map<number, Payment[]>;
}

export function rebillFolio(
  folio: Folio,
  charges: FolioCharge[],
  payments: Payment[],
  throughDate?: string,
  indexes?: FolioRebillIndexes
): FolioRebill {
  if (!folio) {
    return { nights: 0, roomCharge: 0, discountAmount: 0, extraCharges: 0, totalCharges: 0, totalPaid: 0, balance: 0 };
  }

  const asOf = throughDate || todayStr();
  // Closed/check-out folios must never accrue extra nights after departure;
  // active folios honour booked nights and bill additional stayed nights.
  const endDate =
    folio.status !== 'ACTIVE' && folio.departure_date
      ? folio.departure_date
      : (folio.departure_date && folio.departure_date > asOf ? folio.departure_date : asOf);
  const billedNights = calcNightsBetween(folio.arrival_date, endDate) || folio.nights || 1;
  const roomCharge = (folio.rate_per_night || 0) * billedNights;

  // Discounts apply to every billed night, including nights added by an
  // extension. A percentage discount scales with the whole accommodation
  // charge; a per-night naira discount is multiplied by billedNights. Legacy
  // folios that only have a whole-stay discount_amount keep that lump sum.
  // The applied discount can never exceed the accommodation charge, so a
  // gratuity cannot turn into a negative balance on its own.
  const discountPct = folio.discount_pct || 0;
  const perNight = folio.discount_per_night || 0;
  const rawDiscount = discountPct > 0
    ? Math.round(roomCharge * (discountPct / 100))
    : perNight > 0
      ? perNight * billedNights
      : (folio.discount_amount || 0);
  const discountAmount = Math.max(0, Math.min(roomCharge, rawDiscount));

  const folioCharges = indexes?.chargesByFolio?.get(folio.id) ?? charges.filter(c => c.folio_id === folio.id);
  const folioPayments = indexes?.paymentsByFolio?.get(folio.id) ?? payments.filter(p => p.folio_id === folio.id);

  const extraCharges = folioCharges
    .filter(c => c.charge_type !== 'ROOM')
    .reduce((acc, c) => acc + (c.amount || 0), 0);

  const totalCharges = roomCharge - discountAmount + extraCharges;

  // Voided receipts stay in history but never affect a balance; refunds are
  // recorded as negative counter-entries.
  const totalPaid = folioPayments
    .filter(p => p.payment_type !== 'VOID' && !p.voided_at)
    .reduce((acc, p) => acc + (p.payment_type === 'REFUND' ? -Math.abs(p.amount || 0) : (p.amount || 0)), 0);

  return { nights: billedNights, roomCharge, discountAmount, extraCharges, totalCharges, totalPaid, balance: totalCharges - totalPaid };
}

export function calcFolioBalance(folio: Folio, charges: FolioCharge[], payments: Payment[], throughDate?: string): number {
  return rebillFolio(folio, charges, payments, throughDate).balance;
}

/**
 * Human-readable description of how a folio's discount was agreed.
 *
 * A percentage discount is shown as a percentage; a per-night naira discount
 * is shown per night; a legacy whole-stay fixed discount is shown as an amount.
 * For legacy folios that carry both a percentage and an amount (the old
 * check-in form wrote a rounded percentage alongside the typed amount) the
 * description names the percentage that is actually being applied, so the
 * invoice never claims a figure that differs from the arithmetic.
 */
export function discountLabel(folio: Folio): string {
  const pct = folio?.discount_pct || 0;
  if (pct > 0) {
    return Number.isInteger(pct) ? `${pct}%` : `${pct.toFixed(1)}%`;
  }
  if (folio?.discount_per_night) {
    return `${formatCurrency(folio.discount_per_night)} / night`;
  }
  return folio?.discount_amount ? formatCurrency(folio.discount_amount) : '';
}

export interface CheckInDiscount {
  discount_pct: number;
  discount_per_night: number;
  /** Initial total for the booked stay; rebillFolio prefers the fields above. */
  discount_amount: number;
}

/**
 * Produces the discount fields written at check-in.
 *
 * `mode === 'per_night'` (the normal case) stores the exact naira concession
 * per night so it repeats on every booked and extended night, and writes NO
 * percentage so a rounded percent can never replace what the front desk typed.
 * `mode === 'percent'` stores the exact percentage, which also scales with
 * nights. Complimentary stays are always 100%.
 */
export function buildCheckInDiscount(
  amount: number,
  ratePerNight: number,
  mode: 'per_night' | 'percent' = 'per_night',
  isComp = false,
  nights = 1
): CheckInDiscount {
  const rate = Math.max(0, ratePerNight || 0);
  const stayNights = Math.max(1, Number(nights) || 1);
  if (isComp) {
    return { discount_pct: 100, discount_per_night: rate, discount_amount: Math.round(rate * stayNights) };
  }

  if (mode === 'percent') {
    const pct = Math.max(0, Math.min(100, Number(amount) || 0));
    const perNight = Math.round(rate * (pct / 100));
    return { discount_pct: pct, discount_per_night: perNight, discount_amount: perNight * stayNights };
  }

  const perNight = Math.min(rate, Math.max(0, Number(amount) || 0));
  return { discount_pct: 0, discount_per_night: perNight, discount_amount: perNight * stayNights };
}

export function todayStr(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = ('0' + (d.getMonth() + 1)).slice(-2);
  const dd = ('0' + d.getDate()).slice(-2);
  return `${y}-${m}-${dd}`;
}

export function formatCurrency(amount: number): string {
  if (amount === undefined || amount === null || isNaN(amount)) return '₦0.00';
  return '₦' + amount.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

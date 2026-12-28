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

  const discountPct = folio.discount_pct || 0;
  const discountAmount = discountPct > 0
    ? Math.round(roomCharge * (discountPct / 100))
    : (folio.discount_amount || 0);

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

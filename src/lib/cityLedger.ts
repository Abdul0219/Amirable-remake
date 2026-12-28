/**
 * Pure City Ledger / corporate account calculations.
 *
 * All balances are derived from folios, charges and payments through
 * rebillFolio() — there is no mutable company balance that can drift from
 * the underlying folios. Receipts with company_id and folio_id === null are
 * unallocated credits held on account for that company.
 */
import type { Company, Folio, FolioCharge, Guest, Payment, Room } from '../types.ts';
import { rebillFolio, todayStr, type FolioRebillIndexes } from './billing.ts';
import { isActivePayment } from './receipts.ts';

export interface LedgerInput {
  folios: Folio[];
  charges: FolioCharge[];
  payments: Payment[];
  throughDate?: string;
  guests?: Guest[];
}

export interface OutstandingFolio {
  folio: Folio;
  outstanding: number;
}

export interface CompanyAccountSummary {
  company: Company;
  folios: OutstandingFolio[];
  outstanding: number;
  credit: number;
  netBalance: number;
}

export interface GuestAccountSummary {
  /** Case-insensitive normalized full name, grouping duplicate guest records. */
  guestKey: string;
  name: string;
  guestIds: number[];
  rooms: string[];
  folios: OutstandingFolio[];
  outstanding: number;
  credit: number;
  netBalance: number;
}

export interface ReceiptAllocation {
  folioId: number;
  folioNumber: string;
  amount: number;
}

export interface ReceiptAllocationPlan {
  allocations: ReceiptAllocation[];
  applied: number;
  unallocated: number;
}

export interface BulkClearItem {
  folioId: number;
  folioNumber: string;
  companyId: number | null;
  amount: number;
}

function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

/** Oldest folio first (FIFO): arrival date, then folio number, then id. */
function compareFolioAge(a: Folio, b: Folio): number {
  const byDate = (a.arrival_date || '').localeCompare(b.arrival_date || '');
  if (byDate !== 0) return byDate;
  const byNum = (Number(a.folio_number) || 0) - (Number(b.folio_number) || 0);
  if (byNum !== 0) return byNum;
  return a.id - b.id;
}

/** Build O(C + P) folio lookup indexes once per render/calculation pass. */
export function buildLedgerIndexes(charges: FolioCharge[], payments: Payment[]): {
  chargesByFolio: Map<number, FolioCharge[]>;
  paymentsByFolio: Map<number, Payment[]>;
} {
  const chargesByFolio = new Map<number, FolioCharge[]>();
  const paymentsByFolio = new Map<number, Payment[]>();
  for (const c of charges) {
    if (c.folio_id == null) continue;
    const list = chargesByFolio.get(c.folio_id);
    if (list) list.push(c);
    else chargesByFolio.set(c.folio_id, [c]);
  }
  for (const p of payments) {
    if (p.folio_id == null || !isActivePayment(p)) continue;
    const list = paymentsByFolio.get(p.folio_id);
    if (list) list.push(p);
    else paymentsByFolio.set(p.folio_id, [p]);
  }
  return { chargesByFolio, paymentsByFolio };
}

/**
 * Case-insensitive normalized guest full name. Guests who check in repeatedly
 * (or were entered with slightly different casing/spacing) share one account.
 */
export function normalizeGuestKey(firstname?: string, surname?: string): string {
  return `${firstname || ''} ${surname || ''}`.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function guestDisplayName(guest?: Guest | null): string {
  if (!guest) return 'Unknown Guest';
  const name = `${guest.firstname || ''} ${guest.surname || ''}`.trim();
  return name || 'Unknown Guest';
}

export function guestKeyForFolio(folio: Folio, guestById: Map<number, Guest>): string {
  const guest = guestById.get(folio.guest_id);
  return normalizeGuestKey(guest?.firstname, guest?.surname) || `guest-id:${folio.guest_id}`;
}

/** Rebill-consistent outstanding amount for one folio (never negative). */
export function folioOutstanding(
  folio: Folio,
  charges: FolioCharge[],
  payments: Payment[],
  throughDate?: string,
  indexes?: FolioRebillIndexes
): number {
  const rebill = rebillFolio(folio, charges, payments, throughDate, indexes);
  return Math.max(0, round2(rebill.balance));
}

/**
 * Unpaid checked-out folios, oldest first.
 * companyId === undefined → all folios;
 * companyId === null → only unassigned folios;
 * companyId === number → only folios linked to that company.
 */
export function getCityLedgerFolios(
  input: LedgerInput & { companyId?: number | null; guestKey?: string; indexes?: FolioRebillIndexes }
): OutstandingFolio[] {
  const asOf = input.throughDate || todayStr();
  const indexes = input.indexes ?? buildLedgerIndexes(input.charges, input.payments);
  const guestById = input.guestKey === undefined
    ? null
    : new Map((input.guests || []).map(g => [g.id, g]));
  return input.folios
    .filter(f => f.status === 'CHECKED_OUT')
    .filter(f => input.companyId === undefined
      ? true
      : input.companyId === null
        ? !f.company_id
        : f.company_id === input.companyId)
    .filter(f => input.guestKey === undefined
      ? true
      : guestKeyForFolio(f, guestById!) === input.guestKey)
    .map(folio => ({
      folio,
      outstanding: folioOutstanding(folio, input.charges, input.payments, asOf, indexes),
    }))
    .filter(entry => entry.outstanding > 0)
    .sort((a, b) => compareFolioAge(a.folio, b.folio));
}

/** Unallocated company receipts held as credit on account. */
export function getCompanyCredit(companyId: number | null | undefined, payments: Payment[]): number {
  if (!companyId) return 0;
  return round2(payments
    .filter(p => p.company_id === companyId && p.folio_id == null && isActivePayment(p))
    .reduce((sum, p) => sum + (p.payment_type === 'REFUND' ? -Math.abs(p.amount || 0) : (p.amount || 0)), 0));
}

/** Per-company City Ledger account summary. */
export function getCompanySummaries(
  input: LedgerInput & { companies: Company[]; indexes?: FolioRebillIndexes }
): CompanyAccountSummary[] {
  const asOf = input.throughDate || todayStr();
  const entries = getCityLedgerFolios({ ...input, throughDate: asOf });
  const byCompany = new Map<number, OutstandingFolio[]>();
  for (const entry of entries) {
    const cid = entry.folio.company_id;
    if (!cid) continue;
    const list = byCompany.get(cid);
    if (list) list.push(entry);
    else byCompany.set(cid, [entry]);
  }
  return input.companies
    .map(company => {
      const folios = byCompany.get(company.id) ?? [];
      const outstanding = round2(folios.reduce((sum, e) => sum + e.outstanding, 0));
      const credit = getCompanyCredit(company.id, input.payments);
      return {
        company,
        folios,
        outstanding,
        credit,
        netBalance: round2(outstanding - credit),
      };
    })
    .sort((a, b) => a.company.name.localeCompare(b.company.name));
}

/** Unallocated guest receipts held as credit on the guest's account. */
export function getGuestCredit(guestKey: string | null | undefined, payments: Payment[]): number {
  if (!guestKey) return 0;
  return round2(payments
    .filter(p => p.guest_key === guestKey && p.folio_id == null && p.payment_type !== 'WRITE_OFF' && isActivePayment(p))
    .reduce((sum, p) => sum + (p.payment_type === 'REFUND' ? -Math.abs(p.amount || 0) : (p.amount || 0)), 0));
}

/** Per-guest City Ledger account summary, grouping all rooms for the same person. */
export function getGuestSummaries(
  input: LedgerInput & { guests: Guest[]; rooms?: Room[]; indexes?: FolioRebillIndexes }
): GuestAccountSummary[] {
  const asOf = input.throughDate || todayStr();
  const guestById = new Map(input.guests.map(g => [g.id, g]));
  const roomById = new Map((input.rooms || []).map(r => [r.id, r]));
  const entries = getCityLedgerFolios({ ...input, throughDate: asOf, indexes: input.indexes });
  const byKey = new Map<string, OutstandingFolio[]>();
  for (const entry of entries) {
    const key = guestKeyForFolio(entry.folio, guestById);
    const list = byKey.get(key);
    if (list) list.push(entry);
    else byKey.set(key, [entry]);
  }
  // Guests with on-account credit but no outstanding folios still get an account
  // row (mirroring getCompanySummaries), so credits remain visible and reusable.
  for (const p of input.payments) {
    if (p.guest_key && p.folio_id == null && p.payment_type !== 'WRITE_OFF' && isActivePayment(p) && !byKey.has(p.guest_key)) {
      byKey.set(p.guest_key, []);
    }
  }
  const nameByKey = new Map<string, string>();
  for (const guest of input.guests) {
    const key = normalizeGuestKey(guest.firstname, guest.surname);
    if (key && !nameByKey.has(key)) nameByKey.set(key, guestDisplayName(guest));
  }
  return Array.from(byKey.entries())
    .map(([guestKey, folios]) => {
      const guestIds = Array.from(new Set(folios.map(e => e.folio.guest_id)));
      const firstGuest = guestIds.length ? guestById.get(guestIds[0]) : null;
      const name = firstGuest
        ? guestDisplayName(firstGuest)
        : nameByKey.get(guestKey) || (guestKey.startsWith('guest-id:') ? 'Unknown Guest' : guestKey);
      const rooms = Array.from(new Set(folios
        .map(e => e.folio.room_id != null ? roomById.get(e.folio.room_id)?.room_number : undefined)
        .filter((num): num is string => !!num)));
      const outstanding = round2(folios.reduce((sum, e) => sum + e.outstanding, 0));
      const credit = getGuestCredit(guestKey, input.payments);
      return {
        guestKey,
        name,
        guestIds,
        rooms,
        folios,
        outstanding,
        credit,
        netBalance: round2(outstanding - credit),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** FIFO allocation of a receipt across ordered outstanding folios. */
function allocateFifo(entries: OutstandingFolio[], amount: number): ReceiptAllocationPlan {
  const total = round2(Math.max(0, Number(amount) || 0));
  let remaining = total;
  const allocations: ReceiptAllocation[] = [];
  for (const entry of entries) {
    if (remaining <= 0) break;
    const take = round2(Math.min(remaining, entry.outstanding));
    if (take <= 0) continue;
    allocations.push({
      folioId: entry.folio.id,
      folioNumber: entry.folio.folio_number,
      amount: take,
    });
    remaining = round2(remaining - take);
  }
  return { allocations, applied: round2(total - remaining), unallocated: remaining };
}

/**
 * Plans FIFO allocation of a company receipt across that company's unpaid
 * checked-out folios. Any amount beyond total outstanding is returned as
 * unallocated credit to be held on the company account.
 */
export function planReceiptAllocation(
  input: LedgerInput & { companyId: number; amount: number; indexes?: FolioRebillIndexes }
): ReceiptAllocationPlan {
  const total = round2(Math.max(0, Number(input.amount) || 0));
  if (!input.companyId || total <= 0) {
    return { allocations: [], applied: 0, unallocated: total };
  }
  const entries = getCityLedgerFolios({ ...input, companyId: input.companyId, indexes: input.indexes });
  return allocateFifo(entries, total);
}

/**
 * Plans FIFO allocation of one guest receipt across ALL unpaid checked-out
 * folios for that guest (every room they occupied). Surplus is held as
 * on-account credit for future check-ins.
 */
export function planGuestReceiptAllocation(
  input: LedgerInput & {
    guests: Guest[];
    guestKey: string;
    amount: number;
    priorityFolioId?: number | null;
    indexes?: FolioRebillIndexes;
  }
): ReceiptAllocationPlan {
  const total = round2(Math.max(0, Number(input.amount) || 0));
  if (!input.guestKey || total <= 0) {
    return { allocations: [], applied: 0, unallocated: total };
  }
  const entries = getCityLedgerFolios({ ...input, guestKey: input.guestKey, indexes: input.indexes });
  if (input.priorityFolioId != null) {
    const idx = entries.findIndex(e => e.folio.id === input.priorityFolioId);
    if (idx > 0) entries.unshift(entries.splice(idx, 1)[0]);
  }
  return allocateFifo(entries, total);
}

/**
 * Plans bulk settlement/write-off of selected checked-out folios.
 * Amounts are rebill-consistent and capped at each folio's current outstanding;
 * already-settled or non-checked-out folios are ignored.
 */
export function planBulkClear(
  input: LedgerInput & { folioIds: number[]; indexes?: FolioRebillIndexes }
): BulkClearItem[] {
  const wanted = new Set(input.folioIds.map(Number).filter(n => Number.isFinite(n)));
  const asOf = input.throughDate || todayStr();
  return getCityLedgerFolios({ ...input, throughDate: asOf, indexes: input.indexes })
    .filter(entry => wanted.has(entry.folio.id))
    .map(entry => ({
      folioId: entry.folio.id,
      folioNumber: entry.folio.folio_number,
      companyId: entry.folio.company_id ?? null,
      amount: entry.outstanding,
    }));
}

export type AgingBucket = '0-30' | '31-60' | '61+';

/** Days since the folio's departure (or arrival if still open), never negative. */
export function folioAgeDays(folio: Folio, asOf = todayStr()): number {
  const from = folio.departure_date || folio.arrival_date;
  if (!from) return 0;
  const start = new Date(from + 'T00:00:00').getTime();
  const end = new Date(asOf + 'T00:00:00').getTime();
  if (isNaN(start) || isNaN(end) || end < start) return 0;
  return Math.floor((end - start) / 86400000);
}

export function agingBucket(days: number): AgingBucket {
  if (days <= 30) return '0-30';
  if (days <= 60) return '31-60';
  return '61+';
}

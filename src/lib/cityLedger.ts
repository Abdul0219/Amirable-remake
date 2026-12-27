/**
 * Pure City Ledger / corporate account calculations.
 *
 * All balances are derived from folios, charges and payments through
 * rebillFolio() — there is no mutable company balance that can drift from
 * the underlying folios. Receipts with company_id and folio_id === null are
 * unallocated credits held on account for that company.
 */
import type { Company, Folio, FolioCharge, Payment } from '../types.ts';
import { rebillFolio, todayStr } from './billing.ts';

export interface LedgerInput {
  folios: Folio[];
  charges: FolioCharge[];
  payments: Payment[];
  throughDate?: string;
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

/** Rebill-consistent outstanding amount for one folio (never negative). */
export function folioOutstanding(
  folio: Folio,
  charges: FolioCharge[],
  payments: Payment[],
  throughDate?: string
): number {
  const rebill = rebillFolio(folio, charges, payments, throughDate);
  return Math.max(0, round2(rebill.balance));
}

/**
 * Unpaid checked-out folios, oldest first.
 * companyId === undefined → all folios;
 * companyId === null → only unassigned folios;
 * companyId === number → only folios linked to that company.
 */
export function getCityLedgerFolios(
  input: LedgerInput & { companyId?: number | null }
): OutstandingFolio[] {
  const asOf = input.throughDate || todayStr();
  return input.folios
    .filter(f => f.status === 'CHECKED_OUT')
    .filter(f => input.companyId === undefined
      ? true
      : input.companyId === null
        ? !f.company_id
        : f.company_id === input.companyId)
    .map(folio => ({
      folio,
      outstanding: folioOutstanding(folio, input.charges, input.payments, asOf),
    }))
    .filter(entry => entry.outstanding > 0)
    .sort((a, b) => compareFolioAge(a.folio, b.folio));
}

/** Unallocated company receipts held as credit on account. */
export function getCompanyCredit(companyId: number | null | undefined, payments: Payment[]): number {
  if (!companyId) return 0;
  return round2(payments
    .filter(p => p.company_id === companyId && p.folio_id == null)
    .reduce((sum, p) => sum + (p.amount || 0), 0));
}

/** Per-company City Ledger account summary. */
export function getCompanySummaries(
  input: LedgerInput & { companies: Company[] }
): CompanyAccountSummary[] {
  const asOf = input.throughDate || todayStr();
  return input.companies
    .map(company => {
      const folios = getCityLedgerFolios({ ...input, companyId: company.id, throughDate: asOf });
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

/**
 * Plans FIFO allocation of a company receipt across that company's unpaid
 * checked-out folios. Any amount beyond total outstanding is returned as
 * unallocated credit to be held on the company account.
 */
export function planReceiptAllocation(
  input: LedgerInput & { companyId: number; amount: number }
): ReceiptAllocationPlan {
  const total = round2(Math.max(0, Number(input.amount) || 0));
  if (!input.companyId || total <= 0) {
    return { allocations: [], applied: 0, unallocated: total };
  }
  const entries = getCityLedgerFolios({ ...input, companyId: input.companyId });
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
 * Plans bulk settlement/write-off of selected checked-out folios.
 * Amounts are rebill-consistent and capped at each folio's current outstanding;
 * already-settled or non-checked-out folios are ignored.
 */
export function planBulkClear(
  input: LedgerInput & { folioIds: number[] }
): BulkClearItem[] {
  const wanted = new Set(input.folioIds.map(Number).filter(n => Number.isFinite(n)));
  const asOf = input.throughDate || todayStr();
  return getCityLedgerFolios({ ...input, throughDate: asOf })
    .filter(entry => wanted.has(entry.folio.id))
    .map(entry => ({
      folioId: entry.folio.id,
      folioNumber: entry.folio.folio_number,
      companyId: entry.folio.company_id ?? null,
      amount: entry.outstanding,
    }));
}

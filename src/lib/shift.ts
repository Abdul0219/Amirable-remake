/**
 * Shift collections & cashier reconciliation helpers.
 * Shift closings are stored in settings.shiftClosings so they travel with backups.
 */
import type { Payment, ShiftClosing } from '../types.ts';
import { todayStr } from './billing.ts';
import { isActivePayment } from './receipts.ts';

export const COLLECTION_METHODS = ['Cash', 'POS', 'Transfer', 'Cheque'] as const;

export interface CollectionsSummary {
  byMethod: Record<string, number>;
  total: number;
  count: number;
}

/** Collections by payment method; write-offs, voids and refunds are excluded. */
export function summarizeCollections(
  payments: Payment[],
  options: { from?: string; to?: string; method?: string; actor?: string; cashier?: string } = {}
): CollectionsSummary {
  const byMethod: Record<string, number> = {};
  let total = 0;
  let count = 0;
  for (const p of payments) {
    if (!isActivePayment(p) || p.payment_type === 'WRITE_OFF' || p.payment_type === 'REFUND') continue;
    const date = (p.posted_at || p.doc_date || '').slice(0, 10);
    if (options.from && date && date < options.from) continue;
    if (options.to && date && date > options.to) continue;
    if (options.method && (p.payment_method || '').toLowerCase() !== options.method.toLowerCase()) continue;
    const who = (options.cashier || options.actor || '').toLowerCase();
    if (who && !(p.confirmed_by || p.details || '').toLowerCase().includes(who)
      && !(p.receipt_no || '').toLowerCase().includes(who)) continue;
    const method = p.payment_method || 'Other';
    byMethod[method] = Math.round(((byMethod[method] || 0) + (p.amount || 0)) * 100) / 100;
    total = Math.round((total + (p.amount || 0)) * 100) / 100;
    count++;
  }
  return { byMethod, total, count };
}

/** Collections recorded after the most recent shift closing. */
export function summarizeOpenShift(
  payments: Payment[],
  closings: ShiftClosing[] | undefined,
  asOf = todayStr()
): CollectionsSummary {
  const last = (closings || [])
    .slice()
    .sort((a, b) => b.closedAt.localeCompare(a.closedAt))[0];
  const since = last ? last.closedAt.slice(0, 10) : undefined;
  return summarizeCollections(payments, since ? { from: since } : {});
}

export function createShiftClosing(input: {
  id: number;
  payments: Payment[];
  closings: ShiftClosing[] | undefined;
  closedBy: string;
  countedCash: number;
  notes?: string;
  date?: string;
}): ShiftClosing {
  const date = input.date || todayStr();
  const open = summarizeOpenShift(input.payments, input.closings, date);
  const byMethod: Record<string, number> = {};
  for (const m of COLLECTION_METHODS) byMethod[m] = open.byMethod[m] || 0;
  for (const [m, v] of Object.entries(open.byMethod)) {
    if (!(m in byMethod)) byMethod[m] = v;
  }
  const expectedCash = byMethod.Cash || 0;
  const counted = Number(input.countedCash) || 0;
  return {
    id: input.id,
    closedAt: new Date().toISOString(),
    closedBy: input.closedBy,
    shiftDate: date,
    byMethod,
    total: open.total,
    countedCash: counted,
    variance: Math.round((counted - expectedCash) * 100) / 100,
    notes: input.notes || ''
  };
}

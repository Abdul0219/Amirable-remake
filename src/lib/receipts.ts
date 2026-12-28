/**
 * Sequential receipt numbering and auditable void/refund operations.
 * Counter state lives inside settings so it is covered by versioned backups.
 */
import type { Payment } from '../types.ts';
import { todayStr } from './billing.ts';

export const VOID_PAYMENT_TYPE = 'VOID';
export const REFUND_PAYMENT_TYPE = 'REFUND';

export function isVoidedPayment(p: Payment): boolean {
  return p.payment_type === VOID_PAYMENT_TYPE || !!p.voided_at;
}

export function isActivePayment(p: Payment): boolean {
  return !isVoidedPayment(p);
}

/**
 * Daily sequential receipt number, e.g. RCPT-20261228-0001.
 * Prefixes keep corporate, guest and bulk receipts distinguishable.
 */
export function nextReceiptNumber(
  counters: Record<string, number> | undefined,
  date: string,
  prefix = 'RCPT'
): { number: string; counters: Record<string, number> } {
  const day = (date || todayStr()).replace(/-/g, '');
  const key = `${prefix}-${day}`;
  const next = (Number(counters?.[key]) || 0) + 1;
  return {
    number: `${key}-${String(next).padStart(4, '0')}`,
    counters: { ...(counters || {}), [key]: next }
  };
}

/**
 * Flag a payment as VOID instead of deleting it: the original amount, receipt
 * number and details stay in the immutable payment history. Returns the
 * affected folio id so the caller can rebill its balance.
 */
export function voidPayment(
  payments: Payment[],
  paymentId: number,
  reason: string,
  actor: string,
  voidedAt = todayStr()
): { payments: Payment[]; affectedFolioId: number | null } | null {
  const target = payments.find(p => p.id === paymentId);
  if (!target || isVoidedPayment(target)) return null;
  return {
    payments: payments.map(p => p.id === paymentId
      ? {
          ...p,
          payment_type: VOID_PAYMENT_TYPE,
          voided_at: voidedAt,
          void_reason: reason.trim() || 'Voided by management',
          voided_by: actor
        }
      : p),
    affectedFolioId: target.folio_id
  };
}

/** Build a counter-entry refund payment (negative amount reduces totalPaid). */
export function buildRefundPayment(input: {
  id: number;
  original: Payment;
  amount: number;
  receiptNo: string;
  reason: string;
  actor: string;
  date?: string;
}): Payment {
  const date = input.date || todayStr();
  return {
    id: input.id,
    folio_id: input.original.folio_id,
    company_id: input.original.company_id ?? null,
    guest_key: input.original.guest_key ?? null,
    amount: -Math.abs(Number(input.amount) || 0),
    payment_method: input.original.payment_method,
    payment_type: REFUND_PAYMENT_TYPE,
    receipt_no: input.receiptNo,
    details: `Refund of ${input.original.receipt_no || 'receipt'} — ${input.reason.trim() || 'Guest refund'} (by ${input.actor})`,
    doc_date: date,
    posted_at: date
  };
}

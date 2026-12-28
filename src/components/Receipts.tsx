import React, { useMemo, useState } from 'react';
import { Receipt, Printer, Ban, RotateCcw, Search, AlertCircle } from 'lucide-react';
import type { Payment } from '../types';
import { formatCurrency, rebillFolio, todayStr } from '../lib/storage';
import { buildRefundPayment, isVoidedPayment, nextReceiptNumber, voidPayment } from '../lib/receipts';
import { downloadReceiptSlip } from '../lib/statementPdf';
import { nextId } from '../lib/ids';
import { requestConfirm, requestPrompt } from '../lib/dialogs';
import { useDataStore } from '../store/dataStore';
import { useAuthStore } from '../store/authStore';
import { useUIStore } from '../store/uiStore';
import { Button, Card, Field, StatTile } from './ui';

export const Receipts: React.FC = () => {
  const payments = useDataStore(s => s.payments);
  const folios = useDataStore(s => s.folios);
  const guests = useDataStore(s => s.guests);
  const settings = useDataStore(s => s.settings);
  const currentUser = useAuthStore(s => s.currentUser);
  const showToast = useUIStore(s => s.showToast);
  const canManage = currentUser?.role === 'Admin' || currentUser?.role === 'Manager';

  const [query, setQuery] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [showVoided, setShowVoided] = useState(true);

  const guestById = useMemo(() => new Map(guests.map(g => [g.id, g])), [guests]);
  const folioById = useMemo(() => new Map(folios.map(f => [f.id, f])), [folios]);

  const filtered = useMemo(() => payments
    .filter(p => showVoided || !isVoidedPayment(p))
    .filter(p => !dateFilter || (p.posted_at || p.doc_date || '').slice(0, 10) === dateFilter)
    .filter(p => {
      const q = query.toLowerCase().trim();
      if (!q) return true;
      const folio = p.folio_id != null ? folioById.get(p.folio_id) : null;
      const guest = folio ? guestById.get(folio.guest_id) : null;
      return [p.receipt_no, p.payment_method, p.details, p.confirmed_by, p.voided_by,
        folio?.folio_number, guest ? `${guest.firstname} ${guest.surname}` : '']
        .some(v => (v || '').toLowerCase().includes(q));
    })
    .slice()
    .sort((a, b) => (b.posted_at || b.doc_date || '').localeCompare(a.posted_at || a.doc_date || '') || b.id - a.id),
    [payments, showVoided, dateFilter, query, folioById, guestById]);

  const active = filtered.filter(p => !isVoidedPayment(p) && p.amount > 0 && p.payment_type !== 'WRITE_OFF');
  const totalCollected = active.reduce((s, p) => s + (p.amount || 0), 0);
  const voidedCount = payments.filter(isVoidedPayment).length;

  const refreshFolio = (folioId: number | null) => {
    if (folioId == null) return;
    const d = useDataStore.getState();
    const folio = d.folios.find(f => f.id === folioId);
    if (!folio) return;
    const rebill = rebillFolio(folio, d.charges, d.payments, todayStr());
    d.updateFolio(folioId, { balance: Math.max(0, rebill.balance) });
  };

  const handleReprint = async (p: Payment) => {
    const folio = p.folio_id != null ? folioById.get(p.folio_id) : null;
    const guest = folio ? guestById.get(folio.guest_id) : null;
    const name = guest ? `${guest.firstname} ${guest.surname}`
      : p.company_id ? useDataStore.getState().companies.find(c => c.id === p.company_id)?.name || 'Company'
        : 'Walk-in / City Ledger';
    try {
      await downloadReceiptSlip({
        settings,
        receiptNo: p.receipt_no || `P-${p.id}`,
        amount: Math.abs(p.amount || 0),
        method: p.payment_method,
        date: p.posted_at || p.doc_date,
        details: `${p.details || ''}${isVoidedPayment(p) ? ` [VOIDED: ${p.void_reason || ''}]` : ''}`,
        guestOrCompany: name
      });
      showToast('Receipt PDF downloaded.', 'success');
    } catch {
      showToast('Could not generate receipt PDF.', 'error');
    }
  };

  const handleVoid = async (p: Payment) => {
    if (!canManage) {
      showToast('Only Admins and Managers can void receipts.', 'error');
      return;
    }
    const reason = await requestPrompt('Void this receipt?',
      `Receipt ${p.receipt_no || `#${p.id}`} (${formatCurrency(p.amount)}) will be marked VOID and excluded from balances. The record stays in history.`,
      { label: 'Reason / approval note', confirmLabel: 'Void receipt', tone: 'danger', placeholder: 'e.g. Duplicate entry' });
    if (reason === null) return;
    const result = voidPayment(useDataStore.getState().payments, p.id, reason || 'Voided by management',
      currentUser?.username || 'system');
    if (!result) return;
    useDataStore.getState().setPayments(result.payments);
    refreshFolio(result.affectedFolioId);
    showToast(`Receipt ${p.receipt_no || `#${p.id}`} voided.`, 'success');
  };

  const handleRefund = async (p: Payment) => {
    if (!canManage) {
      showToast('Only Admins and Managers can issue refunds.', 'error');
      return;
    }
    const amountStr = await requestPrompt('Issue refund',
      `Refund against receipt ${p.receipt_no || `#${p.id}`} (${formatCurrency(p.amount)}).`,
      { label: 'Refund amount (₦)', inputType: 'number', defaultValue: String(Math.abs(p.amount || 0)),
        confirmLabel: 'Issue refund', tone: 'danger' });
    if (amountStr === null) return;
    const amount = Number(amountStr);
    if (!(amount > 0)) {
      showToast('Enter a valid refund amount.', 'error');
      return;
    }
    const d = useDataStore.getState();
    const { number, counters } = nextReceiptNumber(d.settings.receiptCounters, todayStr(), 'RFND');
    d.setSettings({ ...d.settings, receiptCounters: counters });
    const refund = buildRefundPayment({
      id: nextId(),
      original: p,
      amount,
      receiptNo: number,
      reason: 'Cashier refund',
      actor: currentUser?.username || 'system'
    });
    d.addPayment(refund);
    refreshFolio(refund.folio_id);
    showToast(`Refund ${formatCurrency(amount)} recorded as ${number}.`, 'success');
  };

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-5">
      <div className="border-b border-[color:var(--border-subtle)] pb-3">
        <h1 className="flex items-center gap-2 text-xl font-bold text-[color:var(--text-primary)]">
          <Receipt className="w-5 h-5 text-[color:var(--accent-soft-fg)]" />
          Receipts &amp; Void / Refund
        </h1>
        <p className="mt-0.5 text-xs text-[color:var(--text-tertiary)]">
          Sequential daily receipts, reprint slips, and auditable voids or refunds — no payment is ever silently deleted
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatTile label="Receipts Shown" value={active.length} icon={<Receipt className="w-4 h-4" />} />
        <StatTile label="Active Collections" value={formatCurrency(totalCollected)} icon={<Printer className="w-4 h-4" />} />
        <StatTile label="Voided Records" value={voidedCount} icon={<Ban className="w-4 h-4" />} />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-[color:var(--text-tertiary)]" aria-hidden="true" />
          <input type="text" aria-label="Search receipts" placeholder="Receipt #, guest, folio, method..."
            className="ui-input !pl-8" value={query} onChange={e => setQuery(e.target.value)} />
        </div>
        <input type="date" aria-label="Filter by date" className="ui-input !w-auto" value={dateFilter}
          onChange={e => setDateFilter(e.target.value)} />
        <label className="flex items-center gap-1.5 text-xs text-[color:var(--text-secondary)]">
          <input type="checkbox" checked={showVoided} onChange={e => setShowVoided(e.target.checked)} />
          Show voided
        </label>
      </div>

      <Card padded={false}>
        <div className="max-h-[60vh] overflow-auto">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 z-10 bg-[color:var(--brand)] text-white">
              <tr>
                <th className="p-3">Receipt #</th>
                <th className="p-3">Date</th>
                <th className="p-3">Guest / Folio</th>
                <th className="p-3">Method</th>
                <th className="p-3">Type</th>
                <th className="p-3 text-right">Amount</th>
                <th className="p-3 text-center">Slip</th>
                <th className="p-3 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[color:var(--border-subtle)]">
              {filtered.length === 0 ? (
                <tr><td colSpan={8} className="p-10 text-center text-[color:var(--text-tertiary)]">No receipts match the filter.</td></tr>
              ) : filtered.map(p => {
                const folio = p.folio_id != null ? folioById.get(p.folio_id) : null;
                const guest = folio ? guestById.get(folio.guest_id) : null;
                const voided = isVoidedPayment(p);
                return (
                  <tr key={p.id} className={voided ? 'opacity-60 line-through' : ''}>
                    <td className="p-3 font-mono font-semibold">{p.receipt_no || `#${p.id}`}</td>
                    <td className="p-3 text-[color:var(--text-tertiary)]">{p.posted_at || p.doc_date}</td>
                    <td className="p-3">
                      <div className="font-semibold text-[color:var(--text-primary)]">
                        {guest ? `${guest.firstname} ${guest.surname}` : p.company_id ? 'Corporate Account' : 'City Ledger'}
                      </div>
                      <div className="text-[10px] text-[color:var(--text-tertiary)]">
                        {folio ? `Folio #${folio.folio_number}` : 'Unallocated credit'}
                        {voided && ` · VOID by ${p.voided_by || 'system'}: ${p.void_reason || ''}`}
                      </div>
                    </td>
                    <td className="p-3">{p.payment_method}</td>
                    <td className="p-3">
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        voided ? 'bg-rose-100 text-rose-800'
                          : p.payment_type === 'WRITE_OFF' ? 'bg-amber-100 text-amber-800'
                            : p.payment_type === 'REFUND' ? 'bg-purple-100 text-purple-800'
                              : 'bg-emerald-100 text-emerald-800'
                      }`}>{voided ? 'VOID' : p.payment_type}</span>
                    </td>
                    <td className={`p-3 text-right font-bold tabular-nums ${p.amount < 0 ? 'text-[color:var(--red)]' : 'text-[color:var(--green)]'}`}>
                      {formatCurrency(p.amount)}
                    </td>
                    <td className="p-3 text-center">
                      <button type="button" aria-label={`Reprint receipt ${p.receipt_no || p.id}`}
                        onClick={() => void handleReprint(p)}
                        className="inline-flex items-center gap-1 text-[color:var(--accent-soft-fg)] hover:underline font-semibold">
                        <Printer className="w-3.5 h-3.5" /> Reprint
                      </button>
                    </td>
                    <td className="p-3">
                      <div className="flex justify-center gap-1.5">
                        <Button size="sm" variant="ghost" disabled={!canManage || voided || p.amount <= 0}
                          onClick={() => void handleVoid(p)} title="Void receipt (keeps audit history)">
                          <Ban className="w-3 h-3" /> Void
                        </Button>
                        <Button size="sm" variant="ghost" disabled={!canManage || voided || p.amount <= 0}
                          onClick={() => void handleRefund(p)} title="Record a refund against this receipt">
                          <RotateCcw className="w-3 h-3" /> Refund
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {!canManage && (
        <p className="flex items-center gap-1.5 text-[11px] text-[color:var(--text-tertiary)]">
          <AlertCircle className="w-3.5 h-3.5" /> Void and refund actions require Admin or Manager access.
        </p>
      )}
    </div>
  );
};

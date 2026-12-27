import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, DollarSign, Receipt } from 'lucide-react';
import type { Company } from '../types';
import type { BulkClearItem } from '../lib/cityLedger';
import { formatCurrency, getPaymentMethods } from '../lib/storage';
import { Button, Field, ModalShell } from './ui';

export interface BulkClearPayload {
  mode: 'PAYMENT' | 'WRITE_OFF';
  method: string;
  reference: string;
  notes: string;
}

interface BulkClearModalProps {
  items: BulkClearItem[];
  companies: Company[];
  isAdmin: boolean;
  onClose: () => void;
  onConfirm: (payload: BulkClearPayload) => void;
}

export const BulkClearModal: React.FC<BulkClearModalProps> = ({
  items,
  companies,
  isAdmin,
  onClose,
  onConfirm
}) => {
  const [mode, setMode] = useState<'PAYMENT' | 'WRITE_OFF'>('PAYMENT');
  const [method, setMethod] = useState('Transfer');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const total = items.reduce((sum, item) => sum + item.amount, 0);
  const companyName = (id: number | null) => companies.find(c => c.id === id)?.name || 'Unassigned';
  const visibleItems = items.slice(0, 6);

  return (
    <ModalShell
      title="Bulk Clear City Ledger Debts"
      subtitle={`${items.length} folio${items.length !== 1 ? 's' : ''} selected · ${formatCurrency(total)} total outstanding`}
      icon={<Receipt className="w-4 h-4" />}
      onClose={onClose}
      maxWidthClass="max-w-xl"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button
            variant={mode === 'WRITE_OFF' ? 'danger' : 'success'}
            disabled={submitted}
            onClick={() => {
              if (submitted) return;
              setSubmitted(true);
              onConfirm({ mode, method, reference, notes });
            }}
            className="gap-1.5"
          >
            {mode === 'WRITE_OFF' ? <AlertTriangle className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />}
            {mode === 'WRITE_OFF' ? 'WRITE OFF' : 'CLEAR'} {items.length} FOLIO{items.length !== 1 ? 'S' : ''} ({formatCurrency(total)})
          </Button>
        </>
      }
    >
      <div className="space-y-4 text-xs">
        <div className="rounded-[var(--radius-md)] border border-[color:var(--border-subtle)] bg-[color:var(--surface-subtle)] p-3 space-y-1.5">
          <div className="flex items-center justify-between font-semibold text-[color:var(--text-primary)]">
            <span>Selected folios</span>
            <span className="tabular-nums">{formatCurrency(total)}</span>
          </div>
          <ul className="divide-y divide-[color:var(--border-subtle)]">
            {visibleItems.map(item => (
              <li key={item.folioId} className="flex items-center justify-between py-1 text-[color:var(--text-secondary)]">
                <span>Folio #{item.folioNumber} · {companyName(item.companyId)}</span>
                <span className="tabular-nums">{formatCurrency(item.amount)}</span>
              </li>
            ))}
          </ul>
          {items.length > visibleItems.length && (
            <p className="text-[color:var(--text-tertiary)]">and {items.length - visibleItems.length} more folio(s)</p>
          )}
        </div>

        <fieldset className="space-y-2">
          <legend className="ui-label">Clearance method</legend>
          <label className="flex items-start gap-2 rounded-[var(--radius-md)] border border-[color:var(--border-subtle)] p-2.5 cursor-pointer hover:bg-[color:var(--surface-hover)]">
            <input type="radio" name="bulk-clear-mode" checked={mode === 'PAYMENT'} onChange={() => setMode('PAYMENT')} className="mt-0.5" />
            <span>
              <span className="block font-semibold text-[color:var(--text-primary)]">Record payment</span>
              <span className="text-[color:var(--text-tertiary)]">Post a payment against each folio; included in Shift Collections.</span>
            </span>
          </label>
          <label className={`flex items-start gap-2 rounded-[var(--radius-md)] border border-[color:var(--border-subtle)] p-2.5 ${isAdmin ? 'cursor-pointer hover:bg-[color:var(--surface-hover)]' : 'opacity-60 cursor-not-allowed'}`}>
            <input type="radio" name="bulk-clear-mode" checked={mode === 'WRITE_OFF'} disabled={!isAdmin} onChange={() => setMode('WRITE_OFF')} className="mt-0.5" />
            <span>
              <span className="block font-semibold text-[color:var(--text-primary)]">Write off as bad debt {!isAdmin && '(Admin only)'}</span>
              <span className="text-[color:var(--text-tertiary)]">Clears balances without cash; excluded from Shift Collections and recorded in the audit log.</span>
            </span>
          </label>
        </fieldset>

        {mode === 'PAYMENT' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Payment Method" htmlFor="bulkclear-payment-method">
              <select id="bulkclear-payment-method" className="ui-input" value={method} onChange={e => setMethod(e.target.value)}>
                {getPaymentMethods().map(m => <option key={m} value={m}>{m}</option>)}
              </select>
            </Field>
            <Field label="Reference (optional)" htmlFor="bulkclear-reference">
              <input id="bulkclear-reference" type="text" className="ui-input" value={reference}
                onChange={e => setReference(e.target.value)} placeholder="Receipt / batch reference" />
            </Field>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-start gap-2 rounded-[var(--radius-md)] border border-[color:var(--status-warning)] bg-[color:var(--status-warning-surface)] p-3 text-[color:var(--foreground)]">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>Write-off permanently clears these debts without collecting money. Use only for approved bad debts.</span>
            </div>
            <Field label="Reason / Approval Note" htmlFor="bulkclear-notes">
              <input id="bulkclear-notes" type="text" className="ui-input" value={notes}
                onChange={e => setNotes(e.target.value)} placeholder="e.g. Approved by management" />
            </Field>
          </div>
        )}

        <div className="flex items-center gap-1.5 text-[11px] text-[color:var(--text-tertiary)]">
          <DollarSign className="w-3.5 h-3.5" />
          Each folio is posted individually so statements and audit entries stay accurate.
        </div>
      </div>
    </ModalShell>
  );
};

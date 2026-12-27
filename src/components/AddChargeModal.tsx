import React, { useState } from 'react';
import { PlusCircle } from 'lucide-react';
import { formatCurrency } from '../lib/storage';
import { Button, Field, ModalShell } from './ui';

interface AddChargeModalProps {
  roomNumber: string;
  guestName: string;
  folioNumber: number | string;
  currentBalance: number;
  onClose: () => void;
  onSubmit: (payload: { description: string; amount: number; chargeType: string }) => void;
}

const CHARGE_TYPES = ['OTHER', 'FOOD', 'MINIBAR', 'LAUNDRY', 'PHONE'];

export const AddChargeModal: React.FC<AddChargeModalProps> = ({
  roomNumber,
  guestName,
  folioNumber,
  currentBalance,
  onClose,
  onSubmit,
}) => {
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [chargeType, setChargeType] = useState('OTHER');
  const [error, setError] = useState<string | null>(null);

  const parsed = Number(amount);
  const validAmount = amount.trim() !== '' && Number.isFinite(parsed) && parsed > 0;
  const projectedBalance = validAmount ? currentBalance + parsed : currentBalance;

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!description.trim()) {
      setError('Enter a charge description.');
      return;
    }
    if (!validAmount) {
      setError('Enter an amount greater than zero.');
      return;
    }
    onSubmit({ description: description.trim(), amount: parsed, chargeType });
  };

  return (
    <ModalShell
      title="Add Folio Charge"
      subtitle={`Room ${roomNumber} · ${guestName}`}
      icon={<PlusCircle className="w-5 h-5" aria-hidden="true" />}
      onClose={onClose}
      maxWidthClass="max-w-md"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button variant="success" onClick={handleSubmit}>Add charge</Button>
        </>
      }
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div className="rounded-[var(--radius-md)] border border-[color:var(--border-subtle)] bg-[color:var(--surface-subtle)] px-3.5 py-2.5 text-xs">
          <div className="font-semibold text-[color:var(--text-primary)]"><strong>Room {roomNumber}</strong> · {guestName}</div>
          <div className="mt-0.5 text-[color:var(--text-tertiary)]">Folio #{folioNumber} · Current balance {formatCurrency(currentBalance)}</div>
        </div>

        <Field label="Description" htmlFor="charge-description" required>
          <input
            id="charge-description"
            type="text"
            autoFocus
            value={description}
            onChange={e => { setDescription(e.target.value); setError(null); }}
            placeholder="e.g. Dining, Laundry, Room Service"
            aria-invalid={!!error && !description.trim()}
            className="ui-input"
          />
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Amount (₦)" htmlFor="charge-amount" required>
            <input
              id="charge-amount"
              type="number"
              min="0.01"
              step="0.01"
              value={amount}
              onChange={e => { setAmount(e.target.value); setError(null); }}
              placeholder="0.00"
              aria-invalid={!!error && !validAmount}
              className="ui-input tabular-nums"
            />
          </Field>
          <Field label="Category" htmlFor="charge-type">
            <select
              id="charge-type"
              value={chargeType}
              onChange={e => setChargeType(e.target.value)}
              className="ui-input"
            >
              {CHARGE_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
            </select>
          </Field>
        </div>

        {error && (
          <p role="alert" className="rounded-[var(--radius-sm)] border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-[color:var(--red-dark)]">
            {error}
          </p>
        )}

        <div className="rounded-[var(--radius-md)] border border-[color:var(--accent-soft-border)] bg-[color:var(--accent-soft-bg)] px-3.5 py-2.5 flex justify-between items-center text-xs font-medium text-[color:var(--accent-soft-fg)]">
          <span>Projected folio balance</span>
          <strong className="text-sm font-bold tabular-nums" aria-live="polite">{formatCurrency(projectedBalance)}</strong>
        </div>
      </form>
    </ModalShell>
  );
};

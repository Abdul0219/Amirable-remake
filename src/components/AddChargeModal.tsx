import React, { useRef, useState } from 'react';
import { PlusCircle, X } from 'lucide-react';
import { formatCurrency } from '../lib/storage';
import { useModalA11y } from '../lib/useModalA11y';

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
  const overlayRef = useRef<HTMLDivElement>(null);
  useModalA11y(onClose, true, overlayRef);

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
    <div
      ref={overlayRef}
      className="fixed inset-0 bg-black/60 z-[1200] flex items-center justify-center p-4"
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-charge-title"
        className="max-w-md w-full bg-[color:var(--surface-cream-light)] border border-[color:var(--gold)] rounded-lg shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between gap-3 bg-[color:var(--brand)] text-white px-5 py-3">
          <div className="flex items-center gap-2">
            <PlusCircle className="w-5 h-5" aria-hidden="true" />
            <h2 id="add-charge-title" className="font-bold text-sm uppercase tracking-tight">
              Add Folio Charge
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close add charge dialog"
            className="rounded p-1 text-white/80 hover:bg-white/10 hover:text-white"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="p-5 space-y-4">
          <div className="rounded border border-[color:var(--border-beige)] bg-[color:var(--surface-cream)] px-3 py-2 text-xs">
            <div><strong>Room {roomNumber}</strong> · {guestName}</div>
            <div className="text-gray-600">Folio #{folioNumber} · Current balance {formatCurrency(currentBalance)}</div>
          </div>

          <div>
            <label htmlFor="charge-description" className="block text-xs font-bold text-[color:var(--brand)] mb-1">
              Description *
            </label>
            <input
              id="charge-description"
              type="text"
              autoFocus
              value={description}
              onChange={e => { setDescription(e.target.value); setError(null); }}
              placeholder="e.g. Dining, Laundry, Room Service"
              aria-invalid={!!error && !description.trim()}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded focus:outline-none focus:border-[color:var(--accent)]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="charge-amount" className="block text-xs font-bold text-[color:var(--brand)] mb-1">
                Amount (₦) *
              </label>
              <input
                id="charge-amount"
                type="number"
                min="0.01"
                step="0.01"
                value={amount}
                onChange={e => { setAmount(e.target.value); setError(null); }}
                placeholder="0.00"
                aria-invalid={!!error && !validAmount}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded focus:outline-none focus:border-[color:var(--accent)]"
              />
            </div>
            <div>
              <label htmlFor="charge-type" className="block text-xs font-bold text-[color:var(--brand)] mb-1">
                Category
              </label>
              <select
                id="charge-type"
                value={chargeType}
                onChange={e => setChargeType(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded focus:outline-none focus:border-[color:var(--accent)]"
              >
                {CHARGE_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
          </div>

          {error && (
            <p role="alert" className="rounded border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-semibold text-[color:var(--red-dark)]">
              {error}
            </p>
          )}

          <div className="rounded border border-[color:var(--gold)] bg-[color:var(--surface-cream)] px-3 py-2 flex justify-between items-center text-xs font-semibold">
            <span>Projected folio balance</span>
            <strong className="text-sm text-[color:var(--brand)]" aria-live="polite">{formatCurrency(projectedBalance)}</strong>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-[color:var(--border-beige)]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-slate-300 bg-white rounded text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 bg-[color:var(--green)] hover:bg-[color:var(--green-dark)] text-white rounded text-xs font-bold"
            >
              Add charge
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

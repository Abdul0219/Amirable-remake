import React, { useState } from 'react';
import { X, DollarSign, CheckCircle2, AlertCircle } from 'lucide-react';
import { Room, Guest, Folio } from '../types';
import { formatCurrency, getPaymentMethods, rebillFolio, todayStr } from '../lib/storage';
import { useDataStore } from '../store/dataStore';
import { useUIStore } from '../store/uiStore';

interface SettleBillModalProps {
  room: Room;
  folio: Folio;
  guest: Guest;
  onClose: () => void;
  onSettleSubmit: (payload: {
    collectingAmt: number;
    paymentMethod: string;
    currency: string;
    confirmedBy: string;
    notes: string;
  }) => void;
}

export const SettleBillModal: React.FC<SettleBillModalProps> = ({
  room,
  folio,
  guest,
  onClose,
  onSettleSubmit
}) => {
  const settings = useDataStore(s => s.settings);
  const showToast = useUIStore(s => s.showToast);
  const charges = useDataStore(s => s.charges);
  const payments = useDataStore(s => s.payments);
  const folioCharges = charges.filter(c => c.folio_id === folio.id);
  const folioPayments = payments.filter(p => p.folio_id === folio.id);

  const paymentMethods = getPaymentMethods();

  const rebill = rebillFolio(folio, folioCharges, folioPayments, todayStr());
  const grandTotal = rebill.totalCharges;
  const actualNights = rebill.nights;
  const totalPaid = rebill.totalPaid;
  const currentBalance = Math.max(0, rebill.balance);
  const [collectingAmt, setCollectingAmt] = useState<number | string>(currentBalance);
  const [paymentMethod, setPaymentMethod] = useState('Cash');
  const [currency, setCurrency] = useState('NAIRA');
  const [confirmedBy, setConfirmedBy] = useState('');
  const [notes, setNotes] = useState('Mid-stay bill settlement');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmt = Number(collectingAmt);
    if (isNaN(numericAmt) || numericAmt <= 0) {
      showToast('Please enter a valid payment amount greater than zero.', 'error');
      return;
    }

    onSettleSubmit({
      collectingAmt: numericAmt,
      paymentMethod,
      currency,
      confirmedBy: confirmedBy.trim(),
      notes: notes.trim()
    });
  };

  return (
    <div
      className="mobile-sheet overlay-scroll desktop-scrollbar fixed inset-0 bg-black/60 z-[1000] flex items-center justify-center p-4"
      onClick={e => {
        e.stopPropagation();
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className="bg-white rounded-lg shadow-2xl max-w-lg w-full border border-[color:var(--green)] overflow-hidden text-xs text-slate-800"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-slate-900 text-white p-4 flex items-center justify-between border-b-2 border-[color:var(--green)]">
          <div className="flex items-center gap-3">
            <img
              src="/logo.jpg"
              alt="Hotel Logo"
              className="h-10 w-auto object-contain bg-white rounded p-0.5 border border-slate-700"
            />
            <div>
              <h2 className="font-bold text-sm text-slate-100 uppercase tracking-wide">
                {settings.hotel_name || 'AMIRABLE HOTEL & HOSPITALITY'}
              </h2>
              <p className="text-xs text-[color:var(--green)] font-semibold flex items-center gap-1">
                <DollarSign className="w-3.5 h-3.5" /> Settle Bill — Keep Guest Checked-In
              </p>
            </div>
          </div>
          <button onClick={onClose} aria-label="Close settle bill dialog" className="text-slate-400 hover:text-white transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Guest & Room Banner */}
        <div className="p-4 bg-[color:var(--surface-cream)] border-b border-[color:var(--border-beige)] flex justify-between items-center">
          <div>
            <div className="font-extrabold text-sm text-[color:var(--brand)]">
              Room {room.room_number} — {guest.designation} {guest.firstname} {guest.surname}
            </div>
            <div className="text-xs text-slate-600 font-medium">
              Folio #{folio.folio_number} | Stay: {folio.arrival_date} → {folio.departure_date} ({actualNights} nights)
            </div>
          </div>
          <span className="px-2.5 py-1 rounded font-bold text-xs bg-[color:var(--green)] text-white shadow-xs uppercase">
            STATUS: OCCUPIED
          </span>
        </div>

        {/* Bill Summary */}
        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="bg-slate-50 border border-slate-200 rounded p-3 space-y-1 text-xs">
            <div className="flex justify-between py-0.5">
              <span className="text-slate-600">Total Charges:</span>
              <span className="font-semibold">{formatCurrency(grandTotal)}</span>
            </div>
            <div className="flex justify-between py-0.5 text-[color:var(--green)] font-semibold">
              <span>Total Payments Received:</span>
              <span>-{formatCurrency(totalPaid)}</span>
            </div>
            <div className="flex justify-between py-1.5 border-t border-slate-300 font-extrabold text-sm text-red-700">
              <span>Outstanding Balance Due:</span>
              <span>{formatCurrency(currentBalance)}</span>
            </div>
          </div>

          {/* Payment Details Inputs */}
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-bold text-slate-800 mb-1" htmlFor="settlebillmodal-payment-method-0">Payment Method *</label>
                <select id="settlebillmodal-payment-method-0"
                  value={paymentMethod}
                  onChange={e => setPaymentMethod(e.target.value)}
                  className="w-full text-xs p-2 border border-slate-300 rounded font-semibold focus:ring-1 focus:ring-[color:var(--green)]"
                >
                  {paymentMethods.map(m => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-800 mb-1" htmlFor="settlebillmodal-currency-1">Currency</label>
                <select id="settlebillmodal-currency-1"
                  value={currency}
                  onChange={e => setCurrency(e.target.value)}
                  className="w-full text-xs p-2 border border-slate-300 rounded focus:ring-1 focus:ring-[color:var(--green)]"
                >
                  <option value="NAIRA">NAIRA (₦)</option>
                  <option value="USD">US DOLLAR ($)</option>
                  <option value="GBP">POUND STERLING (£)</option>
                  <option value="EUR">EURO (€)</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block font-extrabold text-[color:var(--brand-deep)] mb-1">
                Amount Collecting Now (₦) *
              </label>
              <input
                type="number"
                value={collectingAmt}
                onChange={e => setCollectingAmt(e.target.value === '' ? '' : Number(e.target.value))}
                className="w-full text-sm font-extrabold p-2.5 border-2 border-[color:var(--green)] rounded bg-[color:var(--surface-cream)] text-[color:var(--brand-deep)] focus:outline-none"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1" htmlFor="settlebillmodal-received-confirmed-by-2">Received / Confirmed By</label>
                <input id="settlebillmodal-received-confirmed-by-2"
                  type="text"
                  placeholder="Cashier / Front Desk Name"
                  value={confirmedBy}
                  onChange={e => setConfirmedBy(e.target.value)}
                  className="w-full text-xs p-2 border border-slate-300 rounded"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1" htmlFor="settlebillmodal-remarks-note-3">Remarks / Note</label>
                <input id="settlebillmodal-remarks-note-3"
                  type="text"
                  value={notes}
                  onChange={e => setNotes(e.target.value)}
                  className="w-full text-xs p-2 border border-slate-300 rounded"
                />
              </div>
            </div>
          </div>

          <div className="bg-[color:var(--surface-cream)] border border-[color:var(--brand-light)] p-2.5 rounded text-xs text-[color:var(--brand-dark)] flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-[color:var(--brand-light)] shrink-0 mt-0.5" />
            <div>
              <strong>Note:</strong> This action posts the payment to the guest's active folio and updates the outstanding balance. <span className="underline font-bold">The guest will remain checked-in in Room {room.room_number}</span>.
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-slate-300 rounded text-slate-700 hover:bg-slate-100 font-semibold text-xs"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2.5 bg-[color:var(--green)] hover:bg-[color:var(--green-dark)] text-white font-extrabold rounded shadow-md flex items-center gap-1.5 text-xs uppercase tracking-wide"
            >
              <CheckCircle2 className="w-4 h-4" />
              Confirm Bill Settlement
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

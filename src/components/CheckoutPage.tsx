import React, { useState } from 'react';
import { LogOut, Plus, Trash2, CheckCircle2, Building, DollarSign, FileText } from 'lucide-react';
import { formatCurrency, getPaymentMethods, rebillFolio, todayStr } from '../lib/storage';
import { useDataStore } from '../store/dataStore';
import { useUIStore } from '../store/uiStore';

interface CheckoutPageProps {
  selectedRoomId?: number;
  onRoomSelect: (roomId: number) => void;
  onAddCharge: (charge: any) => void;
  onRemoveCharge: (chargeId: number) => void;
  onSettleCheckout: (payload: any) => void;
  onSettleWithoutCheckout?: (payload: any) => void;
  onPreviewInvoice?: (roomId: number) => void;
}

export const CheckoutPage: React.FC<CheckoutPageProps> = ({
  selectedRoomId,
  onRoomSelect,
  onAddCharge,
  onRemoveCharge,
  onSettleCheckout,
  onSettleWithoutCheckout,
  onPreviewInvoice
}) => {
  const rooms = useDataStore(s => s.rooms);
  const categories = useDataStore(s => s.categories);
  const folios = useDataStore(s => s.folios);
  const guests = useDataStore(s => s.guests);
  const charges = useDataStore(s => s.charges);
  const payments = useDataStore(s => s.payments);
  const showToast = useUIStore(s => s.showToast);

  const paymentMethods = getPaymentMethods();

  const [chargeType, setChargeType] = useState('FOOD');
  const [chargeDesc, setChargeDesc] = useState('');
  const [chargeAmt, setChargeAmt] = useState<number | string>('');

  const [paymentMethod, setPaymentMethod] = useState('Cash');
  const [currency, setCurrency] = useState('NAIRA');
  const [collectingAmt, setCollectingAmt] = useState<number>(0);
  const [confirmedBy, setConfirmedBy] = useState('');
  const [notes, setNotes] = useState('');
  const [newRoomId, setNewRoomId] = useState<number | ''>('');

  const occupiedRooms = rooms.filter(r => r.status === 'OCCUPIED');
  const selectedRoom = rooms.find(r => r.id === selectedRoomId);
  const activeFolio = selectedRoomId ? folios.find(f => f.room_id === selectedRoomId && f.status === 'ACTIVE') : null;
  const activeGuest = activeFolio ? guests.find(g => g.id === activeFolio.guest_id) : null;
  const activeCategory = selectedRoom ? categories.find(c => c.id === selectedRoom.category_id) : null;

  const activeCharges = activeFolio ? charges.filter(c => c.folio_id === activeFolio.id) : [];
  const activePayments = activeFolio ? payments.filter(p => p.folio_id === activeFolio.id) : [];

  const rebill = activeFolio
    ? rebillFolio(activeFolio, activeCharges, activePayments, todayStr())
    : null;

  const roomChargesTotal = rebill ? rebill.roomCharge : 0;
  const actualNights = rebill ? rebill.nights : (activeFolio?.nights || 0);
  const discountAmt = rebill ? rebill.discountAmount : 0;
  const extraChargesTotal = rebill ? rebill.extraCharges : 0;

  const grandTotal = rebill ? rebill.totalCharges : 0;
  const totalPaid = rebill ? rebill.totalPaid : 0;
  const outstanding = rebill ? rebill.balance : 0;

  const handleAddExtraCharge = () => {
    if (!activeFolio) return;
    if (!chargeDesc.trim() || !chargeAmt || Number(chargeAmt) <= 0) {
      showToast('Please enter a description and valid charge amount.', 'error');
      return;
    }

    onAddCharge({
      folio_id: activeFolio.id,
      charge_type: chargeType,
      description: chargeDesc.trim(),
      amount: Number(chargeAmt),
      posted_at: todayStr()
    });

    setChargeDesc('');
    setChargeAmt('');
  };

  const handleSettle = (withBalance: boolean) => {
    if (!selectedRoomId || !activeFolio) {
      showToast('Please select an occupied room.', 'error');
      return;
    }

    onSettleCheckout({
      roomId: selectedRoomId,
      folioId: activeFolio.id,
      collectingAmt: Number(collectingAmt || 0),
      paymentMethod,
      currency,
      confirmedBy,
      notes,
      newRoomId: newRoomId ? Number(newRoomId) : null,
      withBalance
    });
  };

  const handleSettleNoCheckout = () => {
    if (!selectedRoomId || !activeFolio) {
      showToast('Please select an occupied room.', 'error');
      return;
    }
    if (collectingAmt <= 0) {
      showToast('Please enter a valid collecting amount greater than 0.', 'error');
      return;
    }

    if (onSettleWithoutCheckout) {
      onSettleWithoutCheckout({
        roomId: selectedRoomId,
        folioId: activeFolio.id,
        collectingAmt: Number(collectingAmt || 0),
        paymentMethod,
        currency,
        confirmedBy,
        notes: notes || 'Mid-stay bill settlement (Guest remains checked-in)'
      });
    }
  };

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      <div className="flex justify-between items-center border-b border-[color:var(--border-beige-light)] pb-3">
        <div>
          <h1 className="font-serif font-bold text-2xl text-[color:var(--brand)] flex items-center gap-2">
            <LogOut className="w-6 h-6 text-[color:var(--red)]" />
            GUEST CHECK OUT & SETTLEMENT
          </h1>
          <p className="text-xs text-gray-500 mt-0.5">Settle charges, collect payments, and close active room folios</p>
        </div>
      </div>

      {/* Room Selection Row */}
      <div className="bg-white p-4 rounded border border-[color:var(--border-beige)] shadow-sm flex flex-wrap items-center gap-4">
        <label className="text-xs font-semibold text-gray-700" htmlFor="checkoutpage-select-occupied-room-0">Select Occupied Room:</label>
        <select id="checkoutpage-select-occupied-room-0"
          value={selectedRoomId || ''}
          onChange={e => {
            const id = Number(e.target.value);
            onRoomSelect(id);
            if (id) {
              const f = folios.find(fl => fl.room_id === id && fl.status === 'ACTIVE');
              if (f) {
                const c = charges.filter(ch => ch.folio_id === f.id);
                const p = payments.filter(pm => pm.folio_id === f.id);
                const bal = rebillFolio(f, c, p, todayStr()).balance;
                setCollectingAmt(bal > 0 ? bal : 0);
              }
            }
          }}
          className="text-xs p-2 border border-gray-300 rounded min-w-[280px] focus:border-[color:var(--gold)]"
        >
          <option value="">-- Choose Occupied Room --</option>
          {occupiedRooms.map(r => {
            const f = folios.find(fl => fl.room_id === r.id && fl.status === 'ACTIVE');
            const g = f ? guests.find(gt => gt.id === f.guest_id) : null;
            return (
              <option key={r.id} value={r.id}>
                Rm {r.room_number} — {g ? `${g.firstname} ${g.surname}` : 'Occupied'}
              </option>
            );
          })}
        </select>
      </div>

      {!selectedRoomId || !activeFolio || !activeGuest ? (
        <div className="bg-white p-12 text-center rounded border border-gray-200 text-gray-500">
          <p className="text-sm font-medium">Select an occupied room above to proceed with check out.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Left Column: Guest & Charges Breakdown */}
          <div className="space-y-4">
            {/* Guest Summary Card */}
            <div className="bg-white p-4 rounded border border-[color:var(--border-beige)] shadow-sm space-y-2">
              <h3 className="font-semibold text-xs text-[color:var(--brand)] border-b pb-1">
                Guest & Stay Details
              </h3>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div>
                  <span className="text-gray-500">Guest Name:</span>
                  <div className="font-bold text-[color:var(--brand)]">
                    {activeGuest.designation} {activeGuest.firstname} {activeGuest.surname}
                  </div>
                </div>
                <div>
                  <span className="text-gray-500">Room:</span>
                  <div className="font-bold">{selectedRoom.room_number}</div>
                </div>
                <div>
                  <span className="text-gray-500">Check-In Date:</span>
                  <div>{activeFolio.arrival_date}</div>
                </div>
                <div>
                  <span className="text-gray-500">Departure Date:</span>
                  <div>{activeFolio.departure_date}</div>
                </div>
                <div>
                  <span className="text-gray-500">Folio Number:</span>
                  <div className="font-mono font-semibold">#{activeFolio.folio_number}</div>
                </div>
                <div>
                  <span className="text-gray-500">Bill To:</span>
                  <div>{activeFolio.bill_to || 'Self'}</div>
                </div>
              </div>
            </div>

            {/* Extra Charges Section */}
            <div className="bg-white p-4 rounded border border-[color:var(--border-beige)] shadow-sm space-y-3">
              <h3 className="font-semibold text-xs text-[color:var(--brand)] border-b pb-1">
                Add Additional Folio Charges
              </h3>

              <div className="grid grid-cols-3 gap-2">
                <select
                  value={chargeType}
                  onChange={e => setChargeType(e.target.value)}
                  className="text-xs p-1.5 border border-gray-300 rounded"
                >
                  <option value="FOOD">Food / Dining</option>
                  <option value="LAUNDRY">Laundry</option>
                  <option value="MINIBAR">Minibar</option>
                  <option value="PHONE">Phone</option>
                  <option value="OTHER">Other Expense</option>
                </select>

                <input
                  type="text"
                  placeholder="Charge Description"
                  value={chargeDesc}
                  onChange={e => setChargeDesc(e.target.value)}
                  className="text-xs p-1.5 border border-gray-300 rounded"
                />

                <div className="flex gap-1">
                  <input
                    type="number"
                    placeholder="Amount"
                    value={chargeAmt}
                    onChange={e => setChargeAmt(e.target.value)}
                    className="w-full text-xs p-1.5 border border-gray-300 rounded"
                  />
                  <button
                    onClick={handleAddExtraCharge}
                    aria-label="Add extra charge"
                    className="px-3 bg-[color:var(--brand)] text-white rounded hover:bg-[color:var(--brand-dark)]"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Charges List */}
              {activeCharges.length > 0 && (
                <div className="border border-gray-200 rounded overflow-hidden mt-2">
                  <table className="w-full text-xs">
                    <thead className="bg-gray-100 text-gray-700">
                      <tr>
                        <th className="p-1.5 text-left">Type</th>
                        <th className="p-1.5 text-left">Description</th>
                        <th className="p-1.5 text-right">Amount</th>
                        <th className="p-1.5 text-center">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {activeCharges.map(c => (
                        <tr key={c.id} className="border-t border-gray-100">
                          <td className="p-1.5">{c.charge_type}</td>
                          <td className="p-1.5">{c.description}</td>
                          <td className="p-1.5 text-right font-medium">{formatCurrency(c.amount)}</td>
                          <td className="p-1.5 text-center">
                            <button
                              onClick={() => onRemoveCharge(c.id)}
                              className="text-red-600 hover:text-red-800"
                            >
                              <Trash2 className="w-3.5 h-3.5 mx-auto" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Financial Summary */}
            <div className="bg-[color:var(--surface-cream)] p-4 rounded border border-[color:var(--gold)] space-y-2 text-xs font-serif">
              <div className="flex justify-between">
                <span>Room Accommodation ({actualNights} nights):</span>
                <span>{formatCurrency(roomChargesTotal)}</span>
              </div>
              {discountAmt > 0 && (
                <div className="flex justify-between text-[color:var(--green)]">
                  <span>Discount Applied ({activeFolio.discount_pct || 0}%):</span>
                  <span>-{formatCurrency(discountAmt)}</span>
                </div>
              )}
              {extraChargesTotal > 0 && (
                <div className="flex justify-between">
                  <span>Additional Incidental Charges:</span>
                  <span>{formatCurrency(extraChargesTotal)}</span>
                </div>
              )}

              <div className="border-t border-gray-300 pt-2 flex justify-between font-bold text-sm">
                <span>Grand Total Charges:</span>
                <span>{formatCurrency(grandTotal)}</span>
              </div>
              <div className="flex justify-between text-green-700 font-semibold">
                <span>Total Payments Received:</span>
                <span>{formatCurrency(totalPaid)}</span>
              </div>
              <div className="border-t-2 border-[color:var(--brand)] pt-2 flex justify-between font-extrabold text-sm">
                <span className="text-[color:var(--brand)]">Outstanding Balance:</span>
                <span className={outstanding > 0 ? 'text-[color:var(--red)]' : 'text-[color:var(--green)]'}>
                  {formatCurrency(outstanding)}
                </span>
              </div>
            </div>
          </div>

          {/* Right Column: Settlement Form */}
          <div className="space-y-4">
            <div className="bg-white p-5 rounded border border-[color:var(--border-beige)] shadow-sm space-y-4">
              <h3 className="font-semibold text-xs text-[color:var(--brand)] border-b pb-2">
                Settlement & Payment Details
              </h3>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1" htmlFor="checkoutpage-payment-method-1">Payment Method</label>
                  <select id="checkoutpage-payment-method-1"
                    value={paymentMethod}
                    onChange={e => setPaymentMethod(e.target.value)}
                    className="w-full text-xs p-2 border border-gray-300 rounded focus:border-[color:var(--gold)]"
                  >
                    {paymentMethods.map(m => (
                      <option key={m} value={m}>{m}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1" htmlFor="checkoutpage-currency-legal-tender-2">Currency / Legal Tender</label>
                  <select id="checkoutpage-currency-legal-tender-2"
                    value={currency}
                    onChange={e => setCurrency(e.target.value)}
                    className="w-full text-xs p-2 border border-gray-300 rounded focus:border-[color:var(--gold)]"
                  >
                    <option value="NAIRA">NAIRA (₦)</option>
                    <option value="USD">US DOLLAR ($)</option>
                    <option value="GBP">POUND STERLING (£)</option>
                    <option value="EUR">EURO (€)</option>
                    <option value="CFA">CFA FRANC</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[color:var(--brand)] mb-1" htmlFor="checkoutpage-amount-collecting-now-3">Amount Collecting Now (₦)</label>
                <input id="checkoutpage-amount-collecting-now-3"
                  type="number"
                  value={collectingAmt}
                  onChange={e => setCollectingAmt(Number(e.target.value))}
                  className="w-full text-sm font-bold p-2.5 border-2 border-[color:var(--gold)] rounded bg-[color:var(--surface-cream)]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1" htmlFor="checkoutpage-confirmed-received-by-staff-4">Confirmed / Received By Staff</label>
                <input id="checkoutpage-confirmed-received-by-staff-4"
                  type="text"
                  placeholder="Staff / Cashier Name"
                  value={confirmedBy}
                  onChange={e => setConfirmedBy(e.target.value)}
                  className="w-full text-xs p-2 border border-gray-300 rounded"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1" htmlFor="checkoutpage-settlement-notes-remarks-5">Settlement Notes / Remarks</label>
                <textarea id="checkoutpage-settlement-notes-remarks-5"
                  rows={2}
                  value={notes}
                  onChange={e => setNotes(e.target.value)}
                  placeholder="Optional checkout notes"
                  className="w-full text-xs p-2 border border-gray-300 rounded"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Change Room to Vacant Clean (Optional Transfer)
                </label>
                <select
                  value={newRoomId}
                  onChange={e => setNewRoomId(e.target.value ? Number(e.target.value) : '')}
                  className="w-full text-xs p-2 border border-gray-300 rounded"
                >
                  <option value="">-- No Room Change --</option>
                  {rooms.filter(r => r.status === 'VACANT_CLEAN').map(r => (
                    <option key={r.id} value={r.id}>
                      Rm {r.room_number}
                    </option>
                  ))}
                </select>
              </div>

              {/* Settlement Action Buttons */}
              <div className="pt-3 border-t border-gray-200 flex flex-col gap-2">
                {selectedRoomId && onPreviewInvoice && (
                  <button
                    type="button"
                    onClick={() => onPreviewInvoice(selectedRoomId)}
                    className="w-full py-2.5 bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold rounded shadow transition-all flex items-center justify-center gap-1.5"
                  >
                    <FileText className="w-4 h-4 text-[color:var(--gold)]" />
                    PREVIEW INVOICE / STATEMENT
                  </button>
                )}

                <button
                  onClick={handleSettleNoCheckout}
                  className="w-full py-2.5 bg-[color:var(--green)] hover:bg-[color:var(--green-dark)] text-white text-xs font-bold rounded shadow transition-all flex items-center justify-center gap-1.5"
                >
                  <DollarSign className="w-4 h-4" />
                  SETTLE BILL (WITHOUT CHECKOUT)
                </button>

                <button
                  onClick={() => handleSettle(false)}
                  className="w-full py-2.5 bg-[color:var(--green)] hover:bg-[color:var(--green-dark)] text-white text-xs font-bold rounded shadow transition-all flex items-center justify-center gap-1.5"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  FULL SETTLE & CHECK OUT
                </button>

                <button
                  onClick={() => handleSettle(true)}
                  className="w-full py-2.5 bg-[color:var(--brand)] hover:bg-[color:var(--brand-dark)] text-white text-xs font-bold rounded shadow transition-all flex items-center justify-center gap-1.5"
                >
                  <Building className="w-4 h-4" />
                  CHECK OUT & TRANSFER BALANCE TO CITY LEDGER
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

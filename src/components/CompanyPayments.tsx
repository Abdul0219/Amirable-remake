import React, { useState } from 'react';
import { Building2, CheckCircle2, DollarSign, Receipt, X } from 'lucide-react';
import { formatCurrency, getPaymentMethods } from '../lib/storage';
import { AccountStatusModal } from './AccountStatusModal';
import { useDataStore } from '../store/dataStore';
import { useUIStore } from '../store/uiStore';

interface CompanyPaymentsProps {
  viewMode: 'company-payments' | 'city-ledger';
  onAddCompanyPayment: (payload: any) => void;
}

export const CompanyPayments: React.FC<CompanyPaymentsProps> = ({
  viewMode,
  onAddCompanyPayment
}) => {
  const companies = useDataStore(s => s.companies);
  const folios = useDataStore(s => s.folios);
  const guests = useDataStore(s => s.guests);
  const charges = useDataStore(s => s.charges);
  const payments = useDataStore(s => s.payments);
  const rooms = useDataStore(s => s.rooms);
  const settings = useDataStore(s => s.settings);
  const showToast = useUIStore(s => s.showToast);

  const paymentMethods = getPaymentMethods();

  const [selectedCompanyId, setSelectedCompanyId] = useState<number | ''>('');
  const [name, setName] = useState('');
  const [contact, setContact] = useState('');
  const [phone, setPhone] = useState('');
  const [amount, setAmount] = useState<number | string>('');
  const [method, setMethod] = useState('Transfer');
  const [reference, setReference] = useState('');
  const [folioId, setFolioId] = useState<number | ''>('');
  const [viewFolioId, setViewFolioId] = useState<number | null>(null);
  const [payFolioId, setPayFolioId] = useState<number | null>(null);
  const [payAmount, setPayAmount] = useState<number | string>('');
  const [payMethod, setPayMethod] = useState('Cash');
  const [payRef, setPayRef] = useState('');

  const payableFolios = folios.filter(f => (f.status === 'ACTIVE' || f.status === 'CHECKED_OUT') && f.balance > 0);
  const cityLedgerFolios = folios.filter(f => f.status === 'CHECKED_OUT' && f.balance > 0);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!amount || Number(amount) <= 0) {
      showToast('Please enter a valid payment amount.', 'error');
      return;
    }

    if (!selectedCompanyId && !name.trim()) {
      showToast('Please choose or enter a company name.', 'error');
      return;
    }

    onAddCompanyPayment({
      companyId: selectedCompanyId ? Number(selectedCompanyId) : null,
      name: name.trim(),
      contact,
      phone,
      amount: Number(amount),
      method,
      reference,
      folioId: folioId ? Number(folioId) : null
    });

    setName('');
    setContact('');
    setPhone('');
    setAmount('');
    setReference('');
    setFolioId('');
  };

  const handleCityLedgerPayment = () => {
    if (!payFolioId || !payAmount || Number(payAmount) <= 0) {
      showToast('Please enter a valid payment amount.', 'error');
      return;
    }
    const folio = folios.find(f => f.id === payFolioId);
    if (!folio) return;
    const payAmt = Math.min(Number(payAmount), folio.balance);
    onAddCompanyPayment({
      companyId: null,
      name: `City Ledger Payment — Folio #${folio.folio_number}`,
      contact: '',
      phone: '',
      amount: payAmt,
      method: payMethod,
      reference: payRef || `CL-${folio.folio_number}-${Date.now()}`,
      folioId: payFolioId
    });
    setPayFolioId(null);
    setPayAmount('');
    setPayMethod('Cash');
    setPayRef('');
  };

  if (viewMode === 'city-ledger') {
    return (
      <div className="p-6 max-w-6xl mx-auto space-y-6">
        <div className="border-b border-[color:var(--border-beige-light)] pb-3">
          <h1 className="font-serif font-bold text-2xl text-[color:var(--brand)] flex items-center gap-2">
            <Receipt className="w-6 h-6 text-[color:var(--gold)]" />
            CITY LEDGER
          </h1>
          <p className="text-xs text-gray-500 mt-0.5">
            Guests who checked out with outstanding balance — {cityLedgerFolios.length} folio{cityLedgerFolios.length !== 1 ? 's' : ''} outstanding
          </p>
        </div>

        {cityLedgerFolios.length === 0 ? (
          <div className="bg-white rounded-lg border border-[color:var(--border-beige)] shadow-sm p-12 text-center">
            <Receipt className="w-10 h-10 text-gray-500 mx-auto mb-3" />
            <p className="text-gray-500 text-sm">No outstanding city ledger entries.</p>
            <p className="text-gray-500 text-xs mt-1">All checked-out folios are fully settled.</p>
          </div>
        ) : (
          <div className="bg-white rounded-lg border border-[color:var(--border-beige)] shadow-sm max-h-[65vh] overflow-auto">
            <table className="w-full text-sm text-left border-collapse">
              <thead className="sticky top-0 z-10 bg-[color:var(--brand)] text-white text-xs">
                <tr>
                  <th className="p-3">Guest Name</th>
                  <th className="p-3">Room</th>
                  <th className="p-3">Folio #</th>
                  <th className="p-3">Check In</th>
                  <th className="p-3">Check Out</th>
                  <th className="p-3 text-right">Outstanding</th>
                  <th className="p-3 text-center">Statement</th>
                  <th className="p-3 text-center">Pay</th>
                </tr>
              </thead>
              <tbody>
                {cityLedgerFolios.map(f => {
                  const g = guests.find(gt => gt.id === f.guest_id);
                  const room = f.room_id ? rooms.find(r => r.id === f.room_id) : null;
                  return (
                    <tr key={f.id} className="border-t border-gray-100 hover:bg-[color:var(--surface-cream)]">
                      <td className="p-3 font-bold text-[color:var(--brand)]">
                        {g ? `${g.surname}, ${g.firstname}` : 'Unknown'}
                      </td>
                      <td className="p-3">{room?.room_number ?? '-'}</td>
                      <td className="p-3 font-mono">{f.folio_number}</td>
                      <td className="p-3 text-gray-500 text-xs">{f.arrival_date}</td>
                      <td className="p-3 text-gray-500 text-xs">{f.departure_date || '-'}</td>
                      <td className="p-3 text-right font-bold text-[color:var(--red)]">{formatCurrency(f.balance)}</td>
                      <td className="p-3 text-center">
                        <button
                          onClick={() => setViewFolioId(f.id)}
                          className="text-[color:var(--gold)] hover:text-[color:var(--gold-dark)] text-xs font-semibold underline"
                        >
                          View
                        </button>
                      </td>
                      <td className="p-3 text-center">
                        <button
                          onClick={() => { setPayFolioId(f.id); setPayAmount(''); setPayMethod('Cash'); setPayRef(''); }}
                          className="flex items-center gap-1 mx-auto text-xs font-bold bg-[color:var(--green)] text-white px-2.5 py-1 rounded hover:bg-[color:var(--green-dark)]"
                        >
                          <DollarSign className="w-3 h-3" />
                          Pay
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className="bg-[color:var(--surface-cream)] border-t border-gray-200">
                <tr>
                  <td colSpan={5} className="p-3 text-right font-bold text-xs text-gray-600">Total Outstanding</td>
                  <td className="p-3 text-right font-bold text-[color:var(--red)] text-sm">
                    {formatCurrency(cityLedgerFolios.reduce((sum, f) => sum + f.balance, 0))}
                  </td>
                  <td colSpan={2} />
                </tr>
              </tfoot>
            </table>
          </div>
        )}

        {viewFolioId && (() => {
          const f = folios.find(fol => fol.id === viewFolioId);
          if (!f) return null;
          const g = guests.find(gt => gt.id === f.guest_id);
          const room = f.room_id ? rooms.find(r => r.id === f.room_id) : null;
          if (!g || !room) return null;
          return (
            <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40" onClick={() => setViewFolioId(null)}>
              <div className="bg-white rounded-lg shadow-2xl max-w-2xl w-full mx-4 max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
                <div className="flex items-center justify-between p-4 border-b border-gray-200 sticky top-0 bg-white z-10">
                  <h2 className="font-bold text-sm text-[color:var(--brand)]">City Ledger — Folio #{f.folio_number}</h2>
                   <button onClick={() => setViewFolioId(null)} className="p-1 hover:bg-[color:var(--surface-cream)] rounded">
                    <X className="w-5 h-5 text-gray-500" />
                  </button>
                </div>
                <div className="p-4">
                  <AccountStatusModal
                    folio={f}
                    guest={g}
                    room={room}
                    onClose={() => setViewFolioId(null)}
                  />
                </div>
              </div>
            </div>
          );
        })()}

        {payFolioId && (() => {
          const f = folios.find(fol => fol.id === payFolioId);
          if (!f) return null;
          const g = guests.find(gt => gt.id === f.guest_id);
          return (
            <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40" onClick={() => setPayFolioId(null)}>
              <div className="bg-white rounded-lg shadow-2xl max-w-md w-full mx-4" onClick={e => e.stopPropagation()}>
                <div className="flex items-center justify-between p-4 border-b border-gray-200">
                  <h2 className="font-bold text-sm text-[color:var(--brand)]">City Ledger Payment</h2>
                   <button onClick={() => setPayFolioId(null)} className="p-1 hover:bg-[color:var(--surface-cream)] rounded">
                    <X className="w-5 h-5 text-gray-500" />
                  </button>
                </div>
                <div className="p-4 space-y-3">
                  <p className="text-xs text-gray-600">
                    Folio #{f.folio_number} — {g ? `${g.firstname} ${g.surname}` : 'Unknown'}
                  </p>
                  <p className="text-sm font-bold text-[color:var(--red)]">
                    Outstanding: {formatCurrency(f.balance)}
                  </p>
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1" htmlFor="companypayments-payment-amount-0">Payment Amount</label>
                    <input id="companypayments-payment-amount-0"
                      type="number"
                      value={payAmount}
                      onChange={e => setPayAmount(e.target.value)}
                      max={f.balance}
                      className="w-full text-sm p-2 border border-gray-300 rounded font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1" htmlFor="companypayments-payment-method-1">Payment Method</label>
                    <select id="companypayments-payment-method-1"
                      value={payMethod}
                      onChange={e => setPayMethod(e.target.value)}
                      className="w-full text-xs p-2 border border-gray-300 rounded"
                    >
                      {paymentMethods.map(m => (
                        <option key={m} value={m}>{m}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1" htmlFor="companypayments-reference-optional-2">Reference (optional)</label>
                    <input id="companypayments-reference-optional-2"
                      type="text"
                      value={payRef}
                      onChange={e => setPayRef(e.target.value)}
                      placeholder="Receipt or transaction ref"
                      className="w-full text-xs p-2 border border-gray-300 rounded"
                    />
                  </div>
                </div>
                <div className="flex justify-end gap-2 p-4 border-t border-gray-200">
                  <button
                    onClick={() => setPayFolioId(null)}
                    className="px-4 py-2 text-xs font-semibold text-gray-600 bg-[color:var(--surface-cream)] rounded hover:bg-[color:var(--surface-cream-2)]"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleCityLedgerPayment}
                    className="flex items-center gap-1.5 px-5 py-2 bg-[color:var(--green)] text-white text-xs font-bold rounded hover:bg-[color:var(--green-dark)]"
                  >
                    <DollarSign className="w-4 h-4" />
                    {Number(payAmount) >= f.balance ? 'SETTLE FULL' : 'RECORD PAYMENT'}
                  </button>
                </div>
              </div>
            </div>
          );
        })()}
      </div>
    );
  }

  return (
    <div className="p-6 max-w-5xl mx-auto space-y-6">
      <div className="border-b border-[color:var(--border-beige-light)] pb-3">
        <h1 className="font-serif font-bold text-2xl text-[color:var(--brand)] flex items-center gap-2">
          <Building2 className="w-6 h-6 text-[color:var(--gold)]" />
          CORPORATE & COMPANY PAYMENTS
        </h1>
        <p className="text-xs text-gray-500 mt-0.5">Record bulk corporate payments and ledger deposits</p>
      </div>

      <form onSubmit={handleSubmit} className="bg-white p-6 rounded-lg border border-[color:var(--border-beige)] shadow-sm space-y-4">
        <h3 className="font-semibold text-xs text-[color:var(--brand)] border-b pb-2">Record Corporate Payment</h3>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1" htmlFor="companypayments-select-existing-company-3">Select Existing Company</label>
            <select id="companypayments-select-existing-company-3"
              value={selectedCompanyId}
              onChange={e => {
                const cid = e.target.value ? Number(e.target.value) : '';
                setSelectedCompanyId(cid);
                if (cid) {
                  const comp = companies.find(c => c.id === cid);
                  if (comp) {
                    setName(comp.name);
                    setContact(comp.contact || '');
                    setPhone(comp.phone || '');
                  }
                }
              }}
              className="w-full text-xs p-2 border border-gray-300 rounded focus:border-[color:var(--gold)]"
            >
              <option value="">-- Create New Corporate Account --</option>
              {companies.map(c => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1" htmlFor="companypayments-company-organization-name-4">Company / Organization Name *</label>
            <input id="companypayments-company-organization-name-4"
              type="text"
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder="Company name"
              className="w-full text-xs p-2 border border-gray-300 rounded"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1" htmlFor="companypayments-contact-person-5">Contact Person</label>
            <input id="companypayments-contact-person-5"
              type="text"
              value={contact}
              onChange={e => setContact(e.target.value)}
              placeholder="Representative name"
              className="w-full text-xs p-2 border border-gray-300 rounded"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1" htmlFor="companypayments-phone-number-6">Phone Number</label>
            <input id="companypayments-phone-number-6"
              type="text"
              value={phone}
              onChange={e => setPhone(e.target.value)}
              placeholder="Contact phone"
              className="w-full text-xs p-2 border border-gray-300 rounded"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1" htmlFor="companypayments-payment-amount-7">Payment Amount (₦) *</label>
            <input id="companypayments-payment-amount-7"
              type="number"
              value={amount}
              onChange={e => setAmount(e.target.value)}
              placeholder="Amount paid"
              className="w-full text-xs font-bold p-2 border border-[color:var(--gold)] rounded bg-[color:var(--surface-cream)]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1" htmlFor="companypayments-payment-method-8">Payment Method</label>
            <select id="companypayments-payment-method-8"
              value={method}
              onChange={e => setMethod(e.target.value)}
              className="w-full text-xs p-2 border border-gray-300 rounded"
            >
              {paymentMethods.map(m => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1" htmlFor="companypayments-reference-cheque-no-9">Reference / Cheque No.</label>
            <input id="companypayments-reference-cheque-no-9"
              type="text"
              value={reference}
              onChange={e => setReference(e.target.value)}
              placeholder="Transaction ref or cheque number"
              className="w-full text-xs p-2 border border-gray-300 rounded"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1" htmlFor="companypayments-apply-payment-directly-to-gu-10">Apply Payment directly to Guest Folio (Optional)</label>
              <select id="companypayments-apply-payment-directly-to-gu-10"
              value={folioId}
              onChange={e => setFolioId(e.target.value ? Number(e.target.value) : '')}
              className="w-full text-xs p-2 border border-gray-300 rounded"
            >
              <option value="">-- Do Not Apply To Folio --</option>
              {payableFolios.map(f => {
                const g = guests.find(gt => gt.id === f.guest_id);
                return (
                  <option key={f.id} value={f.id}>
                    Folio #{f.folio_number} — {g ? `${g.firstname} ${g.surname}` : ''} ({formatCurrency(f.balance)})
                  </option>
                );
              })}
            </select>
          </div>
        </div>

        <div className="flex justify-end pt-3">
          <button
            type="submit"
            className="flex items-center gap-1.5 px-6 py-2.5 bg-[color:var(--brand)] text-white text-xs font-bold rounded shadow hover:bg-[color:var(--brand-dark)]"
          >
            <CheckCircle2 className="w-4 h-4" />
            RECORD CORPORATE PAYMENT
          </button>
        </div>
      </form>

      {/* Directory Table */}
      <div className="bg-white rounded-lg border border-[color:var(--border-beige)] shadow-sm overflow-hidden space-y-2 p-4">
        <h3 className="font-semibold text-xs text-[color:var(--brand)]">Corporate Account Directory</h3>
        <table className="w-full text-xs text-left border-collapse">
          <thead className="sticky top-0 z-10 bg-[color:var(--brand)] text-white">
            <tr>
              <th className="p-2.5">Company Name</th>
              <th className="p-2.5">Contact Person</th>
              <th className="p-2.5">Phone</th>
            </tr>
          </thead>
          <tbody>
            {companies.length === 0 ? (
              <tr>
                <td colSpan={3} className="p-6 text-center text-gray-500">
                  No company records added yet.
                </td>
              </tr>
            ) : (
              companies.map(c => (
                <tr key={c.id} className="border-t border-gray-100 hover:bg-[color:var(--surface-cream)]">
                  <td className="p-2.5 font-bold text-[color:var(--brand)]">{c.name}</td>
                  <td className="p-2.5">{c.contact || '-'}</td>
                  <td className="p-2.5">{c.phone || '-'}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

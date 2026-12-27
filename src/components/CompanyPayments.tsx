import React, { useMemo, useState } from 'react';
import { Building2, CheckCircle2, DollarSign, Receipt, X } from 'lucide-react';
import type { Company, Folio, FolioCharge, Payment } from '../types';
import { formatCurrency, getPaymentMethods, todayStr } from '../lib/storage';
import {
  buildLedgerIndexes,
  folioOutstanding,
  getCityLedgerFolios,
  getCompanyCredit,
  getCompanySummaries,
  planBulkClear,
  planReceiptAllocation
} from '../lib/cityLedger';
import type { BulkClearItem } from '../lib/cityLedger';
import { AccountStatusModal } from './AccountStatusModal';
import { BulkClearModal, type BulkClearPayload } from './BulkClearModal';
import { useDataStore } from '../store/dataStore';
import { useUIStore } from '../store/uiStore';
import { Button, Card, Field, StatTile } from './ui';

export interface CompanyPaymentPayload {
  companyId: number | null;
  name: string;
  contact?: string;
  phone?: string;
  amount: number;
  method: string;
  reference: string;
  folioId?: number | null;
  createCompany?: boolean;
  autoAllocate?: boolean;
}

export interface BulkClearRequest extends BulkClearPayload {
  items: BulkClearItem[];
}

interface CompanyPaymentsProps {
  viewMode: 'company-payments' | 'city-ledger';
  isAdmin?: boolean;
  onAddCompanyPayment: (payload: CompanyPaymentPayload) => void;
  onAssignFolioCompany?: (folioId: number, companyId: number | null) => void;
  onBulkClearCityLedger?: (request: BulkClearRequest) => void;
}

const ReceiptForm: React.FC<{
  companies: Company[];
  folios: Folio[];
  charges: FolioCharge[];
  payments: Payment[];
  allowFolioOverride: boolean;
  heading: string;
  onSubmit: (payload: CompanyPaymentPayload) => void;
}> = ({ companies, folios, charges, payments, allowFolioOverride, heading, onSubmit }) => {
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

  const companyId = selectedCompanyId ? Number(selectedCompanyId) : null;
  const numericAmount = Number(amount) || 0;
  const asOf = todayStr();

  const indexes = useMemo(() => buildLedgerIndexes(charges, payments), [charges, payments]);

  const allocationPlan = useMemo(
    () => (companyId && numericAmount > 0 && !folioId
      ? planReceiptAllocation({ companyId, amount: numericAmount, folios, charges, payments, throughDate: asOf, indexes })
      : null),
    [companyId, numericAmount, folioId, folios, charges, payments, asOf, indexes]
  );
  const credit = companyId ? getCompanyCredit(companyId, payments) : 0;

  const payableFolios = useMemo(() => folios
    .filter(f => f.status === 'ACTIVE' || f.status === 'CHECKED_OUT')
    .map(f => ({ folio: f, outstanding: folioOutstanding(f, charges, payments, asOf, indexes) }))
    .filter(e => e.outstanding > 0)
    .sort((a, b) => (a.folio.arrival_date || '').localeCompare(b.folio.arrival_date || '')),
    [folios, charges, payments, asOf, indexes]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (numericAmount <= 0) {
      showToast('Please enter a valid payment amount.', 'error');
      return;
    }
    if (!companyId && !name.trim()) {
      showToast('Please choose or enter a company name.', 'error');
      return;
    }
    onSubmit({
      companyId,
      name: name.trim(),
      contact,
      phone,
      amount: numericAmount,
      method,
      reference,
      folioId: folioId ? Number(folioId) : null,
      createCompany: !companyId && !!name.trim(),
      autoAllocate: !folioId
    });
    setName('');
    setContact('');
    setPhone('');
    setAmount('');
    setReference('');
    setFolioId('');
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[color:var(--border-subtle)] pb-3">
        <h3 className="text-sm font-bold text-[color:var(--text-primary)]">{heading}</h3>
        <span className="text-[11px] text-[color:var(--text-tertiary)]">
          Surplus receipts are held as credit on the company account
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Field label="Select Existing Company" htmlFor="companypayments-select-existing-company-3">
          <select id="companypayments-select-existing-company-3"
            className="ui-input"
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
          >
            <option value="">-- Create New Corporate Account --</option>
            {companies.map(c => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </Field>

        <Field label="Company / Organization Name" htmlFor="companypayments-company-organization-name-4" required={!companyId}>
          <input id="companypayments-company-organization-name-4" type="text" className="ui-input"
            value={name} onChange={e => setName(e.target.value)} placeholder="Company name" />
        </Field>

        <Field label="Contact Person" htmlFor="companypayments-contact-person-5">
          <input id="companypayments-contact-person-5" type="text" className="ui-input"
            value={contact} onChange={e => setContact(e.target.value)} placeholder="Representative name" />
        </Field>

        <Field label="Phone Number" htmlFor="companypayments-phone-number-6">
          <input id="companypayments-phone-number-6" type="text" className="ui-input"
            value={phone} onChange={e => setPhone(e.target.value)} placeholder="Contact phone" />
        </Field>

        <Field label="Payment Amount (₦)" htmlFor="companypayments-payment-amount-7" required>
          <input id="companypayments-payment-amount-7" type="number" min="0" step="0.01" className="ui-input font-bold"
            value={amount} onChange={e => setAmount(e.target.value)} placeholder="Amount paid" />
        </Field>

        <Field label="Payment Method" htmlFor="companypayments-payment-method-8">
          <select id="companypayments-payment-method-8" className="ui-input"
            value={method} onChange={e => setMethod(e.target.value)}>
            {paymentMethods.map(m => <option key={m} value={m}>{m}</option>)}
          </select>
        </Field>

        <Field label="Reference / Cheque No." htmlFor="companypayments-reference-cheque-no-9">
          <input id="companypayments-reference-cheque-no-9" type="text" className="ui-input"
            value={reference} onChange={e => setReference(e.target.value)} placeholder="Transaction ref or cheque number" />
        </Field>

        {allowFolioOverride && (
          <Field label="Apply to a Specific Folio (Optional)" htmlFor="companypayments-apply-payment-directly-to-gu-10">
            <select id="companypayments-apply-payment-directly-to-gu-10" className="ui-input"
              value={folioId} onChange={e => setFolioId(e.target.value ? Number(e.target.value) : '')}>
              <option value="">-- Auto-allocate across company folios (FIFO) --</option>
              {payableFolios.map(({ folio, outstanding }) => (
                <option key={folio.id} value={folio.id}>
                  Folio #{folio.folio_number} — {formatCurrency(outstanding)}
                </option>
              ))}
            </select>
          </Field>
        )}
      </div>

      {credit > 0 && (
        <div className="rounded-[var(--radius-md)] border border-[color:var(--border-subtle)] bg-[color:var(--surface-subtle)] px-3 py-2 text-[11px] text-[color:var(--text-secondary)]">
          {formatCurrency(credit)} on-account credit available for {name || 'this company'} — automatically applied to future check-ins.
        </div>
      )}

      {allocationPlan && (
        <div className="rounded-[var(--radius-md)] border border-[color:var(--border-subtle)] bg-[color:var(--surface-subtle)] p-3 space-y-1.5 text-[11px]">
          <div className="font-semibold text-[color:var(--text-primary)]">
            Auto-allocation preview (oldest folios first): {formatCurrency(allocationPlan.applied)} across {allocationPlan.allocations.length} folio{allocationPlan.allocations.length !== 1 ? 's' : ''}
          </div>
          {allocationPlan.allocations.length > 0 && (
            <ul className="space-y-0.5 text-[color:var(--text-secondary)]">
              {allocationPlan.allocations.map(a => (
                <li key={a.folioId} className="flex justify-between">
                  <span>Folio #{a.folioNumber}</span>
                  <span className="tabular-nums">{formatCurrency(a.amount)}</span>
                </li>
              ))}
            </ul>
          )}
          {allocationPlan.unallocated > 0 && (
            <div className="text-[color:var(--text-secondary)]">
              {formatCurrency(allocationPlan.unallocated)} will be held as on-account credit.
            </div>
          )}
        </div>
      )}

      <div className="flex justify-end pt-1">
        <Button type="submit" className="gap-1.5 px-5 py-2">
          <CheckCircle2 className="w-4 h-4" />
          RECORD CORPORATE PAYMENT
        </Button>
      </div>
    </form>
  );
};

export const CompanyPayments: React.FC<CompanyPaymentsProps> = ({
  viewMode,
  isAdmin = false,
  onAddCompanyPayment,
  onAssignFolioCompany,
  onBulkClearCityLedger
}) => {
  const companies = useDataStore(s => s.companies);
  const folios = useDataStore(s => s.folios);
  const guests = useDataStore(s => s.guests);
  const charges = useDataStore(s => s.charges);
  const payments = useDataStore(s => s.payments);
  const rooms = useDataStore(s => s.rooms);
  const showToast = useUIStore(s => s.showToast);
  const paymentMethods = getPaymentMethods();
  const asOf = todayStr();

  const [companyFilter, setCompanyFilter] = useState<number | 'all' | 'unassigned'>('all');
  const [selectedFolioIds, setSelectedFolioIds] = useState<number[]>([]);
  const [bulkClearOpen, setBulkClearOpen] = useState(false);
  const [viewFolioId, setViewFolioId] = useState<number | null>(null);
  const [payFolioId, setPayFolioId] = useState<number | null>(null);
  const [payAmount, setPayAmount] = useState<number | string>('');
  const [payMethod, setPayMethod] = useState('Cash');
  const [payRef, setPayRef] = useState('');

  const indexes = useMemo(() => buildLedgerIndexes(charges, payments), [charges, payments]);
  const allLedgerFolios = useMemo(
    () => getCityLedgerFolios({ folios, charges, payments, throughDate: asOf, indexes }),
    [folios, charges, payments, asOf, indexes]
  );
  const summaries = useMemo(
    () => getCompanySummaries({ companies, folios, charges, payments, throughDate: asOf, indexes }),
    [companies, folios, charges, payments, asOf, indexes]
  );
  const visibleFolios = allLedgerFolios.filter(entry =>
    companyFilter === 'all'
      ? true
      : companyFilter === 'unassigned'
        ? !entry.folio.company_id
        : entry.folio.company_id === companyFilter
  );
  const totalOutstanding = allLedgerFolios.reduce((sum, e) => sum + e.outstanding, 0);
  const totalCredits = summaries.reduce((sum, s) => sum + s.credit, 0);
  const bulkItems = useMemo(() => planBulkClear({
    folioIds: selectedFolioIds,
    folios,
    charges,
    payments,
    throughDate: asOf,
    indexes
  }), [selectedFolioIds, folios, charges, payments, asOf, indexes]);
  const visibleIds = visibleFolios.map(e => e.folio.id);
  const allVisibleSelected = visibleIds.length > 0 && visibleIds.every(id => selectedFolioIds.includes(id));

  const changeFilter = (next: number | 'all' | 'unassigned') => {
    setCompanyFilter(next);
    const allowed = allLedgerFolios
      .filter(e => next === 'all'
        ? true
        : next === 'unassigned'
          ? !e.folio.company_id
          : e.folio.company_id === next)
      .map(e => e.folio.id);
    setSelectedFolioIds(prev => prev.filter(id => allowed.includes(id)));
  };

  const toggleFolio = (id: number) => {
    setSelectedFolioIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  };

  const toggleAllVisible = () => {
    setSelectedFolioIds(prev => allVisibleSelected
      ? prev.filter(id => !visibleIds.includes(id))
      : Array.from(new Set([...prev, ...visibleIds])));
  };

  const handleCityLedgerPayment = () => {
    if (!payFolioId || !payAmount || Number(payAmount) <= 0) {
      showToast('Please enter a valid payment amount.', 'error');
      return;
    }
    const entry = allLedgerFolios.find(e => e.folio.id === payFolioId);
    if (!entry) return;
    const payAmt = Math.min(Number(payAmount), entry.outstanding);
    onAddCompanyPayment({
      companyId: entry.folio.company_id ?? null,
      name: '',
      createCompany: false,
      autoAllocate: false,
      folioId: payFolioId,
      amount: payAmt,
      method: payMethod,
      reference: payRef || `CL-${entry.folio.folio_number}-${Date.now()}`
    });
    setPayFolioId(null);
    setPayAmount('');
    setPayMethod('Cash');
    setPayRef('');
  };

  if (viewMode === 'city-ledger') {
    return (
      <div className="p-6 max-w-6xl mx-auto space-y-6">
        <div className="border-b border-[color:var(--border-subtle)] pb-3">
          <h1 className="flex items-center gap-2 text-xl font-bold text-[color:var(--text-primary)]">
            <Receipt className="w-5 h-5 text-[color:var(--accent-soft-fg)]" />
            City Ledger
          </h1>
          <p className="mt-0.5 text-xs text-[color:var(--text-tertiary)]">
            Corporate accounts and unpaid checked-out folios — {allLedgerFolios.length} folio{allLedgerFolios.length !== 1 ? 's' : ''} outstanding
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <StatTile label="Outstanding Folios" value={formatCurrency(totalOutstanding)} icon={<Receipt className="w-4 h-4" />} />
          <StatTile label="Company Credits on Account" value={formatCurrency(totalCredits)} icon={<DollarSign className="w-4 h-4" />} />
          <StatTile label="Outstanding Folio Count" value={allLedgerFolios.length} icon={<Building2 className="w-4 h-4" />} />
        </div>

        <Card padded={false}>
          <div className="flex items-center justify-between border-b border-[color:var(--border-subtle)] px-5 py-3">
            <h3 className="text-sm font-bold text-[color:var(--text-primary)]">Company Accounts</h3>
            <span className="text-[11px] text-[color:var(--text-tertiary)]">Net balance = outstanding − credit</span>
          </div>
          <div className="max-h-[32vh] overflow-auto">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 z-10 bg-[color:var(--surface-subtle)]">
                <tr>
                  <th className="p-3">Company</th>
                  <th className="p-3">Contact</th>
                  <th className="p-3 text-right">Folios</th>
                  <th className="p-3 text-right">Outstanding</th>
                  <th className="p-3 text-right">On-Account Credit</th>
                  <th className="p-3 text-right">Net Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[color:var(--border-subtle)]">
                {summaries.length === 0 ? (
                  <tr><td colSpan={6} className="p-6 text-center text-[color:var(--text-tertiary)]">No corporate accounts yet.</td></tr>
                ) : summaries.map(s => (
                  <tr
                    key={s.company.id}
                    onClick={() => changeFilter(companyFilter === s.company.id ? 'all' : s.company.id)}
                    className={`cursor-pointer hover:bg-[color:var(--surface-hover)] ${companyFilter === s.company.id ? 'bg-[color:var(--surface-hover)]' : ''}`}
                  >
                    <td className="p-3 font-semibold text-[color:var(--text-primary)]">{s.company.name}</td>
                    <td className="p-3 text-[color:var(--text-secondary)]">{s.company.contact || '-'}</td>
                    <td className="p-3 text-right tabular-nums">{s.folios.length}</td>
                    <td className="p-3 text-right tabular-nums">{formatCurrency(s.outstanding)}</td>
                    <td className="p-3 text-right tabular-nums">{formatCurrency(s.credit)}</td>
                    <td className={`p-3 text-right font-bold tabular-nums ${s.netBalance > 0 ? 'text-[color:var(--red)]' : 'text-[color:var(--green)]'}`}>
                      {s.netBalance < 0 ? `-${formatCurrency(Math.abs(s.netBalance))}` : formatCurrency(s.netBalance)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <Card>
          <ReceiptForm
            companies={companies}
            folios={folios}
            charges={charges}
            payments={payments}
            allowFolioOverride={false}
            heading="Record Company Receipt (auto-allocated FIFO)"
            onSubmit={onAddCompanyPayment}
          />
        </Card>

        <Card padded={false}>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[color:var(--border-subtle)] px-5 py-3">
            <h3 className="text-sm font-bold text-[color:var(--text-primary)]">Outstanding Folios</h3>
            <div className="flex flex-wrap gap-1.5 text-[11px]">
              <Button size="sm" variant={companyFilter === 'all' ? 'primary' : 'secondary'} onClick={() => changeFilter('all')}>All</Button>
              <Button size="sm" variant={companyFilter === 'unassigned' ? 'primary' : 'secondary'} onClick={() => changeFilter('unassigned')}>Unassigned</Button>
              {companyFilter !== 'all' && companyFilter !== 'unassigned' && (
                <Button size="sm" variant="ghost" onClick={() => changeFilter('all')}>
                  {companies.find(c => c.id === companyFilter)?.name} ×
                </Button>
              )}
              {onBulkClearCityLedger && (
                <Button size="sm" variant="success" disabled={bulkItems.length === 0} onClick={() => setBulkClearOpen(true)}>
                  Bulk Clear{bulkItems.length > 0 ? ` (${bulkItems.length})` : ''}
                </Button>
              )}
            </div>
          </div>
          <div className="max-h-[55vh] overflow-auto">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 z-10 bg-[color:var(--brand)] text-white">
                <tr>
                  <th className="p-3 w-8">
                    <input type="checkbox" aria-label="Select all visible folios" checked={allVisibleSelected}
                      disabled={visibleIds.length === 0 || !onBulkClearCityLedger} onChange={toggleAllVisible} />
                  </th>
                  <th className="p-3">Guest Name</th>
                  <th className="p-3">Room</th>
                  <th className="p-3">Folio #</th>
                  <th className="p-3">Company Account</th>
                  <th className="p-3">Check In</th>
                  <th className="p-3">Check Out</th>
                  <th className="p-3 text-right">Outstanding</th>
                  <th className="p-3 text-center">Statement</th>
                  <th className="p-3 text-center">Pay</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[color:var(--border-subtle)]">
                {visibleFolios.length === 0 ? (
                  <tr><td colSpan={10} className="p-10 text-center text-[color:var(--text-tertiary)]">No outstanding city ledger entries.</td></tr>
                ) : visibleFolios.map(({ folio, outstanding }) => {
                  const g = guests.find(gt => gt.id === folio.guest_id);
                  const room = folio.room_id ? rooms.find(r => r.id === folio.room_id) : null;
                  const company = companies.find(c => c.id === folio.company_id);
                  return (
                    <tr key={folio.id} className="hover:bg-[color:var(--surface-hover)]">
                      <td className="p-3">
                        <input type="checkbox" aria-label={`Select Folio #${folio.folio_number}`}
                          disabled={!onBulkClearCityLedger}
                          checked={selectedFolioIds.includes(folio.id)} onChange={() => toggleFolio(folio.id)} />
                      </td>
                      <td className="p-3 font-semibold text-[color:var(--text-primary)]">
                        {g ? `${g.surname}, ${g.firstname}` : 'Unknown'}
                      </td>
                      <td className="p-3">{room?.room_number ?? '-'}</td>
                      <td className="p-3 font-mono">{folio.folio_number}</td>
                      <td className="p-3">
                        {company ? (
                          <span className="text-[color:var(--text-primary)]">{company.name}</span>
                        ) : onAssignFolioCompany ? (
                          <select
                            aria-label={`Assign company for Folio #${folio.folio_number}`}
                            value=""
                            onChange={e => {
                              if (e.target.value) onAssignFolioCompany(folio.id, Number(e.target.value));
                            }}
                            className="ui-input !w-auto !py-0.5 !text-[11px]"
                          >
                            <option value="">Assign company…</option>
                            {companies.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                          </select>
                        ) : (
                          <span className="text-[color:var(--text-tertiary)]">Unassigned</span>
                        )}
                      </td>
                      <td className="p-3 text-[color:var(--text-tertiary)]">{folio.arrival_date}</td>
                      <td className="p-3 text-[color:var(--text-tertiary)]">{folio.departure_date || '-'}</td>
                      <td className="p-3 text-right font-bold tabular-nums text-[color:var(--red)]">{formatCurrency(outstanding)}</td>
                      <td className="p-3 text-center">
                        <button
                          onClick={() => setViewFolioId(folio.id)}
                          className="text-[color:var(--accent-soft-fg)] hover:underline text-xs font-semibold"
                        >
                          View
                        </button>
                      </td>
                      <td className="p-3 text-center">
                        <button
                          onClick={() => { setPayFolioId(folio.id); setPayAmount(String(outstanding)); setPayMethod('Cash'); setPayRef(''); }}
                          className="inline-flex items-center gap-1 mx-auto text-xs font-bold bg-[color:var(--green)] text-white px-2.5 py-1 rounded hover:bg-[color:var(--green-dark)]"
                        >
                          <DollarSign className="w-3 h-3" />
                          Pay
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className="bg-[color:var(--surface-subtle)] border-t border-[color:var(--border-subtle)]">
                <tr>
                  <td colSpan={7} className="p-3 text-right text-xs font-semibold text-[color:var(--text-secondary)]">Total Outstanding (shown)</td>
                  <td className="p-3 text-right font-bold tabular-nums text-[color:var(--red)]">
                    {formatCurrency(visibleFolios.reduce((sum, e) => sum + e.outstanding, 0))}
                  </td>
                  <td colSpan={2} />
                </tr>
              </tfoot>
            </table>
          </div>
        </Card>

        {viewFolioId && (() => {
          const f = folios.find(fol => fol.id === viewFolioId);
          if (!f) return null;
          const g = guests.find(gt => gt.id === f.guest_id);
          const room = f.room_id ? rooms.find(r => r.id === f.room_id) : null;
          if (!g || !room) return null;
          return (
            <div className="overlay-scroll desktop-scrollbar fixed inset-0 z-[100] flex items-center justify-center bg-black/40" onClick={() => setViewFolioId(null)}>
              <div className="bg-white rounded-lg shadow-2xl max-w-2xl w-full mx-4 max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
                <div className="flex items-center justify-between p-4 border-b border-gray-200 sticky top-0 bg-white z-10">
                  <h2 className="font-bold text-sm text-[color:var(--brand)]">City Ledger — Folio #{f.folio_number}</h2>
                  <button onClick={() => setViewFolioId(null)} className="p-1 hover:bg-[color:var(--surface-cream)] rounded" aria-label="Close statement">
                    <X className="w-5 h-5 text-gray-500" />
                  </button>
                </div>
                <div className="p-4">
                  <AccountStatusModal folio={f} guest={g} room={room} onClose={() => setViewFolioId(null)} />
                </div>
              </div>
            </div>
          );
        })()}

        {payFolioId && (() => {
          const entry = allLedgerFolios.find(e => e.folio.id === payFolioId);
          if (!entry) return null;
          const f = entry.folio;
          const g = guests.find(gt => gt.id === f.guest_id);
          const company = companies.find(c => c.id === f.company_id);
          return (
            <div className="overlay-scroll desktop-scrollbar fixed inset-0 z-[100] flex items-center justify-center bg-black/40" onClick={() => setPayFolioId(null)}>
              <div className="bg-white rounded-lg shadow-2xl max-w-md w-full mx-4" onClick={e => e.stopPropagation()}>
                <div className="flex items-center justify-between p-4 border-b border-gray-200">
                  <h2 className="font-bold text-sm text-[color:var(--brand)]">City Ledger Payment</h2>
                  <button onClick={() => setPayFolioId(null)} className="p-1 hover:bg-[color:var(--surface-cream)] rounded" aria-label="Close payment">
                    <X className="w-5 h-5 text-gray-500" />
                  </button>
                </div>
                <div className="p-4 space-y-3">
                  <p className="text-xs text-gray-600">
                    Folio #{f.folio_number} — {g ? `${g.firstname} ${g.surname}` : 'Unknown'}
                    {company ? ` · ${company.name}` : ''}
                  </p>
                  <p className="text-sm font-bold text-[color:var(--red)]">
                    Outstanding: {formatCurrency(entry.outstanding)}
                  </p>
                  <Field label="Payment Amount" htmlFor="companypayments-payment-amount-0">
                    <input id="companypayments-payment-amount-0" type="number" min="0" max={entry.outstanding}
                      className="ui-input font-bold" value={payAmount} onChange={e => setPayAmount(e.target.value)} />
                  </Field>
                  <Field label="Payment Method" htmlFor="companypayments-payment-method-1">
                    <select id="companypayments-payment-method-1" className="ui-input"
                      value={payMethod} onChange={e => setPayMethod(e.target.value)}>
                      {paymentMethods.map(m => <option key={m} value={m}>{m}</option>)}
                    </select>
                  </Field>
                  <Field label="Reference (optional)" htmlFor="companypayments-reference-optional-2">
                    <input id="companypayments-reference-optional-2" type="text" className="ui-input"
                      value={payRef} onChange={e => setPayRef(e.target.value)} placeholder="Receipt or transaction ref" />
                  </Field>
                </div>
                <div className="flex justify-end gap-2 p-4 border-t border-gray-200">
                  <Button variant="secondary" onClick={() => setPayFolioId(null)}>Cancel</Button>
                  <Button variant="success" onClick={handleCityLedgerPayment} className="gap-1.5">
                    <DollarSign className="w-4 h-4" />
                    {Number(payAmount) >= entry.outstanding ? 'SETTLE FULL' : 'RECORD PAYMENT'}
                  </Button>
                </div>
              </div>
            </div>
          );
        })()}

        {bulkClearOpen && onBulkClearCityLedger && (
          <BulkClearModal
            items={bulkItems}
            companies={companies}
            isAdmin={isAdmin}
            onClose={() => setBulkClearOpen(false)}
            onConfirm={payload => {
              onBulkClearCityLedger({ ...payload, items: bulkItems });
              setBulkClearOpen(false);
              setSelectedFolioIds([]);
            }}
          />
        )}
      </div>
    );
  }

  return (
    <div className="p-6 max-w-5xl mx-auto space-y-6">
      <div className="border-b border-[color:var(--border-subtle)] pb-3">
        <h1 className="flex items-center gap-2 text-xl font-bold text-[color:var(--text-primary)]">
          <Building2 className="w-5 h-5 text-[color:var(--accent-soft-fg)]" />
          Corporate & Company Payments
        </h1>
        <p className="mt-0.5 text-xs text-[color:var(--text-tertiary)]">
          Record bulk corporate receipts — automatically allocated FIFO across company folios
        </p>
      </div>

      <Card>
        <ReceiptForm
          companies={companies}
          folios={folios}
          charges={charges}
          payments={payments}
          allowFolioOverride={true}
          heading="Record Corporate Payment"
          onSubmit={onAddCompanyPayment}
        />
      </Card>

      <Card padded={false}>
        <div className="border-b border-[color:var(--border-subtle)] px-5 py-3">
          <h3 className="text-sm font-bold text-[color:var(--text-primary)]">Corporate Account Directory</h3>
        </div>
        <table className="w-full text-left text-xs">
          <thead className="sticky top-0 z-10 bg-[color:var(--surface-subtle)]">
            <tr>
              <th className="p-2.5">Company Name</th>
              <th className="p-2.5">Contact Person</th>
              <th className="p-2.5">Phone</th>
              <th className="p-2.5 text-right">Outstanding</th>
              <th className="p-2.5 text-right">On-Account Credit</th>
              <th className="p-2.5 text-right">Net Balance</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[color:var(--border-subtle)]">
            {summaries.length === 0 ? (
              <tr><td colSpan={6} className="p-6 text-center text-[color:var(--text-tertiary)]">No company records added yet.</td></tr>
            ) : summaries.map(s => (
              <tr key={s.company.id} className="hover:bg-[color:var(--surface-hover)]">
                <td className="p-2.5 font-semibold text-[color:var(--text-primary)]">{s.company.name}</td>
                <td className="p-2.5 text-[color:var(--text-secondary)]">{s.company.contact || '-'}</td>
                <td className="p-2.5 text-[color:var(--text-secondary)]">{s.company.phone || '-'}</td>
                <td className="p-2.5 text-right tabular-nums">{formatCurrency(s.outstanding)}</td>
                <td className="p-2.5 text-right tabular-nums">{formatCurrency(s.credit)}</td>
                <td className={`p-2.5 text-right font-bold tabular-nums ${s.netBalance > 0 ? 'text-[color:var(--red)]' : 'text-[color:var(--green)]'}`}>
                  {s.netBalance < 0 ? `-${formatCurrency(Math.abs(s.netBalance))}` : formatCurrency(s.netBalance)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
};

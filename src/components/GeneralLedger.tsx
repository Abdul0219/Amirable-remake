import React, { useState } from 'react';
import { BookOpen, Plus, CheckCircle2 } from 'lucide-react';
import { ChartOfAccount, GLTransaction } from '../types';
import { formatCurrency, todayStr } from '../lib/storage';
import { useDataStore } from '../store/dataStore';
import { useUIStore } from '../store/uiStore';

interface GeneralLedgerProps {}

export const GeneralLedger: React.FC<GeneralLedgerProps> = () => {
  const accounts = useDataStore(s => s.accounts);
  const transactions = useDataStore(s => s.transactions);
  const showToast = useUIStore(s => s.showToast);

  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [accType, setAccType] = useState('ASSET');

  const [date, setDate] = useState(todayStr());
  const [desc, setDesc] = useState('');
  const [debit, setDebit] = useState(accounts[0]?.code || '');
  const [credit, setCredit] = useState(accounts[1]?.code || '');
  const [amount, setAmount] = useState<number | string>('');

  const handleAddAccountSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim() || !name.trim()) {
      showToast('Please enter account code and name.', 'error');
      return;
    }

    useDataStore.getState().addAccount({
      code: code.trim(),
      name: name.trim(),
      type: accType
    });
    showToast(`Account ${code.trim()} created.`, 'success');

    setCode('');
    setName('');
  };

  const handlePostTxSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!desc.trim() || !amount || Number(amount) <= 0) {
      showToast('Please enter description and valid amount.', 'error');
      return;
    }

    if (debit === credit) {
      showToast('Debit and Credit accounts must be different.', 'error');
      return;
    }

    useDataStore.getState().addTransaction({
      id: Date.now(),
      account_code: debit,
      amount: Number(amount),
      description: desc.trim(),
      debit,
      credit,
      transaction_date: date
    });
    showToast(`Journal entry posted: ${formatCurrency(Number(amount))}`, 'success');

    setDesc('');
    setAmount('');
  };

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      <div className="border-b border-[color:var(--border-beige-light)] pb-3">
        <h1 className="font-serif font-bold text-2xl text-[color:var(--brand)] flex items-center gap-2">
          <BookOpen className="w-6 h-6 text-[color:var(--gold)]" />
          GENERAL LEDGER & CHART OF ACCOUNTS
        </h1>
        <p className="text-xs text-gray-500 mt-0.5">Manage accounting accounts and post manual journal entries</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Post Journal Entry */}
        <form onSubmit={handlePostTxSubmit} className="bg-white p-5 rounded-lg border border-[color:var(--border-beige)] shadow-sm space-y-3 text-xs">
          <h3 className="font-semibold text-xs text-[color:var(--brand)] border-b pb-1">Post Journal Entry</h3>

          <div>
            <label className="block font-semibold text-gray-700 mb-1">Transaction Date</label>
            <input
              type="date"
              value={date}
              onChange={e => setDate(e.target.value)}
              className="w-full p-2 border border-gray-300 rounded"
            />
          </div>

          <div>
            <label className="block font-semibold text-gray-700 mb-1">Description *</label>
            <input
              type="text"
              value={desc}
              onChange={e => setDesc(e.target.value)}
              placeholder="e.g. Petty cash replenishment"
              className="w-full p-2 border border-gray-300 rounded"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block font-semibold text-gray-700 mb-1">Debit Account</label>
              <select
                value={debit}
                onChange={e => setDebit(e.target.value)}
                className="w-full p-2 border border-gray-300 rounded"
              >
                {accounts.map(a => (
                  <option key={a.code} value={a.code}>{a.code} — {a.name}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-gray-700 mb-1">Credit Account</label>
              <select
                value={credit}
                onChange={e => setCredit(e.target.value)}
                className="w-full p-2 border border-gray-300 rounded"
              >
                {accounts.map(a => (
                  <option key={a.code} value={a.code}>{a.code} — {a.name}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block font-semibold text-gray-700 mb-1">Amount (â‚¦) *</label>
            <input
              type="number"
              value={amount}
              onChange={e => setAmount(e.target.value)}
              className="w-full p-2 border border-gray-300 rounded font-bold"
            />
          </div>

          <button
            type="submit"
            className="w-full py-2 bg-[color:var(--brand)] text-white font-bold rounded shadow hover:bg-[color:var(--brand-dark)]"
          >
            POST JOURNAL ENTRY
          </button>
        </form>

        {/* Add Account Form */}
        <form onSubmit={handleAddAccountSubmit} className="bg-white p-5 rounded-lg border border-[color:var(--border-beige)] shadow-sm space-y-3 text-xs">
          <h3 className="font-semibold text-xs text-[color:var(--brand)] border-b pb-1">Create GL Account</h3>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block font-semibold text-gray-700 mb-1">Account Code *</label>
              <input
                type="text"
                value={code}
                onChange={e => setCode(e.target.value)}
                placeholder="e.g. 1206"
                className="w-full p-2 border border-gray-300 rounded font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-gray-700 mb-1">Type</label>
              <select
                value={accType}
                onChange={e => setAccType(e.target.value)}
                className="w-full p-2 border border-gray-300 rounded"
              >
                <option value="ASSET">ASSET</option>
                <option value="LIABILITY">LIABILITY</option>
                <option value="EQUITY">EQUITY</option>
                <option value="REVENUE">REVENUE</option>
                <option value="EXPENSE">EXPENSE</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block font-semibold text-gray-700 mb-1">Account Name *</label>
            <input
              type="text"
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder="e.g. Laundry Revenue Account"
              className="w-full p-2 border border-gray-300 rounded"
            />
          </div>

          <button
            type="submit"
            className="w-full py-2 bg-[color:var(--green)] text-white font-bold rounded shadow hover:bg-[color:var(--green-dark)]"
          >
            ADD ACCOUNT TO CHART
          </button>
        </form>
      </div>

      {/* Accounts Directory */}
      <div className="bg-white rounded-lg border border-[color:var(--border-beige)] shadow-sm overflow-hidden p-4 space-y-2">
        <h3 className="font-semibold text-xs text-[color:var(--brand)]">Chart of Accounts Directory</h3>
        <table className="w-full text-xs text-left">
          <thead className="bg-[color:var(--brand)] text-white">
            <tr>
              <th className="p-2.5">Code</th>
              <th className="p-2.5">Account Name</th>
              <th className="p-2.5">Type</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {accounts.map(a => (
              <tr key={a.code} className="hover:bg-[color:var(--surface-cream)]">
                <td className="p-2.5 font-mono font-bold text-[color:var(--brand)]">{a.code}</td>
                <td className="p-2.5 font-medium">{a.name}</td>
                <td className="p-2.5">{a.type || 'ASSET'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

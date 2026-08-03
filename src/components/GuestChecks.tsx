import React, { useState } from 'react';
import { FileCheck, Search, Eye } from 'lucide-react';
import { formatCurrency } from '../lib/storage';
import { useDataStore } from '../store/dataStore';

interface GuestChecksProps {
  onSelectFolio: (folioId: number) => void;
}

export const GuestChecks: React.FC<GuestChecksProps> = ({ onSelectFolio }) => {
  const folios = useDataStore(s => s.folios);
  const guests = useDataStore(s => s.guests);
  const rooms = useDataStore(s => s.rooms);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'CHECKED_OUT'>('ALL');

  const filteredFolios = folios.filter(f => {
    const g = guests.find(gt => gt.id === f.guest_id);
    const r = rooms.find(rm => rm.id === f.room_id);
    const q = search.toLowerCase();

    const matchesStatus = statusFilter === 'ALL' || f.status === statusFilter;
    const matchesSearch =
      !q ||
      f.folio_number.toLowerCase().includes(q) ||
      (g && (g.firstname.toLowerCase().includes(q) || g.surname.toLowerCase().includes(q))) ||
      (r && r.room_number.toLowerCase().includes(q));

    return matchesStatus && matchesSearch;
  });

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-4">
      <div className="flex justify-between items-center border-b border-[color:var(--border-beige-light)] pb-3">
        <div>
          <h1 className="font-serif font-bold text-2xl text-[color:var(--brand)] flex items-center gap-2">
            <FileCheck className="w-6 h-6 text-[color:var(--gold)]" />
            GUEST CHECKS & FOLIOS
          </h1>
          <p className="text-xs text-gray-500 mt-0.5">Active and historical guest billing accounts</p>
        </div>

        <div className="flex gap-3">
          <select
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value as any)}
            className="text-xs p-1.5 border border-gray-300 rounded bg-white"
          >
            <option value="ALL">All Folios</option>
            <option value="ACTIVE">Active Folios</option>
            <option value="CHECKED_OUT">Checked Out</option>
          </select>

          <div className="relative w-56">
            <Search className="w-4 h-4 absolute left-2.5 top-2.5 text-gray-500" />
            <input
              type="text"
              placeholder="Search folio, guest, room..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-[color:var(--border-beige-mid)] rounded focus:outline-none focus:border-[color:var(--gold)]"
            />
          </div>
        </div>
      </div>

      <div className="bg-white rounded border border-[color:var(--border-beige)] shadow-sm overflow-hidden">
        <table className="w-full text-xs text-left">
          <thead className="bg-[color:var(--brand)] text-white font-semibold">
            <tr>
              <th className="p-3">Folio #</th>
              <th className="p-3">Guest Name</th>
              <th className="p-3">Room</th>
              <th className="p-3">Arrival</th>
              <th className="p-3">Departure</th>
              <th className="p-3 text-right">Current Balance</th>
              <th className="p-3 text-center">Status</th>
              <th className="p-3 text-center">View</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200">
            {filteredFolios.length === 0 ? (
              <tr>
                <td colSpan={8} className="p-8 text-center text-gray-500">
                  No folios found.
                </td>
              </tr>
            ) : (
              filteredFolios.map(f => {
                const g = guests.find(gt => gt.id === f.guest_id);
                const r = rooms.find(rm => rm.id === f.room_id);

                return (
                  <tr key={f.id} className="hover:bg-[color:var(--surface-cream)]">
                    <td className="p-3 font-mono font-bold text-[color:var(--brand)]">#{f.folio_number}</td>
                    <td className="p-3 font-medium">
                      {g ? `${g.designation} ${g.firstname} ${g.surname}` : 'Unknown'}
                    </td>
                    <td className="p-3 font-semibold">Rm {r ? r.room_number : '?'}</td>
                    <td className="p-3">{f.arrival_date}</td>
                    <td className="p-3">{f.departure_date}</td>
                    <td className={`p-3 text-right font-bold ${f.balance > 0 ? 'text-[color:var(--red)]' : 'text-[color:var(--green)]'}`}>
                      {formatCurrency(f.balance)}
                    </td>
                    <td className="p-3 text-center">
                      <span
                        className={`px-2 py-0.5 text-[10px] font-bold rounded uppercase ${
                          f.status === 'ACTIVE'
                            ? 'bg-[color:var(--surface-cream)] text-[color:var(--green)]'
                            : 'bg-[color:var(--surface-cream-2)] text-gray-700'
                        }`}
                      >
                        {f.status}
                      </span>
                    </td>
                    <td className="p-3 text-center">
                      <button
                        onClick={() => onSelectFolio(f.id)}
                        className="p-1 bg-[color:var(--brand)] text-white rounded hover:bg-[color:var(--brand-dark)]"
                        title="View Folio Statement"
                      >
                        <Eye className="w-3.5 h-3.5 mx-auto" />
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

import React, { useState } from 'react';
import { Moon, Play, RotateCcw, CheckCircle2 } from 'lucide-react';
import { formatCurrency, todayStr } from '../lib/storage';
import { useDataStore } from '../store/dataStore';

interface NightAuditProps {
  onRunNightAudit: (auditDate: string) => void;
  onReverseNightAudit?: () => void;
}

export const NightAudit: React.FC<NightAuditProps> = ({ onRunNightAudit, onReverseNightAudit }) => {
  const rooms = useDataStore(s => s.rooms);
  const runs = useDataStore(s => s.nightAuditRuns);

  const [auditDate, setAuditDate] = useState(todayStr());

  const occupiedRooms = rooms.filter(r => r.status === 'OCCUPIED');
  const totalDailyRevenue = occupiedRooms.reduce((sum, r) => sum + r.rate, 0);
  const alreadyPosted = runs.some(r => r.status === 'POSTED' && r.auditDate === auditDate);
  const hasPostedRun = runs.some(r => r.status === 'POSTED');
  const recentRuns = [...runs].reverse().slice(0, 8);

  return (
    <div className="p-6 max-w-4xl mx-auto space-y-6">
      <div className="border-b border-[color:var(--border-beige-light)] pb-3">
        <h1 className="font-serif font-bold text-2xl text-[color:var(--brand)] flex items-center gap-2">
          <Moon className="w-6 h-6 text-[color:var(--gold)]" />
          Night Audit & Day-End Closing
        </h1>
        <p className="text-xs text-gray-500 mt-0.5">Immutable daily audit runs and active folio balance reconciliation</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="bg-white p-5 rounded-lg border border-[color:var(--border-beige)] shadow-sm text-center">
          <div className="text-xs font-medium text-gray-500 uppercase">Occupied Rooms Today</div>
          <div className="font-serif text-3xl font-bold text-[color:var(--green)] mt-1">{occupiedRooms.length}</div>
        </div>

        <div className="bg-white p-5 rounded-lg border border-[color:var(--border-beige)] shadow-sm text-center">
          <div className="text-xs font-medium text-gray-500 uppercase">Daily Room Revenue</div>
          <div className="font-serif text-3xl font-bold text-[color:var(--brand)] mt-1">{formatCurrency(totalDailyRevenue)}</div>
        </div>
      </div>

      <div className="bg-white p-6 rounded-lg border border-[color:var(--border-beige)] shadow-sm space-y-4">
        <h3 className="font-semibold text-xs text-[color:var(--brand)]">Night Audit Wizard</h3>
        <p className="text-xs text-gray-600">
          Running the Night Audit records an immutable day-end run for{' '}
          <span className="font-bold text-[color:var(--brand)]">{auditDate}</span> and reconciles active folio balances
          against posted charges and payments. Room revenue is billed once per night from the room rate, so duplicate
          room charges are never posted.
        </p>

        <div className="flex flex-wrap items-center gap-3 pt-2">
          <label className="text-xs font-semibold text-gray-700" htmlFor="nightaudit-audit-date-0">Audit Date:</label>
          <input id="nightaudit-audit-date-0"
            type="date"
            value={auditDate}
            onChange={e => setAuditDate(e.target.value)}
            className="text-xs p-2 border border-gray-300 rounded focus:border-[color:var(--gold)]"
          />

          <button
            disabled={alreadyPosted}
            onClick={() => onRunNightAudit(auditDate)}
            className="flex items-center gap-1.5 px-6 py-2 bg-[color:var(--red)] hover:bg-[color:var(--red-dark)] disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold rounded shadow transition-transform hover:-translate-y-0.5"
          >
            <Play className="w-4 h-4 fill-white" />
            RUN NIGHT AUDIT NOW
          </button>

          {hasPostedRun && onReverseNightAudit && (
            <button
              onClick={onReverseNightAudit}
              className="flex items-center gap-1.5 px-4 py-2 border border-[color:var(--red)] text-[color:var(--red)] hover:bg-red-50 text-xs font-bold rounded"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reverse latest audit
            </button>
          )}
        </div>
        {alreadyPosted && (
          <p className="text-xs font-semibold text-amber-700 flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5" />
            A posted audit already exists for {auditDate}. Choose another date or reverse the latest audit first.
          </p>
        )}
      </div>

      <div className="bg-white rounded-lg border border-[color:var(--border-beige)] shadow-sm overflow-hidden">
        <div className="px-5 py-3 border-b border-[color:var(--border-beige-light)]">
          <h3 className="font-semibold text-xs text-[color:var(--brand)]">Audit Run History</h3>
        </div>
        {recentRuns.length === 0 ? (
          <p className="p-5 text-xs text-gray-500">No night audit runs recorded yet.</p>
        ) : (
          <table className="w-full text-xs">
            <thead className="bg-[color:var(--surface-cream)] text-left text-gray-600">
              <tr>
                <th className="px-4 py-2 font-semibold">Audit Date</th>
                <th className="px-4 py-2 font-semibold">Rooms</th>
                <th className="px-4 py-2 font-semibold">Daily Revenue</th>
                <th className="px-4 py-2 font-semibold">Run By</th>
                <th className="px-4 py-2 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody>
              {recentRuns.map(r => (
                <tr key={r.id} className="border-t border-[color:var(--border-beige-light)]">
                  <td className="px-4 py-2 font-semibold">{r.auditDate}</td>
                  <td className="px-4 py-2">{r.roomsCharged}</td>
                  <td className="px-4 py-2">{formatCurrency(r.totalPosted)}</td>
                  <td className="px-4 py-2">{r.actor}</td>
                  <td className="px-4 py-2">
                    <span className={`px-2 py-0.5 rounded font-bold ${
                      r.status === 'POSTED' ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                    }`}>
                      {r.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};

import React, { useState } from 'react';
import { Moon, Play } from 'lucide-react';
import { formatCurrency, todayStr } from '../lib/storage';
import { useDataStore } from '../store/dataStore';

interface NightAuditProps {
  onRunNightAudit: (auditDate: string) => void;
}

export const NightAudit: React.FC<NightAuditProps> = ({ onRunNightAudit }) => {
  const rooms = useDataStore(s => s.rooms);
  const folios = useDataStore(s => s.folios);

  const [auditDate, setAuditDate] = useState(todayStr());

  const occupiedRooms = rooms.filter(r => r.status === 'OCCUPIED');
  const totalDailyRevenue = occupiedRooms.reduce((sum, r) => sum + r.rate, 0);

  return (
    <div className="p-6 max-w-4xl mx-auto space-y-6">
      <div className="border-b border-[color:var(--border-beige-light)] pb-3">
        <h1 className="font-serif font-bold text-2xl text-[color:var(--brand)] flex items-center gap-2">
          <Moon className="w-6 h-6 text-[color:var(--gold)]" />
          NIGHT AUDIT & DAY-END CLOSING
        </h1>
        <p className="text-xs text-gray-500 mt-0.5">Automated daily room revenue posting and night audit wizard</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="bg-white p-5 rounded-lg border border-[color:var(--border-beige)] shadow-sm text-center">
          <div className="text-xs font-medium text-gray-500 uppercase">Occupied Rooms Today</div>
          <div className="font-serif text-3xl font-bold text-[color:var(--green)] mt-1">{occupiedRooms.length}</div>
        </div>

        <div className="bg-white p-5 rounded-lg border border-[color:var(--border-beige)] shadow-sm text-center">
          <div className="text-xs font-medium text-gray-500 uppercase">Automated Room Post Revenue</div>
          <div className="font-serif text-3xl font-bold text-[color:var(--brand)] mt-1">{formatCurrency(totalDailyRevenue)}</div>
        </div>
      </div>

      <div className="bg-white p-6 rounded-lg border border-[color:var(--border-beige)] shadow-sm space-y-4">
        <h3 className="font-semibold text-xs text-[color:var(--brand)]">Night Audit Wizard</h3>
        <p className="text-xs text-gray-600">
          Running the Night Audit will automatically post daily room rates for all {occupiedRooms.length} currently occupied rooms
          to their active guest folios for <span className="font-bold text-[color:var(--brand)]">{auditDate}</span>.
        </p>

        <div className="flex items-center gap-3 pt-2">
          <label className="text-xs font-semibold text-gray-700" htmlFor="nightaudit-audit-date-0">Audit Date:</label>
          <input id="nightaudit-audit-date-0"
            type="date"
            value={auditDate}
            onChange={e => setAuditDate(e.target.value)}
            className="text-xs p-2 border border-gray-300 rounded focus:border-[color:var(--gold)]"
          />

          <button
            onClick={() => onRunNightAudit(auditDate)}
            className="flex items-center gap-1.5 px-6 py-2 bg-[color:var(--red)] hover:bg-[color:var(--red-dark)] text-white text-xs font-bold rounded shadow transition-transform hover:-translate-y-0.5"
          >
            <Play className="w-4 h-4 fill-white" />
            RUN NIGHT AUDIT NOW
          </button>
        </div>
      </div>
    </div>
  );
};

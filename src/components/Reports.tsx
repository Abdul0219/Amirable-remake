import React, { useEffect, useState } from 'react';
import {
  BarChart as ReBarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  PieChart as RePieChart,
  Pie,
  Cell,
  Legend
} from 'recharts';
import { BarChart, Calendar, PieChart } from 'lucide-react';
import { formatCurrency, todayStr } from '../lib/storage';
import { useDataStore } from '../store/dataStore';
import { useUIStore } from '../store/uiStore';

interface ReportsProps {
  type: 'sales' | 'shift' | 'occupancy';
}

function cssVar(name: string, fallback: string): string {
  const value = typeof document !== 'undefined'
    ? getComputedStyle(document.documentElement).getPropertyValue(name).trim()
    : '';
  return value || fallback;
}

function readPalette() {
  return {
    chart: [1, 2, 3, 4, 5, 6].map(i => cssVar(`--chart-${i}`, '#1B3A5C')),
    occupied: cssVar('--status-occupied-bg', '#15803D'),
    clean: cssVar('--status-clean-bg', '#FACC15'),
    dirty: cssVar('--status-dirty-bg', '#991B1B'),
    unavailable: cssVar('--status-unavailable-bg', '#2563EB'),
  };
}

export const Reports: React.FC<ReportsProps> = ({ type }) => {
  const charges = useDataStore(s => s.charges);
  const payments = useDataStore(s => s.payments);
  const rooms = useDataStore(s => s.rooms);
  const theme = useUIStore(s => s.theme);
  const [palette, setPalette] = useState(readPalette);

  useEffect(() => {
    setPalette(readPalette());
  }, [theme]);

  // Sales Breakdown
  let roomRev = 0;
  let foodRev = 0;
  let laundryRev = 0;
  let minibarRev = 0;
  let phoneRev = 0;
  let otherRev = 0;

  charges.forEach(c => {
    if (c.charge_type === 'ROOM') roomRev += c.amount;
    else if (c.charge_type === 'FOOD') foodRev += c.amount;
    else if (c.charge_type === 'LAUNDRY') laundryRev += c.amount;
    else if (c.charge_type === 'MINIBAR') minibarRev += c.amount;
    else if (c.charge_type === 'PHONE') phoneRev += c.amount;
    else otherRev += c.amount;
  });

  const totalSales = roomRev + foodRev + laundryRev + minibarRev + phoneRev + otherRev;

  const salesData = [
    { name: 'Room Revenue', amount: roomRev, fill: palette.chart[0] },
    { name: 'Food / Dining', amount: foodRev, fill: palette.chart[1] },
    { name: 'Laundry', amount: laundryRev, fill: palette.chart[2] },
    { name: 'Minibar', amount: minibarRev, fill: palette.chart[3] },
    { name: 'Phone', amount: phoneRev, fill: palette.chart[4] },
    { name: 'Other Charges', amount: otherRev, fill: palette.chart[5] }
  ];

  // Shift Collections
  let cashTotal = 0;
  let posTotal = 0;
  let transferTotal = 0;
  let chequeTotal = 0;

  payments.forEach(p => {
    const m = (p.payment_method || '').toLowerCase();
    if (m === 'cash') cashTotal += p.amount;
    else if (m === 'pos') posTotal += p.amount;
    else if (m === 'transfer') transferTotal += p.amount;
    else if (m === 'cheque') chequeTotal += p.amount;
    else cashTotal += p.amount;
  });

  const totalShift = cashTotal + posTotal + transferTotal + chequeTotal;

  const shiftData = [
    { name: 'Cash', amount: cashTotal },
    { name: 'POS Card', amount: posTotal },
    { name: 'Bank Transfer', amount: transferTotal },
    { name: 'Cheque', amount: chequeTotal }
  ];

  // Occupancy Stats
  const totalRooms = rooms.length;
  const occupiedCount = rooms.filter(r => r.status === 'OCCUPIED').length;
  const cleanCount = rooms.filter(r => r.status === 'VACANT_CLEAN').length;
  const dirtyCount = rooms.filter(r => r.status === 'VACANT_DIRTY').length;
  const unavailableCount = rooms.filter(r => r.status === 'UNAVAILABLE').length;

  const occupancyRate = totalRooms ? Math.round((occupiedCount / totalRooms) * 100) : 0;

  const occupancyData = [
    { name: 'Occupied', value: occupiedCount, color: palette.occupied },
    { name: 'Vacant Clean', value: cleanCount, color: palette.clean },
    { name: 'Vacant Dirty', value: dirtyCount, color: palette.dirty },
    { name: 'Unavailable', value: unavailableCount, color: palette.unavailable }
  ];

  if (type === 'sales') {
    return (
      <div className="p-6 max-w-6xl mx-auto space-y-6">
        <div className="border-b border-[color:var(--border-beige-light)] pb-3">
          <h1 className="font-serif font-bold text-2xl text-[color:var(--brand)] flex items-center gap-2">
            <BarChart className="w-6 h-6 text-[color:var(--gold)]" />
            SALES & REVENUE REPORT
          </h1>
          <p className="text-xs text-gray-500 mt-0.5">Comprehensive breakdown of department revenues</p>
        </div>

        {/* Summary Metric Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white p-5 rounded-lg border border-[color:var(--border-beige)] shadow-sm text-center">
            <div className="text-xs font-medium text-gray-500 uppercase">Gross Total Revenue</div>
            <div className="font-serif text-2xl font-bold text-[color:var(--brand)] mt-1">{formatCurrency(totalSales)}</div>
          </div>
          <div className="bg-white p-5 rounded-lg border border-[color:var(--border-beige)] shadow-sm text-center">
            <div className="text-xs font-medium text-gray-500 uppercase">Room Accommodation</div>
            <div className="font-serif text-2xl font-bold text-[color:var(--green)] mt-1">{formatCurrency(roomRev)}</div>
          </div>
          <div className="bg-white p-5 rounded-lg border border-[color:var(--border-beige)] shadow-sm text-center">
            <div className="text-xs font-medium text-gray-500 uppercase">Food & Restaurant</div>
            <div className="font-serif text-2xl font-bold text-[color:var(--blue-accent)] mt-1">{formatCurrency(foodRev)}</div>
          </div>
        </div>

        {/* Chart View */}
        <div className="bg-white p-6 rounded-lg border border-[color:var(--border-beige)] shadow-sm space-y-4">
          <h3 className="font-semibold text-xs text-[color:var(--brand)]">Revenue Distribution Chart</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <ReBarChart data={salesData}>
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip formatter={(value: any) => formatCurrency(Number(value))} />
                <Bar dataKey="amount" radius={[4, 4, 0, 0]}>
                  {salesData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.fill} />
                  ))}
                </Bar>
              </ReBarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Table View */}
        <div className="bg-white rounded-lg border border-[color:var(--border-beige)] shadow-sm max-h-[65vh] overflow-auto">
          <table className="w-full text-xs text-left">
            <thead className="sticky top-0 z-10 bg-[color:var(--brand)] text-white">
              <tr>
                <th className="p-3">Department / Category</th>
                <th className="p-3 text-right">Revenue (₦)</th>
                <th className="p-3 text-right">% Contribution</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {salesData.map((row, idx) => (
                <tr key={idx} className="hover:bg-[color:var(--surface-cream)]">
                  <td className="p-3 font-semibold text-[color:var(--brand)]">{row.name}</td>
                  <td className="p-3 text-right font-medium">{formatCurrency(row.amount)}</td>
                  <td className="p-3 text-right font-bold text-gray-600">
                    {totalSales ? Math.round((row.amount / totalSales) * 100) : 0}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (type === 'shift') {
    return (
      <div className="p-6 max-w-6xl mx-auto space-y-6">
        <div className="border-b border-[color:var(--border-beige-light)] pb-3">
          <h1 className="font-serif font-bold text-2xl text-[color:var(--brand)] flex items-center gap-2">
            <Calendar className="w-6 h-6 text-[color:var(--gold)]" />
            SHIFT COLLECTIONS REPORT — {todayStr()}
          </h1>
          <p className="text-xs text-gray-500 mt-0.5">Audit log of payments collected during active cashier shift</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="bg-white p-5 rounded-lg border border-[color:var(--border-beige)] shadow-sm text-center">
            <div className="text-xs font-medium text-gray-500 uppercase">Total Shift Collections</div>
            <div className="font-serif text-3xl font-bold text-[color:var(--brand)] mt-1">{formatCurrency(totalShift)}</div>
          </div>

          <div className="bg-white p-5 rounded-lg border border-[color:var(--border-beige)] shadow-sm text-center">
            <div className="text-xs font-medium text-gray-500 uppercase">Total Transactions</div>
            <div className="font-serif text-3xl font-bold text-[color:var(--green)] mt-1">{payments.length}</div>
          </div>
        </div>

        <div className="bg-white p-6 rounded-lg border border-[color:var(--border-beige)] shadow-sm space-y-4">
          <h3 className="font-semibold text-xs text-[color:var(--brand)]">Payment Method Collections</h3>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <ReBarChart data={shiftData}>
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip formatter={(value: any) => formatCurrency(Number(value))} />
                <Bar dataKey="amount" fill={palette.chart[0]} radius={[4, 4, 0, 0]} />
              </ReBarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    );
  }

  // Occupancy Report
  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      <div className="border-b border-[color:var(--border-beige-light)] pb-3">
        <h1 className="font-serif font-bold text-2xl text-[color:var(--brand)] flex items-center gap-2">
          <PieChart className="w-6 h-6 text-[color:var(--gold)]" />
          OCCUPANCY STATISTICS
        </h1>
        <p className="text-xs text-gray-500 mt-0.5">Live room inventory and occupancy percentage</p>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-lg border border-[color:var(--border-beige)] shadow-sm text-center">
          <div className="text-xs font-medium text-gray-500 uppercase">Total Rooms</div>
          <div className="font-serif text-2xl font-bold text-[color:var(--blue-accent)] mt-1">{totalRooms}</div>
        </div>
        <div className="bg-white p-4 rounded-lg border border-[color:var(--border-beige)] shadow-sm text-center">
          <div className="text-xs font-medium text-gray-500 uppercase">Occupied</div>
          <div className="font-serif text-2xl font-bold text-[color:var(--green)] mt-1">{occupiedCount}</div>
        </div>
        <div className="bg-white p-4 rounded-lg border border-[color:var(--border-beige)] shadow-sm text-center">
          <div className="text-xs font-medium text-gray-500 uppercase">Vacant Clean</div>
          <div className="font-serif text-2xl font-bold text-yellow-600 mt-1">{cleanCount}</div>
        </div>
        <div className="bg-white p-4 rounded-lg border border-[color:var(--border-beige)] shadow-sm text-center">
          <div className="text-xs font-medium text-gray-500 uppercase">Occupancy Rate</div>
          <div className="font-serif text-2xl font-bold text-[color:var(--brand)] mt-1">{occupancyRate}%</div>
        </div>
      </div>

      <div className="bg-white p-6 rounded-lg border border-[color:var(--border-beige)] shadow-sm flex flex-col md:flex-row items-center justify-around gap-6">
        <div className="w-full md:w-1/2 h-64">
          <ResponsiveContainer width="100%" height="100%">
            <RePieChart>
              <Pie
                data={occupancyData}
                cx="50%"
                cy="50%"
                innerRadius={60}
                outerRadius={90}
                paddingAngle={5}
                dataKey="value"
              >
                {occupancyData.map((entry, index) => (
                  <Cell key={`cell-${index}`} fill={entry.color} />
                ))}
              </Pie>
              <Tooltip />
              <Legend />
            </RePieChart>
          </ResponsiveContainer>
        </div>

        <div className="w-full md:w-1/2 space-y-3 text-xs">
          <h4 className="font-bold text-[color:var(--brand)] border-b pb-1 text-sm">Room Inventory Distribution</h4>
          <div className="flex justify-between items-center p-2 bg-[color:var(--surface-cream)] rounded border border-[color:var(--green)]">
            <span className="font-semibold text-[color:var(--brand-dark)]">Occupied Rooms:</span>
            <span className="font-bold text-[color:var(--brand-dark)]">{occupiedCount} ({totalRooms ? Math.round((occupiedCount / totalRooms) * 100) : 0}%)</span>
          </div>
          <div className="flex justify-between items-center p-2 bg-yellow-50 rounded border border-yellow-200">
            <span className="font-semibold text-yellow-900">Vacant Clean Rooms:</span>
            <span className="font-bold text-yellow-900">{cleanCount} ({totalRooms ? Math.round((cleanCount / totalRooms) * 100) : 0}%)</span>
          </div>
          <div className="flex justify-between items-center p-2 bg-[color:var(--surface-cream)] rounded border border-[color:var(--red)]">
            <span className="font-semibold text-[color:var(--brand-dark)]">Vacant Dirty Rooms:</span>
            <span className="font-bold text-[color:var(--brand-dark)]">{dirtyCount} ({totalRooms ? Math.round((dirtyCount / totalRooms) * 100) : 0}%)</span>
          </div>
          <div className="flex justify-between items-center p-2 bg-gray-50 rounded border border-gray-200">
            <span className="font-semibold text-gray-800">Unavailable / Maintenance:</span>
            <span className="font-bold text-gray-800">{unavailableCount} ({totalRooms ? Math.round((unavailableCount / totalRooms) * 100) : 0}%)</span>
          </div>
        </div>
      </div>
    </div>
  );
};

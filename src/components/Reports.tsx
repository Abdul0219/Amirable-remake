import React, { useEffect, useState } from 'react';
import {
  BarChart as ReBarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart as RePieChart,
  Pie,
  Cell,
  Legend
} from 'recharts';
import { BarChart, Calendar, PieChart, Coins, BedDouble, UtensilsCrossed, Wallet, Receipt } from 'lucide-react';
import { formatCurrency, todayStr } from '../lib/storage';
import { Card, StatTile } from './ui';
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
    occupied: cssVar('--status-occupied-dot', '#3B82F6'),
    clean: cssVar('--status-clean-dot', '#10B981'),
    dirty: cssVar('--status-dirty-dot', '#EF4444'),
    unavailable: cssVar('--status-unavailable-dot', '#94A3B8'),
  };
}

const TOOLTIP_STYLE = {
  borderRadius: '10px',
  border: '1px solid var(--border-subtle)',
  boxShadow: 'var(--shadow-popover)',
  fontSize: '12px',
  color: 'var(--text-primary)',
};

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

  // Write-offs clear bad debt without collecting cash; exclude from collections.
  payments.filter(p => p.payment_type !== 'WRITE_OFF').forEach(p => {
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
            Sales & Revenue Report
          </h1>
          <p className="text-xs text-gray-500 mt-0.5">Comprehensive breakdown of department revenues</p>
        </div>

        {/* Summary Metric Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <StatTile label="Gross Total Revenue" value={formatCurrency(totalSales)} tone="info" icon={<Coins className="w-4 h-4" />} />
          <StatTile label="Room Accommodation" value={formatCurrency(roomRev)} tone="success" icon={<BedDouble className="w-4 h-4" />} />
          <StatTile label="Food & Restaurant" value={formatCurrency(foodRev)} tone="warning" icon={<UtensilsCrossed className="w-4 h-4" />} />
        </div>

        {/* Chart View */}
        <Card className="space-y-4">
          <h3 className="font-semibold text-xs text-[color:var(--text-primary)]">Revenue Distribution Chart</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <ReBarChart data={salesData}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: 'var(--text-tertiary)' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: 'var(--text-tertiary)' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ fill: 'var(--surface-hover)' }} formatter={(value: any) => formatCurrency(Number(value))} />
                <Bar dataKey="amount" radius={[6, 6, 0, 0]} maxBarSize={44}>
                  {salesData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.fill} />
                  ))}
                </Bar>
              </ReBarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        {/* Table View */}
        <Card padded={false} className="max-h-[65vh] overflow-auto">
          <table className="w-full text-xs text-left">
            <thead className="sticky top-0 z-10 bg-[color:var(--brand)] text-white">
              <tr>
                <th className="p-3">Department / Category</th>
                <th className="p-3 text-right">Revenue (₦)</th>
                <th className="p-3 text-right">% Contribution</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[color:var(--border-subtle)]">
              {salesData.map((row, idx) => (
                <tr key={idx} className="hover:bg-[color:var(--surface-hover)]">
                  <td className="p-3 font-semibold text-[color:var(--text-primary)]">{row.name}</td>
                  <td className="p-3 text-right font-medium">{formatCurrency(row.amount)}</td>
                  <td className="p-3 text-right font-semibold text-[color:var(--text-secondary)]">
                    {totalSales ? Math.round((row.amount / totalSales) * 100) : 0}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </div>
    );
  }

  if (type === 'shift') {
    return (
      <div className="p-6 max-w-6xl mx-auto space-y-6">
        <div className="border-b border-[color:var(--border-beige-light)] pb-3">
          <h1 className="font-serif font-bold text-2xl text-[color:var(--brand)] flex items-center gap-2">
            <Calendar className="w-6 h-6 text-[color:var(--gold)]" />
            Shift Collections Report — {todayStr()}
          </h1>
          <p className="text-xs text-gray-500 mt-0.5">Audit log of payments collected during active cashier shift</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <StatTile label="Total Shift Collections" value={formatCurrency(totalShift)} tone="info" icon={<Wallet className="w-4 h-4" />} />
          <StatTile label="Total Transactions" value={payments.filter(p => p.payment_type !== 'WRITE_OFF').length} tone="success" icon={<Receipt className="w-4 h-4" />} />
        </div>

        <Card className="space-y-4">
          <h3 className="font-semibold text-xs text-[color:var(--text-primary)]">Payment Method Collections</h3>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <ReBarChart data={shiftData}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: 'var(--text-tertiary)' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: 'var(--text-tertiary)' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ fill: 'var(--surface-hover)' }} formatter={(value: any) => formatCurrency(Number(value))} />
                <Bar dataKey="amount" fill={palette.chart[0]} radius={[6, 6, 0, 0]} maxBarSize={44} />
              </ReBarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card padded={false} className="max-h-[50vh] overflow-auto">
          <table className="w-full text-xs text-left">
            <thead className="sticky top-0 z-10 bg-[color:var(--brand)] text-white">
              <tr>
                <th className="p-3">Payment Method</th>
                <th className="p-3 text-right">Amount (₦)</th>
                <th className="p-3 text-right">% Contribution</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[color:var(--border-subtle)]">
              {shiftData.map((row, idx) => (
                <tr key={idx} className="hover:bg-[color:var(--surface-hover)]">
                  <td className="p-3 font-semibold text-[color:var(--text-primary)]">{row.name}</td>
                  <td className="p-3 text-right font-medium">{formatCurrency(row.amount)}</td>
                  <td className="p-3 text-right font-semibold text-[color:var(--text-secondary)]">
                    {totalShift ? Math.round((row.amount / totalShift) * 100) : 0}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </div>
    );
  }

  // Occupancy Report
  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      <div className="border-b border-[color:var(--border-beige-light)] pb-3">
        <h1 className="font-serif font-bold text-2xl text-[color:var(--brand)] flex items-center gap-2">
          <PieChart className="w-6 h-6 text-[color:var(--gold)]" />
          Occupancy Statistics
        </h1>
        <p className="text-xs text-gray-500 mt-0.5">Live room inventory and occupancy percentage</p>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <StatTile label="Total Rooms" value={totalRooms} tone="info" />
        <StatTile label="Occupied" value={occupiedCount} tone="success" />
        <StatTile label="Vacant Clean" value={cleanCount} tone="warning" />
        <StatTile label="Occupancy Rate" value={`${occupancyRate}%`} tone="neutral" />
      </div>

      <Card className="flex flex-col md:flex-row items-center justify-around gap-6">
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
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Legend wrapperStyle={{ fontSize: '11px' }} />
            </RePieChart>
          </ResponsiveContainer>
        </div>

        <div className="w-full md:w-1/2 space-y-3 text-xs">
          <h4 className="font-bold text-[color:var(--text-primary)] border-b border-[color:var(--border-subtle)] pb-1 text-sm">Room Inventory Distribution</h4>
          <div className="flex justify-between items-center p-2.5 rounded-[var(--radius-sm)] border" style={{ background: 'var(--status-occupied-bg)', borderColor: 'var(--status-occupied-border)', color: 'var(--status-occupied-fg)' }}>
            <span className="font-semibold">Occupied Rooms:</span>
            <span className="font-bold tabular-nums">{occupiedCount} ({totalRooms ? Math.round((occupiedCount / totalRooms) * 100) : 0}%)</span>
          </div>
          <div className="flex justify-between items-center p-2.5 rounded-[var(--radius-sm)] border" style={{ background: 'var(--status-clean-bg)', borderColor: 'var(--status-clean-border)', color: 'var(--status-clean-fg)' }}>
            <span className="font-semibold">Vacant Clean Rooms:</span>
            <span className="font-bold tabular-nums">{cleanCount} ({totalRooms ? Math.round((cleanCount / totalRooms) * 100) : 0}%)</span>
          </div>
          <div className="flex justify-between items-center p-2.5 rounded-[var(--radius-sm)] border" style={{ background: 'var(--status-dirty-bg)', borderColor: 'var(--status-dirty-border)', color: 'var(--status-dirty-fg)' }}>
            <span className="font-semibold">Vacant Dirty Rooms:</span>
            <span className="font-bold tabular-nums">{dirtyCount} ({totalRooms ? Math.round((dirtyCount / totalRooms) * 100) : 0}%)</span>
          </div>
          <div className="flex justify-between items-center p-2.5 rounded-[var(--radius-sm)] border" style={{ background: 'var(--status-unavailable-bg)', borderColor: 'var(--status-unavailable-border)', color: 'var(--status-unavailable-fg)' }}>
            <span className="font-semibold">Unavailable / Maintenance:</span>
            <span className="font-bold tabular-nums">{unavailableCount} ({totalRooms ? Math.round((unavailableCount / totalRooms) * 100) : 0}%)</span>
          </div>
        </div>
      </Card>
    </div>
  );
};

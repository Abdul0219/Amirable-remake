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
import { BarChart, Calendar, PieChart, Coins, BedDouble, UtensilsCrossed, Wallet, Receipt, Download, FileText, Lock, PlusCircle } from 'lucide-react';
import { exportToCSV, formatCurrency, getPaymentMethods, todayStr } from '../lib/storage';
import { summarizeCollections, summarizeOpenShift, createShiftClosing } from '../lib/shift';
import { isActivePayment } from '../lib/receipts';
import { downloadReportPdf } from '../lib/statementPdf';
import { nextId } from '../lib/ids';
import { requestConfirm } from '../lib/dialogs';
import { Button, Card, Field, StatTile } from './ui';
import { useDataStore } from '../store/dataStore';
import { useAuthStore } from '../store/authStore';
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
  const settings = useDataStore(s => s.settings);
  const currentUser = useAuthStore(s => s.currentUser);
  const showToast = useUIStore(s => s.showToast);
  const theme = useUIStore(s => s.theme);
  const [palette, setPalette] = useState(readPalette);

  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [methodFilter, setMethodFilter] = useState('all');
  const [cashierFilter, setCashierFilter] = useState('');
  const [countedCash, setCountedCash] = useState<number | string>('');
  const [closeNotes, setCloseNotes] = useState('');

  useEffect(() => {
    setPalette(readPalette());
  }, [theme]);

  const setPreset = (preset: 'today' | '7d' | 'all') => {
    if (preset === 'all') { setFromDate(''); setToDate(''); return; }
    const now = new Date();
    const to = now.toISOString().slice(0, 10);
    const from = new Date(now.getTime() - (preset === 'today' ? 0 : 6) * 86400000).toISOString().slice(0, 10);
    setFromDate(from);
    setToDate(to);
  };

  const filteredCharges = charges.filter(c => {
    const date = (c.posted_at || c.date || '').slice(0, 10);
    if (fromDate && date && date < fromDate) return false;
    if (toDate && date && date > toDate) return false;
    return true;
  });

  const collections = summarizeCollections(payments, {
    from: fromDate || undefined,
    to: toDate || undefined,
    method: methodFilter === 'all' ? undefined : methodFilter,
    cashier: cashierFilter || undefined
  });

  const openShift = summarizeOpenShift(payments, settings.shiftClosings);
  const closings = (settings.shiftClosings || []).slice().sort((a, b) => b.closedAt.localeCompare(a.closedAt));
  const canCloseShift = currentUser?.role === 'Admin' || currentUser?.role === 'Manager';

  const handleExport = (format: 'csv' | 'pdf') => {
    const isSales = type === 'sales';
    const rows: Array<Array<string | number>> = isSales
      ? salesData.map(r => [r.name, r.amount, totalSales ? `${Math.round((r.amount / totalSales) * 100)}%` : '0%'])
      : shiftData.map(r => [r.name, r.amount, totalShift ? `${Math.round((r.amount / totalShift) * 100)}%` : '0%']);
    const title = isSales ? 'Sales & Revenue Report' : 'Shift Collections Report';
    const subtitle = `From ${fromDate || 'start'} to ${toDate || 'today'}${methodFilter !== 'all' ? ` · ${methodFilter}` : ''}${cashierFilter ? ` · ${cashierFilter}` : ''}`;
    if (format === 'csv') {
      exportToCSV(`${type}-report-${todayStr()}.csv`, rows.map(r => ({ Category: r[0], Amount: r[1], Share: r[2] })));
    } else {
      void downloadReportPdf({
        title, subtitle, headers: ['Category', 'Amount (₦)', 'Share'], rows,
        settings, filename: `${type}-report-${todayStr()}.pdf`
      });
    }
    showToast(`${title} exported as ${format.toUpperCase()}.`, 'success');
  };

  const handleCloseShift = async () => {
    if (currentUser?.role !== 'Admin' && currentUser?.role !== 'Manager') {
      showToast('Only Admins and Managers can close a cashier shift.', 'error');
      return;
    }
    const ok = await requestConfirm('Close current cashier shift?',
      'Collections since the last closing will be snapshotted and locked into the shift history.',
      { confirmLabel: 'Close shift' });
    if (!ok) return;
    const closing = createShiftClosing({
      id: nextId(),
      payments,
      closings: settings.shiftClosings,
      closedBy: currentUser?.username || 'system',
      countedCash: Number(countedCash) || 0,
      notes: closeNotes
    });
    const nextClosings = [...(settings.shiftClosings || []), closing];
    useDataStore.getState().setSettings({ ...settings, shiftClosings: nextClosings });
    setCountedCash('');
    setCloseNotes('');
    showToast(`Shift closed. Total ${formatCurrency(closing.total)}, cash variance ${formatCurrency(closing.variance)}.`, 'success');
  };

  const renderFilterBar = () => (
    <Card className="space-y-3">
      <div className="flex flex-wrap items-end gap-2">
        <Field label="From" htmlFor="report-from-date">
          <input id="report-from-date" type="date" className="ui-input !w-auto" value={fromDate} onChange={e => setFromDate(e.target.value)} />
        </Field>
        <Field label="To" htmlFor="report-to-date">
          <input id="report-to-date" type="date" className="ui-input !w-auto" value={toDate} onChange={e => setToDate(e.target.value)} />
        </Field>
        <Field label="Payment Method" htmlFor="report-method">
          <select id="report-method" className="ui-input !w-auto" value={methodFilter} onChange={e => setMethodFilter(e.target.value)}>
            <option value="all">All methods</option>
            {getPaymentMethods().map(m => <option key={m} value={m}>{m}</option>)}
          </select>
        </Field>
        <Field label="Cashier / Reference" htmlFor="report-cashier">
          <input id="report-cashier" type="text" className="ui-input !w-44" placeholder="Optional name or ref"
            value={cashierFilter} onChange={e => setCashierFilter(e.target.value)} />
        </Field>
        <div className="flex items-center gap-1 pb-0.5">
          <Button size="sm" variant="secondary" onClick={() => setPreset('today')}>Today</Button>
          <Button size="sm" variant="secondary" onClick={() => setPreset('7d')}>7 days</Button>
          <Button size="sm" variant="secondary" onClick={() => setPreset('all')}>All</Button>
        </div>
        <div className="flex items-center gap-1 pb-0.5 ml-auto">
          <Button size="sm" variant="secondary" onClick={() => handleExport('csv')}>
            <Download className="w-3.5 h-3.5" /> CSV
          </Button>
          <Button size="sm" variant="secondary" onClick={() => handleExport('pdf')}>
            <FileText className="w-3.5 h-3.5" /> PDF
          </Button>
        </div>
      </div>
    </Card>
  );

  // Sales Breakdown
  let roomRev = 0;
  let foodRev = 0;
  let laundryRev = 0;
  let minibarRev = 0;
  let phoneRev = 0;
  let otherRev = 0;

  filteredCharges.forEach(c => {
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

  // Shift Collections (write-offs, voids and refunds excluded)
  const bm = collections.byMethod;
  const cashTotal = bm.Cash || 0;
  const posTotal = bm.POS || 0;
  const transferTotal = bm.Transfer || 0;
  const chequeTotal = bm.Cheque || 0;
  const otherTotal = Object.entries(bm)
    .filter(([m]) => !['Cash', 'POS', 'Transfer', 'Cheque'].includes(m))
    .reduce((s, [, v]) => s + v, 0);

  const totalShift = collections.total;

  const shiftData = [
    { name: 'Cash', amount: cashTotal },
    { name: 'POS Card', amount: posTotal },
    { name: 'Bank Transfer', amount: transferTotal },
    { name: 'Cheque', amount: chequeTotal },
    ...(otherTotal > 0 ? [{ name: 'Other', amount: otherTotal }] : [])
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

        {renderFilterBar()}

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

        {renderFilterBar()}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <StatTile label="Total Shift Collections" value={formatCurrency(totalShift)} tone="info" icon={<Wallet className="w-4 h-4" />} />
          <StatTile label="Total Transactions" value={collections.count} tone="success" icon={<Receipt className="w-4 h-4" />} />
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

        <Card padded={false} className="max-h-[45vh] overflow-auto">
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

        {/* End Shift / Cashier Reconciliation */}
        <Card className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[color:var(--border-subtle)] pb-3">
            <h3 className="text-sm font-bold text-[color:var(--text-primary)]">
              End Shift / Cashier Reconciliation
            </h3>
            <span className="text-[11px] text-[color:var(--text-tertiary)]">
              Open shift since {closings[0] ? new Date(closings[0].closedAt).toLocaleString() : 'start'} · {formatCurrency(openShift.total)}
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
            {Object.entries(openShift.byMethod).map(([method, amt]) => (
              <div key={method} className="rounded-lg border border-[color:var(--border-subtle)] bg-[color:var(--surface-subtle)] p-2.5">
                <div className="text-[color:var(--text-tertiary)]">{method}</div>
                <div className="font-bold tabular-nums text-[color:var(--text-primary)]">{formatCurrency(amt)}</div>
              </div>
            ))}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <Field label="Counted Cash in Drawer (₦)" htmlFor="shift-counted-cash">
              <input id="shift-counted-cash" type="number" min="0" step="0.01" className="ui-input font-bold"
                value={countedCash} onChange={e => setCountedCash(e.target.value)} placeholder="Expected cash" />
            </Field>
            <Field label="Cash Variance" htmlFor="shift-variance">
              <input id="shift-variance" className="ui-input font-bold" readOnly
                value={formatCurrency((Number(countedCash) || 0) - (openShift.byMethod.Cash || 0))} />
            </Field>
            <Field label="Handover Notes" htmlFor="shift-notes">
              <input id="shift-notes" type="text" className="ui-input" value={closeNotes}
                onChange={e => setCloseNotes(e.target.value)} placeholder="Optional notes" />
            </Field>
          </div>
          <div className="flex justify-end">
            <Button variant="primary" disabled={!canCloseShift} onClick={() => void handleCloseShift()}>
              <PlusCircle className="w-4 h-4" /> CLOSE SHIFT &amp; RECORD HANDOVER
            </Button>
          </div>
          {!canCloseShift && (
            <p className="flex items-center gap-1.5 text-[11px] text-[color:var(--text-tertiary)]">
              <Lock className="w-3.5 h-3.5" /> Only Admins and Managers can close a shift.
            </p>
          )}
        </Card>

        {closings.length > 0 && (
          <Card padded={false}>
            <div className="border-b border-[color:var(--border-subtle)] px-5 py-3">
              <h3 className="text-sm font-bold text-[color:var(--text-primary)]">Shift Closing History</h3>
            </div>
            <div className="max-h-[32vh] overflow-auto">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 z-10 bg-[color:var(--surface-subtle)]">
                  <tr>
                    <th className="p-3">Closed At</th>
                    <th className="p-3">Closed By</th>
                    <th className="p-3 text-right">Total</th>
                    <th className="p-3 text-right">Counted Cash</th>
                    <th className="p-3 text-right">Variance</th>
                    <th className="p-3">Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[color:var(--border-subtle)]">
                  {closings.map(c => (
                    <tr key={c.id}>
                      <td className="p-3">{new Date(c.closedAt).toLocaleString()}</td>
                      <td className="p-3 font-semibold">{c.closedBy}</td>
                      <td className="p-3 text-right tabular-nums">{formatCurrency(c.total)}</td>
                      <td className="p-3 text-right tabular-nums">{formatCurrency(c.countedCash)}</td>
                      <td className={`p-3 text-right font-bold tabular-nums ${c.variance < 0 ? 'text-[color:var(--red)]' : c.variance > 0 ? 'text-[color:var(--green)]' : ''}`}>
                        {formatCurrency(c.variance)}
                      </td>
                      <td className="p-3 text-[color:var(--text-tertiary)]">{c.notes || '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )}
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

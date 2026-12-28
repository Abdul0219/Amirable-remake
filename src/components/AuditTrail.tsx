import React, { useEffect, useMemo, useState } from 'react';
import { ShieldCheck, Search, RefreshCw, Lock } from 'lucide-react';
import type { AuditEntry } from '../lib/audit';
import { readAuditLog } from '../lib/auditIO';
import { useAuthStore } from '../store/authStore';
import { Button, Card } from './ui';

export const AuditTrail: React.FC = () => {
  const currentUser = useAuthStore(s => s.currentUser);
  const isAdmin = currentUser?.role === 'Admin';
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState('');
  const [actionFilter, setActionFilter] = useState('all');

  const load = async () => {
    setLoading(true);
    try {
      setEntries(await readAuditLog(500));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(); }, []);

  const actions = useMemo(
    () => Array.from(new Set(entries.map(e => e.action))).sort(),
    [entries]
  );

  const filtered = useMemo(() => entries.filter(e => {
    if (actionFilter !== 'all' && e.action !== actionFilter) return false;
    const q = query.toLowerCase().trim();
    if (!q) return true;
    return [e.actor, e.action, e.entity, e.entityId, e.before, e.after]
      .some(v => (v || '').toLowerCase().includes(q));
  }), [entries, actionFilter, query]);

  if (!isAdmin) {
    return (
      <div className="p-6 max-w-4xl mx-auto">
        <Card className="p-8 text-center space-y-2">
          <Lock className="w-8 h-8 mx-auto text-[color:var(--text-tertiary)]" />
          <h1 className="text-lg font-bold text-[color:var(--text-primary)]">Admin Only</h1>
          <p className="text-xs text-[color:var(--text-secondary)]">The immutable audit trail is restricted to Administrators.</p>
        </Card>
      </div>
    );
  }

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[color:var(--border-subtle)] pb-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold text-[color:var(--text-primary)]">
            <ShieldCheck className="w-5 h-5 text-[color:var(--accent-soft-fg)]" />
            Audit Trail
          </h1>
          <p className="mt-0.5 text-xs text-[color:var(--text-tertiary)]">
            Read-only log of changes to financial and master records (newest first)
          </p>
        </div>
        <Button size="sm" variant="secondary" onClick={() => void load()} disabled={loading}>
          <RefreshCw className="w-3.5 h-3.5" /> Refresh
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-[color:var(--text-tertiary)]" aria-hidden="true" />
          <input type="text" aria-label="Search audit log" placeholder="Actor, action, entity, value..."
            className="ui-input !pl-8" value={query} onChange={e => setQuery(e.target.value)} />
        </div>
        <select aria-label="Filter by action" className="ui-input !w-auto" value={actionFilter}
          onChange={e => setActionFilter(e.target.value)}>
          <option value="all">All actions ({entries.length})</option>
          {actions.map(a => <option key={a} value={a}>{a}</option>)}
        </select>
      </div>

      <Card padded={false}>
        <div className="max-h-[62vh] overflow-auto">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 z-10 bg-[color:var(--brand)] text-white">
              <tr>
                <th className="p-3">Timestamp</th>
                <th className="p-3">Actor</th>
                <th className="p-3">Action</th>
                <th className="p-3">Entity</th>
                <th className="p-3">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[color:var(--border-subtle)]">
              {filtered.length === 0 ? (
                <tr><td colSpan={5} className="p-10 text-center text-[color:var(--text-tertiary)]">
                  {loading ? 'Loading audit log...' : 'No audit entries match the filter.'}
                </td></tr>
              ) : filtered.map((e, i) => (
                <tr key={`${e.ts}-${i}`} className="align-top">
                  <td className="p-3 whitespace-nowrap text-[color:var(--text-tertiary)]">
                    {new Date(e.ts).toLocaleString()}
                  </td>
                  <td className="p-3 font-semibold">{e.actor}</td>
                  <td className="p-3">
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      e.action === 'delete' ? 'bg-rose-100 text-rose-800'
                        : e.action === 'create' ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-slate-100 text-slate-700'
                    }`}>{e.action}</span>
                  </td>
                  <td className="p-3">{e.entity}{e.entityId ? ` #${e.entityId}` : ''}</td>
                  <td className="p-3 max-w-md">
                    {e.after || e.before ? (
                      <div className="space-y-0.5 text-[10px] text-[color:var(--text-secondary)] break-all">
                        {e.before && <div className="truncate" title={e.before}><span className="font-bold">before:</span> {e.before.slice(0, 160)}</div>}
                        {e.after && <div className="truncate" title={e.after}><span className="font-bold">after:</span> {e.after.slice(0, 160)}</div>}
                      </div>
                    ) : <span className="text-[color:var(--text-tertiary)]">—</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
};

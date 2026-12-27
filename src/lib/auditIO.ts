/** Persist and read audit deltas via SQLite (Tauri) or a rolling browser log. */
import { invokeNative, isTauri } from './storage.ts';
import { isServerMode, serverFetch } from './transport.ts';
import type { AuditDelta, AuditEntry } from './audit.ts';

/** Run async audit writes with bounded concurrency instead of N serial awaits. */
async function runBounded<T>(items: T[], limit: number, worker: (item: T) => Promise<void>): Promise<void> {
  let cursor = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const item = items[cursor++];
      try {
        await worker(item);
      } catch (e) {
        console.error('Failed to write audit entry', e);
      }
    }
  });
  await Promise.all(runners);
}

export async function dispatchAudit(deltas: AuditDelta[], actor: string): Promise<void> {
  if (!deltas.length) return;
  const who = actor || 'system';

  if (isServerMode()) {
    await runBounded(deltas, 8, async d => {
      await serverFetch('/api/audit', {
        method: 'POST',
        body: JSON.stringify({ entry: { ...d, actor: who } })
      });
    });
    return;
  }

  if (isTauri()) {
    await runBounded(deltas, 8, async d => {
      await invokeNative('append_audit', {
        ts: d.ts,
        actor: who,
        action: d.action,
        entity: d.entity,
        entityId: d.entityId,
        before: d.before,
        after: d.after
      });
    });
    return;
  }

  try {
    const raw = localStorage.getItem('AmirableHM_auditLog');
    const log = raw ? JSON.parse(raw) : [];
    const records = deltas.map(d => ({ ...d, actor: who }));
    localStorage.setItem('AmirableHM_auditLog', JSON.stringify([...records, ...log].slice(0, 500)));
  } catch (e) {
    console.error('Failed to write browser audit log', e);
  }
}

export async function readAuditLog(limit = 200): Promise<AuditEntry[]> {
  if (isServerMode()) {
    try {
      const r = await serverFetch('/api/audit?limit=' + limit);
      return (r.entries || []) as AuditEntry[];
    } catch (e) {
      console.error('Failed to read server audit log', e);
      return [];
    }
  }
  if (isTauri()) {
    try {
      const json = await invokeNative<string>('read_audit', { limit });
      return json ? JSON.parse(json) : [];
    } catch (e) {
      console.error('Failed to read audit log', e);
      return [];
    }
  }
  try {
    const raw = localStorage.getItem('AmirableHM_auditLog');
    return raw ? JSON.parse(raw).slice(0, limit) : [];
  } catch {
    return [];
  }
}

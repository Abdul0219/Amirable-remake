/**
 * Immutable financial & user-change audit trail (pure diff logic).
 * Diffs state centrally so every money/user change is captured regardless of
 * which UI component triggered it. Free of DOM/store imports for Node tests.
 */
export type AuditAction = 'create' | 'update' | 'delete' | 'change';

export interface AuditEntry {
  ts: string;
  actor: string;
  action: AuditAction;
  entity: string;
  entityId: string | null;
  before: string | null;
  after: string | null;
}

export type AuditDelta = Omit<AuditEntry, 'actor'>;

/** Collections whose record-level changes are financially or operationally significant. */
export const AUDIT_COLLECTIONS = [
  'folios', 'guests', 'charges', 'payments', 'transactions', 'users',
  'employees', 'payrollRecords', 'categories', 'accounts',
  'reservations', 'rooms', 'companies', 'nightAuditRuns'
] as const;

/** Single-object settings whose changes are audited as a whole. */
export const AUDIT_OBJECTS = ['settings', 'rolePermissions'] as const;

const SENSITIVE_FIELDS = ['password', 'passwordHash'];
const MAX_FIELD_CHARS = 4000;

function redact(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  const json = JSON.stringify(value, (key, val) =>
    SENSITIVE_FIELDS.includes(key) ? '[redacted]' : val
  );
  if (json === undefined) return null;
  return json.length > MAX_FIELD_CHARS ? json.slice(0, MAX_FIELD_CHARS) + '…[truncated]' : json;
}

function identityOf(item: any, index: number): string {
  if (item && typeof item === 'object') {
    for (const key of ['id', 'code', 'folio_id', 'name', 'username']) {
      if (item[key] !== undefined && item[key] !== null && item[key] !== '') {
        return String(item[key]);
      }
    }
  }
  return `idx:${index}`;
}

function indexById(arr: any[]): Map<string, any> {
  const map = new Map<string, any>();
  arr.forEach((item, idx) => map.set(identityOf(item, idx), item));
  return map;
}

/**
 * Compute the audit delta between two state snapshots.
 * Emits create/update/delete for collections and change for settings objects.
 * Secrets are redacted from before/after payloads.
 */
export function diffAudit(
  prev: Record<string, any>,
  next: Record<string, any>,
  now = new Date().toISOString()
): AuditDelta[] {
  const entries: AuditDelta[] = [];

  for (const entity of AUDIT_COLLECTIONS) {
    const beforeArr = Array.isArray(prev[entity]) ? prev[entity] : [];
    const afterArr = Array.isArray(next[entity]) ? next[entity] : [];
    if (beforeArr === afterArr) continue;
    const beforeMap = indexById(beforeArr);
    const afterMap = indexById(afterArr);

    for (const [id, afterItem] of afterMap) {
      const beforeItem = beforeMap.get(id);
      if (!beforeItem) {
        entries.push({ ts: now, action: 'create', entity, entityId: id, before: null, after: redact(afterItem) });
      } else {
        // Detect changes on raw values, but emit redacted before/after so a
        // password hash change is still audited without leaking the secret.
        if (JSON.stringify(beforeItem) !== JSON.stringify(afterItem)) {
          entries.push({
            ts: now,
            action: 'update',
            entity,
            entityId: id,
            before: redact(beforeItem),
            after: redact(afterItem)
          });
        }
      }
    }
    for (const [id, beforeItem] of beforeMap) {
      if (!afterMap.has(id)) {
        entries.push({ ts: now, action: 'delete', entity, entityId: id, before: redact(beforeItem), after: null });
      }
    }
  }

  for (const entity of AUDIT_OBJECTS) {
    if (JSON.stringify(prev[entity]) !== JSON.stringify(next[entity])) {
      entries.push({
        ts: now,
        action: 'change',
        entity,
        entityId: null,
        before: redact(prev[entity]),
        after: redact(next[entity])
      });
    }
  }

  return entries;
}

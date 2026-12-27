/**
 * Pure Night Audit business logic.
 *
 * Room accommodation is derived dynamically by rebillFolio() from
 * rate_per_night and nights. Night Audit therefore records an immutable run
 * (who ran it, for which date, which rooms/folios, and the daily revenue) and
 * reconciles active folio balances to the rebill result instead of posting
 * duplicate ROOM charges and manually incrementing balances.
 */
import type { Folio, FolioCharge, NightAuditEntry, NightAuditRun, Payment, Room } from '../types.ts';
import { rebillFolio, todayStr } from './billing.ts';
import { nextId } from './ids.ts';

export type { NightAuditEntry, NightAuditRun };

export type NightAuditFailure = 'INVALID_DATE' | 'DUPLICATE_DATE' | 'NO_OCCUPIED_ROOMS' | 'RUN_NOT_FOUND' | 'ALREADY_REVERSED';

export interface NightAuditResult {
  ok: boolean;
  reason?: NightAuditFailure;
  run?: NightAuditRun;
  updatedFolios: Folio[];
  totalPosted: number;
  roomsCharged: number;
}

export interface NightAuditInput {
  auditDate: string;
  actor: string;
  rooms: Room[];
  folios: Folio[];
  charges: FolioCharge[];
  payments: Payment[];
  runs: NightAuditRun[];
  now?: Date;
}

function reconcileFolios(
  folios: Folio[],
  targetFolioIds: Set<number>,
  charges: FolioCharge[],
  payments: Payment[],
  throughDate: string
): Folio[] {
  return folios.map(f => {
    if (!targetFolioIds.has(f.id)) return f;
    const balance = Math.max(0, Math.round(rebillFolio(f, charges, payments, throughDate).balance));
    return balance === f.balance ? f : { ...f, balance };
  });
}

/** Post a day-end audit for `auditDate`, idempotently by date. */
export function runNightAudit(input: NightAuditInput): NightAuditResult {
  const { auditDate, actor, rooms, folios, charges, payments, runs } = input;
  const empty: NightAuditResult = { ok: false, updatedFolios: [], totalPosted: 0, roomsCharged: 0 };

  if (!/^\d{4}-\d{2}-\d{2}$/.test(auditDate || '')) {
    return { ...empty, reason: 'INVALID_DATE' };
  }
  if (runs.some(r => r.status === 'POSTED' && r.auditDate === auditDate)) {
    return { ...empty, reason: 'DUPLICATE_DATE' };
  }

  const entries: NightAuditEntry[] = [];
  for (const room of rooms) {
    if (room.status !== 'OCCUPIED') continue;
    const folio = folios.find(f => f.room_id === room.id && f.status === 'ACTIVE');
    if (folio) entries.push({ folioId: folio.id, roomId: room.id, amount: room.rate });
  }
  if (entries.length === 0) {
    return { ...empty, reason: 'NO_OCCUPIED_ROOMS' };
  }

  const totalPosted = entries.reduce((sum, e) => sum + e.amount, 0);
  const run: NightAuditRun = {
    id: nextId(),
    auditDate,
    status: 'POSTED',
    actor: actor || 'system',
    roomsCharged: entries.length,
    totalPosted,
    entries,
    createdAt: (input.now ?? new Date()).toISOString()
  };
  const targetIds = new Set(entries.map(e => e.folioId));
  const updatedFolios = reconcileFolios(folios, targetIds, charges, payments, auditDate);

  return { ok: true, run, updatedFolios, totalPosted, roomsCharged: entries.length };
}

/** Reverse a posted audit without deleting its immutable record. */
export function reverseNightAudit(
  runId: number,
  runs: NightAuditRun[],
  folios: Folio[],
  charges: FolioCharge[],
  payments: Payment[],
  actor: string,
  now = new Date()
): NightAuditResult {
  const target = runs.find(r => r.id === runId);
  if (!target) return { ok: false, reason: 'RUN_NOT_FOUND', updatedFolios: [], totalPosted: 0, roomsCharged: 0 };
  if (target.status === 'REVERSED') {
    return { ok: false, reason: 'ALREADY_REVERSED', updatedFolios: [], totalPosted: 0, roomsCharged: 0 };
  }

  const reversed: NightAuditRun = {
    ...target,
    status: 'REVERSED',
    reversedAt: now.toISOString(),
    reversedBy: actor || 'system'
  };
  const targetIds = new Set(target.entries.map(e => e.folioId));
  const updatedFolios = reconcileFolios(folios, targetIds, charges, payments, target.auditDate || todayStr());
  return { ok: true, run: reversed, updatedFolios, totalPosted: 0, roomsCharged: 0 };
}

/** Most recent posted audit, for display / reversal controls. */
export function latestPostedRun(runs: NightAuditRun[]): NightAuditRun | null {
  const posted = runs.filter(r => r.status === 'POSTED');
  return posted.length ? posted[posted.length - 1] : null;
}

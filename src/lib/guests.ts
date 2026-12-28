/**
 * Guest identity helpers: find likely duplicate profiles and merge them
 * safely while preserving every folio reference.
 */
import type { Guest } from '../types.ts';
import { normalizeGuestKey } from './cityLedger.ts';

export interface GuestMatch {
  guest: Guest;
  reason: 'guest-id' | 'phone' | 'exact-name' | 'similar-name';
}

function normalizePhone(phone?: string): string {
  return (phone || '').replace(/\D/g, '').replace(/^0/, '');
}

/** Likely existing profiles for the guest being checked in. */
export function findGuestMatches(
  guests: Guest[],
  data: { firstname?: string; surname?: string; phone?: string; email?: string; guest_id?: string }
): GuestMatch[] {
  const first = (data.firstname || '').trim().toLowerCase();
  const last = (data.surname || '').trim().toLowerCase();
  const full = normalizeGuestKey(first, last);
  const phone = normalizePhone(data.phone);
  const email = (data.email || '').trim().toLowerCase();
  const matches: GuestMatch[] = [];
  for (const g of guests) {
    let reason: GuestMatch['reason'] | null = null;
    if (data.guest_id && g.guest_id === data.guest_id) reason = 'guest-id';
    else if (phone && normalizePhone(g.phone) === phone) reason = 'phone';
    else if (email && (g.email || '').trim().toLowerCase() === email) reason = 'phone';
    else if (full && normalizeGuestKey(g.firstname, g.surname) === full) reason = 'exact-name';
    else if (first.length >= 3 && last.length >= 3 &&
      (g.firstname || '').trim().toLowerCase() === first &&
      (g.surname || '').trim().toLowerCase().startsWith(last.slice(0, 3))) reason = 'similar-name';
    if (reason) matches.push({ guest: g, reason });
  }
  const rank = { 'guest-id': 0, 'phone': 1, 'exact-name': 2, 'similar-name': 3 };
  return matches.sort((a, b) => rank[a.reason] - rank[b.reason]);
}

/** Groups of two or more guest profiles sharing a normalized name or phone. */
export function findDuplicateGuestGroups(guests: Guest[]): Guest[][] {
  const byKey = new Map<string, Guest[]>();
  for (const g of guests) {
    const nameKey = normalizeGuestKey(g.firstname, g.surname);
    if (nameKey) {
      const list = byKey.get('name:' + nameKey) || [];
      list.push(g);
      byKey.set('name:' + nameKey, list);
    }
    const phone = normalizePhone(g.phone);
    if (phone.length >= 7) {
      const list = byKey.get('phone:' + phone) || [];
      if (!list.some(x => x.id === g.id)) list.push(g);
      byKey.set('phone:' + phone, list);
    }
  }
  return Array.from(byKey.values())
    .filter(group => group.length > 1)
    .sort((a, b) => a.length - b.length || a[0].firstname.localeCompare(b[0].firstname));
}

/**
 * Merge duplicate guest profiles into `keepId`, filling blank fields from the
 * duplicates and returning a folio guest_id remap so no history is orphaned.
 */
export function planGuestMerge(
  guests: Guest[],
  keepId: number,
  duplicateIds: number[]
): { guests: Guest[]; remap: Record<number, number> } {
  const ids = new Set(duplicateIds.filter(id => id !== keepId));
  const kept = guests.find(g => g.id === keepId);
  if (!kept || ids.size === 0) return { guests, remap: {} };
  const merged: Guest = { ...kept };
  for (const id of ids) {
    const dup = guests.find(g => g.id === id);
    if (!dup) continue;
    for (const [key, value] of Object.entries(dup)) {
      if (key === 'id' || key === 'created_at') continue;
      if ((merged as any)[key] === undefined || (merged as any)[key] === '' || (merged as any)[key] === null) {
        if (value !== undefined && value !== '') (merged as any)[key] = value;
      }
    }
  }
  const remap: Record<number, number> = {};
  for (const id of ids) remap[id] = keepId;
  return {
    guests: guests.filter(g => g.id !== keepId && !ids.has(g.id)).concat([merged]),
    remap
  };
}

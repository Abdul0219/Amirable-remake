import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  clearPendingActions, enqueuePendingAction, loadPendingActions,
  mergePendingPatches, safeParseQueue, savePendingActions, type PendingSyncAction
} from '../src/lib/offlineQueue.ts';

function fakeStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => { map.set(k, v); },
    removeItem: (k: string) => { map.delete(k); }
  };
}

describe('offline sync queue', () => {
  it('coalesces rapid edits for the same base revision into one action', () => {
    let actions: PendingSyncAction[] = [];
    actions = enqueuePendingAction(actions, 'settings', { hotel_name: 'A' }, 4, 1_000_000);
    actions = enqueuePendingAction(actions, 'rooms', [{ id: 1 }], 4, 1_000_200);
    assert.equal(actions.length, 1);
    assert.deepEqual(actions[0].keys, ['settings', 'rooms']);
    assert.deepEqual(actions[0].patch.settings, { hotel_name: 'A' });
    assert.equal(actions[0].baseRevision, 4);
  });

  it('creates a new action after the coalesce window or a revision change', () => {
    let actions: PendingSyncAction[] = [];
    actions = enqueuePendingAction(actions, 'settings', { hotel_name: 'A' }, 4, 1_000_000);
    actions = enqueuePendingAction(actions, 'guests', [{ id: 2 }], 4, 1_000_900);
    actions = enqueuePendingAction(actions, 'folios', [{ id: 3 }], 5, 1_000_950);
    assert.equal(actions.length, 3);
    assert.deepEqual(actions.map(a => a.keys[0]), ['settings', 'guests', 'folios']);
  });

  it('merges patches in order onto authoritative server state', () => {
    const actions: PendingSyncAction[] = [
      { id: '1', queuedAt: '2026-01-01T00:00:00Z', keys: ['settings'], patch: { settings: { hotel_name: 'First' } }, baseRevision: 1 },
      { id: '2', queuedAt: '2026-01-01T00:01:00Z', keys: ['settings'], patch: { settings: { hotel_name: 'Second' } }, baseRevision: 1 }
    ];
    const merged = mergePendingPatches({ settings: { hotel_name: 'Server' }, rooms: [] }, actions);
    assert.equal((merged.settings as any).hotel_name, 'Second');
    assert.deepEqual(merged.rooms, []);
  });

  it('persists and restores queued actions across restarts', () => {
    const storage = fakeStorage();
    const actions = enqueuePendingAction([], 'payments', [{ id: 9 }], 7);
    savePendingActions(actions, storage);
    const restored = loadPendingActions(storage);
    assert.equal(restored.length, 1);
    assert.equal(restored[0].baseRevision, 7);
    clearPendingActions(storage);
    assert.deepEqual(loadPendingActions(storage), []);
  });

  it('ignores corrupt queue data safely', () => {
    assert.deepEqual(safeParseQueue('not json'), []);
    assert.deepEqual(safeParseQueue('{"a":1}'), []);
    assert.deepEqual(safeParseQueue('[{"id":1}]'), []);
  });
});

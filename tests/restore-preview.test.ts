import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { previewRestore, summarizeSection } from '../src/lib/backup.ts';

describe('restore preview', () => {
  it('summarizes collections and settings for the user', () => {
    assert.equal(summarizeSection('rooms', [
      { status: 'OCCUPIED' }, { status: 'VACANT_CLEAN' }, { status: 'OCCUPIED' }
    ]), '3 rooms (2 occupied)');
    assert.equal(summarizeSection('folios', [{}, {}, {}]), '3 folios');
    assert.equal(summarizeSection('settings', { hotel_name: 'Grand View' }), 'Grand View');
    assert.equal(summarizeSection('firstRunCompleted', true), 'Yes');
    assert.equal(summarizeSection('settings', undefined), 'Not present');
  });

  it('detects changed, added, removed and unchanged sections', () => {
    const current = {
      settings: { hotel_name: 'Current Hotel' },
      rooms: [{ id: 1 }],
      guests: [{ id: 1 }],
      paymentsLog: []
    };
    const incoming = {
      settings: { hotel_name: 'Restored Hotel' },
      rooms: [{ id: 1 }],
      folios: [{ id: 7 }],
      paymentsLog: []
    };
    const preview = previewRestore(current, incoming, {
      appVersion: '1.1.1',
      exportedAt: '2026-12-28T00:00:00.000Z',
      schemaVersion: 1
    });
    const byKey = Object.fromEntries(preview.sections.map(s => [s.key, s.status]));
    assert.equal(byKey.settings, 'changed');
    assert.equal(byKey.rooms, 'same');
    assert.equal(byKey.guests, 'removed');
    assert.equal(byKey.folios, 'added');
    assert.equal(byKey.paymentsLog, 'same');
    assert.equal(preview.changedCount, 3);
    assert.equal(preview.appVersion, '1.1.1');
  });

  it('reports zero changes when snapshots are identical', () => {
    const state = { settings: { hotel_name: 'Same' }, rooms: [{ id: 1 }] };
    const preview = previewRestore(state, state);
    assert.equal(preview.changedCount, 0);
    assert.equal(preview.sections.every(s => s.status === 'same'), true);
  });
});

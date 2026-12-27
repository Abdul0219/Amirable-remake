import test from 'node:test';
import assert from 'node:assert/strict';
import { nextId, resetIdSequenceForTests } from '../src/lib/ids.ts';

test('nextId produces unique monotonic IDs even within the same millisecond', () => {
  resetIdSequenceForTests();
  const ids = Array.from({ length: 2000 }, () => nextId());
  const unique = new Set(ids);
  assert.equal(unique.size, ids.length);
  for (let i = 1; i < ids.length; i++) {
    assert.ok(ids[i] > ids[i - 1], `ID ${ids[i]} must exceed ${ids[i - 1]}`);
  }
  assert.ok(Number.isSafeInteger(ids[ids.length - 1]));
});

test('nextId cannot collide with legacy Date.now-based IDs', () => {
  resetIdSequenceForTests();
  const legacyMax = Date.now() + 10_000;
  assert.ok(nextId() > legacyMax);
});

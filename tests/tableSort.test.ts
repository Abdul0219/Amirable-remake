import test from 'node:test';
import assert from 'node:assert/strict';
import { sortRows } from '../src/lib/tableSort.ts';

const rows = [
  { id: 1, name: 'Room 10', rate: 35000 },
  { id: 2, name: 'Room 2', rate: 10000 },
  { id: 3, name: 'Room 1', rate: 25000 },
];

const getters = {
  name: (r: typeof rows[number]) => r.name,
  rate: (r: typeof rows[number]) => r.rate,
};

test('sortRows returns original order when sort is null', () => {
  const result = sortRows(rows, null, getters);
  assert.deepEqual(result.map(r => r.id), [1, 2, 3]);
});

test('sortRows sorts numeric fields ascending and descending without mutating input', () => {
  const asc = sortRows(rows, { key: 'rate', dir: 'asc' }, getters);
  assert.deepEqual(asc.map(r => r.rate), [10000, 25000, 35000]);
  const desc = sortRows(rows, { key: 'rate', dir: 'desc' }, getters);
  assert.deepEqual(desc.map(r => r.rate), [35000, 25000, 10000]);
  assert.deepEqual(rows.map(r => r.id), [1, 2, 3]);
});

test('sortRows uses natural numeric ordering for strings', () => {
  const asc = sortRows(rows, { key: 'name', dir: 'asc' }, getters);
  assert.deepEqual(asc.map(r => r.name), ['Room 1', 'Room 2', 'Room 10']);
});

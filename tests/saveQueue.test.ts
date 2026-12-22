import test from 'node:test';
import assert from 'node:assert/strict';
import { SaveQueue } from '../src/lib/saveQueue.ts';

const noSleep = async () => {};

test('enqueue merges keys and flushes the full state once', async () => {
  const sent: any[] = [];
  const q = new SaveQueue<Record<string, any>>({
    send: async (full) => { sent.push(full); },
    sleep: noSleep,
  });
  q.enqueue('rooms', [1]);
  q.enqueue('guests', [2]);
  const ok = await q.flush();
  assert.equal(ok, true);
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0], { rooms: [1], guests: [2] });
  assert.deepEqual(q.getCache(), { rooms: [1], guests: [2] });
});

test('sendWithRetry retries transient failures with exponential backoff and succeeds', async () => {
  let calls = 0;
  const delays: number[] = [];
  const q = new SaveQueue<Record<string, any>>({
    send: async () => { if (++calls < 3) throw new Error('disk busy'); },
    sleep: async (ms) => { delays.push(ms); },
    baseDelayMs: 100,
    maxRetries: 4,
  });
  q.enqueue('payments', [{ id: 1 }]);
  assert.equal(await q.flush(), true);
  assert.equal(calls, 3);
  assert.deepEqual(delays, [100, 200]);
  assert.deepEqual(q.getCache(), { payments: [{ id: 1 }] });
});

test('flush keeps pending batch on permanent failure so no data is lost', async () => {
  let errors = 0;
  const q = new SaveQueue<Record<string, any>>({
    send: async () => { throw new Error('disk full'); },
    onError: () => { errors++; },
    sleep: noSleep,
    maxRetries: 2,
  });
  q.enqueue('folios', [{ id: 1 }]);
  assert.equal(await q.flush(), false);
  assert.equal(errors, 1);
  // A later successful flush still writes the original change plus newer ones
  let saved: any = null;
  (q as any).opts.send = async (full: any) => { saved = full; };
  q.enqueue('guests', [{ id: 2 }]);
  assert.equal(await q.flush(), true);
  assert.deepEqual(saved, { folios: [{ id: 1 }], guests: [{ id: 2 }] });
});

test('replaceAll atomically writes the full snapshot', async () => {
  const sent: any[] = [];
  const q = new SaveQueue<Record<string, any>>({
    send: async (full) => { sent.push(full); },
    sleep: noSleep,
    initialCache: { old: true },
  });
  await q.replaceAll({ rooms: [], users: [] });
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0], { rooms: [], users: [] });
  assert.equal((sent[0] as any).old, undefined);
  assert.deepEqual(q.getCache(), { rooms: [], users: [] });
});

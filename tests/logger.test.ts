import test from 'node:test';
import assert from 'node:assert/strict';

class MemoryStorage {
  private map = new Map<string, string>();
  getItem(k: string) { return this.map.has(k) ? this.map.get(k)! : null; }
  setItem(k: string, v: string) { this.map.set(k, String(v)); }
  removeItem(k: string) { this.map.delete(k); }
  clear() { this.map.clear(); }
}
(globalThis as any).localStorage = new MemoryStorage();

const { logger, getAppLog, clearAppLog } = await import('../src/lib/logger.ts');

test('logger records entries with level and timestamp, newest first', () => {
  clearAppLog();
  logger.info('App started');
  logger.warn('Low disk space', '12 MB free');
  logger.error('Save failed', 'disk full');
  const log = getAppLog();
  assert.equal(log.length, 3);
  assert.equal(log[0].level, 'error');
  assert.equal(log[0].detail, 'disk full');
  assert.equal(log[2].message, 'App started');
  assert.ok(!Number.isNaN(Date.parse(log[0].ts)));
});

test('logger rotates at 500 entries', () => {
  clearAppLog();
  for (let i = 0; i < 520; i++) logger.info(`entry ${i}`);
  const log = getAppLog();
  assert.equal(log.length, 500);
  assert.equal(log[0].message, 'entry 519');
  assert.equal(log[499].message, 'entry 20');
});

test('clearAppLog empties the log', () => {
  clearAppLog();
  assert.deepEqual(getAppLog(), []);
});

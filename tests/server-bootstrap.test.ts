import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type http from 'node:http';
import { createServer } from '../server/app.ts';
import { ServerDatabase } from '../server/db.ts';
import { clearLoginAttempts } from '../server/auth.ts';
import { hashPassword } from '../src/lib/crypto.ts';

let dir: string;
let db: ServerDatabase;
let server: http.Server;
let base: string;

async function api(p: string, opts: RequestInit = {}): Promise<{ status: number; json: any }> {
  const headers: Record<string, string> = { ...(opts.headers as Record<string, string> || {}) };
  if (opts.body && !headers['Content-Type']) headers['Content-Type'] = 'application/json';
  const res = await fetch(base + p, { ...opts, headers });
  let json: any = null;
  try { json = await res.json(); } catch { /* non-json */ }
  return { status: res.status, json };
}

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'amirable_bootstrap_test_'));
  db = new ServerDatabase(dir);
  server = createServer({ db, distDir: path.join(dir, 'no-dist') });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as { port: number };
  base = `http://127.0.0.1:${addr.port}`;
  clearLoginAttempts();
});

after(async () => {
  if (server) await new Promise<void>(resolve => server.close(() => resolve()));
  if (db) db.close();
  if (dir) fs.rmSync(dir, { recursive: true, force: true });
});

describe('first-run shared server bootstrap', () => {
  it('advertises bootstrapRequired while the database has no users', async () => {
    const health = await api('/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.json.bootstrapRequired, true);
  });

  it('rejects bootstrap without an Admin user', async () => {
    const r = await api('/api/bootstrap', {
      method: 'POST',
      body: JSON.stringify({ users: [{ id: 1, username: 'front', role: 'Front Desk' }], data: {} })
    });
    assert.equal(r.status, 400);
  });

  it('bootstraps the first Admin and starting data, then disables bootstrap', async () => {
    const passwordHash = await hashPassword('AdminPass123');
    const admin = { id: 1, username: 'admin', passwordHash, fullname: 'Admin', role: 'Admin', status: 'Active' };
    const r = await api('/api/bootstrap', {
      method: 'POST',
      body: JSON.stringify({
        users: [admin],
        data: { settings: { hotel_name: 'Amirable Hotel' }, rooms: [{ id: 1, room_number: '101' }] }
      })
    });
    assert.equal(r.status, 200);
    assert.equal(r.json.ok, true);
    assert.ok(r.json.revision > 1);

    const health = await api('/api/health');
    assert.equal(health.json.bootstrapRequired, false);

    const retry = await api('/api/bootstrap', {
      method: 'POST',
      body: JSON.stringify({ users: [admin], data: {} })
    });
    assert.equal(retry.status, 403);

    const login = await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username: 'admin', password: 'AdminPass123' })
    });
    assert.equal(login.status, 200);
    assert.equal(login.json.user.role, 'Admin');

    const state = await api('/api/state', { headers: { Authorization: `Bearer ${login.json.token}` } });
    assert.equal(state.status, 200);
    assert.equal(state.json.data.settings.hotel_name, 'Amirable Hotel');
    assert.equal(state.json.data.firstRunCompleted, true);
    assert.equal(state.json.data.users.length, 1);
    assert.equal(db.readAudit(20).some(e => e.action === 'bootstrap'), true);
  });
});

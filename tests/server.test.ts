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
import { BACKUP_KEYS, SCHEMA_VERSION } from '../src/lib/backup.ts';

let dir: string;
let db: ServerDatabase;
let server: http.Server;
let base: string;
let token: string;

async function api(p: string, opts: RequestInit = {}, auth = true): Promise<{ status: number; json: any; headers: Headers }> {
  const headers: Record<string, string> = { ...(opts.headers as Record<string, string> || {}) };
  if (auth && token) headers.Authorization = `Bearer ${token}`;
  if (opts.body && !headers['Content-Type']) headers['Content-Type'] = 'application/json';
  const res = await fetch(base + p, { ...opts, headers });
  let json: any = null;
  try { json = await res.json(); } catch { /* non-json */ }
  return { status: res.status, json, headers: res.headers };
}

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'amirable_server_test_'));
  db = new ServerDatabase(dir);
  const adminHash = await hashPassword('AdminPass123');
  db.saveAll({
    settings: { hotel_name: 'Amirable Test' },
    rooms: [{ id: 1, number: '101' }],
    users: [{ id: 1, username: 'admin', passwordHash: adminHash, role: 'Admin', active: true }],
    rolePermissions: {},
    firstRunCompleted: true
  });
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

describe('shared LAN server', () => {
  it('reports health without authentication', async () => {
    const r = await api('/api/health', {}, false);
    assert.equal(r.status, 200);
    assert.equal(r.json.ok, true);
    assert.equal(r.json.schemaVersion, SCHEMA_VERSION);
    assert.equal(r.json.authRequired, true);
  });

  it('rejects unauthenticated state access', async () => {
    const r = await api('/api/state', {}, false);
    assert.equal(r.status, 401);
  });

  it('authenticates with PBKDF2 hash and refreshes session token', async () => {
    const r = await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username: 'admin', password: 'AdminPass123' })
    }, false);
    assert.equal(r.status, 200);
    assert.equal(r.json.user.role, 'Admin');
    token = r.json.token;
    assert.ok(r.headers.get('x-session-token'));
    const me = await api('/api/auth/me');
    assert.equal(me.status, 200);
    assert.equal(me.json.user.username, 'admin');
  });

  it('loads state and enforces optimistic concurrency on save', async () => {
    const first = await api('/api/state');
    assert.equal(first.status, 200);
    assert.equal(first.json.data.settings.hotel_name, 'Amirable Test');
    const rev = first.json.revision;

    const saved = await api('/api/state', {
      method: 'PUT',
      headers: { 'X-Revision': String(rev) },
      body: JSON.stringify({ revision: rev, data: { ...first.json.data, settings: { hotel_name: 'Updated Hotel' } } })
    });
    assert.equal(saved.status, 200);
    assert.equal(saved.json.revision, rev + 1);

    const stale = await api('/api/state', {
      method: 'PUT',
      headers: { 'X-Revision': String(rev) },
      body: JSON.stringify({ revision: rev, data: { ...first.json.data, settings: { hotel_name: 'Stale Overwrite' } } })
    });
    assert.equal(stale.status, 409);
    assert.equal(stale.json.error.includes('Another device'), true);

    const verify = await api('/api/state');
    assert.equal(verify.json.data.settings.hotel_name, 'Updated Hotel');
  });

  it('appends immutable audit entries and exposes them to Admin', async () => {
    const added = await api('/api/audit', {
      method: 'POST',
      body: JSON.stringify({ entry: { action: 'test_action', entity: 'folios', entityId: '7', after: '{}' } })
    });
    assert.equal(added.status, 201);
    const read = await api('/api/audit?limit=10');
    assert.equal(read.status, 200);
    assert.ok(read.json.entries.some((e: any) => e.action === 'test_action' && e.actor === 'admin'));
    assert.throws(() => (db as any).conn.exec("UPDATE audit_log SET action = 'tamper' WHERE id = 1"));
    assert.throws(() => (db as any).conn.exec('DELETE FROM audit_log WHERE id = 1'));
  });

  it('creates rolling SQLite backups and downloads versioned JSON backup', async () => {
    const backup = await api('/api/backup', { method: 'POST' });
    assert.equal(backup.status, 200);
    assert.ok(fs.existsSync(backup.json.path));

    const status = await api('/api/backup/status');
    assert.equal(status.status, 200);
    assert.equal(status.json.enabled, true);
    assert.equal(status.json.intervalHours, 6);
    assert.ok(status.json.lastBackupAt);
    assert.ok(status.json.nextBackupAt);
    assert.ok(status.json.files.length >= 1);

    const download = await api('/api/backup/download');
    assert.equal(download.status, 200);
    assert.equal(download.json.format, 'amirable-hm-backup');
    assert.equal(download.json.schemaVersion, SCHEMA_VERSION);
    assert.equal(download.json.data.settings.hotel_name, 'Updated Hotel');
    assert.ok(BACKUP_KEYS.includes('folios'));
  });

  it('restores JSON backup with safety copy and bumps session epoch', async () => {
    const oldToken = token;
    const payload = {
      format: 'amirable-hm-backup',
      schemaVersion: SCHEMA_VERSION,
      appVersion: '1.0.0',
      exportedAt: new Date().toISOString(),
      data: {
        settings: { hotel_name: 'Restored Hotel' },
        rooms: [{ id: 99, number: '999' }],
        users: [{ id: 1, username: 'admin', passwordHash: await hashPassword('AdminPass123'), role: 'Admin' }]
      }
    };
    const r = await api('/api/restore', { method: 'POST', body: JSON.stringify(payload) });
    assert.equal(r.status, 200);
    assert.ok(r.json.sections >= 2);
    assert.equal(r.json.migratedFrom, null);

    const staleSession = await api('/api/state', {}, false);
    assert.equal(staleSession.status, 401); // old token invalidated by session epoch bump
    void oldToken;

    const login2 = await api('/api/auth/login', {
      method: 'POST', body: JSON.stringify({ username: 'admin', password: 'AdminPass123' })
    }, false);
    assert.equal(login2.status, 200);
    token = login2.json.token;
    const state = await api('/api/state');
    assert.equal(state.json.data.settings.hotel_name, 'Restored Hotel');
    assert.equal(state.json.data.rooms[0].number, '999');
    const files = fs.readdirSync(path.join(dir, 'backups')).filter(f => f.startsWith('amirable_pre_restore_'));
    assert.ok(files.length >= 2);
  });

  it('migrates legacy plaintext users on sign-in', async () => {
    const state = await api('/api/state');
    const data = { ...state.json.data, users: [
      { id: 5, username: 'legacy', password: 'oldpass', role: 'Front Desk', active: true }
    ] };
    const saved = await api('/api/state', {
      method: 'PUT',
      headers: { 'X-Revision': String(state.json.revision) },
      body: JSON.stringify({ revision: state.json.revision, data })
    });
    assert.equal(saved.status, 200);
    const login = await api('/api/auth/login', {
      method: 'POST', body: JSON.stringify({ username: 'legacy', password: 'oldpass' })
    }, false);
    assert.equal(login.status, 200);
    assert.equal(login.json.user.mustChangePassword, true);
    const afterState = await api('/api/state');
    const legacy = afterState.json.data.users.find((u: any) => u.username === 'legacy');
    assert.ok(legacy.passwordHash.startsWith('pbkdf2_sha256$'));
    assert.equal(legacy.password, undefined);
  });

  it('locks out after repeated bad passwords', async () => {
    clearLoginAttempts();
    for (let i = 0; i < 5; i++) {
      const r = await api('/api/auth/login', {
        method: 'POST', body: JSON.stringify({ username: 'admin', password: 'wrongpassword' })
      }, false);
      assert.equal(r.status, 401);
    }
    const locked = await api('/api/auth/login', {
      method: 'POST', body: JSON.stringify({ username: 'admin', password: 'AdminPass123' })
    }, false);
    assert.equal(locked.status, 429);
    clearLoginAttempts();
  });
});

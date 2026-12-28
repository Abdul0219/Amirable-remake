/**
 * Server-side SQLite store — mirrors src-tauri/src/db/mod.rs semantics.
 * Uses Node 22's built-in node:sqlite (no native addon to compile).
 *
 * Schema: app_data (canonical key/value JSON), immutable audit_log,
 * and meta (server-only revision / session secret / session epoch).
 * PRAGMA user_version is the on-disk schema guard shared with the Rust client.
 */
import { DatabaseSync } from 'node:sqlite';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { BACKUP_KEYS, SCHEMA_VERSION, validateBackup } from '../src/lib/backup.ts';

export const SERVER_SCHEMA_VERSION = SCHEMA_VERSION;

export interface AuditEntry {
  id: number;
  ts: string;
  actor: string;
  action: string;
  entity: string;
  entityId: string | null;
  before: string | null;
  after: string | null;
}

export interface BackupResult {
  path: string;
  envelope?: Record<string, unknown>;
}

function assertLocalPath(dir: string): void {
  const raw = path.resolve(dir);
  const unc = raw.startsWith('\\\\') || raw.startsWith('//');
  if (unc) {
    throw new Error('The server database must live on a local drive, not a UNC or mapped network share.');
  }
}

export class ServerDatabase {
  readonly dataDir: string;
  readonly dbPath: string;
  private conn: DatabaseSync;

  constructor(dataDir: string) {
    assertLocalPath(dataDir);
    this.dataDir = path.resolve(dataDir);
    fs.mkdirSync(this.dataDir, { recursive: true });
    this.dbPath = path.join(this.dataDir, 'amirable.db');
    this.conn = new DatabaseSync(this.dbPath);
    this.conn.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA foreign_keys = ON;
      PRAGMA busy_timeout = 5000;
      PRAGMA synchronous = FULL;
      CREATE TABLE IF NOT EXISTS app_data (
          key   TEXT PRIMARY KEY,
          value TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS meta (
          key   TEXT PRIMARY KEY,
          value TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS audit_log (
          id        INTEGER PRIMARY KEY AUTOINCREMENT,
          ts        TEXT NOT NULL,
          actor     TEXT NOT NULL,
          action    TEXT NOT NULL,
          entity    TEXT NOT NULL,
          entity_id TEXT,
          before    TEXT,
          after     TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_audit_log_ts ON audit_log(ts);
      CREATE INDEX IF NOT EXISTS idx_audit_log_entity ON audit_log(entity, entity_id);
      CREATE TRIGGER IF NOT EXISTS audit_log_no_update
          BEFORE UPDATE ON audit_log
          BEGIN SELECT RAISE(ABORT, 'audit_log is immutable'); END;
      CREATE TRIGGER IF NOT EXISTS audit_log_no_delete
          BEFORE DELETE ON audit_log
          BEGIN SELECT RAISE(ABORT, 'audit_log is immutable'); END;
    `);
    this.migrate();
    this.initMeta();
  }

  private migrate(): void {
    const row = this.conn.prepare('PRAGMA user_version').get() as { user_version: number };
    const version = Number(row.user_version);
    if (version > SERVER_SCHEMA_VERSION) {
      throw new Error(`Database schema version ${version} is newer than supported version ${SERVER_SCHEMA_VERSION}. Update the server first.`);
    }
    if (version < SERVER_SCHEMA_VERSION) {
      this.conn.exec(`PRAGMA user_version = ${SERVER_SCHEMA_VERSION}`);
    }
  }

  private initMeta(): void {
    const put = this.conn.prepare('INSERT OR IGNORE INTO meta (key, value) VALUES (?, ?)');
    put.run('revision', '1');
    put.run('session_epoch', '1');
    put.run('session_secret', randomBytes(32).toString('hex'));
  }

  private getMeta(key: string): string {
    const row = this.conn.prepare('SELECT value FROM meta WHERE key = ?').get(key) as { value: string } | undefined;
    return row?.value ?? '';
  }

  private setMeta(key: string, value: string): void {
    this.conn.prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value);
  }

  getRevision(): number {
    return Number(this.getMeta('revision')) || 1;
  }

  getSessionSecret(): string {
    return this.getMeta('session_secret');
  }

  getSessionEpoch(): number {
    return Number(this.getMeta('session_epoch')) || 1;
  }

  bumpSessionEpoch(): void {
    this.setMeta('session_epoch', String(this.getSessionEpoch() + 1));
  }

  loadAll(): Record<string, unknown> {
    const rows = this.conn.prepare('SELECT key, value FROM app_data').all() as Array<{ key: string; value: string }>;
    const out: Record<string, unknown> = {};
    for (const row of rows) {
      try {
        out[row.key] = JSON.parse(row.value);
      } catch {
        out[row.key] = row.value;
      }
    }
    return out;
  }

  /**
   * Atomic full-state upsert with optimistic concurrency.
   * When expectedRevision is supplied and stale, returns { conflict: true, revision, data }.
   */
  saveAll(
    data: Record<string, unknown>,
    expectedRevision?: number
  ): { ok: true; revision: number } | { ok: false; conflict: true; revision: number; data: Record<string, unknown> } {
    this.conn.exec('BEGIN IMMEDIATE');
    try {
      const current = this.getRevision();
      if (expectedRevision !== undefined && expectedRevision !== current) {
        this.conn.exec('ROLLBACK');
        return { ok: false, conflict: true, revision: current, data: this.loadAll() };
      }
      const upsert = this.conn.prepare(
        'INSERT INTO app_data (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
      );
      for (const [key, value] of Object.entries(data)) {
        upsert.run(key, JSON.stringify(value));
      }
      const next = current + 1;
      this.setMeta('revision', String(next));
      this.conn.exec('COMMIT');
      return { ok: true, revision: next };
    } catch (e) {
      try { this.conn.exec('ROLLBACK'); } catch { /* ignore rollback error */ }
      throw e;
    }
  }

  /** Full replace used by restore: drops stale keys not present in the snapshot. */
  replaceAll(data: Record<string, unknown>): number {
    this.conn.exec('BEGIN IMMEDIATE');
    try {
      this.conn.exec('DELETE FROM app_data');
      const insert = this.conn.prepare('INSERT INTO app_data (key, value) VALUES (?, ?)');
      let count = 0;
      for (const key of BACKUP_KEYS) {
        if (key in data && key !== 'firstRunCompleted') {
          insert.run(key, JSON.stringify(data[key]));
          count++;
        }
      }
      this.setMeta('revision', String(this.getRevision() + 1));
      this.bumpSessionEpoch();
      this.conn.exec('COMMIT');
      return count;
    } catch (e) {
      try { this.conn.exec('ROLLBACK'); } catch { /* ignore */ }
      throw e;
    }
  }

  appendAudit(entry: Omit<AuditEntry, 'id'>): void {
    this.conn.prepare(
      `INSERT INTO audit_log (ts, actor, action, entity, entity_id, before, after)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(entry.ts, entry.actor, entry.action, entry.entity, entry.entityId, entry.before, entry.after);
  }

  readAudit(limit = 200): AuditEntry[] {
    const n = Math.max(1, Math.min(5000, Math.floor(limit)));
    const rows = this.conn.prepare(
      `SELECT id, ts, actor, action, entity, entity_id, before, after
       FROM audit_log ORDER BY id DESC LIMIT ?`
    ).all(n) as Array<{
      id: number; ts: string; actor: string; action: string; entity: string;
      entity_id: string | null; before: string | null; after: string | null;
    }>;
    return rows.map(r => ({
      id: r.id, ts: r.ts, actor: r.actor, action: r.action, entity: r.entity,
      entityId: r.entity_id, before: r.before, after: r.after
    }));
  }

  /** Consistent self-contained SQLite copy using VACUUM INTO (dest must not exist). */
  backupDb(dest: string): string {
    const target = path.resolve(dest);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    try { fs.unlinkSync(target); } catch { /* absent is fine */ }
    this.conn.prepare('VACUUM INTO ?').run(target);
    return target;
  }

  /** Rolling automatic safety backup in <dataDir>/backups (last 5). */
  backupDbAuto(): string {
    const dir = path.join(this.dataDir, 'backups');
    fs.mkdirSync(dir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[-:.TZ]/g, '_').slice(0, 23);
    const dest = path.join(dir, `amirable_pre_restore_${stamp}.db`);
    this.backupDb(dest);
    try {
      const files = fs.readdirSync(dir)
        .filter(f => f.startsWith('amirable_pre_restore_'))
        .sort()
        .map(f => path.join(dir, f));
      while (files.length > 5) {
        const old = files.shift();
        if (old) fs.unlinkSync(old);
      }
    } catch { /* rotation is best-effort */ }
    return dest;
  }

  /** Inspect the rolling backup directory for scheduled-backup status. */
  listBackups(): { name: string; size: number; modifiedAt: string }[] {
    const dir = path.join(this.dataDir, 'backups');
    try {
      return fs.readdirSync(dir)
        .filter(f => f.startsWith('amirable_') && f.endsWith('.db'))
        .map(name => {
          const st = fs.statSync(path.join(dir, name));
          return { name, size: st.size, modifiedAt: st.mtime.toISOString() };
        })
        .sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt));
    } catch {
      return [];
    }
  }

  /** Build a versioned JSON backup envelope compatible with the desktop restore UI. */
  buildJsonBackup(appVersion: string): Record<string, unknown> {
    const data = this.loadAll();
    const users = Array.isArray(data.users) ? data.users : [];
    return {
      format: 'amirable-hm-backup',
      schemaVersion: SERVER_SCHEMA_VERSION,
      appVersion,
      exportedAt: new Date().toISOString(),
      data: {
        ...data,
        firstRunCompleted: users.length > 0
      }
    };
  }

  /**
   * Safety-backup, validate, and atomically replace app_data from a JSON envelope.
   * Immutable audit history is preserved and a restore audit entry is appended.
   */
  restoreJsonBackup(raw: unknown, appVersion: string, actor: string): { sections: number; safetyPath: string; migratedFrom: number | null } {
    const check = validateBackup(raw);
    if (check.ok === false) throw new Error(check.error);
    const safetyPath = this.backupDbAuto();
    const sections = this.replaceAll(check.snapshot);
    this.appendAudit({
      ts: new Date().toISOString(),
      actor,
      action: 'restore',
      entity: 'backup',
      entityId: null,
      before: null,
      after: JSON.stringify({ sections, appVersion, migratedFrom: check.migratedFrom })
    });
    return { sections, safetyPath, migratedFrom: check.migratedFrom };
  }

  close(): void {
    this.conn.close();
  }
}

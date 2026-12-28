/**
 * HTTP API + static host for the shared Amirable HM server.
 * Single source of truth: one SQLite database, optimistic-concurrency state
 * writes, immutable audit trail, rolling backups, and versioned JSON restore.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { APP_VERSION, SCHEMA_VERSION } from '../src/lib/backup.ts';
import { ServerDatabase } from './db.ts';
import { isAdmin, issueToken, login, verifyToken, type Session } from './auth.ts';

export const SCHEDULED_BACKUP_HOURS = 6;
const MAX_BODY_BYTES = 25 * 1024 * 1024;
const DIST_DIR = path.resolve(process.cwd(), 'dist');

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json'
};

export interface ServerOptions {
  db: ServerDatabase;
  distDir?: string;
  appVersion?: string;
  corsOrigin?: string;
}

interface RequestContext {
  req: http.IncomingMessage;
  res: http.ServerResponse;
  url: URL;
  body: unknown;
  session: Session | null;
  db: ServerDatabase;
  appVersion: string;
}

function send(res: http.ServerResponse, status: number, payload: unknown, extraHeaders: Record<string, string> = {}): void {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...extraHeaders
  });
  res.end(body);
}

function readBody(req: http.IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error('Request body too large.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8');
      if (!text) return resolve(null);
      try {
        resolve(JSON.parse(text));
      } catch {
        reject(new Error('Invalid JSON body.'));
      }
    });
    req.on('error', reject);
  });
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function serveStatic(distDir: string, pathname: string, res: http.ServerResponse): void {
  const safePath = path.normalize(pathname).replace(/^(\.\.[/\\])+/, '');
  let filePath = path.join(distDir, safePath === '/' || safePath === '\\' ? 'index.html' : safePath);
  if (!filePath.startsWith(path.resolve(distDir))) {
    res.writeHead(403); res.end('Forbidden'); return;
  }
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(distDir, 'index.html');
  }
  if (!fs.existsSync(filePath)) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Amirable HM server is running. Build the frontend (npm run build) to serve the app from here.');
    return;
  }
  const ext = path.extname(filePath).toLowerCase();
  const immutable = filePath !== path.join(distDir, 'index.html') && safePath.startsWith('assets' + path.sep);
  res.writeHead(200, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Cache-Control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
    'X-Content-Type-Options': 'nosniff'
  });
  fs.createReadStream(filePath).pipe(res);
}

export function createServer(options: ServerOptions): http.Server {
  const { db } = options;
  const distDir = options.distDir ?? DIST_DIR;
  const appVersion = options.appVersion ?? APP_VERSION;
  const corsOrigin = options.corsOrigin ?? '';

  return http.createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
    const origin = req.headers.origin;

    // Reflect the requesting origin by default (LAN / Capacitor localhost / dev),
    // or lock it down when AMIRABLE_CORS_ORIGIN is set.
    const allowOrigin = corsOrigin || origin || '*';
    const corsHeaders: Record<string, string> = {
      'Access-Control-Allow-Origin': allowOrigin,
      'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Revision',
      'Access-Control-Expose-Headers': 'X-Session-Token, X-Revision, Content-Disposition',
      'Vary': 'Origin'
    };

    if (req.method === 'OPTIONS') {
      res.writeHead(204, corsHeaders);
      res.end();
      return;
    }

    if (!url.pathname.startsWith('/api/')) {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405, corsHeaders); res.end('Method Not Allowed'); return;
      }
      // When the app is opened directly from the shared server, default it to
      // server mode so the first-run local wizard is skipped.
      if (url.pathname === '/' && !url.searchParams.has('server')) {
        const host = String(req.headers.host || '');
        if (/^[A-Za-z0-9.:_-]+$/.test(host)) {
          res.writeHead(302, { ...corsHeaders, Location: `/?server=${encodeURIComponent('http://' + host)}` });
          res.end();
          return;
        }
      }
      serveStatic(distDir, url.pathname, res);
      return;
    }

    let body: unknown = null;
    try {
      body = await readBody(req);
    } catch (e: any) {
      send(res, 400, { error: e?.message || 'Invalid request body.' }, corsHeaders);
      return;
    }

    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const session = token ? verifyToken(db, token) : null;
    const ctx: RequestContext = { req, res, url, body, session, db, appVersion };
    const refreshed = session ? { 'X-Session-Token': issueToken(db, {
      id: session.userId, username: session.username, role: session.role,
      mustChangePassword: session.mustChangePassword
    }) } : {};
    const headers = { ...corsHeaders, ...refreshed };

    try {
      await route(ctx, headers);
    } catch (e: any) {
      console.error('[server] unhandled error', e);
      send(res, 500, { error: e?.message || 'Internal server error.' }, headers);
    }
  });
}

async function route({ req, res, url, body, session, db, appVersion }: RequestContext, headers: Record<string, string>): Promise<void> {
  const p = url.pathname;
  const method = req.method ?? 'GET';

  if (p === '/api/health' && method === 'GET') {
    const healthUsers = db.loadAll().users;
    send(res, 200, {
      ok: true,
      appVersion: APP_VERSION,
      schemaVersion: SCHEMA_VERSION,
      revision: db.getRevision(),
      serverTime: new Date().toISOString(),
      authRequired: true,
      // True only while the database has no user account yet. The desktop
      // first-run wizard uses this to decide whether it may seed the very
      // first Admin account over loopback; `/api/bootstrap` is hard-disabled
      // as soon as a user exists.
      bootstrapRequired: !Array.isArray(healthUsers) || healthUsers.length === 0
    }, headers);
    return;
  }

  // One-time first-run bootstrap: create the initial Admin account and
  // starting state on a fresh server database. Hard-disabled once any user
  // exists, and restricted to loopback so only the local setup wizard on the
  // server machine can initialise an empty database.
  if (p === '/api/bootstrap' && method === 'POST') {
    const remote = req.socket.remoteAddress || '';
    const isLoopback = remote === '127.0.0.1' || remote === '::1' || remote === '::ffff:127.0.0.1';
    if (!isLoopback) {
      send(res, 403, { error: 'Bootstrap is only available from the server machine.' }, headers);
      return;
    }
    const state = db.loadAll();
    const existingUsers = Array.isArray(state.users) ? state.users as unknown[] : [];
    if (existingUsers.length > 0) {
      send(res, 403, { error: 'This server already has user accounts. Bootstrap is disabled.' }, headers);
      return;
    }
    const b = isPlainObject(body) ? body : {};
    const bootstrapUsers = Array.isArray(b.users) ? b.users : [];
    const hasAdmin = bootstrapUsers.some(u => isPlainObject(u) && String(u.role ?? '').toLowerCase() === 'admin');
    if (!hasAdmin) {
      send(res, 400, { error: 'Bootstrap requires at least one Admin user.' }, headers);
      return;
    }
    const bootstrapData = isPlainObject(b.data) ? b.data : {};
    const saved = db.saveAll({ ...bootstrapData, users: bootstrapUsers, firstRunCompleted: true });
    if (saved.ok === false) {
      send(res, 409, { error: 'Another device is saving at the same time. Retry setup.', revision: saved.revision }, headers);
      return;
    }
    db.appendAudit({
      ts: new Date().toISOString(), actor: 'system',
      action: 'bootstrap', entity: 'users', entityId: null, before: null,
      after: JSON.stringify({ revisions: saved.revision, users: bootstrapUsers.length })
    });
    send(res, 200, { ok: true, revision: saved.revision }, headers);
    return;
  }

  if (p === '/api/auth/login' && method === 'POST') {
    const b = isPlainObject(body) ? body : {};
    const result = await login(db, String(b.username ?? ''), String(b.password ?? ''), req.socket.remoteAddress ?? '');
    if (result.ok === false) {
      send(res, result.status, { error: result.error }, headers);
      return;
    }
    db.appendAudit({
      ts: new Date().toISOString(),
      actor: result.user.username,
      action: 'login',
      entity: 'session',
      entityId: String(result.user.id),
      before: null,
      after: null
    });
    send(res, 200, {
      token: result.token,
      revision: result.revision,
      user: {
        id: result.user.id,
        username: result.user.username,
        role: result.user.role ?? 'Front Desk',
        mustChangePassword: !!result.user.mustChangePassword
      }
    }, { ...headers, 'X-Session-Token': result.token });
    return;
  }

  if (!session) {
    send(res, 401, { error: 'Authentication required.' }, headers);
    return;
  }

  if (p === '/api/auth/me' && method === 'GET') {
    send(res, 200, {
      user: {
        id: session.userId, username: session.username,
        role: session.role, mustChangePassword: session.mustChangePassword
      },
      revision: db.getRevision()
    }, headers);
    return;
  }

  if (p === '/api/state') {
    if (method === 'GET') {
      send(res, 200, { revision: db.getRevision(), data: db.loadAll() }, headers);
      return;
    }
    if (method === 'PUT') {
      const b = isPlainObject(body) ? body : null;
      if (!b || !isPlainObject(b.data)) {
        send(res, 400, { error: 'Body must contain a data object.' }, headers);
        return;
      }
      const headerRev = req.headers['x-revision'];
      const expected = typeof headerRev === 'string' && headerRev !== ''
        ? Number(headerRev)
        : (typeof b.revision === 'number' ? b.revision : undefined);
      const result = db.saveAll(b.data, Number.isFinite(expected) ? expected : undefined);
      if (result.ok === false) {
        send(res, 409, { error: 'Another device saved newer data. Reload before saving.', revision: result.revision, data: result.data }, headers);
        return;
      }
      const changedKeys = Object.keys(b.data).sort().join(',');
      db.appendAudit({
        ts: new Date().toISOString(),
        actor: session.username,
        action: 'save_state',
        entity: 'app_data',
        entityId: String(result.revision),
        before: null,
        after: JSON.stringify({ revision: result.revision, keys: changedKeys })
      });
      send(res, 200, { revision: result.revision }, headers);
      return;
    }
  }

  if (p === '/api/audit' && method === 'GET') {
    if (!isAdmin(session.role)) {
      send(res, 403, { error: 'Admin permission required.' }, headers);
      return;
    }
    const limit = Number(url.searchParams.get('limit') || '200');
    send(res, 200, { entries: db.readAudit(Number.isFinite(limit) ? limit : 200) }, headers);
    return;
  }

  if (p === '/api/audit' && method === 'POST') {
    const b = isPlainObject(body) ? body : null;
    if (!b || !isPlainObject(b.entry)) {
      send(res, 400, { error: 'Body must contain an entry object.' }, headers);
      return;
    }
    const e = b.entry;
    db.appendAudit({
      ts: typeof e.ts === 'string' ? e.ts : new Date().toISOString(),
      actor: session.username,
      action: String(e.action ?? 'unknown'),
      entity: String(e.entity ?? 'unknown'),
      entityId: e.entityId == null ? null : String(e.entityId),
      before: e.before == null ? null : String(e.before),
      after: e.after == null ? null : String(e.after)
    });
    send(res, 201, { ok: true }, headers);
    return;
  }

  if (p === '/api/backup' && method === 'POST') {
    if (!isAdmin(session.role)) {
      send(res, 403, { error: 'Admin permission required.' }, headers);
      return;
    }
    const filePath = db.backupDbAuto();
    db.appendAudit({
      ts: new Date().toISOString(), actor: session.username,
      action: 'backup_db', entity: 'backup', entityId: null, before: null, after: filePath
    });
    send(res, 200, { path: filePath }, headers);
    return;
  }

  if (p === '/api/backup/status' && method === 'GET') {
    if (!isAdmin(session.role)) {
      send(res, 403, { error: 'Admin permission required.' }, headers);
      return;
    }
    const files = db.listBackups();
    const last = files[0] || null;
    const intervalMs = SCHEDULED_BACKUP_HOURS * 60 * 60 * 1000;
    const lastMs = last ? Date.parse(last.modifiedAt) : 0;
    send(res, 200, {
      enabled: true,
      intervalHours: SCHEDULED_BACKUP_HOURS,
      lastBackupAt: last?.modifiedAt ?? null,
      nextBackupAt: new Date(lastMs ? lastMs + intervalMs : Date.now()).toISOString(),
      files: files.slice(0, 5),
      path: last ? path.join(db.dataDir, 'backups', last.name) : null
    }, headers);
    return;
  }

  if (p === '/api/backup/download' && method === 'GET') {
    if (!isAdmin(session.role)) {
      send(res, 403, { error: 'Admin permission required.' }, headers);
      return;
    }
    const envelope = db.buildJsonBackup(appVersion);
    res.writeHead(200, {
      ...headers,
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="AmirableHM_Backup_${new Date().toISOString().slice(0, 10)}.json"`
    });
    res.end(JSON.stringify(envelope, null, 2));
    return;
  }

  if (p === '/api/restore' && method === 'POST') {
    if (!isAdmin(session.role)) {
      send(res, 403, { error: 'Admin permission required.' }, headers);
      return;
    }
    const result = db.restoreJsonBackup(body, appVersion, session.username);
    send(res, 200, result, headers);
    return;
  }

  send(res, 404, { error: 'Unknown API endpoint.' }, headers);
}

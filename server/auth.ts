/**
 * Server authentication: PBKDF2-SHA256 credentials from app_data.users,
 * HMAC-SHA256 signed session tokens, sliding 30-minute idle timeout,
 * login lockout, and one-time legacy plaintext password migration.
 */
import crypto from 'node:crypto';
import { hashPassword, isHashedPassword, verifyPassword, verifyLegacyPassword } from '../src/lib/crypto.ts';
import type { ServerDatabase } from './db.ts';

export const IDLE_TIMEOUT_MS = 30 * 60 * 1000;
const MAX_FAILURES = 5;
const LOCKOUT_MS = 15 * 60 * 1000;

export interface Session {
  userId: number;
  username: string;
  role: string;
  mustChangePassword: boolean;
  epoch: number;
  exp: number;
}

export interface UserRecord {
  id: number;
  username: string;
  password?: string;
  passwordHash?: string;
  role?: string;
  mustChangePassword?: boolean;
  active?: boolean;
}

interface Attempt {
  failures: number;
  lockedUntil: number;
}
const attempts = new Map<string, Attempt>();

function constantTimeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

function sign(payloadB64: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(payloadB64).digest('base64url');
}

export function issueToken(db: ServerDatabase, user: UserRecord): string {
  const payload = {
    u: user.id,
    n: user.username,
    r: user.role ?? 'Front Desk',
    m: !!user.mustChangePassword,
    e: db.getSessionEpoch(),
    exp: Date.now() + IDLE_TIMEOUT_MS
  };
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${body}.${sign(body, db.getSessionSecret())}`;
}

export function verifyToken(db: ServerDatabase, token: string): Session | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!constantTimeEqual(sig, sign(body, db.getSessionSecret()))) return null;
  try {
    const p = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (typeof p.exp !== 'number' || p.exp < Date.now()) return null;
    if (p.e !== db.getSessionEpoch()) return null;
    if (typeof p.u !== 'number' || typeof p.n !== 'string') return null;
    return {
      userId: p.u,
      username: p.n,
      role: typeof p.r === 'string' ? p.r : 'Front Desk',
      mustChangePassword: !!p.m,
      epoch: p.e,
      exp: p.exp
    };
  } catch {
    return null;
  }
}

export function isAdmin(role: string): boolean {
  return role.toLowerCase() === 'admin';
}

export async function login(
  db: ServerDatabase,
  username: string,
  password: string,
  clientKey = ''
): Promise<{ ok: true; user: UserRecord; token: string; revision: number } | { ok: false; error: string; status: number }> {
  if (!username || !password) return { ok: false, error: 'Username and password are required.', status: 400 };
  const key = `${clientKey}:${username.toLowerCase()}`;
  const now = Date.now();
  const attempt = attempts.get(key);
  if (attempt && attempt.lockedUntil > now) {
    const mins = Math.ceil((attempt.lockedUntil - now) / 60000);
    return { ok: false, error: `Too many failed attempts. Try again in ${mins} minute(s).`, status: 429 };
  }

  const state = db.loadAll();
  const users: UserRecord[] = Array.isArray(state.users) ? state.users as UserRecord[] : [];
  const user = users.find(u => u.username === username && u.active !== false);
  let ok = false;
  let legacyMatch = false;

  if (user) {
    if (isHashedPassword(user.passwordHash)) {
      ok = await verifyPassword(password, user.passwordHash);
    } else if (typeof user.password === 'string') {
      legacyMatch = verifyLegacyPassword(password, user.password);
      ok = legacyMatch;
    }
  }

  if (!ok) {
    const next = attempt && attempt.lockedUntil <= now ? attempt.failures + 1 : (attempt?.failures ?? 0) + 1;
    attempts.set(key, { failures: next, lockedUntil: next >= MAX_FAILURES ? now + LOCKOUT_MS : 0 });
    return { ok: false, error: 'Invalid username or password.', status: 401 };
  }

  attempts.delete(key);
  let finalUser = user!;
  let revision = db.getRevision();

  if (legacyMatch) {
    // One-time migration of legacy plaintext passwords; force password change.
    const migrated: UserRecord[] = [];
    for (const u of users) {
      if (!isHashedPassword(u.passwordHash) && typeof u.password === 'string') {
        const { password: _legacy, ...rest } = u;
        migrated.push({ ...rest, passwordHash: await hashPassword(u.password), mustChangePassword: true });
      } else {
        migrated.push(u);
      }
    }
    const saved = db.saveAll({ ...state, users: migrated });
    if (!saved.ok) return { ok: false, error: 'Concurrent update while migrating credentials. Retry sign-in.', status: 409 };
    revision = saved.revision;
    finalUser = migrated.find(u => u.username === username)!;
    db.appendAudit({
      ts: new Date().toISOString(),
      actor: username,
      action: 'migrate_passwords',
      entity: 'users',
      entityId: String(finalUser.id),
      before: null,
      after: JSON.stringify({ count: migrated.length })
    });
  }

  return { ok: true, user: finalUser, token: issueToken(db, finalUser), revision };
}

export function clearLoginAttempts(): void {
  attempts.clear();
}

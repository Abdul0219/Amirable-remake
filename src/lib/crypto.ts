// Password hashing and policy, shared by browser and Tauri modes.
// Uses the platform Web Crypto API (PBKDF2-HMAC-SHA256) so credentials are
// never stored in plaintext in either localStorage or the SQLite app_data store.

const ALGORITHM = 'PBKDF2';
const HASH = 'SHA-256';
const ITERATIONS = 310_000; // OWASP 2023 minimum for PBKDF2-HMAC-SHA256
const SALT_BYTES = 16;
const KEY_BITS = 256;
const PREFIX = 'pbkdf2_sha256';

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
}

function fromHex(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

async function deriveHash(password: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    // Older embedded WebView2 / non-secure context: use the byte-compatible
    // pure-JS implementation so sign-in never breaks after an upgrade.
    const { pbkdf2Sha256 } = await import('./pbkdf2Fallback.ts');
    return pbkdf2Sha256(password, salt, iterations, KEY_BITS / 8);
  }
  const key = await subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    ALGORITHM,
    false,
    ['deriveBits']
  );
  const bits = await subtle.deriveBits(
    { name: ALGORITHM, salt: salt as BufferSource, iterations, hash: HASH },
    key,
    KEY_BITS
  );
  return new Uint8Array(bits);
}

/** Hash a password with a fresh random salt. Format: pbkdf2_sha256$<iterations>$<saltHex>$<hashHex> */
export async function hashPassword(password: string): Promise<string> {
  if (!password) throw new Error('Password is required.');
  const salt = new Uint8Array(SALT_BYTES);
  globalThis.crypto.getRandomValues(salt);
  const derived = await deriveHash(password, salt, ITERATIONS);
  return `${PREFIX}$${ITERATIONS}$${toHex(salt)}$${toHex(derived)}`;
}

/** Constant-time byte comparison to avoid leaking match position via timing. */
function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

export function isHashedPassword(stored: string | undefined | null): boolean {
  return typeof stored === 'string' && stored.startsWith(`${PREFIX}$`);
}

/**
 * Verify a password against a stored hash. Returns false on any malformed hash.
 * Legacy plaintext values are NOT accepted here — use verifyLegacyPassword during migration only.
 */
export async function verifyPassword(password: string, stored: string | undefined | null): Promise<boolean> {
  if (!isHashedPassword(stored)) return false;
  const parts = (stored as string).split('$');
  if (parts.length !== 4) return false;
  const iterations = Number(parts[1]);
  if (!Number.isInteger(iterations) || iterations < 100_000 || iterations > 2_000_000) return false;
  try {
    const salt = fromHex(parts[2]);
    const expected = fromHex(parts[3]);
    if (salt.length !== SALT_BYTES || expected.length !== KEY_BITS / 8) return false;
    const derived = await deriveHash(password, salt, iterations);
    return constantTimeEqual(derived, expected);
  } catch {
    return false;
  }
}

/** Compare against a legacy plaintext password (only for one-time migration). */
export function verifyLegacyPassword(password: string, legacyPlaintext: string): boolean {
  return constantTimeEqual(
    new TextEncoder().encode(password),
    new TextEncoder().encode(legacyPlaintext)
  );
}

/** Returns an error message if the password violates policy, or null when acceptable. */
export function validatePasswordPolicy(password: string): string | null {
  if (password.length < 8) return 'Password must be at least 8 characters long.';
  if (password.length > 128) return 'Password must be 128 characters or fewer.';
  if (!/[A-Za-z]/.test(password)) return 'Password must contain at least one letter.';
  if (!/[0-9]/.test(password)) return 'Password must contain at least one number.';
  if (new Set(password).size < 3) return 'Password must contain at least 3 distinct characters.';
  return null;
}

/**
 * Upgrade any legacy plaintext passwords in the user list to salted hashes.
 * Migrated users are flagged to change their password on next sign-in.
 */
export async function migrateLegacyPasswords<T extends { password?: string; passwordHash?: string; mustChangePassword?: boolean }>(
  users: T[]
): Promise<{ users: T[]; changed: boolean }> {
  let changed = false;
  const migrated: T[] = [];
  for (const user of users) {
    if (isHashedPassword(user.passwordHash) || !user.password) {
      migrated.push(user);
      continue;
    }
    changed = true;
    const { password: _legacy, ...rest } = user;
    migrated.push({
      ...rest,
      passwordHash: await hashPassword(user.password),
      mustChangePassword: true,
    } as T);
  }
  return { users: migrated, changed };
}

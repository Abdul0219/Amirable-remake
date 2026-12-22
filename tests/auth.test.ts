import test from 'node:test';
import assert from 'node:assert/strict';
import {
  hashPassword,
  verifyPassword,
  isHashedPassword,
  validatePasswordPolicy,
  migrateLegacyPasswords,
  verifyLegacyPassword,
} from '../src/lib/crypto.ts';
import {
  checkLockout,
  recordFailedAttempt,
  clearFailedAttempts,
  hasPermission,
  MAX_FAILED_ATTEMPTS,
  LOCKOUT_MS,
} from '../src/lib/auth.ts';

test('hashPassword produces a salted PBKDF2 hash that verifies', async () => {
  const hash = await hashPassword('StrongPass1');
  assert.equal(isHashedPassword(hash), true);
  assert.match(hash, /^pbkdf2_sha256\$310000\$[0-9a-f]{32}\$[0-9a-f]{64}$/);
  assert.equal(await verifyPassword('StrongPass1', hash), true);
  assert.equal(await verifyPassword('wrong', hash), false);
});

test('each hash uses a distinct random salt', async () => {
  const a = await hashPassword('SamePassword1');
  const b = await hashPassword('SamePassword1');
  assert.notEqual(a, b);
  assert.equal(await verifyPassword('SamePassword1', a), true);
  assert.equal(await verifyPassword('SamePassword1', b), true);
});

test('verifyPassword rejects legacy plaintext and malformed hashes', async () => {
  assert.equal(await verifyPassword('235711', '235711'), false);
  assert.equal(await verifyPassword('x', undefined), false);
  assert.equal(await verifyPassword('x', 'pbkdf2_sha256$notanumber$aa$bb'), false);
  assert.equal(verifyLegacyPassword('235711', '235711'), true);
  assert.equal(verifyLegacyPassword('000000', '235711'), false);
});

test('password policy enforces length and character classes', () => {
  assert.equal(validatePasswordPolicy('short1'), 'Password must be at least 8 characters long.');
  assert.ok(validatePasswordPolicy('abcdefgh')); // no number
  assert.ok(validatePasswordPolicy('12345678')); // no letter
  assert.ok(validatePasswordPolicy('aaaaaaaa1')); // repeated char
  assert.equal(validatePasswordPolicy('Amirable2026!'), null);
});

test('migrateLegacyPasswords upgrades plaintext users and flags forced change', async () => {
  const legacy = [
    { id: 1, username: 'admin', password: '235711', role: 'Admin' },
    { id: 2, username: 'already', passwordHash: await hashPassword('GoodPass123'), role: 'Manager' },
  ];
  const { users, changed } = await migrateLegacyPasswords(legacy as any);
  assert.equal(changed, true);
  assert.equal('password' in users[0], false, 'plaintext field must be removed');
  assert.equal(await verifyPassword('235711', users[0].passwordHash), true);
  assert.equal(users[0].mustChangePassword, true);
  assert.equal(users[1], legacy[1], 'already-hashed user untouched');
});

test('lockout triggers after MAX_FAILED_ATTEMPTS and expires after LOCKOUT_MS', () => {
  const now = 1_700_000_000_000;
  let user: any = { failedAttempts: 0 };
  for (let i = 1; i < MAX_FAILED_ATTEMPTS; i++) {
    user = { ...user, ...recordFailedAttempt(user, now) };
    assert.equal(user.lockedUntil, undefined);
  }
  user = { ...user, ...recordFailedAttempt(user, now) };
  assert.ok(user.lockedUntil);
  assert.equal(checkLockout(user, now).locked, true);
  assert.equal(checkLockout(user, now + LOCKOUT_MS - 1).locked, true);
  assert.equal(checkLockout(user, now + LOCKOUT_MS).locked, false);

  const afterExpiry = recordFailedAttempt(user, now + LOCKOUT_MS);
  assert.equal(afterExpiry.failedAttempts, 1);
  assert.equal(afterExpiry.lockedUntil, undefined);
});

test('clearFailedAttempts resets lockout fields', () => {
  const cleared = clearFailedAttempts();
  assert.equal(cleared.failedAttempts, 0);
  assert.equal(cleared.lockedUntil, undefined);
});

test('hasPermission grants Admin everything and honors the matrix', () => {
  const matrix = { 'Front Desk': ['whitney-board', 'checkout-page'], Manager: ['reports'] };
  assert.equal(hasPermission({ role: 'Admin' }, matrix, 'anything'), true);
  assert.equal(hasPermission({ role: 'Front Desk' }, matrix, 'checkout-page'), true);
  assert.equal(hasPermission({ role: 'Front Desk' }, matrix, 'reports'), false);
  assert.equal(hasPermission(null, matrix, 'whitney-board'), false);
});

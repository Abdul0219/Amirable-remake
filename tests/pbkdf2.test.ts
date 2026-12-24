import test from 'node:test';
import assert from 'node:assert/strict';
import { pbkdf2Sync, webcrypto } from 'node:crypto';
import { pbkdf2Sha256 } from '../src/lib/pbkdf2Fallback.ts';
import { hashPassword, verifyPassword } from '../src/lib/crypto.ts';

const toHex = (b: Uint8Array) => Buffer.from(b).toString('hex');

test('pure-JS PBKDF2-SHA256 matches Node crypto and Web Crypto byte-for-byte', async () => {
  const password = '235711';
  const salt = new Uint8Array([0x00, 0x11, 0x22, 0x33, 0x44, 0x55, 0x66, 0x77, 0x88, 0x99, 0xaa, 0xbb, 0xcc, 0xdd, 0xee, 0xff]);
  const iterations = 4096;
  const expected = pbkdf2Sync(password, salt, iterations, 32, 'sha256');
  assert.equal(toHex(pbkdf2Sha256(password, salt, iterations)), expected.toString('hex'));

  const key = await webcrypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await webcrypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations, hash: 'SHA-256' },
    key,
    256
  );
  assert.equal(toHex(pbkdf2Sha256(password, salt, iterations)), Buffer.from(bits).toString('hex'));
});

test('fallback hash is interoperable with standard PBKDF2 hash format', async () => {
  const password = 'StrongPass1';
  const salt = new Uint8Array(16).fill(0x2a);
  const derived = pbkdf2Sha256(password, salt, 310_000);
  const hash = `pbkdf2_sha256$310000$${toHex(salt)}$${toHex(derived)}`;
  assert.equal(await verifyPassword(password, hash), true);
  assert.equal(await verifyPassword('wrong', hash), false);
  // hashPassword (Web Crypto path) verifies cleanly too
  const native = await hashPassword(password);
  assert.equal(await verifyPassword(password, native), true);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { hashPassword, signAuthToken, verifyAuthToken, verifyPassword } from '../utils/auth.js';

test('bcrypt password hashing verifies valid passwords and rejects wrong ones', async () => {
  const { hash, salt, algo } = await hashPassword('MountainPass2026!');
  assert.equal(algo, 'bcrypt');
  assert.equal(salt, '');
  assert.ok(hash.startsWith('$2'));

  const ok = await verifyPassword('MountainPass2026!', {
    passwordHash: hash,
    passwordSalt: salt,
    passwordAlgo: algo,
  });
  assert.equal(ok, true);

  const bad = await verifyPassword('WrongPassword!', {
    passwordHash: hash,
    passwordSalt: salt,
    passwordAlgo: algo,
  });
  assert.equal(bad, false);
});

test('HMAC-SHA256 session token signs, verifies, and rejects tampering', () => {
  const token = signAuthToken({
    _id: '507f1f77bcf86cd799439011',
    email: 'aarav@tripmate.in',
    name: 'Aarav',
  });
  const payload = verifyAuthToken(token);
  assert.ok(payload);
  assert.equal(payload.email, 'aarav@tripmate.in');

  const tampered = `${token.slice(0, -2)}xx`;
  assert.equal(verifyAuthToken(tampered), null);
});

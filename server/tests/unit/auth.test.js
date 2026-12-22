import test from 'node:test';
import assert from 'node:assert/strict';
import { hashPassword, verifyPassword, signToken, verifyToken } from '../../src/lib/auth.js';

test('password hashing uses unique salt and verifies accurately', () => {
  const h1 = hashPassword('Secret@123');
  const h2 = hashPassword('Secret@123');
  assert.notEqual(h1, h2, 'same password should produce distinct salted hashes');
  assert.equal(verifyPassword('Secret@123', h1), true);
  assert.equal(verifyPassword('Secret@123', h2), true);
  assert.equal(verifyPassword('WrongPass', h1), false);
  assert.equal(verifyPassword('Secret@123', 'malformed'), false);
});

test('JWT signs, verifies, rejects tampering, and rejects expiry', () => {
  const token = signToken({ sub: 'user-1', role: 'fan', email: 'fan@example.com' }, 'test-secret', 60);
  const payload = verifyToken(token, 'test-secret');
  assert.equal(payload.sub, 'user-1');
  assert.equal(payload.role, 'fan');

  // Wrong secret
  assert.equal(verifyToken(token, 'wrong-secret'), null);

  // Tampered payload
  const parts = token.split('.');
  const fakePayload = Buffer.from(JSON.stringify({ sub: 'user-1', role: 'admin', exp: payload.exp })).toString('base64url');
  assert.equal(verifyToken(`${parts[0]}.${fakePayload}.${parts[2]}`, 'test-secret'), null);

  // Expired token
  const expired = signToken({ sub: 'user-1' }, 'test-secret', -10);
  assert.equal(verifyToken(expired, 'test-secret'), null);
});

const { test } = require('node:test');
const assert = require('node:assert/strict');
process.env.KEY_ENC_SECRET = 'x'.repeat(40);
const { hashKey, encryptKey, decryptKey, generateFullKey } = require('../keys');

test('encrypted key decrypts back and never contains the plain text', () => {
  const key = generateFullKey();
  const stored = encryptKey(key);
  assert.ok(!stored.includes(key));
  assert.ok(stored.length <= 255);
  assert.equal(decryptKey(stored), key);
});

test('hash is stable and 64 hex characters', () => {
  assert.match(hashKey('bw_abc'), /^[0-9a-f]{64}$/);
  assert.equal(hashKey('bw_abc'), hashKey('bw_abc'));
});

test('tampered or foreign values decrypt to null', () => {
  const stored = encryptKey('bw_secret');
  assert.equal(decryptKey(stored.slice(0, -4) + 'AAAA'), null);
  process.env.KEY_ENC_SECRET = 'y'.repeat(40);
  assert.equal(decryptKey(stored), null);
  assert.equal(decryptKey(null), null);
});

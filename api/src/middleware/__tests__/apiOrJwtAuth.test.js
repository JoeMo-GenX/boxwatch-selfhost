const { test } = require('node:test');
const assert = require('node:assert/strict');
const { resolveUser } = require('../apiOrJwtAuth');

const fakeDeps = (over = {}) => ({
  queryFullKey: async () => null,
  verifyJwt: () => { throw new Error('invalid'); },
  queryUser: async () => null,
  ...over,
});

test('valid full key resolves to a full user', async () => {
  const r = await resolveUser('bw_abc', fakeDeps({
    queryFullKey: async () => ({ id: 9, user_id: 7, plan: 'pro' }),
  }));
  assert.equal(r.authType, 'full');
  assert.equal(r.user.id, 7);
  assert.equal(r.user.plan, 'pro');
  assert.equal(r.keyId, 9);
});

test('no key + valid JWT resolves to a jwt user with fresh plan', async () => {
  const r = await resolveUser('jwt.token.here', fakeDeps({
    verifyJwt: () => ({ id: 4, email: 'a@b.c' }),
    queryUser: async () => ({ plan: 'scale', bonus_servers: 2 }),
  }));
  assert.equal(r.authType, 'jwt');
  assert.equal(r.user.id, 4);
  assert.equal(r.user.plan, 'scale');
  assert.equal(r.user.bonus_servers, 2);
});

test('no key + invalid JWT resolves to null', async () => {
  const r = await resolveUser('bad', fakeDeps());
  assert.equal(r, null);
});

test('valid JWT but missing user resolves to null', async () => {
  const r = await resolveUser('jwt', fakeDeps({
    verifyJwt: () => ({ id: 99 }),
    queryUser: async () => null,
  }));
  assert.equal(r, null);
});

test('empty token resolves to null', async () => {
  assert.equal(await resolveUser('', fakeDeps()), null);
});

test('full key takes precedence over JWT', async () => {
  const r = await resolveUser('bw_x', fakeDeps({
    queryFullKey: async () => ({ id: 1, user_id: 2, plan: 'team' }),
    verifyJwt: () => ({ id: 999 }),
  }));
  assert.equal(r.authType, 'full');
  assert.equal(r.user.id, 2);
});


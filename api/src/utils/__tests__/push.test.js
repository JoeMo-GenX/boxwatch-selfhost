const { test } = require('node:test');
const assert = require('node:assert/strict');
const { buildPushMessages } = require('../push');

const VALID = 'ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]';

test('builds a message per valid token', () => {
  const msgs = buildPushMessages([VALID], { title: 'T', body: 'B', data: { type: 'x' } });
  assert.equal(msgs.length, 1);
  assert.equal(msgs[0].to, VALID);
  assert.equal(msgs[0].title, 'T');
  assert.equal(msgs[0].body, 'B');
  assert.deepEqual(msgs[0].data, { type: 'x' });
  assert.equal(msgs[0].sound, 'default');
});

test('skips tokens that are not valid Expo push tokens', () => {
  const msgs = buildPushMessages(['not-a-token', VALID, ''], { title: 'T', body: 'B' });
  assert.equal(msgs.length, 1);
  assert.equal(msgs[0].to, VALID);
});

test('empty token list yields no messages', () => {
  assert.equal(buildPushMessages([], { title: 'T', body: 'B' }).length, 0);
});

test('defaults data to empty object when omitted', () => {
  const msgs = buildPushMessages([VALID], { title: 'T', body: 'B' });
  assert.deepEqual(msgs[0].data, {});
});

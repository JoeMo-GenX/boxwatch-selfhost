const { test } = require('node:test');
const assert = require('node:assert/strict');
const { computeCheckState } = require('../cronCheckState');

// Helpers
const T0 = new Date('2026-05-24T00:00:00Z');
const minutesAfter = (date, m) => new Date(date.getTime() + m * 60_000);
const baseCheck = (overrides = {}) => ({
  created_at: T0,
  interval_seconds: 1800,      // 30 minutes
  grace_seconds: 300,          // 5 minutes
  max_duration_seconds: null,
  last_ping_at: null,
  last_start_at: null,
  last_success_at: null,
  last_fail_at: null,
  ...overrides,
});

test('never pinged, inside window -> new', () => {
  const check = baseCheck();
  const now = minutesAfter(T0, 10);
  assert.deepEqual(computeCheckState(check, now),
    { status: 'new', alert_type: null });
});

test('never pinged, past interval + grace -> down/missed', () => {
  const check = baseCheck();
  const now = minutesAfter(T0, 36);
  assert.deepEqual(computeCheckState(check, now),
    { status: 'down', alert_type: 'missed' });
});

test('recent success -> up', () => {
  const check = baseCheck({
    last_ping_at: minutesAfter(T0, 50),
    last_success_at: minutesAfter(T0, 50),
  });
  const now = minutesAfter(T0, 55);
  assert.deepEqual(computeCheckState(check, now),
    { status: 'up', alert_type: null });
});

test('success past interval but inside grace -> grace', () => {
  const check = baseCheck({
    last_ping_at: minutesAfter(T0, 50),
    last_success_at: minutesAfter(T0, 50),
  });
  const now = minutesAfter(T0, 82);
  assert.deepEqual(computeCheckState(check, now),
    { status: 'grace', alert_type: null });
});

test('success past interval + grace -> down/missed', () => {
  const check = baseCheck({
    last_ping_at: minutesAfter(T0, 50),
    last_success_at: minutesAfter(T0, 50),
  });
  const now = minutesAfter(T0, 86);
  assert.deepEqual(computeCheckState(check, now),
    { status: 'down', alert_type: 'missed' });
});

test('outstanding /start, fresh -> up', () => {
  const check = baseCheck({
    last_ping_at: minutesAfter(T0, 60),
    last_start_at: minutesAfter(T0, 60),
  });
  const now = minutesAfter(T0, 65);
  assert.deepEqual(computeCheckState(check, now),
    { status: 'up', alert_type: null });
});

test('outstanding /start past interval + grace -> down/stuck', () => {
  const check = baseCheck({
    last_ping_at: minutesAfter(T0, 10),
    last_start_at: minutesAfter(T0, 10),
  });
  const now = minutesAfter(T0, 46);
  assert.deepEqual(computeCheckState(check, now),
    { status: 'down', alert_type: 'stuck' });
});

test('outstanding /start past max_duration but inside interval -> running_long', () => {
  const check = baseCheck({
    max_duration_seconds: 600,
    last_ping_at: minutesAfter(T0, 60),
    last_start_at: minutesAfter(T0, 60),
  });
  const now = minutesAfter(T0, 71);
  assert.deepEqual(computeCheckState(check, now),
    { status: 'running_long', alert_type: 'running_long' });
});

test('outstanding /start past both max_duration and interval+grace -> running_long (precedence)', () => {
  const check = baseCheck({
    max_duration_seconds: 600,
    last_ping_at: minutesAfter(T0, 10),
    last_start_at: minutesAfter(T0, 10),
  });
  const now = minutesAfter(T0, 60);
  assert.deepEqual(computeCheckState(check, now),
    { status: 'running_long', alert_type: 'running_long' });
});

test('last terminal was /fail -> failing', () => {
  const check = baseCheck({
    last_ping_at: minutesAfter(T0, 50),
    last_fail_at: minutesAfter(T0, 50),
  });
  const now = minutesAfter(T0, 55);
  assert.deepEqual(computeCheckState(check, now),
    { status: 'failing', alert_type: 'failing' });
});

test('fail then later success -> up (success wins)', () => {
  const check = baseCheck({
    last_ping_at: minutesAfter(T0, 60),
    last_fail_at: minutesAfter(T0, 50),
    last_success_at: minutesAfter(T0, 60),
  });
  const now = minutesAfter(T0, 65);
  assert.deepEqual(computeCheckState(check, now),
    { status: 'up', alert_type: null });
});

test('boundary: exactly at interval (not yet past) -> up', () => {
  const check = baseCheck({
    last_ping_at: T0,
    last_success_at: T0,
  });
  const now = minutesAfter(T0, 30);
  assert.deepEqual(computeCheckState(check, now),
    { status: 'up', alert_type: null });
});

test('boundary: exactly at interval + grace (not yet past) -> grace', () => {
  const check = baseCheck({
    last_ping_at: T0,
    last_success_at: T0,
  });
  const now = minutesAfter(T0, 35);
  assert.deepEqual(computeCheckState(check, now),
    { status: 'grace', alert_type: null });
});

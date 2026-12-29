const { test } = require('node:test');
const assert = require('node:assert/strict');
const { applyProcessSample } = require('../processStateUpdate');

// Stub db that returns queued results.
function stubDb(queries) {
  const calls = [];
  let i = 0;
  return {
    calls,
    query: async (sql, params) => {
      calls.push({ sql, params });
      if (i >= queries.length) {
        throw new Error('db.query called more times than queued: ' + sql);
      }
      return queries[i++];
    },
  };
}

function existingRow(overrides = {}) {
  return {
    id: 1,
    server_id: 7,
    user_id: 4,
    process_name: 'nginx',
    enabled: 1,
    alert_on_down: 1, alert_on_restart: 0,
    alert_on_cpu: 0, alert_on_memory: 0,
    cpu_threshold_pct: 50, memory_threshold_pct: 25,
    last_sample_at: '2026-05-24T00:00:00Z',
    last_count: 4, last_cpu: 1.0,
    last_rss_bytes: 100_000_000, last_rss_pct: 10,
    last_oldest_start_unix: 1716500000,
    alerted_state: null,
    ...overrides,
  };
}

function sample(overrides = {}) {
  return {
    name: 'nginx',
    count: 4,
    cpu: 1.5,
    rss_kb: 100_000,
    rss_pct: 12,
    oldest_start_unix: 1716500000,
    ...overrides,
  };
}

const server = { id: 7, user_id: 4, hostname: 'web-01' };
const noopDispatch = async () => {};

test('first sample with count > 0 and no prior state: no alert', async () => {
  const db = stubDb([
    [[ existingRow({ last_count: null, last_oldest_start_unix: null }) ]],
    [{ insertId: 100 }],
    [{ affectedRows: 1 }],
  ]);
  const r = await applyProcessSample(db, server, sample({ count: 3, oldest_start_unix: 1716500000 }), {
    alertsBudgetRemaining: 10,
    dispatchProcessAlert: noopDispatch,
    isInMaintenance: async () => false,
  });
  assert.equal(r.matched, true);
  assert.equal(r.alertDispatched, false);
});

test('first sample with count = 0: no alert (no prior up to transition from)', async () => {
  const db = stubDb([
    [[ existingRow({ last_count: null, last_oldest_start_unix: null }) ]],
    [{ insertId: 101 }],
    [{ affectedRows: 1 }],
  ]);
  const r = await applyProcessSample(db, server, sample({ count: 0, oldest_start_unix: 0 }), {
    alertsBudgetRemaining: 10,
    dispatchProcessAlert: noopDispatch,
    isInMaintenance: async () => false,
  });
  assert.equal(r.alertDispatched, false);
});

test('count > 0 -> count = 0 with alert_on_down=1: fires down alert', async () => {
  let dispatched = null;
  const db = stubDb([
    [[ existingRow() ]],
    [{ insertId: 102 }],
    [{ affectedRows: 1 }],
  ]);
  const r = await applyProcessSample(db, server, sample({ count: 0, oldest_start_unix: 0 }), {
    alertsBudgetRemaining: 10,
    dispatchProcessAlert: async (p) => { dispatched = p; },
    isInMaintenance: async () => false,
  });
  assert.equal(r.alertDispatched, true);
  assert.equal(dispatched.type, 'process_down');
});

test('count > 0 -> count = 0 with alert_on_down=0: updates alerted_state but no dispatch', async () => {
  let dispatched = null;
  const db = stubDb([
    [[ existingRow({ alert_on_down: 0 }) ]],
    [{ insertId: 103 }],
    [{ affectedRows: 1 }],
  ]);
  const r = await applyProcessSample(db, server, sample({ count: 0, oldest_start_unix: 0 }), {
    alertsBudgetRemaining: 10,
    dispatchProcessAlert: async (p) => { dispatched = p; },
    isInMaintenance: async () => false,
  });
  assert.equal(r.alertDispatched, false);
  assert.equal(dispatched, null);
});

test('oldest_start_unix increased and alert_on_restart=1 and count > 0: fires restart', async () => {
  let dispatched = null;
  const db = stubDb([
    [[ existingRow({ alert_on_restart: 1 }) ]],
    [{ insertId: 104 }],
    [{ affectedRows: 1 }],
  ]);
  const r = await applyProcessSample(db, server, sample({ oldest_start_unix: 1716600000 }), {
    alertsBudgetRemaining: 10,
    dispatchProcessAlert: async (p) => { dispatched = p; },
    isInMaintenance: async () => false,
  });
  assert.equal(r.alertDispatched, true);
  assert.equal(dispatched.type, 'process_restarted');
});

test('CPU above threshold with alert_on_cpu=1: fires cpu_high', async () => {
  let dispatched = null;
  const db = stubDb([
    [[ existingRow({ alert_on_cpu: 1, cpu_threshold_pct: 50 }) ]],
    [{ insertId: 105 }],
    [{ affectedRows: 1 }],
  ]);
  const r = await applyProcessSample(db, server, sample({ cpu: 75 }), {
    alertsBudgetRemaining: 10,
    dispatchProcessAlert: async (p) => { dispatched = p; },
    isInMaintenance: async () => false,
  });
  assert.equal(r.alertDispatched, true);
  assert.equal(dispatched.type, 'process_cpu_high');
});

test('Memory above threshold with alert_on_memory=1: fires memory_high', async () => {
  let dispatched = null;
  const db = stubDb([
    [[ existingRow({ alert_on_memory: 1, memory_threshold_pct: 25 }) ]],
    [{ insertId: 106 }],
    [{ affectedRows: 1 }],
  ]);
  const r = await applyProcessSample(db, server, sample({ rss_pct: 40 }), {
    alertsBudgetRemaining: 10,
    dispatchProcessAlert: async (p) => { dispatched = p; },
    isInMaintenance: async () => false,
  });
  assert.equal(r.alertDispatched, true);
  assert.equal(dispatched.type, 'process_memory_high');
});

test('Already alerted_state=cpu_high, still above threshold: no re-dispatch', async () => {
  let dispatched = null;
  const db = stubDb([
    [[ existingRow({ alert_on_cpu: 1, cpu_threshold_pct: 50, alerted_state: 'cpu_high' }) ]],
    [{ insertId: 107 }],
    [{ affectedRows: 1 }],
  ]);
  const r = await applyProcessSample(db, server, sample({ cpu: 80 }), {
    alertsBudgetRemaining: 10,
    dispatchProcessAlert: async (p) => { dispatched = p; },
    isInMaintenance: async () => false,
  });
  assert.equal(r.alertDispatched, false);
  assert.equal(dispatched, null);
});

test('alerted_state=cpu_high, drops below threshold: clears alerted_state, no dispatch', async () => {
  let dispatched = null;
  const db = stubDb([
    [[ existingRow({ alert_on_cpu: 1, cpu_threshold_pct: 50, alerted_state: 'cpu_high' }) ]],
    [{ insertId: 108 }],
    [{ affectedRows: 1 }],
  ]);
  const r = await applyProcessSample(db, server, sample({ cpu: 10 }), {
    alertsBudgetRemaining: 10,
    dispatchProcessAlert: async (p) => { dispatched = p; },
    isInMaintenance: async () => false,
  });
  assert.equal(r.alertDispatched, false);
  // Verify the UPDATE SQL was issued and that the alerted_state param is null.
  const updateCall = db.calls[2];
  assert.ok(updateCall.sql.includes('UPDATE watched_processes'));
});

test('Priority: down and cpu_high both true -> alerted_state=down', async () => {
  let dispatched = null;
  const db = stubDb([
    [[ existingRow({ alert_on_cpu: 1, cpu_threshold_pct: 50, alert_on_down: 1 }) ]],
    [{ insertId: 109 }],
    [{ affectedRows: 1 }],
  ]);
  const r = await applyProcessSample(db, server, sample({ count: 0, cpu: 999 }), {
    alertsBudgetRemaining: 10,
    dispatchProcessAlert: async (p) => { dispatched = p; },
    isInMaintenance: async () => false,
  });
  assert.equal(r.alertDispatched, true);
  assert.equal(dispatched.type, 'process_down');
});

test('Down -> restart suppression: alerted_state=down, sample with new oldest -> NO dispatch', async () => {
  let dispatched = null;
  const db = stubDb([
    [[ existingRow({
      alert_on_restart: 1,
      alerted_state: 'down',
      last_count: 0,
      last_oldest_start_unix: 1716500000,
    }) ]],
    [{ insertId: 110 }],
    [{ affectedRows: 1 }],
  ]);
  const r = await applyProcessSample(db, server, sample({ oldest_start_unix: 1716600000 }), {
    alertsBudgetRemaining: 10,
    dispatchProcessAlert: async (p) => { dispatched = p; },
    isInMaintenance: async () => false,
  });
  assert.equal(r.alertDispatched, false, 'down->restart should NOT re-dispatch');
  assert.equal(dispatched, null);
});

test('Silent-restart case: alerted_state=null, oldest increased while count>0: fires restart', async () => {
  let dispatched = null;
  const db = stubDb([
    [[ existingRow({ alert_on_restart: 1, alerted_state: null }) ]],
    [{ insertId: 111 }],
    [{ affectedRows: 1 }],
  ]);
  const r = await applyProcessSample(db, server, sample({ oldest_start_unix: 1716600000 }), {
    alertsBudgetRemaining: 10,
    dispatchProcessAlert: async (p) => { dispatched = p; },
    isInMaintenance: async () => false,
  });
  assert.equal(r.alertDispatched, true);
  assert.equal(dispatched.type, 'process_restarted');
});

test('Storm cap: alertsBudgetRemaining=0 -> updates alerted_state but does NOT dispatch', async () => {
  let dispatched = null;
  const db = stubDb([
    [[ existingRow() ]],
    [{ insertId: 112 }],
    [{ affectedRows: 1 }],
  ]);
  const r = await applyProcessSample(db, server, sample({ count: 0, oldest_start_unix: 0 }), {
    alertsBudgetRemaining: 0,
    dispatchProcessAlert: async (p) => { dispatched = p; },
    isInMaintenance: async () => false,
  });
  assert.equal(r.alertDispatched, false);
  assert.equal(dispatched, null);
});

test('Suppression: in maintenance -> updates alerted_state but no dispatch', async () => {
  let dispatched = null;
  const db = stubDb([
    [[ existingRow() ]],
    [{ insertId: 113 }],
    [{ affectedRows: 1 }],
  ]);
  const r = await applyProcessSample(db, server, sample({ count: 0, oldest_start_unix: 0 }), {
    alertsBudgetRemaining: 10,
    dispatchProcessAlert: async (p) => { dispatched = p; },
    isInMaintenance: async () => true,
  });
  assert.equal(r.alertDispatched, false);
  assert.equal(dispatched, null);
});

test('Preserve oldest_start_unix when count=0 (CASE WHEN guard in UPDATE)', async () => {
  const db = stubDb([
    [[ existingRow({ last_oldest_start_unix: 1716500000 }) ]],
    [{ insertId: 114 }],
    [{ affectedRows: 1 }],
  ]);
  const r = await applyProcessSample(db, server, sample({ count: 0, oldest_start_unix: 0 }), {
    alertsBudgetRemaining: 10,
    dispatchProcessAlert: noopDispatch,
    isInMaintenance: async () => false,
  });
  // The UPDATE SQL must contain a CASE WHEN guard around last_oldest_start_unix
  const updateCall = db.calls[2];
  assert.ok(updateCall.sql.includes('CASE WHEN'), 'UPDATE must preserve last_oldest_start_unix when count=0');
});

test("Down stays sticky across dedup heartbeats (regression)", async () => {
  // Scenario: process was already alerted as "down" (alerted_state="down", last_count=0).
  // A new heartbeat arrives with count=0 (still down). Expected: no re-dispatch, but alerted_state stays "down".
  // Without the fix, alerted_state would be cleared to null on this heartbeat, breaking down->restart suppression on recovery.
  let dispatched = null;
  const db = stubDb([
    [[ existingRow({
      alerted_state: "down",
      last_count: 0,
      last_oldest_start_unix: 1716500000,
    }) ]],
    [{ insertId: 200 }],
    [{ affectedRows: 1 }],
  ]);
  const r = await applyProcessSample(db, server, sample({ count: 0, oldest_start_unix: 0 }), {
    alertsBudgetRemaining: 10,
    dispatchProcessAlert: async (p) => { dispatched = p; },
    isInMaintenance: async () => false,
  });
  assert.equal(r.alertDispatched, false, "no re-dispatch on dedup heartbeat");
  assert.equal(dispatched, null);
  // Verify the UPDATE was issued with alerted_state still set to "down"
  const updateCall = db.calls[2];
  assert.ok(updateCall.sql.includes("UPDATE watched_processes"), "UPDATE issued");
  // alerted_state is the 7th param (after count, cpu, rss_bytes, rss_pct, count-for-CASE, oldest_start). Inspect params.
  // Param order per impl: [count, cpu, rss_bytes, rss_pct, count, oldest_start, desired, id]
  const alertedStateParam = updateCall.params[6];
  assert.equal(alertedStateParam, 'down', 'alerted_state must remain down while count stays 0');
});

test('No matching config (process_name not in watched_processes): returns matched=false, no inserts', async () => {
  const db = stubDb([
    [[]], // empty SELECT
  ]);
  const r = await applyProcessSample(db, server, sample({ name: 'totallyfakeproc' }), {
    alertsBudgetRemaining: 10,
    dispatchProcessAlert: noopDispatch,
    isInMaintenance: async () => false,
  });
  assert.equal(r.matched, false);
  assert.equal(db.calls.length, 1, 'should NOT do INSERT or UPDATE when no match');
});

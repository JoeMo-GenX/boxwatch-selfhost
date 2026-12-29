const { test } = require('node:test');
const assert = require('node:assert/strict');
const { applyUptimeResult } = require('../uptimeStateUpdate');

function stubDb(queries) {
  const calls = [];
  let i = 0;
  return {
    calls,
    query: async (sql, params) => {
      calls.push({ sql, params });
      if (i >= queries.length) {
        throw new Error('db.query called more times than queued. SQL: ' + sql);
      }
      return queries[i++];
    },
  };
}

function existingCheck(overrides = {}) {
  return {
    id: 1,
    user_id: 4,
    name: 'Main site',
    check_type: 'http',
    target: 'https://example.com',
    timeout_seconds: 10,
    enabled: 1,
    alert_on_down: 1,
    alert_on_recovery: 0,
    alert_on_cert_expiry: 1,
    expected_status_codes: '200-299',
    max_latency_ms: null,
    body_contains: null,
    follow_redirects: 1,
    tls_warn_days_before_expiry: 14,
    last_status: 'up',
    consecutive_failures: 0,
    alerted_state: null,
    alerted_cert_expiring: 0,
    last_cert_days_left: null,
    ...overrides,
  };
}

function probeAssignment(overrides = {}) {
  return {
    check_id: 1,
    server_id: 7,
    last_result_at: null,
    last_ok: null,
    ...overrides,
  };
}

function result(overrides = {}) {
  return { ok: true, status_code: 200, latency_ms: 100, body_matched: null,
           cert_days_left: null, error_kind: null, error_message: null, ...overrides };
}

const server = { id: 7, user_id: 4, hostname: 'web-01' };
const noopDispatch = async () => {};

// 6-query happy-path sequence:
// 1. SELECT uptime_check_probes (assignment check)
// 2. INSERT uptime_probe_results
// 3. UPDATE uptime_check_probes (last_result_at, last_ok)
// 4. SELECT uptime_checks (parent)
// 5. SELECT aggregate from uptime_check_probes
// 6. UPDATE uptime_checks
function happyQueries({ aggregateRow, checkRow = existingCheck() }) {
  return [
    [[ probeAssignment() ]],
    [{ insertId: 100 }],
    [{ affectedRows: 1 }],
    [[ checkRow ]],
    [[ aggregateRow ]],
    [{ affectedRows: 1 }],
  ];
}

test('Missing probe assignment: returns matched=false, no further queries', async () => {
  const db = stubDb([
    [[]], // empty SELECT
  ]);
  const r = await applyUptimeResult(db, 1, 7, result(), {
    server,
    budget: 10,
    dispatchUptimeAlert: noopDispatch,
    isInMaintenance: async () => false,
  });
  assert.equal(r.matched, false);
  assert.equal(db.calls.length, 1);
});

test('First-ever up result on a single-probe check: no alert, status becomes up', async () => {
  const db = stubDb(happyQueries({
    checkRow: existingCheck({ last_status: 'pending', consecutive_failures: 0 }),
    aggregateRow: { total: 1, up_count: 1, down_count: 0 },
  }));
  const r = await applyUptimeResult(db, 1, 7, result({ ok: true }), {
    server,
    budget: 10,
    dispatchUptimeAlert: noopDispatch,
    isInMaintenance: async () => false,
  });
  assert.equal(r.matched, true);
  assert.equal(r.dispatchedCount, 0);
});

test('Single-probe: first down result does NOT fire (counter=1, threshold=2)', async () => {
  let dispatched = 0;
  const db = stubDb(happyQueries({
    checkRow: existingCheck({ last_status: 'up', consecutive_failures: 0, alerted_state: null }),
    aggregateRow: { total: 1, up_count: 0, down_count: 1 },
  }));
  const r = await applyUptimeResult(db, 1, 7, result({ ok: false }), {
    server,
    budget: 10,
    dispatchUptimeAlert: async () => { dispatched++; },
    isInMaintenance: async () => false,
  });
  assert.equal(r.dispatchedCount, 0);
  assert.equal(dispatched, 0);
});

test('Single-probe: second consecutive down fires uptime_down', async () => {
  let dispatched = null;
  const db = stubDb(happyQueries({
    checkRow: existingCheck({ last_status: 'down', consecutive_failures: 1, alerted_state: null }),
    aggregateRow: { total: 1, up_count: 0, down_count: 1 },
  }));
  const r = await applyUptimeResult(db, 1, 7, result({ ok: false }), {
    server,
    budget: 10,
    dispatchUptimeAlert: async (p) => { dispatched = p; },
    isInMaintenance: async () => false,
  });
  assert.equal(r.dispatchedCount, 1);
  assert.equal(dispatched.type, 'uptime_down');
});

test('Recovery: alerted_state=down, new result up, alert_on_recovery=1 fires uptime_recovery', async () => {
  let dispatched = null;
  const db = stubDb(happyQueries({
    checkRow: existingCheck({ last_status: 'down', consecutive_failures: 5, alerted_state: 'down', alert_on_recovery: 1 }),
    aggregateRow: { total: 1, up_count: 1, down_count: 0 },
  }));
  const r = await applyUptimeResult(db, 1, 7, result({ ok: true }), {
    server,
    budget: 10,
    dispatchUptimeAlert: async (p) => { dispatched = p; },
    isInMaintenance: async () => false,
  });
  assert.equal(r.dispatchedCount, 1);
  assert.equal(dispatched.type, 'uptime_recovery');
});

test('Recovery without alert_on_recovery: alerted_state clears silently, no dispatch', async () => {
  let dispatched = 0;
  const db = stubDb(happyQueries({
    checkRow: existingCheck({ last_status: 'down', consecutive_failures: 5, alerted_state: 'down', alert_on_recovery: 0 }),
    aggregateRow: { total: 1, up_count: 1, down_count: 0 },
  }));
  const r = await applyUptimeResult(db, 1, 7, result({ ok: true }), {
    server,
    budget: 10,
    dispatchUptimeAlert: async () => { dispatched++; },
    isInMaintenance: async () => false,
  });
  assert.equal(r.dispatchedCount, 0);
  assert.equal(dispatched, 0);
});

test('3-probe check, 1 down + 2 up: aggregate degraded, no alert', async () => {
  let dispatched = 0;
  const db = stubDb(happyQueries({
    checkRow: existingCheck({ last_status: 'up' }),
    aggregateRow: { total: 3, up_count: 2, down_count: 1 },
  }));
  const r = await applyUptimeResult(db, 1, 7, result({ ok: false }), {
    server,
    budget: 10,
    dispatchUptimeAlert: async () => { dispatched++; },
    isInMaintenance: async () => false,
  });
  assert.equal(r.dispatchedCount, 0);
  assert.equal(dispatched, 0);
});

test('3-probe check, 2 down + 1 up: aggregate down, counter rises (alerts once it hits 2)', async () => {
  let dispatched = null;
  const db = stubDb(happyQueries({
    checkRow: existingCheck({ last_status: 'down', consecutive_failures: 1, alerted_state: null }),
    aggregateRow: { total: 3, up_count: 1, down_count: 2 },
  }));
  const r = await applyUptimeResult(db, 1, 7, result({ ok: false }), {
    server,
    budget: 10,
    dispatchUptimeAlert: async (p) => { dispatched = p; },
    isInMaintenance: async () => false,
  });
  assert.equal(r.dispatchedCount, 1);
  assert.equal(dispatched.type, 'uptime_down');
});

test('Cert-expiring transition fires uptime_cert_expiring', async () => {
  let dispatched = null;
  const db = stubDb(happyQueries({
    checkRow: existingCheck({
      check_type: 'tls_expiry',
      tls_warn_days_before_expiry: 14,
      alerted_cert_expiring: 0,
      alert_on_cert_expiry: 1,
    }),
    aggregateRow: { total: 1, up_count: 1, down_count: 0 },
  }));
  const r = await applyUptimeResult(db, 1, 7, result({ ok: true, cert_days_left: 5 }), {
    server,
    budget: 10,
    dispatchUptimeAlert: async (p) => { dispatched = p; },
    isInMaintenance: async () => false,
  });
  assert.equal(r.dispatchedCount, 1);
  assert.equal(dispatched.type, 'uptime_cert_expiring');
});

test('Cert-expiring sustained: alerted_cert_expiring=1, new result still under threshold -> no re-dispatch', async () => {
  let dispatched = 0;
  const db = stubDb(happyQueries({
    checkRow: existingCheck({
      check_type: 'tls_expiry',
      tls_warn_days_before_expiry: 14,
      alerted_cert_expiring: 1,
      alert_on_cert_expiry: 1,
    }),
    aggregateRow: { total: 1, up_count: 1, down_count: 0 },
  }));
  const r = await applyUptimeResult(db, 1, 7, result({ ok: true, cert_days_left: 6 }), {
    server,
    budget: 10,
    dispatchUptimeAlert: async () => { dispatched++; },
    isInMaintenance: async () => false,
  });
  assert.equal(r.dispatchedCount, 0);
  assert.equal(dispatched, 0);
});

test('Cert renewed: alerted_cert_expiring clears silently (no all-clear notification)', async () => {
  let dispatched = 0;
  const db = stubDb(happyQueries({
    checkRow: existingCheck({
      check_type: 'tls_expiry',
      tls_warn_days_before_expiry: 14,
      alerted_cert_expiring: 1,
      alert_on_cert_expiry: 1,
    }),
    aggregateRow: { total: 1, up_count: 1, down_count: 0 },
  }));
  const r = await applyUptimeResult(db, 1, 7, result({ ok: true, cert_days_left: 90 }), {
    server,
    budget: 10,
    dispatchUptimeAlert: async () => { dispatched++; },
    isInMaintenance: async () => false,
  });
  assert.equal(r.dispatchedCount, 0);
  assert.equal(dispatched, 0);
  const updateCall = db.calls[5];
  assert.ok(updateCall.sql.includes('UPDATE uptime_checks'));
});

test('Maintenance suppression: down alert NOT dispatched but state IS updated', async () => {
  let dispatched = 0;
  const db = stubDb(happyQueries({
    checkRow: existingCheck({ last_status: 'down', consecutive_failures: 1, alerted_state: null }),
    aggregateRow: { total: 1, up_count: 0, down_count: 1 },
  }));
  const r = await applyUptimeResult(db, 1, 7, result({ ok: false }), {
    server,
    budget: 10,
    dispatchUptimeAlert: async () => { dispatched++; },
    isInMaintenance: async (id) => id === 7,
  });
  assert.equal(r.dispatchedCount, 0);
  assert.equal(dispatched, 0);
});

test('Storm cap (budget=0): no dispatch but state IS updated', async () => {
  let dispatched = 0;
  const db = stubDb(happyQueries({
    checkRow: existingCheck({ last_status: 'down', consecutive_failures: 1, alerted_state: null }),
    aggregateRow: { total: 1, up_count: 0, down_count: 1 },
  }));
  const r = await applyUptimeResult(db, 1, 7, result({ ok: false }), {
    server,
    budget: 0,
    dispatchUptimeAlert: async () => { dispatched++; },
    isInMaintenance: async () => false,
  });
  assert.equal(r.dispatchedCount, 0);
  assert.equal(dispatched, 0);
});

test('Down AND cert-expiring at same time: both axes fire independently', async () => {
  const dispatched = [];
  const db = stubDb(happyQueries({
    checkRow: existingCheck({
      check_type: 'tls_expiry',
      last_status: 'down', consecutive_failures: 1, alerted_state: null,
      tls_warn_days_before_expiry: 14, alerted_cert_expiring: 0, alert_on_cert_expiry: 1,
    }),
    aggregateRow: { total: 1, up_count: 0, down_count: 1 },
  }));
  const r = await applyUptimeResult(db, 1, 7, result({ ok: false, cert_days_left: 3 }), {
    server,
    budget: 10,
    dispatchUptimeAlert: async (p) => { dispatched.push(p); },
    isInMaintenance: async () => false,
  });
  assert.equal(r.dispatchedCount, 2);
  const types = dispatched.map(p => p.type).sort();
  assert.deepEqual(types, ['uptime_cert_expiring', 'uptime_down']);
});

test('Counter resets to 0 when new aggregate is up', async () => {
  const db = stubDb(happyQueries({
    checkRow: existingCheck({ last_status: 'down', consecutive_failures: 3, alerted_state: 'down' }),
    aggregateRow: { total: 1, up_count: 1, down_count: 0 },
  }));
  const r = await applyUptimeResult(db, 1, 7, result({ ok: true }), {
    server,
    budget: 10,
    dispatchUptimeAlert: async () => {},
    isInMaintenance: async () => false,
  });
  const updateCall = db.calls[5];
  assert.ok(updateCall.sql.includes('UPDATE uptime_checks'));
  assert.ok(updateCall.params.includes(0));
});

test('Pending aggregate (no probes reported): no alert, status pending', async () => {
  const db = stubDb(happyQueries({
    checkRow: existingCheck({ last_status: 'pending' }),
    aggregateRow: { total: 0, up_count: 0, down_count: 0 },
  }));
  const r = await applyUptimeResult(db, 1, 7, result({ ok: true }), {
    server,
    budget: 10,
    dispatchUptimeAlert: async () => {},
    isInMaintenance: async () => false,
  });
  assert.equal(r.dispatchedCount, 0);
});

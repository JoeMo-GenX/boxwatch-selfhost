// Pure-ish state-update function for process monitoring.
// Inserts a sample, computes the alert transition, dispatches if needed, updates denormalized fields.
// Dependencies (db, dispatchProcessAlert, isInMaintenance) are injected so this is unit-testable.

async function applyProcessSample(db, server, sampleEntry, opts) {
  const { alertsBudgetRemaining, dispatchProcessAlert, isInMaintenance } = opts;

  // 1. Look up matching watched_processes row (enabled only).
  const [rows] = await db.query(
    `SELECT * FROM watched_processes
     WHERE server_id = ? AND process_name = ? AND enabled = 1`,
    [server.id, sampleEntry.name]
  );
  if (!rows || rows.length === 0) {
    return { matched: false, alertDispatched: false };
  }
  const row = rows[0];

  const count = Number(sampleEntry.count) | 0;
  const cpu = Number(sampleEntry.cpu) || 0;
  const rssBytes = (Number(sampleEntry.rss_kb) || 0) * 1024;
  const rssPct = Number(sampleEntry.rss_pct) || 0;
  const oldestStart = Number(sampleEntry.oldest_start_unix) || 0;

  // 2. Insert into process_samples.
  await db.query(
    `INSERT INTO process_samples
     (watched_process_id, instance_count, cpu, rss_bytes, rss_pct, oldest_start_unix)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [row.id, count, cpu, rssBytes, rssPct, oldestStart]
  );

  // 3. Compute desired alerted_state in priority order.
  let desired = null;

  // Priority 1: down — sticky while count = 0 and we've ever seen this process up.
  // "Ever seen up" = either last_count > 0 (transitioning now) OR alerted_state = 'down' (staying down).
  if (
    count === 0 &&
    row.alert_on_down === 1 &&
    ((row.last_count !== null && row.last_count > 0) || row.alerted_state === 'down')
  ) {
    desired = 'down';
  }

  // Priority 2: restarted (oldest_start increased while count > 0)
  if (
    desired === null &&
    count > 0 &&
    row.last_oldest_start_unix !== null &&
    oldestStart > row.last_oldest_start_unix &&
    row.alert_on_restart === 1
  ) {
    desired = 'restarted';
  }

  // Priority 3: cpu_high
  if (
    desired === null &&
    count > 0 &&
    cpu >= Number(row.cpu_threshold_pct) &&
    row.alert_on_cpu === 1
  ) {
    desired = 'cpu_high';
  }

  // Priority 4: memory_high
  if (
    desired === null &&
    count > 0 &&
    rssPct >= Number(row.memory_threshold_pct) &&
    row.alert_on_memory === 1
  ) {
    desired = 'memory_high';
  }

  // 4. Special case: down -> restart suppression.
  // After a down alert, a service that recovers will look like a restart (new PID).
  // Suppress the restart in that case — the down alert was sufficient.
  if (row.alerted_state === 'down' && desired === 'restarted') {
    desired = null;
  }

  // 5. Decide whether to dispatch.
  const shouldAlert = desired !== null && desired !== row.alerted_state;
  let alertDispatched = false;

  if (shouldAlert) {
    const suppressed = row.server_id ? await isInMaintenance(row.server_id) : false;
    if (!suppressed && alertsBudgetRemaining > 0) {
      const payload = buildPayload(desired, row, server, sampleEntry);
      try {
        await dispatchProcessAlert(payload);
        alertDispatched = true;
      } catch (err) {
        console.error('[applyProcessSample] dispatch error', err);
      }
    }
  }

  // 6. UPDATE with CASE WHEN guard for last_oldest_start_unix.
  await db.query(
    `UPDATE watched_processes SET
       last_sample_at = NOW(),
       last_count = ?,
       last_cpu = ?,
       last_rss_bytes = ?,
       last_rss_pct = ?,
       last_oldest_start_unix = CASE WHEN ? > 0 THEN ? ELSE last_oldest_start_unix END,
       alerted_state = ?
     WHERE id = ?`,
    [count, cpu, rssBytes, rssPct, count, oldestStart, desired, row.id]
  );

  return { matched: true, alertDispatched };
}

function buildPayload(alertedState, row, server, sampleEntry) {
  const TYPE_BY_STATE = {
    down: 'process_down',
    restarted: 'process_restarted',
    cpu_high: 'process_cpu_high',
    memory_high: 'process_memory_high',
  };
  return {
    type: TYPE_BY_STATE[alertedState],
    user_id: row.user_id,
    server_id: server.id,
    server_hostname: server.hostname || null,
    process_id: row.id,
    process_name: row.process_name,
    sample: {
      instance_count: Number(sampleEntry.count) | 0,
      cpu: Number(sampleEntry.cpu) || 0,
      rss_bytes: (Number(sampleEntry.rss_kb) || 0) * 1024,
      rss_pct: Number(sampleEntry.rss_pct) || 0,
      oldest_start_unix: Number(sampleEntry.oldest_start_unix) || 0,
      recorded_at: new Date().toISOString(),
    },
    threshold: alertedState === 'cpu_high'
      ? { cpu_pct: Number(row.cpu_threshold_pct) }
      : alertedState === 'memory_high'
        ? { memory_pct: Number(row.memory_threshold_pct) }
        : undefined,
    previous_oldest_start_unix: alertedState === 'restarted' ? row.last_oldest_start_unix : undefined,
    triggered_at: new Date().toISOString(),
  };
}

module.exports = { applyProcessSample };

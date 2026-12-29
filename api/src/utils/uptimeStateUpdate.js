// Pure-ish state-update function for synthetic uptime checks.
// Persists a probe result, recomputes per-check aggregate, dispatches alerts inline.
// Dependencies (db, dispatchUptimeAlert, isInMaintenance) injected for testability.

async function applyUptimeResult(db, checkId, serverId, resultEntry, opts) {
  const { server, budget, dispatchUptimeAlert, isInMaintenance } = opts;

  // 1. Verify the assignment exists (else stale agent cache).
  const [assignmentRows] = await db.query(
    `SELECT * FROM uptime_check_probes WHERE check_id = ? AND server_id = ?`,
    [checkId, serverId]
  );
  if (!assignmentRows || assignmentRows.length === 0) {
    return { matched: false, dispatchedCount: 0 };
  }

  const ok = resultEntry.ok ? 1 : 0;
  const statusCode = resultEntry.status_code != null ? Number(resultEntry.status_code) : null;
  const latencyMs = resultEntry.latency_ms != null ? Number(resultEntry.latency_ms) : null;
  const bodyMatched = resultEntry.body_matched != null ? (resultEntry.body_matched ? 1 : 0) : null;
  const certDaysLeft = resultEntry.cert_days_left != null ? Number(resultEntry.cert_days_left) : null;
  const errorKind = resultEntry.error_kind || null;
  const errorMessage = resultEntry.error_message || null;

  // 2. Insert probe result row (time series).
  await db.query(
    `INSERT INTO uptime_probe_results
     (check_id, server_id, ok, status_code, latency_ms, body_matched, cert_days_left, error_kind, error_message)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [checkId, serverId, ok, statusCode, latencyMs, bodyMatched, certDaysLeft, errorKind, errorMessage]
  );

  // 3. Update denormalized last per-probe state.
  await db.query(
    `UPDATE uptime_check_probes SET last_result_at = NOW(), last_ok = ?
     WHERE check_id = ? AND server_id = ?`,
    [ok, checkId, serverId]
  );

  // 4. Load parent check row.
  const [checkRows] = await db.query(
    `SELECT * FROM uptime_checks WHERE id = ?`,
    [checkId]
  );
  if (!checkRows || checkRows.length === 0) {
    return { matched: false, dispatchedCount: 0 };
  }
  const check = checkRows[0];

  // 5. Compute aggregate.
  const [aggRows] = await db.query(
    `SELECT COUNT(*) AS total,
            SUM(CASE WHEN last_ok = 1 THEN 1 ELSE 0 END) AS up_count,
            SUM(CASE WHEN last_ok = 0 THEN 1 ELSE 0 END) AS down_count
     FROM uptime_check_probes
     WHERE check_id = ? AND last_result_at IS NOT NULL`,
    [checkId]
  );
  const agg = aggRows[0] || { total: 0, up_count: 0, down_count: 0 };
  const total = Number(agg.total) | 0;
  const upCount = Number(agg.up_count) | 0;
  const downCount = Number(agg.down_count) | 0;

  let newStatus;
  if (total === 0) {
    newStatus = 'pending';
  } else if (downCount === 0) {
    newStatus = 'up';
  } else if (downCount > total / 2) {
    newStatus = 'down';
  } else {
    newStatus = 'degraded';
  }

  // 6. Counter logic.
  let newCounter;
  if (newStatus === 'down') {
    newCounter = check.last_status === 'down' ? (Number(check.consecutive_failures) || 0) + 1 : 1;
  } else {
    newCounter = 0;
  }

  // 7. Down/recovery decisions.
  let newAlertedState = check.alerted_state;
  const willDispatchDown =
    newStatus === 'down' &&
    newCounter >= 2 &&
    check.alerted_state !== 'down' &&
    check.alert_on_down === 1;
  const willDispatchRecovery =
    newStatus !== 'down' &&
    check.alerted_state === 'down' &&
    check.alert_on_recovery === 1;

  if (willDispatchDown) newAlertedState = 'down';
  if (newStatus !== 'down' && check.alerted_state === 'down') newAlertedState = null;

  // 8. Cert-expiry decision.
  let newCertExpiring = check.alerted_cert_expiring;
  let newLastCertDaysLeft = check.last_cert_days_left;
  let willDispatchCert = false;

  if (certDaysLeft != null) {
    newLastCertDaysLeft = certDaysLeft;
    const threshold = Number(check.tls_warn_days_before_expiry) || 14;
    if (certDaysLeft <= threshold) {
      if (check.alerted_cert_expiring === 0 && check.alert_on_cert_expiry === 1) {
        willDispatchCert = true;
        newCertExpiring = 1;
      }
    } else if (check.alerted_cert_expiring === 1) {
      newCertExpiring = 0; // silent reset; no all-clear
    }
  }

  // 9. Dispatch (respecting suppression and budget).
  let dispatchedCount = 0;
  const suppressed = await isInMaintenance(serverId);

  const dispatchOne = async (type, extra) => {
    if (suppressed) return;
    if (budget - dispatchedCount <= 0) return;
    const payload = {
      type,
      user_id: check.user_id,
      check_id: check.id,
      check_name: check.name,
      check_type: check.check_type,
      target: check.target,
      current_status: newStatus,
      triggering_server: { id: server.id, hostname: server.hostname || null },
      consecutive_failures: newCounter,
      triggered_at: new Date().toISOString(),
      ...extra,
    };
    try {
      await dispatchUptimeAlert(payload);
      dispatchedCount++;
    } catch (err) {
      console.error('[applyUptimeResult] dispatch error', err);
    }
  };

  if (willDispatchDown) await dispatchOne('uptime_down', {});
  if (willDispatchRecovery) await dispatchOne('uptime_recovery', {});
  if (willDispatchCert) await dispatchOne('uptime_cert_expiring', { cert_days_left: certDaysLeft });

  // 10. UPDATE the check row.
  await db.query(
    `UPDATE uptime_checks SET
       last_status = ?,
       last_aggregated_at = NOW(),
       consecutive_failures = ?,
       alerted_state = ?,
       alerted_cert_expiring = ?,
       last_cert_days_left = ?
     WHERE id = ?`,
    [newStatus, newCounter, newAlertedState, newCertExpiring, newLastCertDaysLeft, checkId]
  );

  return { matched: true, dispatchedCount };
}

module.exports = { applyUptimeResult };

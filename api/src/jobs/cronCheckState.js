// Pure state-computation function for cron checks.
// Returns { status, alert_type } given a check row and the current time.
// status values: 'new' | 'up' | 'grace' | 'down' | 'failing' | 'running_long'
// alert_type values (for monitor dedup): null | 'missed' | 'failing' | 'stuck' | 'running_long'

function tsMs(v) {
  return v ? new Date(v).getTime() : 0;
}

function computeCheckState(check, now) {
  const created_ms = tsMs(check.created_at);
  const success_ms = tsMs(check.last_success_at);
  const fail_ms = tsMs(check.last_fail_at);
  const start_ms = tsMs(check.last_start_at);

  const t_ref_terminal_ms = Math.max(success_ms, fail_ms, created_ms);

  const interval_ms = check.interval_seconds * 1000;
  const grace_ms = check.grace_seconds * 1000;
  const max_dur_ms = check.max_duration_seconds
    ? check.max_duration_seconds * 1000
    : null;
  const now_ms = now.getTime();

  const has_outstanding_start =
    start_ms > 0 && start_ms > success_ms && start_ms > fail_ms;
  const last_terminal_was_fail = fail_ms > success_ms;

  // 1. running_long: outstanding /start past max_duration
  if (
    has_outstanding_start &&
    max_dur_ms !== null &&
    start_ms + max_dur_ms < now_ms
  ) {
    return { status: 'running_long', alert_type: 'running_long' };
  }

  // 2. stuck: outstanding /start past interval + grace
  if (
    has_outstanding_start &&
    start_ms + interval_ms + grace_ms < now_ms
  ) {
    return { status: 'down', alert_type: 'stuck' };
  }

  // 3. up (still running): outstanding /start within bounds
  if (has_outstanding_start) {
    return { status: 'up', alert_type: null };
  }

  // 4. failing: last terminal was a fail
  if (last_terminal_was_fail) {
    return { status: 'failing', alert_type: 'failing' };
  }

  // 5. missed: no terminal in interval + grace, no /start in flight
  if (t_ref_terminal_ms + interval_ms + grace_ms < now_ms) {
    return { status: 'down', alert_type: 'missed' };
  }

  // 6. grace: past interval, inside grace window
  if (t_ref_terminal_ms + interval_ms < now_ms) {
    return { status: 'grace', alert_type: null };
  }

  // 7. new: never pinged, still inside initial window
  if (success_ms === 0 && fail_ms === 0 && start_ms === 0) {
    return { status: 'new', alert_type: null };
  }

  // 8. fallthrough: up
  return { status: 'up', alert_type: null };
}

module.exports = { computeCheckState };

const db = require('../config/database');
const { computeCheckState } = require('./cronCheckState');
const { isInMaintenance } = require('../utils/maintenanceCheck');
const { dispatchCronAlert } = require('../utils/cronAlertDispatch');

const TICK_INTERVAL_MS = 60_000;
const PER_USER_ALERT_CAP = 50;

async function tick() {
  const t0 = Date.now();
  const stats = { scanned: 0, transitioned: 0, alerted: 0, suppressed: 0, storm: 0 };

  try {
    const [checks] = await db.query(
      `SELECT c.*, u.email, u.plan, u.slack_webhook, u.discord_webhook,
              s.hostname AS server_hostname
       FROM cron_checks c
       JOIN users u ON u.id = c.user_id
       LEFT JOIN servers s ON s.id = c.server_id
       WHERE c.enabled = 1`
    );

    const perUserAlerts = new Map();
    const now = new Date();

    for (const check of checks) {
      stats.scanned++;
      const { status, alert_type } = computeCheckState(check, now);

      let desired = null;
      if (alert_type === 'missed'       && check.alert_on_missed) desired = 'missed';
      if (alert_type === 'failing'      && check.alert_on_fail)   desired = 'failing';
      if (alert_type === 'stuck'        && check.alert_on_stuck)  desired = 'stuck';
      if (alert_type === 'running_long' && check.alert_on_long)   desired = 'running_long';

      const should_alert = desired !== null && desired !== check.alerted_state;
      const statusChanged = status !== check.status;
      const alertedChanged = desired !== check.alerted_state;

      if (should_alert) {
        const suppressed = await isSuppressed(check);
        if (!suppressed) {
          const userCount = perUserAlerts.get(check.user_id) || 0;
          if (userCount >= PER_USER_ALERT_CAP) {
            stats.storm++;
          } else {
            try {
              await dispatchCronAlert(check, desired);
              stats.alerted++;
              perUserAlerts.set(check.user_id, userCount + 1);
            } catch (err) {
              console.error('[cronCheckMonitor] dispatch error', err);
            }
          }
        } else {
          stats.suppressed++;
        }
      }

      if (statusChanged || alertedChanged) {
        stats.transitioned++;
        await db.query(
          'UPDATE cron_checks SET status = ?, alerted_state = ? WHERE id = ?',
          [status, desired, check.id]
        );
      }
    }

    for (const [user_id, count] of perUserAlerts) {
      if (count >= PER_USER_ALERT_CAP) {
        console.warn(`[cronCheckMonitor] alert storm suppressed for user=${user_id} count=${count}`);
      }
    }
  } catch (err) {
    console.error('[cronCheckMonitor] tick error', err);
  }

  const took = Date.now() - t0;
  console.log(`[cronCheckMonitor] scanned=${stats.scanned} transitioned=${stats.transitioned} alerted=${stats.alerted} suppressed=${stats.suppressed} storm=${stats.storm} took_ms=${took}`);
}

async function isSuppressed(check) {
  if (check.server_id) {
    if (await isInMaintenance(check.server_id)) return true;
  }
  return false;
}

function start() {
  setInterval(() => { tick().catch(() => {}); }, TICK_INTERVAL_MS);
  console.log('[cronCheckMonitor] started, interval=60s');
}

module.exports = { tick, start };

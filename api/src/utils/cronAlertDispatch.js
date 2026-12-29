const db = require('../config/database');
const emailUtil = require('./email');
const webhookUtil = require('./webhooks');
const webhookDelivery = require('./webhookDelivery');

const STATE_TO_TYPE = {
  missed: 'cron_missed',
  failing: 'cron_failing',
  stuck: 'cron_stuck',
  running_long: 'cron_running_long',
};

async function dispatchCronAlert(check, alertedState) {
  const type = STATE_TO_TYPE[alertedState];
  if (!type) return;

  const payload = {
    type,
    user_id: check.user_id,
    check_id: check.id,
    check_name: check.name,
    server_id: check.server_id,
    server_hostname: check.server_hostname || null,
    schedule: {
      interval_seconds: check.interval_seconds,
      grace_seconds: check.grace_seconds,
      max_duration_seconds: check.max_duration_seconds,
    },
    last_ping_at: check.last_ping_at,
    last_start_at: check.last_start_at,
    last_success_at: check.last_success_at,
    last_fail_at: check.last_fail_at,
    last_exit_code: check.last_exit_code,
    triggered_at: new Date().toISOString(),
  };

  // Email
  if (check.email) {
    try {
      const { subject, html, text } = emailUtil.cronAlertEmail(payload);
      await emailUtil.sendEmail(check.email, subject, html, text);
    } catch (err) {
      console.error('[cronAlertDispatch] email failed', err.message);
    }
  }

  // Slack — sendRawWebhook posts the pre-built message object directly
  if (check.slack_webhook) {
    try {
      const msg = webhookUtil.buildCronAlertSlackMessage(payload);
      await webhookUtil.sendRawWebhook(check.slack_webhook, msg);
    } catch (err) {
      console.error('[cronAlertDispatch] slack failed', err.message);
    }
  }

  // Discord — sendRawWebhook posts the pre-built message object directly
  if (check.discord_webhook) {
    try {
      const msg = webhookUtil.buildCronAlertDiscordMessage(payload);
      await webhookUtil.sendRawWebhook(check.discord_webhook, msg);
    } catch (err) {
      console.error('[cronAlertDispatch] discord failed', err.message);
    }
  }

  // Generic user-configured webhook endpoints.
  // deliverWebhooks accepts any alertType string (no hardcoded whitelist).
  try {
    await webhookDelivery.deliverWebhooks(check.user_id, type, check.name + ': ' + type, {
      id: check.server_id || null,
      hostname: check.server_hostname || check.name,
      ip: null,
      group_id: null,
    });
  } catch (err) {
    console.error('[cronAlertDispatch] generic webhook failed', err.message);
  }

  // Push (best-effort; never throws)
  try {
    const { sendPushToUser } = require('./push');
    await sendPushToUser(check.user_id, {
      title: 'BoxWatch: ' + check.name,
      body: 'Cron check ' + type.replace(/_/g, ' '),
      data: { kind: 'cron', type, checkId: check.id },
    });
  } catch (err) {
    console.error('[cronAlertDispatch] push failed', err.message);
  }

  console.log('[cronAlertDispatch] sent type=' + type + ' check=' + check.id + ' user=' + check.user_id);
}

module.exports = { dispatchCronAlert };

const db = require('../config/database');
const emailUtil = require('./email');
const webhookUtil = require('./webhooks');
const webhookDelivery = require('./webhookDelivery');

async function dispatchUptimeAlert(payload) {
  const [[user]] = await db.query(
    'SELECT email, slack_webhook, discord_webhook FROM users WHERE id = ?',
    [payload.user_id]
  );
  if (!user) {
    console.error('[uptimeAlertDispatch] user not found', payload.user_id);
    return;
  }

  if (user.email) {
    try {
      const { subject, html, text } = emailUtil.uptimeAlertEmail(payload);
      await emailUtil.sendEmail(user.email, subject, html, text);
    } catch (err) {
      console.error('[uptimeAlertDispatch] email failed', err.message);
    }
  }

  if (user.slack_webhook) {
    try {
      await webhookUtil.sendRawWebhook(user.slack_webhook, webhookUtil.buildUptimeAlertSlackMessage(payload));
    } catch (err) {
      console.error('[uptimeAlertDispatch] slack failed', err.message);
    }
  }

  if (user.discord_webhook) {
    try {
      await webhookUtil.sendRawWebhook(user.discord_webhook, webhookUtil.buildUptimeAlertDiscordMessage(payload));
    } catch (err) {
      console.error('[uptimeAlertDispatch] discord failed', err.message);
    }
  }

  try {
    if (typeof webhookDelivery.deliverWebhooks === "function") {
      await webhookDelivery.deliverWebhooks(payload.user_id, payload.type, payload, null);
    }
  } catch (err) {
    console.error('[uptimeAlertDispatch] generic webhook failed', err.message);
  }

  // Push (best-effort; never throws)
  try {
    const { sendPushToUser } = require('./push');
    await sendPushToUser(payload.user_id, {
      title: 'BoxWatch: uptime ' + String(payload.type).replace(/_/g, ' '),
      body: (payload.check_name ? payload.check_name : 'Uptime check') + ' is ' + payload.current_status,
      data: { kind: 'uptime', type: payload.type, checkId: payload.check_id },
    });
  } catch (err) {
    console.error('[uptimeAlertDispatch] push failed', err.message);
  }

  console.log('[uptimeAlertDispatch] sent type=' + payload.type + ' check=' + payload.check_id + ' server=' + (payload.triggering_server && payload.triggering_server.id) + ' user=' + payload.user_id + ' status=' + payload.current_status);
}

module.exports = { dispatchUptimeAlert };

const db = require('../config/database');
const emailUtil = require('./email');
const webhookUtil = require('./webhooks');
const webhookDelivery = require('./webhookDelivery');

async function dispatchProcessAlert(payload) {
  // Fetch user channels
  const [[user]] = await db.query(
    'SELECT email, slack_webhook, discord_webhook FROM users WHERE id = ?',
    [payload.user_id]
  );
  if (!user) {
    console.error('[processAlertDispatch] user not found', payload.user_id);
    return;
  }

  // Email
  if (user.email) {
    try {
      const { subject, html, text } = emailUtil.processAlertEmail(payload);
      await emailUtil.sendEmail(user.email, subject, html, text);
    } catch (err) {
      console.error('[processAlertDispatch] email failed', err.message);
    }
  }

  // Slack
  if (user.slack_webhook) {
    try {
      await webhookUtil.sendRawWebhook(user.slack_webhook, webhookUtil.buildProcessAlertSlackMessage(payload));
    } catch (err) {
      console.error('[processAlertDispatch] slack failed', err.message);
    }
  }

  // Discord
  if (user.discord_webhook) {
    try {
      await webhookUtil.sendRawWebhook(user.discord_webhook, webhookUtil.buildProcessAlertDiscordMessage(payload));
    } catch (err) {
      console.error('[processAlertDispatch] discord failed', err.message);
    }
  }

  // Generic webhook endpoints (filtered by alert_types via JSON includes())
  try {
    await webhookDelivery.deliverWebhooks(payload.user_id, payload.type, payload.process_name + ': ' + payload.type, {
      id: payload.server_id || null,
      hostname: payload.server_hostname || payload.process_name,
      ip: null,
      group_id: null,
    });
  } catch (err) {
    console.error('[processAlertDispatch] generic webhook failed', err.message);
  }

  // Push (best-effort; never throws)
  try {
    const { sendPushToUser } = require('./push');
    await sendPushToUser(payload.user_id, {
      title: 'BoxWatch: ' + payload.process_name,
      body: 'Process ' + String(payload.type).replace(/_/g, ' '),
      data: { kind: 'process', type: payload.type, processId: payload.process_id, serverId: payload.server_id },
    });
  } catch (err) {
    console.error('[processAlertDispatch] push failed', err.message);
  }

  console.log('[processAlertDispatch] sent type=' + payload.type + ' process=' + payload.process_id + ' server=' + payload.server_id + ' user=' + payload.user_id);
}

module.exports = { dispatchProcessAlert };

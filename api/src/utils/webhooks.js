const axios = require('axios');

/**
 * Send Slack alert
 */
async function sendSlackAlert(webhookUrl, { serverName, alertType, value, threshold }) {
    try {
        const payload = {
            attachments: [{
                color: "#ff0000",
                title: "🚨 BoxWatch Alert",
                fields: [
                    {
                        title: "Server",
                        value: serverName,
                        short: true
                    },
                    {
                        title: "Alert",
                        value: `${alertType} (${value}%)`,
                        short: true
                    },
                    {
                        title: "Threshold",
                        value: `${threshold}%`,
                        short: true
                    }
                ],
                footer: "BoxWatch",
                ts: Math.floor(Date.now() / 1000)
            }]
        };

        await axios.post(webhookUrl, payload, {
            headers: { 'Content-Type': 'application/json' },
            timeout: 5000
        });

        return { success: true };
    } catch (error) {
        console.error('Slack webhook error:', error.message);
        return { success: false, error: error.message };
    }
}

/**
 * Send Discord alert
 */
async function sendDiscordAlert(webhookUrl, { serverName, alertType, value, threshold }) {
    try {
        const payload = {
            embeds: [{
                title: "🚨 BoxWatch Alert",
                color: 16711680, // Red color
                fields: [
                    {
                        name: "Server",
                        value: serverName,
                        inline: true
                    },
                    {
                        name: "Alert",
                        value: `${alertType} (${value}%)`,
                        inline: true
                    },
                    {
                        name: "Threshold",
                        value: `${threshold}%`,
                        inline: true
                    }
                ],
                footer: {
                    text: "BoxWatch"
                },
                timestamp: new Date().toISOString()
            }]
        };

        await axios.post(webhookUrl, payload, {
            headers: { 'Content-Type': 'application/json' },
            timeout: 5000
        });

        return { success: true };
    } catch (error) {
        console.error('Discord webhook error:', error.message);
        return { success: false, error: error.message };
    }
}

/**
 * Send alert to all configured webhooks for a user
 */
async function sendWebhookAlerts(userId, alertData) {
    const db = require('../config/database');
    
    try {
        // Get user's webhook URLs
        const [users] = await db.query(
            'SELECT slack_webhook, discord_webhook FROM users WHERE id = ?',
            [userId]
        );

        if (users.length === 0) {
            return { success: false, error: 'User not found' };
        }

        const user = users[0];
        const results = [];

        // Send to Slack if configured
        if (user.slack_webhook) {
            const result = await sendSlackAlert(user.slack_webhook, alertData);
            results.push({ platform: 'Slack', ...result });
        }

        // Send to Discord if configured
        if (user.discord_webhook) {
            const result = await sendDiscordAlert(user.discord_webhook, alertData);
            results.push({ platform: 'Discord', ...result });
        }

        return {
            success: results.some(r => r.success),
            results
        };
    } catch (error) {
        console.error('Webhook alerts error:', error);
        return { success: false, error: error.message };
    }
}


function buildCronAlertSlackMessage(payload) {
  var labels = {
    cron_missed: ':warning: Missed run',
    cron_failing: ':x: Job failed',
    cron_stuck: ':warning: Job stuck',
    cron_running_long: ':warning: Job running too long',
  };
  var scope = payload.server_hostname
    ? payload.check_name + ' (on ' + payload.server_hostname + ')'
    : payload.check_name;
  return {
    text: (labels[payload.type] || 'Cron alert') + ': ' + scope,
    attachments: [{
      color: payload.type === 'cron_failing' ? '#d93f3f' : '#eab308',
      text: '<' + process.env.APP_URL + '/dashboard/checks/' + payload.check_id + '|View check>',
    }],
  };
}

function buildCronAlertDiscordMessage(payload) {
  var labels = {
    cron_missed: '⚠️ Missed run',
    cron_failing: '❌ Job failed',
    cron_stuck: '⚠️ Job stuck',
    cron_running_long: '⚠️ Job running too long',
  };
  var scope = payload.server_hostname
    ? payload.check_name + ' (on ' + payload.server_hostname + ')'
    : payload.check_name;
  return {
    content: '**' + (labels[payload.type] || 'Cron alert') + '**: ' + scope + '\n' + process.env.APP_URL + '/dashboard/checks/' + payload.check_id,
  };
}


async function sendRawWebhook(url, payload) {
    try {
        await axios.post(url, payload, {
            headers: { 'Content-Type': 'application/json' },
            timeout: 5000
        });
        return { success: true };
    } catch (error) {
        console.error('Raw webhook error:', error.message);
        return { success: false, error: error.message };
    }
}


function buildProcessAlertSlackMessage(payload) {
  var labels = {
    process_down: ':rotating_light: Process down',
    process_restarted: ':warning: Process restarted',
    process_cpu_high: ':warning: CPU high',
    process_memory_high: ':warning: Memory high',
  };
  var scope = payload.process_name + ' on ' + (payload.server_hostname || 'server ' + payload.server_id);
  return {
    text: (labels[payload.type] || 'Process alert') + ': ' + scope,
    attachments: [{
      color: payload.type === 'process_down' ? '#d93f3f' : '#eab308',
      text: '<' + process.env.APP_URL + '/dashboard/servers/' + payload.server_id + '|View server>',
    }],
  };
}

function buildProcessAlertDiscordMessage(payload) {
  var labels = {
    process_down: '🚨 Process down',
    process_restarted: '⚠️ Process restarted',
    process_cpu_high: '⚠️ CPU high',
    process_memory_high: '⚠️ Memory high',
  };
  var scope = payload.process_name + ' on ' + (payload.server_hostname || 'server ' + payload.server_id);
  return {
    content: '**' + (labels[payload.type] || 'Process alert') + '**: ' + scope + '\n' + process.env.APP_URL + '/dashboard/servers/' + payload.server_id,
  };
}


function buildUptimeAlertSlackMessage(payload) {
  var labels = {
    uptime_down: ":rotating_light: Check down",
    uptime_recovery: ":white_check_mark: Check recovered",
    uptime_cert_expiring: ":warning: Cert expiring",
  };
  var text = (labels[payload.type] || "Uptime alert") + ": " + payload.check_name + " (" + payload.check_type + ")";
  return {
    text: text,
    attachments: [{
      color: payload.type === "uptime_down" ? "#d93f3f"
        : payload.type === "uptime_recovery" ? "#3aa55c"
        : "#eab308",
      text: "Target: " + payload.target + "\n<" + process.env.APP_URL + "/dashboard/uptime/" + payload.check_id + "|View check>",
    }],
  };
}

function buildUptimeAlertDiscordMessage(payload) {
  var labels = {
    uptime_down: "\ud83d\udea8 Check down",
    uptime_recovery: "\u2705 Check recovered",
    uptime_cert_expiring: "\u26a0\ufe0f Cert expiring",
  };
  return {
    content: "**" + (labels[payload.type] || "Uptime alert") + "**: " + payload.check_name + "\nTarget: " + payload.target + "\n" + process.env.APP_URL + "/dashboard/uptime/" + payload.check_id,
  };
}

module.exports = {
    sendSlackAlert,
    sendDiscordAlert,
    sendWebhookAlerts,
    buildCronAlertSlackMessage,
    buildCronAlertDiscordMessage,
    sendRawWebhook,
    buildProcessAlertSlackMessage,
    buildProcessAlertDiscordMessage,
    buildUptimeAlertSlackMessage,
    buildUptimeAlertDiscordMessage,
};

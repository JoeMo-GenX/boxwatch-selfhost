const db = require('../config/database');
const axios = require('axios');

async function deliverWebhooks(userId, alertType, alertMessage, server) {
    try {
        const [webhooks] = await db.query(
            'SELECT id, url, headers, alert_types FROM webhook_endpoints WHERE user_id = ? AND enabled = 1',
            [userId]
        );

        for (const webhook of webhooks) {
            const alertTypes = webhook.alert_types
                ? (typeof webhook.alert_types === 'string' ? JSON.parse(webhook.alert_types) : webhook.alert_types)
                : null;
            if (alertTypes && !alertTypes.includes(alertType)) continue;

            const customHeaders = webhook.headers
                ? (typeof webhook.headers === 'string' ? JSON.parse(webhook.headers) : webhook.headers)
                : {};

            const [users] = await db.query('SELECT email FROM users WHERE id = ?', [userId]);
            let groupName = null;
            if (server.group_id) {
                const [groups] = await db.query('SELECT name FROM server_groups WHERE id = ?', [server.group_id]);
                groupName = groups.length > 0 ? groups[0].name : null;
            }

            const payload = {
                event: 'alert.triggered', timestamp: new Date().toISOString(),
                alert: { type: alertType, message: alertMessage },
                server: { id: server.id, hostname: server.hostname || server.name, ip: server.ip, group: groupName },
                account: { email: users.length > 0 ? users[0].email : '' }
            };

            try {
                await axios.post(webhook.url, payload, {
                    headers: { 'Content-Type': 'application/json', 'User-Agent': 'BoxWatch-Webhook/1.0', ...customHeaders },
                    timeout: 10000
                });
                await db.query('UPDATE webhook_endpoints SET last_triggered = NOW() WHERE id = ?', [webhook.id]);
            } catch (webhookError) {
                console.error(`Webhook delivery failed for ${webhook.url}:`, webhookError.message);
            }
        }
    } catch (error) {
        console.error('Webhook delivery error:', error);
    }
}

module.exports = { deliverWebhooks };

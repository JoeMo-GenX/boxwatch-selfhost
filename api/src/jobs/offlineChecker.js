const db = require('../config/database');
const { sendAlertEmail } = require('../utils/email');
const { isInMaintenance } = require('../utils/maintenanceCheck');

// How long before a server is considered offline (in minutes)
const OFFLINE_THRESHOLD_MINUTES = 10;

// How often to check (in milliseconds)
const CHECK_INTERVAL_MS = 2 * 60 * 1000; // 2 minutes

// Alert settings
const ALERT_COOLDOWN_HOURS = 2;  // 2 hours between alerts
const MAX_ALERTS_PER_INCIDENT = 2;  // Max 2 emails per outage

async function sendWebhookNotification(user, server, type) {
    try {
        const webhookUrl = type === 'slack' ? user.slack_webhook : user.discord_webhook;
        if (!webhookUrl) return;

        const message = `🔴 **Server Offline Alert**
Server **${server.name || server.hostname}** (${server.ip}) has gone offline.
Last seen: ${server.last_seen ? new Date(server.last_seen).toISOString() : 'Never'}`;

        if (type === 'slack') {
            await fetch(webhookUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ text: message })
            });
        } else {
            // Discord
            await fetch(webhookUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    embeds: [{
                        title: '🔴 Server Offline Alert',
                        description: `Server **${server.name || server.hostname}** has gone offline.`,
                        color: 0xff0000,
                        fields: [
                            { name: 'IP Address', value: server.ip || 'Unknown', inline: true },
                            { name: 'Last Seen', value: server.last_seen ? new Date(server.last_seen).toISOString() : 'Never', inline: true }
                        ],
                        timestamp: new Date().toISOString()
                    }]
                })
            });
        }
    } catch (error) {
        console.error(`Failed to send ${type} webhook:`, error.message);
    }
}

async function checkOfflineServers() {
    try {
        // Find servers that:
        // 1. Are currently marked as 'online'
        // 2. Haven't been seen in more than OFFLINE_THRESHOLD_MINUTES
        const [serversToMarkOffline] = await db.query(
            `SELECT s.id, s.user_id, s.name, s.hostname, s.ip, s.status, s.last_seen
             FROM servers s
             WHERE s.status = 'online'
             AND s.last_seen < DATE_SUB(NOW(), INTERVAL ? MINUTE)`,
            [OFFLINE_THRESHOLD_MINUTES]
        );

        if (serversToMarkOffline.length === 0) {
            return; // No servers went offline
        }

        console.log(`[OfflineChecker] Found ${serversToMarkOffline.length} server(s) that went offline`);

        for (const server of serversToMarkOffline) {
            // Check if server is in maintenance window
            const inMaintenance = await isInMaintenance(server.id);
            if (inMaintenance) {
                await db.query(
                    'UPDATE servers SET status = ? WHERE id = ?',
                    ['maintenance', server.id]
                );
                console.log(`[OfflineChecker] Server ${server.hostname} is in maintenance window, status set to maintenance`);
                continue; // Skip alert sending for maintenance servers
            }

            // Update server status to offline
            await db.query(
                'UPDATE servers SET status = ? WHERE id = ?',
                ['offline', server.id]
            );

            console.log(`[OfflineChecker] Marked server ${server.hostname} (ID: ${server.id}) as offline`);

            // Check if user has a server_offline alert rule for this server
            const [alertRules] = await db.query(
                `SELECT * FROM alert_rules 
                 WHERE user_id = ? 
                 AND alert_type = 'server_offline'
                 AND (server_id = ? OR server_id IS NULL)
                 AND enabled = TRUE`,
                [server.user_id, server.id]
            );

            if (alertRules.length === 0) {
                continue; // No alert rule for this server
            }

            // Count total alerts sent since server went offline (this incident)
            const [incidentAlerts] = await db.query(
                `SELECT COUNT(*) as count FROM alert_history 
                 WHERE user_id = ? AND server_id = ? AND alert_type = 'server_offline'
                 AND sent_at > DATE_SUB(NOW(), INTERVAL 24 HOUR)`,
                [server.user_id, server.id]
            );
            
            const alertCount = incidentAlerts[0].count;
            
            // Check if max alerts reached for this incident
            if (alertCount >= MAX_ALERTS_PER_INCIDENT) {
                console.log(`[OfflineChecker] Skipping alert for ${server.hostname} - max ${MAX_ALERTS_PER_INCIDENT} alerts reached for this incident`);
                continue;
            }

            // Check cooldown - don't send if we already sent an alert in the last 2 hours
            const [recentAlerts] = await db.query(
                `SELECT id FROM alert_history 
                 WHERE user_id = ? AND server_id = ? AND alert_type = 'server_offline'
                 AND sent_at > DATE_SUB(NOW(), INTERVAL ? HOUR)
                 LIMIT 1`,
                [server.user_id, server.id, ALERT_COOLDOWN_HOURS]
            );

            if (recentAlerts.length > 0) {
                console.log(`[OfflineChecker] Skipping alert for ${server.hostname} - ${ALERT_COOLDOWN_HOURS}hr cooldown active`);
                continue;
            }

            // Get user details for sending alerts
            const [users] = await db.query(
                'SELECT email, slack_webhook, discord_webhook FROM users WHERE id = ?',
                [server.user_id]
            );

            if (users.length === 0) continue;

            const user = users[0];
            const alertMessage = `Server "${server.name || server.hostname}" (${server.ip}) has gone offline`;

            // Send email alert
            const emailSent = await sendAlertEmail(user.email, {
                serverName: server.name || server.hostname,
                serverIp: server.ip,
                alertType: 'server_offline',
                message: alertMessage,
                currentValue: null,
                threshold: null,
                serverId: server.id
            });

            // Send webhook notifications
            if (user.slack_webhook) {
                await sendWebhookNotification(user, server, 'slack');
            }
            if (user.discord_webhook) {
                await sendWebhookNotification(user, server, 'discord');
            }

            // Log to alert history
            await db.query(
                'INSERT INTO alert_history (user_id, server_id, alert_type, message) VALUES (?, ?, ?, ?)',
                [server.user_id, server.id, 'server_offline', alertMessage]
            );

            // Push (best-effort; never throws)
            try {
                const { sendPushToUser } = require('../utils/push');
                await sendPushToUser(server.user_id, {
                    title: 'BoxWatch: ' + (server.name || server.hostname),
                    body: alertMessage,
                    data: { kind: 'server', type: 'server_offline', serverId: server.id },
                });
            } catch (err) {
                console.error('[OfflineChecker] push failed', err.message);
            }

            console.log(`[OfflineChecker] Alert ${alertCount + 1}/${MAX_ALERTS_PER_INCIDENT} sent for ${server.hostname}`);
        }
    } catch (error) {
        console.error('[OfflineChecker] Error:', error);
    }
}

function startOfflineChecker() {
    console.log(`[OfflineChecker] Starting - checking every ${CHECK_INTERVAL_MS / 1000}s, threshold: ${OFFLINE_THRESHOLD_MINUTES}min, cooldown: ${ALERT_COOLDOWN_HOURS}hr, max: ${MAX_ALERTS_PER_INCIDENT} alerts/incident`);
    
    // Run immediately on startup
    checkOfflineServers();
    
    // Then run on interval
    setInterval(checkOfflineServers, CHECK_INTERVAL_MS);
}

module.exports = {
    startOfflineChecker,
    checkOfflineServers
};

const db = require('../config/database');
const { sendAlertEmail, sendRecoveryEmail } = require('./email');
const { sendSlackAlert, sendDiscordAlert } = require('./webhooks');
const { isInMaintenance } = require('./maintenanceCheck');
const { getDiskProjection } = require('./diskProjection');
const { deliverWebhooks } = require('./webhookDelivery');

// Check if similar alert was sent recently (1 hour cooldown)
async function wasRecentlySent(userId, serverId, alertType) {
    const [recent] = await db.query(
        `SELECT id FROM alert_history 
         WHERE user_id = ? AND server_id = ? AND alert_type = ? 
         AND sent_at > DATE_SUB(NOW(), INTERVAL 1 HOUR)
         LIMIT 1`,
        [userId, serverId, alertType]
    );
    
    return recent.length > 0;
}

// Log alert to history
async function logAlert(userId, serverId, alertType, message) {
    await db.query(
        'INSERT INTO alert_history (user_id, server_id, alert_type, message) VALUES (?, ?, ?, ?)',
        [userId, serverId, alertType, message]
    );
    // Push (best-effort; never throws). logAlert is the single point every
    // server alert (threshold, disk projection, recovery) passes through.
    try {
        const { sendPushToUser } = require('./push');
        await sendPushToUser(userId, { title: 'BoxWatch', body: message, data: { kind: 'server', type: alertType, serverId } });
    } catch (err) {
        console.error('[alertChecker] push failed', err.message);
    }
}

// Send recovery notification when server comes back online
async function sendRecoveryNotification(user, server, serverName, serverId, userId, metrics) {
    try {
        // Check cooldown - don't send if we sent a recovery alert in the last hour
        const recentlySent = await wasRecentlySent(userId, serverId, 'server_recovered');
        if (recentlySent) {
            console.log(`Recovery alert skipped for ${serverName} (cooldown)`);
            return;
        }

        // Calculate downtime from the last offline alert
        const [lastOfflineAlert] = await db.query(
            `SELECT sent_at FROM alert_history 
             WHERE user_id = ? AND server_id = ? AND alert_type = 'server_offline' 
             ORDER BY sent_at DESC LIMIT 1`,
            [userId, serverId]
        );

        let downtimeText = 'Unknown duration';
        if (lastOfflineAlert.length > 0) {
            const offlineAt = new Date(lastOfflineAlert[0].sent_at);
            const now = new Date();
            const downtimeMs = now - offlineAt;
            const minutes = Math.floor(downtimeMs / 60000);
            const hours = Math.floor(minutes / 60);
            
            if (hours > 0) {
                downtimeText = `${hours}h ${minutes % 60}m`;
            } else {
                downtimeText = `${minutes} minutes`;
            }
        }

        const alertMessage = `Server "${serverName}" (${server.ip}) is back online after ${downtimeText}`;
        console.log(`Recovery detected: ${alertMessage}`);

        // Send email notification
        const emailSent = await sendRecoveryEmail(user.email, {
            serverName,
            serverIp: server.ip,
            downtime: downtimeText,
            metrics: metrics,
            serverId
        });

        // Send Slack webhook if configured
        if (user.slack_webhook) {
            await sendSlackRecovery(user.slack_webhook, {
                serverName,
                serverIp: server.ip,
                downtime: downtimeText,
                metrics
            });
        }

        // Send Discord webhook if configured
        if (user.discord_webhook) {
            await sendDiscordRecovery(user.discord_webhook, {
                serverName,
                serverIp: server.ip,
                downtime: downtimeText,
                metrics
            });
        }

        // Log to history
        await logAlert(userId, serverId, 'server_recovered', alertMessage);

    } catch (error) {
        console.error('Recovery notification error:', error);
    }
}

// Send Slack recovery notification
async function sendSlackRecovery(webhookUrl, { serverName, serverIp, downtime, metrics }) {
    try {
        const axios = require('axios');
        const payload = {
            attachments: [{
                color: "#10b981", // Green
                title: "✅ BoxWatch: Server Recovered",
                fields: [
                    { title: "Server", value: serverName, short: true },
                    { title: "IP", value: serverIp, short: true },
                    { title: "Downtime", value: downtime, short: true },
                    { title: "Status", value: "Online", short: true },
                    { 
                        title: "Current Metrics", 
                        value: `CPU: ${metrics.cpu?.toFixed(1) || 0}% | Memory: ${metrics.memory?.toFixed(1) || 0}% | Disk: ${metrics.disk?.toFixed(1) || 0}%`,
                        short: false 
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
    } catch (error) {
        console.error('Slack recovery webhook error:', error.message);
    }
}

// Send Discord recovery notification
async function sendDiscordRecovery(webhookUrl, { serverName, serverIp, downtime, metrics }) {
    try {
        const axios = require('axios');
        const payload = {
            embeds: [{
                title: "✅ BoxWatch: Server Recovered",
                color: 1097009, // Green (#10b981)
                fields: [
                    { name: "Server", value: serverName, inline: true },
                    { name: "IP", value: serverIp, inline: true },
                    { name: "Downtime", value: downtime, inline: true },
                    { name: "Status", value: "🟢 Online", inline: true },
                    { 
                        name: "Current Metrics", 
                        value: `CPU: ${metrics.cpu?.toFixed(1) || 0}% | Memory: ${metrics.memory?.toFixed(1) || 0}% | Disk: ${metrics.disk?.toFixed(1) || 0}%`,
                        inline: false 
                    }
                ],
                footer: { text: "BoxWatch" },
                timestamp: new Date().toISOString()
            }]
        };

        await axios.post(webhookUrl, payload, {
            headers: { 'Content-Type': 'application/json' },
            timeout: 5000
        });
    } catch (error) {
        console.error('Discord recovery webhook error:', error.message);
    }
}

// Check and send alerts for a server's metrics
async function checkAlerts(serverId, userId, metrics, previousStatus) {
    try {
        // Get server details first (we need this for recovery check too)
        const [servers] = await db.query(
            'SELECT name, hostname, ip, status FROM servers WHERE id = ?',
            [serverId]
        );

        if (servers.length === 0) {
            return;
        }

        const server = servers[0];
        const serverName = server.name || server.hostname;

        // Get user details
        const [users] = await db.query(
            'SELECT email, slack_webhook, discord_webhook FROM users WHERE id = ?',
            [userId]
        );

        if (users.length === 0) {
            return;
        }

        const user = users[0];

        // Check for server recovery (was offline, now receiving heartbeat)
        if (previousStatus === 'offline') {
            await sendRecoveryNotification(user, server, serverName, serverId, userId, metrics);
        }

        // Check if server is in maintenance - suppress all alerts
        const inMaintenance = await isInMaintenance(serverId);
        if (inMaintenance) {
            return; // All alerts suppressed during maintenance
        }

        // Get enabled alert rules for this server (specific or all-servers rules)
        const [rules] = await db.query(
            `SELECT * FROM alert_rules 
             WHERE user_id = ? 
             AND (server_id = ? OR server_id IS NULL) 
             AND enabled = TRUE`,
            [userId, serverId]
        );

        if (rules.length === 0) {
            return;
        }

        // Use user.email from the earlier query
        const userEmail = user.email;

        // Check each rule
        for (const rule of rules) {
            let shouldAlert = false;
            let alertMessage = '';

            switch (rule.alert_type) {
                case 'server_offline':
                    // Alert if server just went offline (status changed)
                    if (server.status === 'offline' && previousStatus === 'online') {
                        shouldAlert = true;
                        alertMessage = `Server "${serverName}" (${server.ip}) has gone offline`;
                    }
                    break;

                case 'cpu_high':
                    if (metrics.cpu && metrics.cpu >= rule.threshold) {
                        shouldAlert = true;
                        alertMessage = `CPU usage on "${serverName}" is at ${metrics.cpu.toFixed(1)}% (threshold: ${rule.threshold}%)`;
                    }
                    break;

                case 'memory_high':
                    if (metrics.memory && metrics.memory >= rule.threshold) {
                        shouldAlert = true;
                        alertMessage = `Memory usage on "${serverName}" is at ${metrics.memory.toFixed(1)}% (threshold: ${rule.threshold}%)`;
                    }
                    break;

                case 'disk_high':
                    if (metrics.disk && metrics.disk >= rule.threshold) {
                        shouldAlert = true;
                        alertMessage = `Disk usage (/) on "${serverName}" is at ${metrics.disk.toFixed(1)}% (threshold: ${rule.threshold}%)`;
                    }
                    break;

                case 'disk_mnt_high':
                    if (metrics.disk_mnt && metrics.disk_mnt >= rule.threshold) {
                        shouldAlert = true;
                        alertMessage = `Disk usage (/mnt) on "${serverName}" is at ${metrics.disk_mnt.toFixed(1)}% (threshold: ${rule.threshold}%)`;
                    }
                    break;
            }

            if (shouldAlert) {
                // Rule-level cooldown: check last_triggered_at against cooldown_minutes
                const cooldownMinutes = rule.cooldown_minutes || 60;
                const lastTriggered = rule.last_triggered_at ? new Date(rule.last_triggered_at) : null;
                const now = new Date();
                const inCooldown = lastTriggered && (now - lastTriggered) < cooldownMinutes * 60 * 1000;

                if (!inCooldown) {
                    // Send alert email
                    const emailSent = await sendAlertEmail(userEmail, {
                        serverName,
                        serverIp: server.ip,
                        alertType: rule.alert_type,
                        message: alertMessage,
                        currentValue: rule.alert_type === 'server_offline' ? null : 
                            (rule.alert_type === 'cpu_high' ? metrics.cpu :
                             rule.alert_type === 'memory_high' ? metrics.memory :
                             metrics.disk),
                        threshold: rule.threshold,
                        serverId
                    });

                    if (emailSent) {
                        // Update last_triggered_at for this rule
                        await db.query(
                            'UPDATE alert_rules SET last_triggered_at = NOW() WHERE id = ?',
                            [rule.id]
                        );
                        // Log to history
                        await logAlert(userId, serverId, rule.alert_type, alertMessage);
                        console.log(`Alert sent: ${alertMessage}`);
                        await deliverWebhooks(userId, rule.alert_type, alertMessage, { id: serverId, name: server.name, hostname: server.hostname, ip: server.ip });
                    }
                }
            }
        }

        // Reset cooldown for rules where metric is now below threshold
        for (const rule of rules) {
            if (rule.last_triggered_at) {
                let belowThreshold = false;
                switch (rule.alert_type) {
                    case 'cpu_high':
                        belowThreshold = !metrics.cpu || metrics.cpu < rule.threshold;
                        break;
                    case 'memory_high':
                        belowThreshold = !metrics.memory || metrics.memory < rule.threshold;
                        break;
                    case 'disk_high':
                        belowThreshold = !metrics.disk || metrics.disk < rule.threshold;
                        break;
                    case 'disk_mnt_high':
                        belowThreshold = !metrics.disk_mnt || metrics.disk_mnt < rule.threshold;
                        break;
                }
                if (belowThreshold) {
                    await db.query(
                        'UPDATE alert_rules SET last_triggered_at = NULL WHERE id = ?',
                        [rule.id]
                    );
                }
            }
        }

        // Auto-alert: disk full projection
        try {
            const projection = await getDiskProjection(serverId);
            if (projection.days_until_full !== null && projection.days_until_full < 14) {
                const projAlertType = 'disk_projection';
                const projMessage = `Server "${serverName}": disk projected full in ${projection.days_until_full} days at current growth rate (${projection.current_disk}% used, growing ${projection.slope_per_day}%/day)`;

                const recentlySent = await wasRecentlySent(userId, serverId, projAlertType);
                if (!recentlySent) {
                    await sendAlertEmail(user.email, {
                        serverName,
                        serverIp: server.ip,
                        alertType: projAlertType,
                        message: projMessage,
                        currentValue: projection.current_disk,
                        threshold: null,
                        serverId
                    });

                    if (user.slack_webhook) {
                        await sendSlackAlert(user.slack_webhook, {
                            serverName,
                            alertType: projAlertType,
                            message: projMessage
                        });
                    }

                    if (user.discord_webhook) {
                        await sendDiscordAlert(user.discord_webhook, {
                            serverName,
                            alertType: projAlertType,
                            message: projMessage
                        });
                    }

                    await logAlert(userId, serverId, projAlertType, projMessage);
                    console.log(`Disk projection alert: ${projMessage}`);
                    await deliverWebhooks(userId, projAlertType, projMessage, { id: serverId, name: server.name, hostname: server.hostname, ip: server.ip });
                }
            }
        } catch (projError) {
            console.error('Disk projection check error:', projError);
        }
    } catch (error) {
        console.error('Alert check error:', error);
        // Don't throw - we don't want alert failures to break heartbeat
    }
}

module.exports = {
    checkAlerts
};

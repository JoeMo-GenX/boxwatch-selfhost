const nodemailer = require('nodemailer');

// Email is optional. Set SMTP_HOST (and friends) to turn it on.
function emailEnabled() {
    return !!process.env.SMTP_HOST;
}

let transport;
function getTransport() {
    if (!transport) {
        const port = Number(process.env.SMTP_PORT || 587);
        transport = nodemailer.createTransport({
            host: process.env.SMTP_HOST,
            port,
            secure: port === 465,
            auth: process.env.SMTP_USER
                ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD }
                : undefined,
        });
    }
    return transport;
}

async function sendEmail(to, subject, html, text) {
    if (!emailEnabled()) return false;
    try {
        await getTransport().sendMail({
            from: process.env.MAIL_FROM || process.env.SMTP_USER,
            to, subject, html, text,
        });
        return true;
    } catch (error) {
        console.error('Failed to send email:', error.message);
        return false;
    }
}

// Welcome/Verification email
async function sendVerificationEmail(to, token) {
    const appUrl = process.env.APP_URL;
    const verifyUrl = `${appUrl}/verify?token=${token}`;

    const html = `<p>Welcome to BoxWatch. Verify your email to finish setting up your account.</p>
<p><a href="${verifyUrl}">Verify my email</a></p>
<p>If you didn't create this account, you can ignore this email.</p>`;

    const text = `Welcome to BoxWatch. Verify your email to finish setting up your account:

${verifyUrl}

If you didn't create this account, you can ignore this email.`;

    return await sendEmail(to, 'Verify your BoxWatch email', html, text);
}

// Send alert email
async function sendAlertEmail(to, alertData) {
    const { serverName, serverIp, alertType, message, currentValue, threshold, serverId } = alertData;
    const appUrl = process.env.APP_URL;
    const dashboardUrl = `${appUrl}/dashboard/servers/${serverId}`;
    
    // Determine severity and emoji
    let severity = 'warning';
    let emoji = '⚠️';
    let severityColor = '#f59e0b';
    let severityBg = '#fef3c7';
    
    if (alertType === 'server_offline') {
        severity = 'critical';
        emoji = '🔴';
        severityColor = '#dc2626';
        severityBg = '#fee2e2';
    } else if (currentValue && currentValue >= 95) {
        severity = 'critical';
        emoji = '🔴';
        severityColor = '#dc2626';
        severityBg = '#fee2e2';
    }
    
    const alertTypeLabels = {
        'server_offline': 'Server Offline',
        'cpu_high': 'High CPU Usage',
        'memory_high': 'High Memory Usage',
        'disk_high': 'High Disk Usage'
    };
    
    const alertLabel = alertTypeLabels[alertType] || alertType;
    
    const html = `
        <!DOCTYPE html>
        <html>
        <head>
            <meta charset="utf-8">
            <meta name="viewport" content="width=device-width, initial-scale=1.0">
        </head>
        <body style="margin: 0; padding: 0; background-color: #0f172a; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;">
            <div style="max-width: 600px; margin: 0 auto; padding: 40px 20px;">
                
                <!-- Header -->
                <div style="text-align: center; margin-bottom: 24px;">
                    <div style="display: inline-block; background: linear-gradient(135deg, #06b6d4, #10b981); -webkit-background-clip: text; -webkit-text-fill-color: transparent; font-size: 28px; font-weight: 700; letter-spacing: -1px;">
                        ◉ BoxWatch
                    </div>
                </div>
                
                <!-- Alert Card -->
                <div style="background: linear-gradient(135deg, #1e293b 0%, #0f172a 100%); border: 2px solid ${severityColor}; border-radius: 12px; padding: 32px; margin-bottom: 24px;">
                    <div style="text-align: center; margin-bottom: 20px;">
                        <div style="font-size: 48px; margin-bottom: 8px;">${emoji}</div>
                        <h1 style="color: #f1f5f9; margin: 0 0 8px 0; font-size: 24px; font-weight: 600;">${alertLabel}</h1>
                        <div style="display: inline-block; background: ${severityBg}; color: ${severityColor}; padding: 4px 12px; border-radius: 6px; font-size: 12px; font-weight: 600; text-transform: uppercase;">
                            ${severity}
                        </div>
                    </div>
                    
                    <div style="background: #0f172a; border: 1px solid #334155; border-radius: 8px; padding: 20px; margin-bottom: 20px;">
                        <p style="color: #94a3b8; margin: 0 0 16px 0; font-size: 14px;">
                            <strong style="color: #f1f5f9;">Server:</strong> ${escapeHtml(serverName)}
                        </p>
                        <p style="color: #94a3b8; margin: 0 0 16px 0; font-size: 14px;">
                            <strong style="color: #f1f5f9;">IP Address:</strong> ${escapeHtml(serverIp)}
                        </p>
                        ${currentValue ? `
                        <p style="color: #94a3b8; margin: 0 0 16px 0; font-size: 14px;">
                            <strong style="color: #f1f5f9;">Current Value:</strong> <span style="color: ${severityColor}; font-weight: 600;">${currentValue.toFixed(1)}%</span>
                        </p>
                        <p style="color: #94a3b8; margin: 0; font-size: 14px;">
                            <strong style="color: #f1f5f9;">Threshold:</strong> ${threshold}%
                        </p>
                        ` : ''}
                    </div>
                    
                    <div style="background: rgba(6, 182, 212, 0.1); border-left: 3px solid #06b6d4; padding: 16px; border-radius: 6px; margin-bottom: 24px;">
                        <p style="color: #e0f2fe; margin: 0; font-size: 15px; line-height: 1.6;">
                            ${escapeHtml(message)}
                        </p>
                    </div>
                    
                    <div style="text-align: center;">
                        <a href="${dashboardUrl}" 
                           style="display: inline-block; background: linear-gradient(135deg, #06b6d4, #10b981); color: #ffffff; text-decoration: none; padding: 14px 32px; border-radius: 8px; font-weight: 600; font-size: 15px;">
                            View Server Dashboard →
                        </a>
                    </div>
                </div>
                
                <!-- Info Section -->
                <div style="background: #1e293b; border: 1px solid #334155; border-radius: 12px; padding: 24px; margin-bottom: 24px;">
                    <h2 style="color: #f1f5f9; margin: 0 0 16px 0; font-size: 16px; font-weight: 600;">
                        ℹ️ About This Alert
                    </h2>
                    <p style="color: #94a3b8; margin: 0 0 12px 0; font-size: 14px; line-height: 1.6;">
                        This alert was triggered based on your configured alert rules. You will not receive another alert for this issue for 1 hour (cooldown period).
                    </p>
                    <p style="color: #94a3b8; margin: 0; font-size: 14px; line-height: 1.6;">
                        You can manage your alert rules in the <a href="${appUrl}/dashboard/alerts" style="color: #06b6d4; text-decoration: none;">Alerts Dashboard</a>.
                    </p>
                </div>
                
                <!-- Footer -->
                <div style="border-top: 1px solid #334155; padding-top: 24px; text-align: center;">
                    <p style="color: #64748b; font-size: 13px; margin: 0 0 8px 0;">
                        <a href="${appUrl}/dashboard/alerts" style="color: #06b6d4; text-decoration: none;">Manage Alert Rules</a> • 
                        <a href="${appUrl}/dashboard/settings" style="color: #06b6d4; text-decoration: none;">Settings</a>
                    </p>
                    <p style="color: #475569; font-size: 12px; margin: 0;">
                        <a href="${appUrl}" style="color: #06b6d4; text-decoration: none;">Open BoxWatch</a>
                    </p>
                </div>
                
            </div>
        </body>
        </html>
    `;

    const text = `
${emoji} ${alertLabel} - ${severity.toUpperCase()}

${message}

Server: ${serverName}
IP Address: ${serverIp}
${currentValue ? `Current Value: ${currentValue.toFixed(1)}%\nThreshold: ${threshold}%` : ''}

View Server Dashboard:
${dashboardUrl}

---

About This Alert:
This alert was triggered based on your configured alert rules. You will not receive another alert for this issue for 1 hour (cooldown period).

Manage your alert rules:
${appUrl}/dashboard/alerts

BoxWatch - ${appUrl}
    `;

    const subject = `${emoji} ${alertLabel}: ${serverName}`;
    return await sendEmail(to, subject, html, text);
}


// Send recovery email when server comes back online
async function sendRecoveryEmail(to, recoveryData) {
    const { serverName, serverIp, downtime, metrics, serverId } = recoveryData;
    const appUrl = process.env.APP_URL;
    const dashboardUrl = `${appUrl}/dashboard/servers/${serverId}`;
    
    const html = `
        <!DOCTYPE html>
        <html>
        <head>
            <meta charset="utf-8">
            <meta name="viewport" content="width=device-width, initial-scale=1.0">
        </head>
        <body style="margin: 0; padding: 0; background-color: #0f172a; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;">
            <div style="max-width: 600px; margin: 0 auto; padding: 40px 20px;">
                
                <!-- Header -->
                <div style="text-align: center; margin-bottom: 24px;">
                    <div style="display: inline-block; background: linear-gradient(135deg, #06b6d4, #10b981); -webkit-background-clip: text; -webkit-text-fill-color: transparent; font-size: 28px; font-weight: 700; letter-spacing: -1px;">
                        ◉ BoxWatch
                    </div>
                </div>
                
                <!-- Recovery Card -->
                <div style="background: linear-gradient(135deg, #1e293b 0%, #0f172a 100%); border: 2px solid #10b981; border-radius: 12px; padding: 32px; margin-bottom: 24px;">
                    <div style="text-align: center; margin-bottom: 20px;">
                        <div style="font-size: 48px; margin-bottom: 8px;">✅</div>
                        <h1 style="color: #f1f5f9; margin: 0 0 8px 0; font-size: 24px; font-weight: 600;">Server Recovered</h1>
                        <div style="display: inline-block; background: #d1fae5; color: #065f46; padding: 4px 12px; border-radius: 6px; font-size: 12px; font-weight: 600; text-transform: uppercase;">
                            BACK ONLINE
                        </div>
                    </div>
                    
                    <div style="background: #0f172a; border: 1px solid #334155; border-radius: 8px; padding: 20px; margin-bottom: 20px;">
                        <p style="color: #94a3b8; margin: 0 0 16px 0; font-size: 14px;">
                            <strong style="color: #f1f5f9;">Server:</strong> ${escapeHtml(serverName)}
                        </p>
                        <p style="color: #94a3b8; margin: 0 0 16px 0; font-size: 14px;">
                            <strong style="color: #f1f5f9;">IP Address:</strong> ${escapeHtml(serverIp)}
                        </p>
                        <p style="color: #94a3b8; margin: 0 0 16px 0; font-size: 14px;">
                            <strong style="color: #f1f5f9;">Downtime:</strong> <span style="color: #10b981; font-weight: 600;">${downtime}</span>
                        </p>
                        <p style="color: #94a3b8; margin: 0; font-size: 14px;">
                            <strong style="color: #f1f5f9;">Current Status:</strong> 🟢 Online
                        </p>
                    </div>
                    
                    ${metrics ? `
                    <div style="background: rgba(16, 185, 129, 0.1); border-left: 3px solid #10b981; padding: 16px; border-radius: 6px; margin-bottom: 24px;">
                        <p style="color: #a7f3d0; margin: 0 0 8px 0; font-size: 13px; font-weight: 600;">CURRENT METRICS</p>
                        <p style="color: #d1fae5; margin: 0; font-size: 14px; line-height: 1.6;">
                            CPU: ${metrics.cpu?.toFixed(1) || 0}% &nbsp;|&nbsp; 
                            Memory: ${metrics.memory?.toFixed(1) || 0}% &nbsp;|&nbsp; 
                            Disk: ${metrics.disk?.toFixed(1) || 0}%
                        </p>
                    </div>
                    ` : ''}
                    
                    <div style="text-align: center;">
                        <a href="${dashboardUrl}" 
                           style="display: inline-block; background: linear-gradient(135deg, #06b6d4, #10b981); color: #ffffff; text-decoration: none; padding: 14px 32px; border-radius: 8px; font-weight: 600; font-size: 15px;">
                            View Server Dashboard →
                        </a>
                    </div>
                </div>
                
                <!-- Footer -->
                <div style="text-align: center;">
                    <p style="color: #64748b; font-size: 12px; margin: 0;">
                        You're receiving this because you have alerts enabled for this server.
                    </p>
                    <p style="color: #64748b; font-size: 12px; margin: 8px 0 0 0;">
                        <a href="${appUrl}/dashboard/alerts" style="color: #06b6d4; text-decoration: none;">Manage alert settings</a>
                    </p>
                </div>
                
            </div>
        </body>
        </html>
    `;
    
    const text = `
BoxWatch: Server Recovered

Good news! Your server is back online.

Server: ${serverName}
IP Address: ${serverIp}
Downtime: ${downtime}
Status: Online

${metrics ? `Current Metrics:
CPU: ${metrics.cpu?.toFixed(1) || 0}%
Memory: ${metrics.memory?.toFixed(1) || 0}%
Disk: ${metrics.disk?.toFixed(1) || 0}%` : ''}

View dashboard: ${dashboardUrl}
    `.trim();
    
    return await sendEmail(to, `✅ Server Recovered: ${serverName}`, html, text);
}

// --- Cron alert helpers ---

function escapeHtml(s) {
  return String(s).replace(/[&<>"]/g, function(c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
  });
}

function formatInterval(s) {
  if (s == null) return '?';
  if (s % 86400 === 0) return (s / 86400) + 'd';
  if (s % 3600 === 0) return (s / 3600) + 'h';
  if (s % 60 === 0) return (s / 60) + 'min';
  return s + 's';
}

function cronAlertEmail(payload) {
  var labels = {
    cron_missed: 'Missed run',
    cron_failing: 'Job failed',
    cron_stuck: 'Job stuck',
    cron_running_long: 'Job running too long',
  };
  var title = labels[payload.type] || 'Cron alert';
  var link = process.env.APP_URL + '/dashboard/checks/' + payload.check_id;
  var scope = payload.server_hostname
    ? payload.check_name + ' (on ' + payload.server_hostname + ')'
    : payload.check_name;

  var body = '';
  if (payload.type === 'cron_missed') {
    body = '<p>BoxWatch has not received a success ping for <b>' + escapeHtml(scope) + '</b> within the expected window (' + formatInterval(payload.schedule.interval_seconds) + ' + ' + payload.schedule.grace_seconds + 's grace).</p>';
  } else if (payload.type === 'cron_failing') {
    body = '<p><b>' + escapeHtml(scope) + '</b> reported a failure' + (payload.last_exit_code !== null ? ' (exit code ' + payload.last_exit_code + ')' : '') + '.</p>';
  } else if (payload.type === 'cron_stuck') {
    body = '<p><b>' + escapeHtml(scope) + '</b> started but did not finish before the expected next run (' + formatInterval(payload.schedule.interval_seconds) + ' + ' + payload.schedule.grace_seconds + 's grace).</p>';
  } else if (payload.type === 'cron_running_long') {
    body = '<p><b>' + escapeHtml(scope) + '</b> has been running for longer than the configured max duration (' + formatInterval(payload.schedule.max_duration_seconds) + ').</p>';
  }

  var subject = '[BoxWatch] ' + title + ': ' + payload.check_name;
  var html = body + '<p><a href="' + link + '">View check in BoxWatch</a></p>';
  var text = title + ': ' + payload.check_name + '\n\n' + link + '\n';
  return { subject: subject, html: html, text: text };
}


// ---- processAlertEmail (Task 4) ----

function formatBytes(b) {
  if (b == null) return '?';
  if (b < 1024) return b + 'B';
  if (b < 1048576) return (b / 1024).toFixed(1) + 'KB';
  if (b < 1073741824) return (b / 1048576).toFixed(1) + 'MB';
  return (b / 1073741824).toFixed(2) + 'GB';
}

function processAlertEmail(payload) {
  var labels = {
    process_down: 'Process down',
    process_restarted: 'Process restarted',
    process_cpu_high: 'Process CPU high',
    process_memory_high: 'Process memory high',
  };
  var title = labels[payload.type] || 'Process alert';
  var link = process.env.APP_URL + '/dashboard/servers/' + payload.server_id + '#process-' + payload.process_id;
  var scope = payload.process_name + ' on ' + (payload.server_hostname || 'server ' + payload.server_id);

  var body = '';
  if (payload.type === 'process_down') {
    body = '<p><b>' + escapeHtml(scope) + '</b> is no longer running (count = 0). Last seen with ' + payload.sample.instance_count + ' instances.</p>';
  } else if (payload.type === 'process_restarted') {
    var prevDate = payload.previous_oldest_start_unix
      ? new Date(payload.previous_oldest_start_unix * 1000).toISOString()
      : 'unknown';
    var newDate = new Date(payload.sample.oldest_start_unix * 1000).toISOString();
    body = '<p><b>' + escapeHtml(scope) + '</b> restarted. Previous oldest start: ' + prevDate + '. New oldest start: ' + newDate + '.</p>';
  } else if (payload.type === 'process_cpu_high') {
    body = '<p><b>' + escapeHtml(scope) + '</b> is using ' + payload.sample.cpu + '% CPU (threshold: ' + payload.threshold.cpu_pct + '%) across ' + payload.sample.instance_count + ' instances.</p>';
  } else if (payload.type === 'process_memory_high') {
    body = '<p><b>' + escapeHtml(scope) + '</b> is using ' + payload.sample.rss_pct + '% of host memory (threshold: ' + payload.threshold.memory_pct + '%) across ' + payload.sample.instance_count + ' instances. RSS: ' + formatBytes(payload.sample.rss_bytes) + '.</p>';
  }

  var subject = '[BoxWatch] ' + title + ': ' + payload.process_name + ' on ' + (payload.server_hostname || 'server');
  var html = body + '<p><a href="' + link + '">View server in BoxWatch</a></p>';
  var text = title + ': ' + scope + '\n\n' + link + '\n';
  return { subject: subject, html: html, text: text };
}


// ---- uptimeAlertEmail (SC Task 4) ----
function uptimeAlertEmail(payload) {
  var labels = {
    uptime_down: "Check down",
    uptime_recovery: "Check recovered",
    uptime_cert_expiring: "Cert expiring soon",
  };
  var title = labels[payload.type] || "Uptime alert";
  var link = process.env.APP_URL + "/dashboard/uptime/" + payload.check_id;
  var triggering = payload.triggering_server && payload.triggering_server.hostname
    ? " (probe from " + escapeHtml(payload.triggering_server.hostname) + ")"
    : "";

  var body = "";
  if (payload.type === "uptime_down") {
    body = "<p><b>" + escapeHtml(payload.check_name) + "</b> (" + payload.check_type + ") is down" + triggering + ". Target: <code>" + escapeHtml(payload.target) + "</code>. Current status: <b>" + payload.current_status + "</b>.</p>";
  } else if (payload.type === "uptime_recovery") {
    body = "<p><b>" + escapeHtml(payload.check_name) + "</b> is back up" + triggering + ". Target: <code>" + escapeHtml(payload.target) + "</code>.</p>";
  } else if (payload.type === "uptime_cert_expiring") {
    var days = payload.cert_days_left;
    var phrase = days < 0 ? "expired " + (-days) + " day(s) ago" : "expires in " + days + " day(s)";
    body = "<p>The TLS certificate for <b>" + escapeHtml(payload.check_name) + "</b> (<code>" + escapeHtml(payload.target) + "</code>) " + phrase + ".</p>";
  }

  var subject = "[BoxWatch] " + title + ": " + payload.check_name;
  var html = body + "<p><a href=\"" + link + "\">View check in BoxWatch</a></p>";
  var text = title + ": " + payload.check_name + "\n\n" + link + "\n";
  return { subject: subject, html: html, text: text };
}

module.exports = {
    sendVerificationEmail,
    sendAlertEmail,
    sendRecoveryEmail,
    sendEmail,
    emailEnabled,
    cronAlertEmail,
    formatInterval,
    processAlertEmail,
    formatBytes,
    uptimeAlertEmail,
};

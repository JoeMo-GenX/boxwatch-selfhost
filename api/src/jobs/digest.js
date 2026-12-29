const db = require('../config/database');
const { sendEmail } = require('../utils/email');
const { getDiskProjection } = require('../utils/diskProjection');
const { generateMonthlyReports, generateUserReport } = require('./monthly-report');
// Escape user/agent-controlled values before interpolating into HTML email
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

async function generateWeeklyDigests() {
    try {
        const [users] = await db.query(
            `SELECT id, email FROM users
             WHERE email_verified = 1
             AND digest_frequency IN ('weekly', 'both')`
        );

        console.log(`[WeeklyDigest] Generating digests for ${users.length} users`);

        for (const user of users) {
            try {
                await generateWeeklyDigestForUser(user.id, user.email);
                await new Promise(resolve => setTimeout(resolve, 100));
            } catch (userError) {
                console.error(`[WeeklyDigest] Error for user ${user.email}:`, userError);
            }
        }

        console.log('[WeeklyDigest] Complete');
    } catch (error) {
        console.error('[WeeklyDigest] Error:', error);
    }
}

async function generateWeeklyDigestForUser(userId, userEmail) {
    const [servers] = await db.query(
        'SELECT id, name, hostname, ip, status, created_at FROM servers WHERE user_id = ? AND active = 1',
        [userId]
    );

    if (servers.length === 0) return;

    const now = new Date();
    const weekAgo = new Date(now - 7 * 24 * 60 * 60 * 1000);

    const serverStats = await Promise.all(servers.map(async (server) => {
        const serverName = server.name || server.hostname;

        const [avgMetrics] = await db.query(
            `SELECT AVG(cpu) as avg_cpu, AVG(memory) as avg_memory, AVG(disk) as avg_disk
             FROM metrics WHERE server_id = ? AND timestamp > ?`,
            [server.id, weekAgo]
        );

        const [metricCount] = await db.query(
            'SELECT COUNT(*) as cnt FROM metrics WHERE server_id = ? AND timestamp > ?',
            [server.id, weekAgo]
        );

        const expectedChecks = Math.max(1, 7 * 24 * 12);
        const uptimePct = Math.min(100, (metricCount[0].cnt / expectedChecks) * 100);

        const [alertCount] = await db.query(
            'SELECT COUNT(*) as cnt FROM alert_history WHERE server_id = ? AND sent_at > ?',
            [server.id, weekAgo]
        );

        const projection = await getDiskProjection(server.id);

        return {
            name: serverName,
            status: server.status,
            uptime: uptimePct.toFixed(1),
            avg_cpu: avgMetrics[0].avg_cpu ? parseFloat(avgMetrics[0].avg_cpu).toFixed(1) : '0.0',
            avg_memory: avgMetrics[0].avg_memory ? parseFloat(avgMetrics[0].avg_memory).toFixed(1) : '0.0',
            avg_disk: avgMetrics[0].avg_disk ? parseFloat(avgMetrics[0].avg_disk).toFixed(1) : '0.0',
            alerts: alertCount[0].cnt,
            disk_projection: projection.days_until_full
        };
    }));

    const totalAlerts = serverStats.reduce((sum, s) => sum + s.alerts, 0);
    const avgUptime = (serverStats.reduce((sum, s) => sum + parseFloat(s.uptime), 0) / serverStats.length).toFixed(1);
    const diskWarnings = serverStats.filter(s => s.disk_projection !== null && s.disk_projection < 30);

    const html = buildWeeklyDigestHTML({
        email: userEmail,
        serverCount: servers.length,
        avgUptime,
        totalAlerts,
        servers: serverStats,
        diskWarnings,
        weekStart: weekAgo.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        weekEnd: now.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
    });

    const sent = await sendEmail(
        userEmail,
        `Weekly Digest: ${servers.length} servers | ${avgUptime}% uptime`,
        html
    );
    if (sent) console.log(`[WeeklyDigest] Sent to ${userEmail}`);
}

function buildWeeklyDigestHTML({ email, serverCount, avgUptime, totalAlerts, servers, diskWarnings, weekStart, weekEnd }) {
    const uptimeColor = parseFloat(avgUptime) >= 99.5 ? '#22c55e' : (parseFloat(avgUptime) >= 95 ? '#eab308' : '#ef4444');

    const serverRows = servers.map(s => {
        const statusDot = s.status === 'online' ? '🟢' : (s.status === 'maintenance' ? '🔧' : '🔴');
        return `<tr>
            <td style="padding:8px;border-bottom:1px solid #2a2a3a;color:#ddd;">${statusDot} ${esc(s.name)}</td>
            <td style="padding:8px;border-bottom:1px solid #2a2a3a;text-align:center;color:#ddd;">${s.uptime}%</td>
            <td style="padding:8px;border-bottom:1px solid #2a2a3a;text-align:center;color:#ddd;">${s.avg_cpu}%</td>
            <td style="padding:8px;border-bottom:1px solid #2a2a3a;text-align:center;color:#ddd;">${s.avg_memory}%</td>
            <td style="padding:8px;border-bottom:1px solid #2a2a3a;text-align:center;color:#ddd;">${s.avg_disk}%</td>
            <td style="padding:8px;border-bottom:1px solid #2a2a3a;text-align:center;color:#ddd;">${s.alerts}</td>
        </tr>`;
    }).join('');

    const diskWarningHTML = diskWarnings.length > 0
        ? `<div style="background:#2a1a0a;border:1px solid #eab308;border-radius:8px;padding:16px;margin:16px 0;">
            <h3 style="color:#eab308;margin:0 0 8px 0;font-size:14px;">⚠️ Disk Projection Warnings</h3>
            ${diskWarnings.map(w => `<p style="color:#ccc;margin:4px 0;font-size:13px;">• ${esc(w.name)}: disk full in ~${Math.round(w.disk_projection)} days</p>`).join('')}
           </div>`
        : '';

    return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head>
<body style="margin:0;padding:0;background:#0a0a0f;font-family:Arial,sans-serif;">
<div style="max-width:600px;margin:0 auto;padding:20px;">
  <div style="text-align:center;padding:20px 0;">
    <h1 style="color:#06b6d4;margin:0;font-size:22px;">📊 BoxWatch Weekly Digest</h1>
    <p style="color:#888;margin:4px 0;font-size:13px;">${weekStart} – ${weekEnd}</p>
  </div>
  <table width="100%" cellpadding="0" cellspacing="0" style="margin:16px 0;">
    <tr>
      <td width="33%" style="text-align:center;background:#1a1a2e;border-radius:8px;padding:16px;">
        <div style="color:#06b6d4;font-size:24px;font-weight:bold;">${serverCount}</div>
        <div style="color:#888;font-size:12px;">Servers</div>
      </td>
      <td width="4"></td>
      <td width="33%" style="text-align:center;background:#1a1a2e;border-radius:8px;padding:16px;">
        <div style="color:${uptimeColor};font-size:24px;font-weight:bold;">${avgUptime}%</div>
        <div style="color:#888;font-size:12px;">Avg Uptime</div>
      </td>
      <td width="4"></td>
      <td width="33%" style="text-align:center;background:#1a1a2e;border-radius:8px;padding:16px;">
        <div style="color:${totalAlerts > 0 ? '#ef4444' : '#22c55e'};font-size:24px;font-weight:bold;">${totalAlerts}</div>
        <div style="color:#888;font-size:12px;">Alerts</div>
      </td>
    </tr>
  </table>
  ${diskWarningHTML}
  <table style="width:100%;border-collapse:collapse;background:#1a1a2e;border-radius:8px;overflow:hidden;margin:16px 0;">
    <thead>
      <tr style="background:#0d0d1a;">
        <th style="padding:10px;text-align:left;color:#888;font-size:12px;">Server</th>
        <th style="padding:10px;text-align:center;color:#888;font-size:12px;">Uptime</th>
        <th style="padding:10px;text-align:center;color:#888;font-size:12px;">CPU</th>
        <th style="padding:10px;text-align:center;color:#888;font-size:12px;">Mem</th>
        <th style="padding:10px;text-align:center;color:#888;font-size:12px;">Disk</th>
        <th style="padding:10px;text-align:center;color:#888;font-size:12px;">Alerts</th>
      </tr>
    </thead>
    <tbody>${serverRows}</tbody>
  </table>
  <div style="text-align:center;margin:24px 0;">
    <a href="${process.env.APP_URL}/dashboard" style="display:inline-block;background:#06b6d4;color:#fff;padding:12px 24px;border-radius:6px;text-decoration:none;font-weight:bold;font-size:14px;">View Dashboard</a>
  </div>
  <div style="text-align:center;color:#555;font-size:11px;margin-top:32px;">
    <p style="margin:0;">BoxWatch Weekly Digest</p>
    <p style="margin:4px 0;"><a href="${process.env.APP_URL}/dashboard/settings" style="color:#555;">Manage email preferences</a></p>
  </div>
</div>
</body></html>`;
}

module.exports = {
    generateWeeklyDigests,
    generateWeeklyDigestForUser,
    generateMonthlyReports
};

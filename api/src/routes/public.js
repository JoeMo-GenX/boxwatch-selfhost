const express = require('express');
const db = require('../config/database');
const apiKeyAuthMiddleware = require('../middleware/apiKeyAuth');

const router = express.Router();

// Public status page endpoint (no auth required)
router.get('/status/:slug', async (req, res) => {
    try {
        const { slug } = req.params;

        // Get status page
        const [statusPages] = await db.query(
            `SELECT id, user_id, slug, name, description, logo_url, servers, theme, enabled
             FROM status_pages WHERE slug = ? AND enabled = TRUE`,
            [slug]
        );

        if (statusPages.length === 0) {
            return res.status(404).json({ 
                error: 'Status page not found',
                timestamp: new Date().toISOString()
            });
        }

        const statusPage = statusPages[0];
        const serverIds = typeof statusPage.servers === 'string' ? 
            JSON.parse(statusPage.servers) : statusPage.servers;

        // Get server data with latest metrics
        let serversData = [];
        if (serverIds && serverIds.length > 0) {
            const [servers] = await db.query(
                `SELECT id, name, hostname, status, last_seen FROM servers WHERE id IN (?)`,
                [serverIds]
            );

            serversData = await Promise.all(servers.map(async (server) => {
                // Get latest metrics
                const [latestMetrics] = await db.query(
                    'SELECT cpu, memory, disk FROM metrics WHERE server_id = ? ORDER BY timestamp DESC LIMIT 1',
                    [server.id]
                );

                // Calculate uptime for last 90 days (for chart)
                const [uptimeData] = await db.query(
                    `SELECT DATE(timestamp) as date, 
                            COUNT(*) as checks,
                            SUM(CASE WHEN cpu IS NOT NULL THEN 1 ELSE 0 END) as online_checks
                     FROM metrics
                     WHERE server_id = ? AND timestamp > DATE_SUB(NOW(), INTERVAL 90 DAY)
                     GROUP BY DATE(timestamp)
                     ORDER BY date ASC`,
                    [server.id]
                );

                // Calculate daily uptime percentages
                const uptimeChart = uptimeData.map(day => ({
                    date: day.date,
                    uptime: day.checks > 0 ? ((day.online_checks / day.checks) * 100).toFixed(1) : 0
                }));

                // Determine current status
                let currentStatus = 'offline';
                if (server.last_seen) {
                    const lastSeen = new Date(server.last_seen);
                    const now = new Date();
                    const minutesAgo = (now - lastSeen) / (1000 * 60);
                    
                    if (minutesAgo < 10) {
                        currentStatus = 'online';
                    }
                }

                return {
                    id: server.id,
                    name: server.name || server.hostname,
                    status: currentStatus,
                    metrics: latestMetrics[0] || {},
                    uptime_chart: uptimeChart
                };
            }));
        }

        // Get active incidents
        const [activeIncidents] = await db.query(
            `SELECT id, title, status, severity, message, affected_servers, created_at, resolved_at
             FROM incidents
             WHERE status_page_id = ? AND status != 'resolved'
             ORDER BY created_at DESC`,
            [statusPage.id]
        );

        // Get past incidents (last 14 days, resolved only)
        const [pastIncidents] = await db.query(
            `SELECT id, title, status, severity, message, affected_servers, created_at, resolved_at
             FROM incidents
             WHERE status_page_id = ? AND status = 'resolved' 
             AND created_at > DATE_SUB(NOW(), INTERVAL 14 DAY)
             ORDER BY created_at DESC
             LIMIT 10`,
            [statusPage.id]
        );

        // Get incident updates for all returned incidents
        const allIncidentIds = [
            ...activeIncidents.map(i => i.id),
            ...pastIncidents.map(i => i.id)
        ];

        let incidentUpdates = {};
        if (allIncidentIds.length > 0) {
            const [updates] = await db.query(
                `SELECT incident_id, status, message, created_at
                 FROM incident_updates
                 WHERE incident_id IN (?)
                 ORDER BY created_at ASC`,
                [allIncidentIds]
            );

            // Group updates by incident_id
            updates.forEach(update => {
                if (!incidentUpdates[update.incident_id]) {
                    incidentUpdates[update.incident_id] = [];
                }
                incidentUpdates[update.incident_id].push(update);
            });
        }

        // Add updates to incidents
        const formatIncident = (incident) => ({
            ...incident,
            affected_servers: typeof incident.affected_servers === 'string' ? 
                JSON.parse(incident.affected_servers) : incident.affected_servers,
            updates: incidentUpdates[incident.id] || []
        });

        // Determine overall status
        let overallStatus = 'operational';
        if (activeIncidents.length > 0) {
            const hasCritical = activeIncidents.some(i => i.severity === 'critical');
            const hasMajor = activeIncidents.some(i => i.severity === 'major');
            
            if (hasCritical) {
                overallStatus = 'major_outage';
            } else if (hasMajor) {
                overallStatus = 'partial_outage';
            } else {
                overallStatus = 'minor_issues';
            }
        }

        // Cache for 1 minute
        res.setHeader('Cache-Control', 'public, max-age=60');

        res.json({
            status_page: {
                slug: statusPage.slug,
                name: statusPage.name,
                description: statusPage.description,
                logo_url: statusPage.logo_url,
                theme: statusPage.theme,
                overall_status: overallStatus
            },
            servers: serversData,
            active_incidents: activeIncidents.map(formatIncident),
            past_incidents: pastIncidents.map(formatIncident),
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        console.error('Public status page error:', error);
        res.status(500).json({ 
            error: 'Failed to load status page',
            timestamp: new Date().toISOString()
        });
    }
});

// Public endpoint - fetch data for custom API endpoint
router.get('/v/:endpoint_id', apiKeyAuthMiddleware, async (req, res) => {
    try {
        if (req.authType !== 'endpoint') {
            return res.status(403).json({ 
                error: 'Invalid API key type',
                timestamp: new Date().toISOString()
            });
        }

        const endpoint = req.endpoint;
        
        // Parse servers and metrics (they may be stored as JSON strings)
        const serverIds = typeof endpoint.servers === 'string' ? JSON.parse(endpoint.servers) : endpoint.servers;
        const requestedMetrics = typeof endpoint.metrics === 'string' ? JSON.parse(endpoint.metrics) : endpoint.metrics;

        if (!serverIds || serverIds.length === 0) {
            return res.json({
                data: [],
                timestamp: new Date().toISOString()
            });
        }

        // Map frontend metric names to database columns
        const metricMapping = {
            'cpu_usage': 'cpu',
            'memory_usage': 'memory',
            'disk_usage': 'disk',
            'disk_mnt_usage': 'disk_mnt',
            'network_in': 'network_in',
            'network_out': 'network_out',
            'load_average': 'load_1m',
            'uptime': 'uptime'
        };

        // Build metrics query based on requested metrics
        const dbColumns = requestedMetrics
            .map(m => metricMapping[m])
            .filter(Boolean);
        
        const selectColumns = dbColumns.length > 0 ? dbColumns.join(', ') : 'cpu, memory, disk, network_in, network_out, load_1m, uptime';
        
        const [metrics] = await db.query(
            `SELECT s.name as server_name, s.hostname, m.${selectColumns.split(', ').join(', m.')}, m.timestamp 
             FROM metrics m
             JOIN servers s ON m.server_id = s.id
             WHERE m.server_id IN (?)
             AND s.user_id = ?
             AND m.timestamp > DATE_SUB(NOW(), INTERVAL 1 HOUR)
             ORDER BY m.timestamp DESC 
             LIMIT 100`,
            [serverIds, endpoint.user_id]
        );

        res.setHeader('Cache-Control', 'public, max-age=60');

        res.json({
            data: metrics,
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        console.error('Public endpoint error:', error);
        res.status(500).json({ 
            error: 'Failed to fetch data',
            timestamp: new Date().toISOString()
        });
    }
});

// Public TV dashboard data
router.get('/tv/:dashboard_id', apiKeyAuthMiddleware, async (req, res) => {
    try {
        if (req.authType !== 'tv') {
            return res.status(403).json({ 
                error: 'Invalid TV key',
                timestamp: new Date().toISOString()
            });
        }

        const dashboard = req.dashboard;
        
        // Parse layout if it's a string
        let layout = dashboard.layout || {};
        if (typeof layout === 'string') {
            try {
                layout = JSON.parse(layout);
            } catch (e) {
                layout = {};
            }
        }
        
        // Get servers - filter by layout.servers if specified
        let serverQuery = 'SELECT id, name, hostname, ip, status, last_seen FROM servers WHERE user_id = ?';
        let queryParams = [dashboard.user_id];
        
        if (layout.servers && layout.servers.length > 0) {
            serverQuery += ' AND id IN (?)';
            queryParams.push(layout.servers);
        }
        
        const [servers] = await db.query(serverQuery, queryParams);

        // Get latest metrics for each server
        const serverData = await Promise.all(servers.map(async (server) => {
            const [metrics] = await db.query(
                'SELECT cpu, memory, disk, disk_mnt, load_1m, load_5m, load_15m, uptime, network_in, network_out FROM metrics WHERE server_id = ? ORDER BY timestamp DESC LIMIT 1',
                [server.id]
            );

            const latest = metrics[0] || {};
            
            // Determine status based on last_seen
            let status = 'offline';
            if (server.last_seen) {
                const lastSeen = new Date(server.last_seen);
                const now = new Date();
                const minutesAgo = (now - lastSeen) / (1000 * 60);
                
                if (minutesAgo < 10) {
                    status = 'online';
                    // Check for warnings (high usage)
                    if ((latest.cpu && latest.cpu > 90) || 
                        (latest.memory && latest.memory > 90) || 
                        (latest.disk && latest.disk > 90) ||
                        (latest.disk_mnt && latest.disk_mnt > 90)) {
                        status = 'warning';
                    }
                }
            }

            // Only include disk_mnt if it's different from disk (separate mount)
            const diskValue = latest.disk ? parseFloat(latest.disk) : 0;
            const diskMntValue = latest.disk_mnt ? parseFloat(latest.disk_mnt) : undefined;
            
            return {
                id: server.id,
                name: server.name || server.hostname,
                hostname: server.hostname,
                ip: server.ip,
                status: status,
                last_seen: server.last_seen,
                metrics: {
                    cpu: latest.cpu ? parseFloat(latest.cpu) : 0,
                    memory: latest.memory ? parseFloat(latest.memory) : 0,
                    disk: diskValue,
                    disk_mnt: (diskMntValue !== undefined && diskMntValue !== diskValue) ? diskMntValue : undefined,
                    load_1m: latest.load_1m ? parseFloat(latest.load_1m) : 0,
                    load_5m: latest.load_5m ? parseFloat(latest.load_5m) : 0,
                    load_15m: latest.load_15m ? parseFloat(latest.load_15m) : 0,
                    uptime: latest.uptime ? parseInt(latest.uptime) : 0,
                    network_in: latest.network_in ? parseInt(latest.network_in) : 0,
                    network_out: latest.network_out ? parseInt(latest.network_out) : 0
                }
            };
        }));

        res.setHeader('Cache-Control', 'public, max-age=60');

        res.json({
            dashboard: {
                id: dashboard.id,
                name: dashboard.name,
                layout: layout
            },
            servers: serverData,
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        console.error('TV dashboard error:', error);
        res.status(500).json({ 
            error: 'Failed to fetch dashboard data',
            timestamp: new Date().toISOString()
        });
    }
});

// Public uptime badge (no auth required)
router.get('/badge/:serverId', async (req, res) => {
    try {
        const { serverId } = req.params;
        const style = req.query.style || 'uptime';

        const [servers] = await db.query(
            'SELECT id, status, created_at FROM servers WHERE id = ?',
            [serverId]
        );

        if (servers.length === 0) {
            return res.status(404).send('Not found');
        }

        const server = servers[0];
        let label = 'BoxWatch';
        let value, color;

        if (style === 'status') {
            value = server.status;
            const statusColors = {
                online: '#22c55e',
                warning: '#eab308',
                critical: '#ef4444',
                offline: '#ef4444',
                maintenance: '#3b82f6'
            };
            color = statusColors[server.status] || '#6b7280';
        } else {
            // Calculate 30-day uptime
            const now = new Date();
            const thirtyDaysAgo = new Date(now - 30 * 24 * 60 * 60 * 1000);
            const startDate = new Date(server.created_at) > thirtyDaysAgo ? new Date(server.created_at) : thirtyDaysAgo;
            const totalMinutes = Math.max(1, (now - startDate) / (1000 * 60));

            const [metricTimestamps] = await db.query(
                'SELECT timestamp FROM metrics WHERE server_id = ? AND timestamp > ? ORDER BY timestamp ASC',
                [serverId, startDate]
            );

            let totalDowntimeMinutes = 0;
            for (let i = 1; i < metricTimestamps.length; i++) {
                const gap = (new Date(metricTimestamps[i].timestamp) - new Date(metricTimestamps[i - 1].timestamp)) / (1000 * 60);
                if (gap > 15) totalDowntimeMinutes += (gap - 5);
            }
            if (metricTimestamps.length > 0) {
                const gapToNow = (now - new Date(metricTimestamps[metricTimestamps.length - 1].timestamp)) / (1000 * 60);
                if (gapToNow > 15) totalDowntimeMinutes += (gapToNow - 5);
            }

            const uptimePct = Math.min(100, Math.max(0, ((totalMinutes - totalDowntimeMinutes) / totalMinutes) * 100));
            value = uptimePct.toFixed(1) + '% uptime';
            color = uptimePct >= 99.5 ? '#22c55e' : (uptimePct >= 95 ? '#eab308' : '#ef4444');
        }

        // Generate SVG badge (shields.io style)
        const labelWidth = label.length * 7 + 10;
        const valueWidth = value.length * 7 + 10;
        const totalWidth = labelWidth + valueWidth;

        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${totalWidth}" height="20">
  <linearGradient id="a" x2="0" y2="100%">
    <stop offset="0" stop-color="#bbb" stop-opacity=".1"/>
    <stop offset="1" stop-opacity=".1"/>
  </linearGradient>
  <rect rx="3" width="${totalWidth}" height="20" fill="#555"/>
  <rect rx="3" x="${labelWidth}" width="${valueWidth}" height="20" fill="${color}"/>
  <rect rx="3" width="${totalWidth}" height="20" fill="url(#a)"/>
  <g fill="#fff" text-anchor="middle" font-family="DejaVu Sans,Verdana,Geneva,sans-serif" font-size="11">
    <text x="${labelWidth / 2}" y="15" fill="#010101" fill-opacity=".3">${label}</text>
    <text x="${labelWidth / 2}" y="14">${label}</text>
    <text x="${labelWidth + valueWidth / 2}" y="15" fill="#010101" fill-opacity=".3">${value}</text>
    <text x="${labelWidth + valueWidth / 2}" y="14">${value}</text>
  </g>
</svg>`;

        res.setHeader('Content-Type', 'image/svg+xml');
        res.setHeader('Cache-Control', 'public, max-age=300');
        res.send(svg);
    } catch (error) {
        console.error('Badge error:', error);
        res.status(500).send('Error');
    }
});

// Uptime badge endpoint
router.get('/badge/:server_id', apiKeyAuthMiddleware, async (req, res) => {
    try {
        const { server_id } = req.params;
        const { style = 'flat', label = 'uptime' } = req.query;

        // Verify user has access to this server
        let userId;
        if (req.authType === 'full') {
            userId = req.user.id;
        } else {
            return res.status(403).json({ 
                error: 'Full API key required for badges',
                timestamp: new Date().toISOString()
            });
        }

        // Get server and verify ownership
        const [servers] = await db.query(
            'SELECT s.*, u.plan FROM servers s JOIN users u ON s.user_id = u.id WHERE s.id = ? AND s.user_id = ?',
            [server_id, userId]
        );

        if (servers.length === 0) {
            res.setHeader('Content-Type', 'image/svg+xml');
            res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
            res.setHeader('Access-Control-Allow-Origin', '*');
            return res.status(404).send(generateBadgeSVG(label, 'N/A', '#9e9e9e', style));
        }

        const server = servers[0];

        // Calculate time window based on server creation date
        const serverCreated = new Date(server.created_at);
        const now = new Date();
        const thirtyDaysAgo = new Date(now - 30 * 24 * 60 * 60 * 1000);
        
        // Use the more recent of: server creation or 30 days ago
        const startDate = serverCreated > thirtyDaysAgo ? serverCreated : thirtyDaysAgo;
        const minutesSinceStart = Math.max(1, (now - startDate) / (1000 * 60));

        // Get timestamps of all metrics to calculate gaps
        const [metricTimestamps] = await db.query(
            `SELECT timestamp FROM metrics 
             WHERE server_id = ? AND timestamp > ?
             ORDER BY timestamp ASC`,
            [server_id, startDate]
        );

        let uptimePercentage = 0;
        
        if (metricTimestamps.length > 0) {
            // Calculate uptime based on gaps
            // If gap between metrics > 15 minutes, count that as downtime
            const maxGapMinutes = 15;
            let totalDowntimeMinutes = 0;
            
            for (let i = 1; i < metricTimestamps.length; i++) {
                const prev = new Date(metricTimestamps[i-1].timestamp);
                const curr = new Date(metricTimestamps[i].timestamp);
                const gapMinutes = (curr - prev) / (1000 * 60);
                
                // If gap is larger than expected, count excess as downtime
                if (gapMinutes > maxGapMinutes) {
                    totalDowntimeMinutes += (gapMinutes - 5); // Subtract normal 5-min interval
                }
            }
            
            // Check gap from last metric to now
            const lastMetric = new Date(metricTimestamps[metricTimestamps.length - 1].timestamp);
            const gapToNow = (now - lastMetric) / (1000 * 60);
            if (gapToNow > maxGapMinutes) {
                totalDowntimeMinutes += (gapToNow - 5);
            }
            
            const uptimeMinutes = minutesSinceStart - totalDowntimeMinutes;
            uptimePercentage = Math.min(100, Math.max(0, (uptimeMinutes / minutesSinceStart) * 100));
        }

        // Format percentage
        const formattedUptime = uptimePercentage.toFixed(1) + '%';
        
        // Determine color
        let color = '#e05d44'; // red
        if (uptimePercentage >= 99) {
            color = '#4c1'; // green
        } else if (uptimePercentage >= 95) {
            color = '#dfb317'; // yellow
        }

        // Set headers for cross-origin embedding
        res.setHeader('Content-Type', 'image/svg+xml');
        res.setHeader('Cache-Control', 'public, max-age=300'); // 5 min cache
        res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
        res.setHeader('Access-Control-Allow-Origin', '*');
        
        res.send(generateBadgeSVG(label, formattedUptime, color, style));
    } catch (error) {
        console.error('Badge generation error:', error);
        res.setHeader('Content-Type', 'image/svg+xml');
        res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.send(generateBadgeSVG('uptime', 'error', '#9e9e9e', 'flat'));
    }
});

// SVG badge generator
function generateBadgeSVG(label, value, color, style) {
    // Calculate widths based on text length
    const labelWidth = label.length * 6.5 + 10;
    const valueWidth = value.length * 6.5 + 10;
    const totalWidth = labelWidth + valueWidth;
    
    // Style-specific adjustments
    let rx = 3;
    let gradient = '';
    
    if (style === 'flat-square') {
        rx = 0;
    } else if (style === 'plastic') {
        gradient = `
        <linearGradient id="b" x2="0" y2="100%">
            <stop offset="0" stop-color="#bbb" stop-opacity=".1"/>
            <stop offset="1" stop-opacity=".1"/>
        </linearGradient>`;
    } else {
        // flat (default)
        gradient = `
        <linearGradient id="b" x2="0" y2="100%">
            <stop offset="0" stop-color="#bbb" stop-opacity=".1"/>
            <stop offset="1" stop-opacity=".1"/>
        </linearGradient>`;
    }
    
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${totalWidth}" height="20">
    ${gradient}
    <mask id="a">
        <rect width="${totalWidth}" height="20" rx="${rx}" fill="#fff"/>
    </mask>
    <g mask="url(#a)">
        <rect width="${labelWidth}" height="20" fill="#555"/>
        <rect x="${labelWidth}" width="${valueWidth}" height="20" fill="${color}"/>
        ${style !== 'flat-square' ? `<rect width="${totalWidth}" height="20" fill="url(#b)"/>` : ''}
    </g>
    <g fill="#fff" text-anchor="middle" font-family="DejaVu Sans,Verdana,Geneva,sans-serif" font-size="11">
        <text x="${labelWidth / 2}" y="15" fill="#010101" fill-opacity=".3">${label}</text>
        <text x="${labelWidth / 2}" y="14">${label}</text>
        <text x="${labelWidth + valueWidth / 2}" y="15" fill="#010101" fill-opacity=".3">${value}</text>
        <text x="${labelWidth + valueWidth / 2}" y="14">${value}</text>
    </g>
</svg>`;
}

module.exports = router;

// === Cron heartbeat ping endpoint ===
// Public, unauthenticated. Slug is the secret (UUIDv4, 122 bits).
// Accepts GET, POST, HEAD. Body (any content-type) captured, truncated 10KB.
// Rate-limited 60/min per slug. Excess silently dropped (200 OK).
// State recomputed inline via computeCheckState. Inline prune to 100 pings/check.

const rateLimit = require("express-rate-limit");
const { computeCheckState } = require("../jobs/cronCheckState");

const pingLimiter = rateLimit({
  windowMs: 60_000,
  max: 60,
  keyGenerator: (req) => req.params.slug || req.ip,
  handler: (req, res) => res.status(200).json({ ok: true }), // silent drop
  standardHeaders: false,
  legacyHeaders: false,
});

const pingBody = express.raw({ type: () => true, limit: "12kb" });

async function handlePing(req, res, kind, explicitExitCode) {
  res.json({ ok: true }); // respond immediately; DB work is async

  const slug = req.params.slug;
  if (!slug) return;

  let body = null;
  if (req.body) {
    if (Buffer.isBuffer(req.body) && req.body.length > 0) {
      body = req.body.slice(0, 10_240).toString("utf8");
    } else if (typeof req.body === "string" && req.body.length > 0) {
      body = req.body.slice(0, 10_240);
    } else if (typeof req.body === "object" && Object.keys(req.body).length > 0) {
      try { body = JSON.stringify(req.body).slice(0, 10_240); } catch { body = null; }
    }
  }

  try {
    const [[check]] = await db.query(
      "SELECT * FROM cron_checks WHERE slug = ?",
      [slug]
    );
    if (!check || check.enabled === 0) return; // silent

    const now = new Date();
    const exitCode = explicitExitCode !== undefined ? explicitExitCode : null;

    let duration = null;
    if ((kind === "success" || kind === "fail") && check.last_start_at) {
      const startMs = new Date(check.last_start_at).getTime();
      const successMs = check.last_success_at ? new Date(check.last_success_at).getTime() : 0;
      const failMs = check.last_fail_at ? new Date(check.last_fail_at).getTime() : 0;
      if (startMs > successMs && startMs > failMs) {
        duration = Math.max(0, Math.floor((now.getTime() - startMs) / 1000));
      }
    }

    await db.query(
      `INSERT INTO cron_pings
       (check_id, ping_type, exit_code, duration_seconds, source_ip, user_agent, body)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        check.id, kind, exitCode, duration,
        (req.headers["x-forwarded-for"] || req.ip || "").toString().slice(0, 45),
        (req.headers["user-agent"] || "").toString().slice(0, 255),
        body,
      ]
    );

    const updated = { ...check };
    updated.last_ping_at = now;
    if (kind === "start") updated.last_start_at = now;
    if (kind === "success") {
      updated.last_success_at = now;
      if (duration !== null) updated.last_duration_seconds = duration;
    }
    if (kind === "fail") {
      updated.last_fail_at = now;
      updated.last_exit_code = exitCode;
      if (duration !== null) updated.last_duration_seconds = duration;
    }

    const { status: newStatus } = computeCheckState(updated, now);
    const clearAlerted = ["up", "grace", "new"].includes(newStatus);

    await db.query(
      `UPDATE cron_checks
       SET last_ping_at = ?,
           last_start_at = ?,
           last_success_at = ?,
           last_fail_at = ?,
           last_duration_seconds = ?,
           last_exit_code = ?,
           status = ?,
           alerted_state = CASE WHEN ? THEN NULL ELSE alerted_state END
       WHERE id = ?`,
      [
        updated.last_ping_at,
        updated.last_start_at,
        updated.last_success_at,
        updated.last_fail_at,
        updated.last_duration_seconds,
        updated.last_exit_code,
        newStatus,
        clearAlerted ? 1 : 0,
        check.id,
      ]
    );

    // Inline prune to last 100 pings for this check
    await db.query(
      `DELETE FROM cron_pings
       WHERE check_id = ?
         AND id NOT IN (
           SELECT id FROM (
             SELECT id FROM cron_pings
             WHERE check_id = ?
             ORDER BY received_at DESC
             LIMIT 100
           ) t
         )`,
      [check.id, check.id]
    );
  } catch (err) {
    console.error("[ping handler]", err);
    // Already responded 200 to client; swallow.
  }
}

router.all("/ping/:slug", pingLimiter, pingBody, (req, res) =>
  handlePing(req, res, "success"));

router.all("/ping/:slug/start", pingLimiter, pingBody, (req, res) =>
  handlePing(req, res, "start"));

router.all("/ping/:slug/fail", pingLimiter, pingBody, (req, res) =>
  handlePing(req, res, "fail"));

router.all("/ping/:slug/fail/:code", pingLimiter, pingBody, (req, res) => {
  const code = parseInt(req.params.code, 10);
  handlePing(req, res, "fail", Number.isInteger(code) ? code : null);
});

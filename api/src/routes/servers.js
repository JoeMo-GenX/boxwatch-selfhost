const express = require('express');
const db = require('../config/database');
const authMiddleware = require('../middleware/auth');
const { generateKey } = require('../utils/generateKey');
const { canAddResource, getPlanLimits } = require('../utils/planLimits');
const { getDiskProjection } = require('../utils/diskProjection');

const router = express.Router();

// Helper function to calculate uptime percentage based on gaps, excluding maintenance windows
async function calculateUptime(serverId, serverCreatedAt, periodHours = 720) {
    const now = new Date();
    const periodStart = new Date(now - periodHours * 60 * 60 * 1000);
    const serverCreated = new Date(serverCreatedAt);
    const startDate = serverCreated > periodStart ? serverCreated : periodStart;
    const totalMinutes = Math.max(1, (now - startDate) / (1000 * 60));

    // Get maintenance minutes in this period
    const [maintenanceRows] = await db.query(
        `SELECT mw.start_time, mw.end_time FROM maintenance_windows mw
         LEFT JOIN servers s ON s.id = ?
         WHERE (mw.server_id = ? OR (mw.group_id IS NOT NULL AND mw.group_id = s.group_id))
         AND mw.start_time < ? AND mw.end_time > ?`,
        [serverId, serverId, now, startDate]
    );

    let maintenanceMinutes = 0;
    for (const mw of maintenanceRows) {
        const mwStart = new Date(Math.max(new Date(mw.start_time), startDate));
        const mwEnd = new Date(Math.min(new Date(mw.end_time), now));
        maintenanceMinutes += Math.max(0, (mwEnd - mwStart) / (1000 * 60));
    }

    const eligibleMinutes = totalMinutes - maintenanceMinutes;
    if (eligibleMinutes <= 0) return 100;

    // Get metric timestamps
    const [metricTimestamps] = await db.query(
        `SELECT timestamp FROM metrics
         WHERE server_id = ? AND timestamp > ?
         ORDER BY timestamp ASC`,
        [serverId, startDate]
    );

    if (metricTimestamps.length === 0) return 0;

    // Calculate downtime from gaps (gap > 15 minutes = downtime)
    const maxGapMinutes = 15;
    let totalDowntimeMinutes = 0;

    for (let i = 1; i < metricTimestamps.length; i++) {
        const prev = new Date(metricTimestamps[i - 1].timestamp);
        const curr = new Date(metricTimestamps[i].timestamp);
        const gapMinutes = (curr - prev) / (1000 * 60);

        if (gapMinutes > maxGapMinutes) {
            totalDowntimeMinutes += (gapMinutes - 5);
        }
    }

    // Gap from last metric to now
    const lastMetric = new Date(metricTimestamps[metricTimestamps.length - 1].timestamp);
    const gapToNow = (now - lastMetric) / (1000 * 60);
    if (gapToNow > maxGapMinutes) {
        totalDowntimeMinutes += (gapToNow - 5);
    }

    const uptimeMinutes = eligibleMinutes - totalDowntimeMinutes;
    return Math.min(100, Math.max(0, (uptimeMinutes / eligibleMinutes) * 100));
}

// All routes require authentication
router.use(authMiddleware);

// List user's servers
router.get('/', async (req, res) => {
    try {
        // Get servers
        const [servers] = await db.query(
            `SELECT s.id, s.name, s.hostname, s.ip, s.os, s.status, s.active, s.last_seen, s.enabled_metrics, s.created_at,
                    s.group_id, g.name as group_name
             FROM servers s
             LEFT JOIN server_groups g ON s.group_id = g.id
             WHERE s.user_id = ?
             ORDER BY s.active DESC, g.name ASC, s.created_at DESC`,
            [req.user.id]
        );
        
        // Get user's plan limits
        const [users] = await db.query('SELECT plan, bonus_servers FROM users WHERE id = ?', [req.user.id]);
        const userPlan = users[0]?.plan || 'hobby';
        const bonusServers = users[0]?.bonus_servers || 0;
        const limits = { hobby: 5, pro: 25, team: 100, scale: 999999 };
        const basePlanLimit = limits[userPlan] || 5;
        const serverLimit = basePlanLimit + bonusServers;

        // Get latest metrics for each server and mark active status based on plan limit
        let activeCount = 0;
        const serversWithMetrics = await Promise.all(servers.map(async (server, index) => {
            const [metrics] = await db.query(
                `SELECT cpu, memory, disk, disk_mnt FROM metrics WHERE server_id = ? ORDER BY timestamp DESC LIMIT 1`,
                [server.id]
            );
            
            const latestMetrics = metrics[0] || {};
            
            // Calculate 30d uptime percentage
            const uptime30d = await calculateUptime(server.id, server.created_at, 720);
            
            // Servers beyond plan limit are marked inactive for display
            const isWithinLimit = index < serverLimit;
            if (isWithinLimit && server.active) {
                activeCount++;
            }
            
            // Only include disk_mnt if it's different from disk (meaning it's a real separate mount)
            const diskValue = latestMetrics.disk ? (typeof latestMetrics.disk === 'string' ? parseFloat(latestMetrics.disk) : latestMetrics.disk) : undefined;
            const diskMntValue = latestMetrics.disk_mnt ? (typeof latestMetrics.disk_mnt === 'string' ? parseFloat(latestMetrics.disk_mnt) : latestMetrics.disk_mnt) : undefined;
            
            return {
                ...server,
                active: isWithinLimit ? server.active : false,
                uptime_30d: Math.round(uptime30d * 10) / 10,
                metrics: {
                    cpu_usage: latestMetrics.cpu ? parseFloat(latestMetrics.cpu) : undefined,
                    memory_usage: latestMetrics.memory ? parseFloat(latestMetrics.memory) : undefined,
                    disk_usage: diskValue,
                    // Only show disk_mnt if it exists AND is different from disk (separate mount)
                    disk_mnt_usage: (diskMntValue !== undefined && diskMntValue !== diskValue) ? diskMntValue : undefined
                }
            };
        }));

        res.json({
            servers: serversWithMetrics,
            plan: userPlan,
            serverLimit: serverLimit,
            basePlanLimit: basePlanLimit,
            bonusServers: bonusServers,
            activeCount: activeCount,
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        console.error('List servers error:', error);
        res.status(500).json({ 
            error: 'Failed to list servers',
            timestamp: new Date().toISOString()
        });
    }
});

// Add server
router.post('/', async (req, res) => {
    try {
        const { hostname, enabled_metrics } = req.body;

        if (!hostname) {
            return res.status(400).json({ 
                error: 'Hostname required',
                timestamp: new Date().toISOString()
            });
        }

        // Get user's plan
        const [users] = await db.query('SELECT plan FROM users WHERE id = ?', [req.user.id]);
        const userPlan = users[0].plan;

        const serverLimit = getPlanLimits(userPlan).servers;
        const agent_key = generateKey('bw_agent');

        // Atomic create: lock this user's server rows, re-count, then insert, so two
        // concurrent requests can't both slip past the cap (TOCTOU fix).
        const conn = await db.getConnection();
        try {
            await conn.beginTransaction();
            const [serverCount] = await conn.query(
                'SELECT COUNT(*) as count FROM servers WHERE user_id = ? FOR UPDATE',
                [req.user.id]
            );
            if (serverCount[0].count >= serverLimit) {
                await conn.rollback();
                return res.status(403).json({
                    error: `Server limit reached for ${userPlan} plan (${serverLimit} servers)`,
                    timestamp: new Date().toISOString()
                });
            }
            const [result] = await conn.query(
                'INSERT INTO servers (user_id, hostname, agent_key, enabled_metrics) VALUES (?, ?, ?, ?)',
                [req.user.id, hostname, agent_key, JSON.stringify(enabled_metrics || {})]
            );
            await conn.commit();
            res.status(201).json({
                server: {
                    id: result.insertId,
                    hostname,
                    agent_key,
                    enabled_metrics: enabled_metrics || {},
                    created_at: new Date().toISOString()
                },
                timestamp: new Date().toISOString()
            });
        } catch (txErr) {
            try { await conn.rollback(); } catch (_) {}
            throw txErr;
        } finally {
            conn.release();
        }
    } catch (error) {
        console.error('Add server error:', error);
        res.status(500).json({ 
            error: 'Failed to add server',
            timestamp: new Date().toISOString()
        });
    }
});


// Compare metrics across multiple servers
router.get('/compare', async (req, res) => {
    try {
        const { metric, server_ids, group_id, hours } = req.query;

        const validMetrics = ['cpu', 'memory', 'disk', 'load_1m', 'network_in', 'network_out'];
        if (!metric || !validMetrics.includes(metric)) {
            return res.status(400).json({
                error: `Invalid metric. Valid: ${validMetrics.join(', ')}`,
                timestamp: new Date().toISOString()
            });
        }

        const hoursNum = parseInt(hours) || 24;
        let serverIds = [];

        if (group_id) {
            const [servers] = await db.query(
                'SELECT id FROM servers WHERE group_id = ? AND user_id = ?',
                [group_id, req.user.id]
            );
            serverIds = servers.map(s => s.id);
        } else if (server_ids) {
            serverIds = server_ids.split(',').map(id => parseInt(id)).filter(id => !isNaN(id));
        }

        if (serverIds.length === 0) {
            return res.status(400).json({
                error: 'Provide server_ids or group_id',
                timestamp: new Date().toISOString()
            });
        }

        if (serverIds.length > 50) {
            return res.status(400).json({
                error: 'Maximum 50 servers for comparison',
                timestamp: new Date().toISOString()
            });
        }

        // Verify all servers belong to user
        const [ownedServers] = await db.query(
            'SELECT id, hostname, name FROM servers WHERE id IN (?) AND user_id = ?',
            [serverIds, req.user.id]
        );

        const ownedIds = ownedServers.map(s => s.id);
        const serverMap = {};
        ownedServers.forEach(s => { serverMap[s.id] = s.name || s.hostname; });

        const result = await Promise.all(ownedIds.map(async (id) => {
            const [data] = await db.query(
                `SELECT timestamp, ${metric} as value FROM metrics
                 WHERE server_id = ? AND timestamp > DATE_SUB(NOW(), INTERVAL ? HOUR)
                 AND ${metric} IS NOT NULL
                 ORDER BY timestamp ASC`,
                [id, hoursNum]
            );

            return {
                id,
                hostname: serverMap[id],
                data: data.map(d => ({
                    timestamp: d.timestamp,
                    value: parseFloat(d.value)
                }))
            };
        }));

        res.json({
            metric,
            hours: hoursNum,
            servers: result,
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        console.error('Compare error:', error);
        res.status(500).json({
            error: 'Failed to compare servers',
            timestamp: new Date().toISOString()
        });
    }
});

// Get server details with recent metrics
router.get('/:id', async (req, res) => {
    try {
        const [servers] = await db.query(
            'SELECT id, name, hostname, ip, os, status, last_seen, enabled_metrics, created_at FROM servers WHERE id = ? AND user_id = ?',
            [req.params.id, req.user.id]
        );

        if (servers.length === 0) {
            return res.status(404).json({ 
                error: 'Server not found',
                timestamp: new Date().toISOString()
            });
        }

        const server = servers[0];

        // Get latest metrics
        const [latestMetrics] = await db.query(
            'SELECT cpu, memory, disk, disk_mnt, load_1m, load_5m, load_15m, uptime FROM metrics WHERE server_id = ? ORDER BY timestamp DESC LIMIT 1',
            [req.params.id]
        );

        const metrics = latestMetrics[0] || {};
        
        // Only include disk_mnt if different from disk (separate mount)
        const diskValue = metrics.disk ? parseFloat(metrics.disk) : 0;
        const diskMntValue = metrics.disk_mnt ? parseFloat(metrics.disk_mnt) : undefined;

        const diskProjection = await getDiskProjection(req.params.id);

        // Calculate multi-period uptime
        const [uptime24h, uptime7d, uptime30d, uptime90d] = await Promise.all([
            calculateUptime(req.params.id, server.created_at, 24),
            calculateUptime(req.params.id, server.created_at, 168),
            calculateUptime(req.params.id, server.created_at, 720),
            calculateUptime(req.params.id, server.created_at, 2160)
        ]);

        res.json({
            server: {
                ...server,
                metrics: {
                    cpu: metrics.cpu ? parseFloat(metrics.cpu) : 0,
                    memory: metrics.memory ? parseFloat(metrics.memory) : 0,
                    disk: diskValue,
                    disk_mnt: (diskMntValue !== undefined && diskMntValue !== diskValue) ? diskMntValue : undefined,
                    load_1m: metrics.load_1m ? parseFloat(metrics.load_1m) : 0,
                    load_5m: metrics.load_5m ? parseFloat(metrics.load_5m) : 0,
                    load_15m: metrics.load_15m ? parseFloat(metrics.load_15m) : 0,
                    uptime: metrics.uptime ? parseInt(metrics.uptime) : 0
                },
                disk_projection: diskProjection,
                uptime: {
                    h24: Math.round(uptime24h * 10) / 10,
                    d7: Math.round(uptime7d * 10) / 10,
                    d30: Math.round(uptime30d * 10) / 10,
                    d90: Math.round(uptime90d * 10) / 10
                }
            },
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        console.error('Get server error:', error);
        res.status(500).json({ 
            error: 'Failed to get server',
            timestamp: new Date().toISOString()
        });
    }
});

// Update server
router.patch('/:id', async (req, res) => {
    try {
        const { name, enabled_metrics } = req.body;

        if (!name && !enabled_metrics && req.body.group_id === undefined) {
            return res.status(400).json({ 
                error: 'name or enabled_metrics required',
                timestamp: new Date().toISOString()
            });
        }

        const updates = [];
        const values = [];

        if (name !== undefined) {
            updates.push('name = ?');
            values.push(name.trim().slice(0, 100)); // Limit to 100 chars
        }

        if (enabled_metrics) {
            updates.push('enabled_metrics = ?');
            values.push(JSON.stringify(enabled_metrics));
        }

        if (req.body.group_id !== undefined) {
            if (req.body.group_id !== null) {
                const [groups] = await db.query(
                    'SELECT id FROM server_groups WHERE id = ? AND user_id = ?',
                    [req.body.group_id, req.user.id]
                );
                if (groups.length === 0) {
                    return res.status(400).json({
                        error: 'Group not found',
                        timestamp: new Date().toISOString()
                    });
                }
            }
            updates.push('group_id = ?');
            values.push(req.body.group_id);
        }

        values.push(req.params.id, req.user.id);

        const [result] = await db.query(
            `UPDATE servers SET ${updates.join(', ')} WHERE id = ? AND user_id = ?`,
            values
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({ 
                error: 'Server not found',
                timestamp: new Date().toISOString()
            });
        }

        res.json({
            message: 'Server updated',
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        console.error('Update server error:', error);
        res.status(500).json({ 
            error: 'Failed to update server',
            timestamp: new Date().toISOString()
        });
    }
});

// Delete server
router.delete('/:id', async (req, res) => {
    const conn = await db.getConnection();
    try {
        await conn.beginTransaction();

        // Remove maintenance windows targeting this server first. Their FK is
        // ON DELETE NO ACTION and would otherwise block the delete; every other
        // child table referencing servers cascades or sets null automatically.
        await conn.query(
            'DELETE FROM maintenance_windows WHERE server_id = ? AND user_id = ?',
            [req.params.id, req.user.id]
        );

        const [result] = await conn.query(
            'DELETE FROM servers WHERE id = ? AND user_id = ?',
            [req.params.id, req.user.id]
        );

        if (result.affectedRows === 0) {
            await conn.rollback();
            return res.status(404).json({
                error: 'Server not found',
                timestamp: new Date().toISOString()
            });
        }

        await conn.commit();
        res.json({
            message: 'Server deleted',
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        try { await conn.rollback(); } catch (_) {}
        console.error('Delete server error:', error);
        res.status(500).json({
            error: 'Failed to delete server',
            timestamp: new Date().toISOString()
        });
    } finally {
        conn.release();
    }
});

// Get server metrics history
router.get('/:id/history', async (req, res) => {
    try {
        // Verify server belongs to user
        const [servers] = await db.query(
            'SELECT id FROM servers WHERE id = ? AND user_id = ?',
            [req.params.id, req.user.id]
        );

        if (servers.length === 0) {
            return res.status(404).json({ 
                error: 'Server not found',
                timestamp: new Date().toISOString()
            });
        }

        // Get time range from query params (default: 24 hours)
        const hours = parseInt(req.query.hours) || 24;
        const maxHours = 168; // 7 days max
        const queryHours = Math.min(hours, maxHours);

        // Get metrics history
        const [metrics] = await db.query(
            `SELECT 
                cpu, memory, disk, disk_mnt, load_1m, 
                network_in, network_out, timestamp
             FROM metrics 
             WHERE server_id = ? 
             AND timestamp > DATE_SUB(NOW(), INTERVAL ? HOUR)
             ORDER BY timestamp ASC`,
            [req.params.id, queryHours]
        );

        // Downsample if too many points (keep max ~200 points for performance)
        let sampledMetrics = metrics;
        if (metrics.length > 200) {
            const step = Math.ceil(metrics.length / 200);
            sampledMetrics = metrics.filter((_, i) => i % step === 0);
        }

        res.json({
            history: sampledMetrics.map(m => ({
                cpu: m.cpu ? parseFloat(m.cpu) : null,
                memory: m.memory ? parseFloat(m.memory) : null,
                disk: m.disk ? parseFloat(m.disk) : null,
                disk_mnt: m.disk_mnt ? parseFloat(m.disk_mnt) : null,
                load: m.load_1m ? parseFloat(m.load_1m) : null,
                network_in: m.network_in ? parseInt(m.network_in) : null,
                network_out: m.network_out ? parseInt(m.network_out) : null,
                timestamp: m.timestamp
            })),
            hours: queryHours,
            count: sampledMetrics.length,
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        console.error('Get metrics history error:', error);
        res.status(500).json({ 
            error: 'Failed to fetch metrics history',
            timestamp: new Date().toISOString()
        });
    }
});

module.exports = router;

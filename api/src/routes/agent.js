const express = require('express');
const db = require('../config/database');
const agentAuthMiddleware = require('../middleware/agentAuth');
const { getMetricsInterval } = require('../utils/planLimits');
const { checkAlerts } = require('../utils/alertChecker');
const { applyProcessSample } = require('../utils/processStateUpdate');
const { dispatchProcessAlert } = require('../utils/processAlertDispatch');
const { isInMaintenance } = require('../utils/maintenanceCheck');
const { applyUptimeResult } = require('../utils/uptimeStateUpdate');
const { dispatchUptimeAlert } = require('../utils/uptimeAlertDispatch');

const router = express.Router();

// Agent heartbeat - push metrics
router.post('/heartbeat', agentAuthMiddleware, async (req, res) => {
    try {
        const { hostname, ip, os, cpu, memory, disk, disk_mnt, network_in, network_out,
                load_1m, load_5m, load_15m, uptime, processes, agent_version, uptime_results } = req.body;

        // Store previous status for offline detection
        const previousStatus = req.server.status || 'unknown';

        // Always update server info (hostname, IP, OS, agent_version) regardless of rate limiting
        if (hostname || ip || os || agent_version) {
            const updates = [];
            const values = [];
            
            if (hostname) { updates.push('hostname = ?'); values.push(String(hostname).slice(0, 255)); }
            if (ip) { updates.push('ip = ?'); values.push(String(ip).slice(0, 45)); }
            if (os) { updates.push('os = ?'); values.push(String(os).slice(0, 255)); }
            if (agent_version) { updates.push('last_agent_version = ?'); values.push(String(agent_version).slice(0, 20)); }
            
            if (updates.length > 0) {
                values.push(req.server.id);
                await db.query(
                    `UPDATE servers SET ${updates.join(', ')} WHERE id = ?`,
                    values
                );
            }
        }

        // Build watched_processes list for the agent's config cache.
        // Always included in the response (both 200 and 429) so agents stay in sync even when rate-limited.
        const [wpRows] = await db.query(
            'SELECT process_name FROM watched_processes WHERE server_id = ? AND enabled = 1 ORDER BY process_name',
            [req.server.id]
        );
        const watchedProcessNames = wpRows.map(r => r.process_name);

        // Build uptime_checks list for the agent's config cache.
        // Always included in the response (both 200 and 429) so agents stay in sync even when rate-limited.
        const [uptimeChecksRows] = await db.query(
            `SELECT uc.id, uc.check_type, uc.target, uc.timeout_seconds,
                    uc.expected_status_codes, uc.max_latency_ms, uc.body_contains, uc.follow_redirects,
                    uc.tls_warn_days_before_expiry
             FROM uptime_checks uc
             JOIN uptime_check_probes ucp ON ucp.check_id = uc.id
             WHERE ucp.server_id = ? AND uc.enabled = 1
             ORDER BY uc.id`,
            [req.server.id]
        );

        const uptimeChecksForAgent = uptimeChecksRows.map(c => {
            const entry = {
                id: c.id,
                type: c.check_type,
                target: c.target,
                timeout_seconds: c.timeout_seconds || 10,
            };
            if (c.check_type === 'http') {
                entry.config = {
                    expected_status_codes: c.expected_status_codes || '200-299',
                    max_latency_ms: c.max_latency_ms,
                    body_contains: c.body_contains,
                    follow_redirects: c.follow_redirects === 1,
                };
            } else if (c.check_type === 'tls_expiry') {
                entry.config = {
                    warn_days_before_expiry: c.tls_warn_days_before_expiry || 14,
                };
            }
            return entry;
        });

        // Check rate limiting based on plan for metrics
        const interval = getMetricsInterval(req.userPlan);
        
        if (req.server.last_seen) {
            const lastSeen = new Date(req.server.last_seen);
            const now = new Date();
            const timeSinceLastMetric = now - lastSeen;

            if (timeSinceLastMetric < interval) {
                return res.status(429).json({
                    error: 'Rate limit exceeded',
                    retry_after: Math.ceil((interval - timeSinceLastMetric) / 1000),
                    info_updated: !!(hostname || ip || os || agent_version),
                    watched_processes: watchedProcessNames,
                    uptime_checks: uptimeChecksForAgent,
                    timestamp: new Date().toISOString()
                });
            }
        }

        // Insert metrics
        await db.query(
            `INSERT INTO metrics 
            (server_id, cpu, memory, disk, disk_mnt, network_in, network_out, load_1m, load_5m, load_15m, uptime) 
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                req.server.id,
                cpu,
                memory,
                disk,
                disk_mnt === 'null' || disk_mnt === null ? null : disk_mnt,
                network_in,
                network_out,
                load_1m,
                load_5m,
                load_15m,
                uptime
            ]
        );

        // Calculate status based on metrics
        let status = 'online';
        const cpuVal = parseFloat(cpu) || 0;
        const memVal = parseFloat(memory) || 0;
        const diskVal = parseFloat(disk) || 0;
        const diskMntVal = disk_mnt && disk_mnt !== 'null' ? parseFloat(disk_mnt) : 0;
        
        // Critical: any metric > 95%
        if (cpuVal > 95 || memVal > 95 || diskVal > 95 || diskMntVal > 95) {
            status = 'critical';
        }
        // Warning: any metric > 80%
        else if (cpuVal > 80 || memVal > 80 || diskVal > 80 || diskMntVal > 80) {
            status = 'warning';
        }

        // Update last_seen and status
        await db.query(
            'UPDATE servers SET last_seen = NOW(), status = ? WHERE id = ?',
            [status, req.server.id]
        );

        // Check alerts (async, don't wait for completion)
        setImmediate(() => {
            checkAlerts(req.server.id, req.server.user_id, {
                cpu: parseFloat(cpu),
                memory: parseFloat(memory),
                disk: parseFloat(disk),
                disk_mnt: disk_mnt && disk_mnt !== 'null' ? parseFloat(disk_mnt) : null
            }, previousStatus);
        });

        // Process per-process samples (if agent sent any).
        // Anti-storm cap: at most 10 alerts dispatched per heartbeat per server.
        if (Array.isArray(processes)) {
            let alertsThisHeartbeat = 0;
            for (const entry of processes.slice(0, 200)) {  // cap per-heartbeat work (DoS guard)
                if (!entry || typeof entry !== 'object' || !entry.name) continue;
                try {
                    const result = await applyProcessSample(db, req.server, entry, {
                        alertsBudgetRemaining: 10 - alertsThisHeartbeat,
                        dispatchProcessAlert,
                        isInMaintenance,
                    });
                    if (result.alertDispatched) alertsThisHeartbeat++;
                } catch (err) {
                    console.error('[heartbeat process loop]', entry.name, err);
                }
            }
            if (alertsThisHeartbeat >= 10) {
                console.warn(`[processMonitor] storm guard at-cap server=${req.server.id} user=${req.server.user_id}`);
            }
        }

        // Process uptime probe results (if agent sent any).
        // Anti-storm cap: at most 10 alerts dispatched per heartbeat per server.
        if (Array.isArray(uptime_results)) {
            let alertsThisHeartbeat = 0;
            for (const entry of uptime_results.slice(0, 200)) {  // cap per-heartbeat work (DoS guard)
                if (!entry || typeof entry !== 'object' || entry.check_id == null) continue;
                try {
                    const r = await applyUptimeResult(db, Number(entry.check_id), req.server.id, entry, {
                        server: req.server,
                        budget: 10 - alertsThisHeartbeat,
                        dispatchUptimeAlert,
                        isInMaintenance,
                    });
                    alertsThisHeartbeat += r.dispatchedCount || 0;
                } catch (err) {
                    console.error('[heartbeat uptime loop]', entry.check_id, err);
                }
            }
            if (alertsThisHeartbeat >= 10) {
                console.warn(`[uptimeMonitor] storm guard at-cap server=${req.server.id} user=${req.server.user_id}`);
            }
        }

        res.json({
            message: 'Metrics recorded',
            next_push_after: interval / 1000,
            watched_processes: watchedProcessNames,
            uptime_checks: uptimeChecksForAgent,
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        console.error('Heartbeat error:', error);
        res.status(500).json({ 
            error: 'Failed to record metrics',
            timestamp: new Date().toISOString()
        });
    }
});

module.exports = router;

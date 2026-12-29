const express = require('express');
const db = require('../config/database');
const authMiddleware = require('../middleware/auth');
const apiKeyAuthMiddleware = require('../middleware/apiKeyAuth');
const { generateKey } = require('../utils/generateKey');
const { canAddResource, getPlanLimits } = require('../utils/planLimits');

const router = express.Router();

// List endpoints (authenticated)
router.get('/', authMiddleware, async (req, res) => {
    try {
        const [endpoints] = await db.query(
            'SELECT id, name, servers, metrics, api_key, created_at FROM api_endpoints WHERE user_id = ? ORDER BY created_at DESC',
            [req.user.id]
        );

        res.json({
            endpoints,
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        console.error('List endpoints error:', error);
        res.status(500).json({ 
            error: 'Failed to list endpoints',
            timestamp: new Date().toISOString()
        });
    }
});

// Create endpoint (authenticated)
router.post('/', authMiddleware, async (req, res) => {
    try {
        const { name, servers, metrics } = req.body;

        if (!name || !servers || !metrics) {
            return res.status(400).json({ 
                error: 'name, servers, and metrics required',
                timestamp: new Date().toISOString()
            });
        }

        // Validate that every requested server belongs to this user (prevents cross-tenant data access)
        const requestedServerIds = [...new Set((Array.isArray(servers) ? servers : []).map((s) => Number(s)))];
        if (requestedServerIds.length === 0 || requestedServerIds.some((n) => !Number.isInteger(n) || n <= 0)) {
            return res.status(400).json({
                error: 'servers must be a non-empty array of server IDs',
                timestamp: new Date().toISOString()
            });
        }
        const [ownedServers] = await db.query(
            'SELECT id FROM servers WHERE user_id = ? AND id IN (?)',
            [req.user.id, requestedServerIds]
        );
        if (ownedServers.length !== requestedServerIds.length) {
            return res.status(403).json({
                error: 'One or more servers do not belong to you',
                timestamp: new Date().toISOString()
            });
        }

        // Validate requested metrics against the known set (prevents SQL injection via the column list)
        const ALLOWED_ENDPOINT_METRICS = ['cpu_usage', 'memory_usage', 'disk_usage', 'disk_mnt_usage', 'network_in', 'network_out', 'load_average', 'uptime'];
        const requestedMetricNames = Array.isArray(metrics) ? metrics : [];
        if (requestedMetricNames.length === 0 || requestedMetricNames.some((m) => !ALLOWED_ENDPOINT_METRICS.includes(m))) {
            return res.status(400).json({
                error: 'metrics must be a non-empty array of supported metric names',
                timestamp: new Date().toISOString()
            });
        }

        // Get user's plan
        const [users] = await db.query('SELECT plan FROM users WHERE id = ?', [req.user.id]);
        const userPlan = users[0].plan;

        // Generate API key
        const api_key = generateKey('bw_api');

        // Atomic create: lock the user's rows, re-check the cap, then insert (TOCTOU fix)
        const conn = await db.getConnection();
        try {
            await conn.beginTransaction();
            const [endpointCount] = await conn.query(
                'SELECT COUNT(*) as count FROM api_endpoints WHERE user_id = ? FOR UPDATE',
                [req.user.id]
            );
            if (!canAddResource(userPlan, 'endpoints', endpointCount[0].count)) {
                await conn.rollback();
                const limits = getPlanLimits(userPlan);
                return res.status(403).json({
                    error: `Endpoint limit reached for ${userPlan} plan (${limits.endpoints} endpoints)`,
                    timestamp: new Date().toISOString()
                });
            }
            const [result] = await conn.query(
                'INSERT INTO api_endpoints (user_id, name, servers, metrics, api_key) VALUES (?, ?, ?, ?, ?)',
                [req.user.id, name, JSON.stringify(requestedServerIds), JSON.stringify(requestedMetricNames), api_key]
            );
            await conn.commit();
            res.status(201).json({
                endpoint: {
                    id: result.insertId,
                    name,
                    servers: requestedServerIds,
                    metrics: requestedMetricNames,
                    api_key,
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
        console.error('Create endpoint error:', error);
        res.status(500).json({ 
            error: 'Failed to create endpoint',
            timestamp: new Date().toISOString()
        });
    }
});

// Get endpoint config (authenticated)
router.get('/:id', authMiddleware, async (req, res) => {
    try {
        const [endpoints] = await db.query(
            'SELECT * FROM api_endpoints WHERE id = ? AND user_id = ?',
            [req.params.id, req.user.id]
        );

        if (endpoints.length === 0) {
            return res.status(404).json({ 
                error: 'Endpoint not found',
                timestamp: new Date().toISOString()
            });
        }

        res.json({
            endpoint: endpoints[0],
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        console.error('Get endpoint error:', error);
        res.status(500).json({ 
            error: 'Failed to get endpoint',
            timestamp: new Date().toISOString()
        });
    }
});

// Delete endpoint (authenticated)
router.delete('/:id', authMiddleware, async (req, res) => {
    try {
        const [result] = await db.query(
            'DELETE FROM api_endpoints WHERE id = ? AND user_id = ?',
            [req.params.id, req.user.id]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({ 
                error: 'Endpoint not found',
                timestamp: new Date().toISOString()
            });
        }

        res.json({
            message: 'Endpoint deleted',
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        console.error('Delete endpoint error:', error);
        res.status(500).json({ 
            error: 'Failed to delete endpoint',
            timestamp: new Date().toISOString()
        });
    }
});

module.exports = router;

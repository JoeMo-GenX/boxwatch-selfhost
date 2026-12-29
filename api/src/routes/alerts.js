const express = require('express');
const db = require('../config/database');
const authMiddleware = require('../middleware/auth');

const router = express.Router();

// Alert limits per plan
const ALERT_LIMITS = {
    hobby: 1,
    pro: 5,
    team: 20,
    scale: 50
};

// Get all alert rules for user
router.get('/', authMiddleware, async (req, res) => {
    try {
        const [rules] = await db.query(
            `SELECT ar.*, s.name as server_name, s.hostname 
             FROM alert_rules ar 
             LEFT JOIN servers s ON ar.server_id = s.id 
             WHERE ar.user_id = ? 
             ORDER BY ar.created_at DESC`,
            [req.user.id]
        );

        // Get user's current plan from database (not JWT which may be stale)
        const [users] = await db.query('SELECT plan FROM users WHERE id = ?', [req.user.id]);
        const plan = users[0]?.plan || 'hobby';
        const limit = ALERT_LIMITS[plan] || ALERT_LIMITS.hobby;
        const used = rules.length;

        res.json({ 
            rules,
            usage: {
                used,
                limit,
                plan,
                canCreate: used < limit
            }
        });
    } catch (error) {
        console.error('Get alerts error:', error);
        res.status(500).json({ error: 'Failed to fetch alert rules' });
    }
});

// Create new alert rule
router.post('/', authMiddleware, async (req, res) => {
    try {
        const { server_id, alert_type, threshold } = req.body;

        // Get user's current plan from database (not JWT which may be stale)
        const [users] = await db.query('SELECT plan FROM users WHERE id = ?', [req.user.id]);
        const plan = users[0]?.plan || 'hobby';
        const limit = ALERT_LIMITS[plan] || ALERT_LIMITS.hobby;
        
        const [countResult] = await db.query(
            'SELECT COUNT(*) as count FROM alert_rules WHERE user_id = ?',
            [req.user.id]
        );
        
        if (countResult[0].count >= limit) {
            return res.status(403).json({ 
                error: 'Alert limit reached',
                code: 'LIMIT_REACHED',
                usage: {
                    used: countResult[0].count,
                    limit,
                    plan
                }
            });
        }

        // Validate alert type
        const validTypes = ['server_offline', 'cpu_high', 'memory_high', 'disk_high'];
        if (!validTypes.includes(alert_type)) {
            return res.status(400).json({ error: 'Invalid alert type' });
        }

        // Validate threshold for non-offline alerts
        if (alert_type !== 'server_offline') {
            if (!threshold || threshold < 1 || threshold > 100) {
                return res.status(400).json({ error: 'Threshold must be between 1 and 100' });
            }
        }

        // If server_id provided, verify it belongs to user
        if (server_id) {
            const [servers] = await db.query(
                'SELECT id FROM servers WHERE id = ? AND user_id = ?',
                [server_id, req.user.id]
            );
            
            if (servers.length === 0) {
                return res.status(404).json({ error: 'Server not found' });
            }
        }

        const conn = await db.getConnection();
        let result;
        try {
            await conn.beginTransaction();
            const [countResult2] = await conn.query(
                'SELECT COUNT(*) as count FROM alert_rules WHERE user_id = ? FOR UPDATE',
                [req.user.id]
            );
            if (countResult2[0].count >= limit) {
                await conn.rollback();
                return res.status(403).json({ error: 'Alert limit reached', code: 'LIMIT_REACHED', usage: { used: countResult2[0].count, limit, plan } });
            }
            [result] = await conn.query(
                `INSERT INTO alert_rules (user_id, server_id, alert_type, threshold, enabled) 
             VALUES (?, ?, ?, ?, TRUE)`,
                [req.user.id, server_id || null, alert_type, threshold || null]
            );
            await conn.commit();
        } catch (txErr) {
            try { await conn.rollback(); } catch (_) {}
            throw txErr;
        } finally {
            conn.release();
        }

        // Fetch the created rule with server details
        const [rules] = await db.query(
            `SELECT ar.*, s.name as server_name, s.hostname 
             FROM alert_rules ar 
             LEFT JOIN servers s ON ar.server_id = s.id 
             WHERE ar.id = ?`,
            [result.insertId]
        );

        res.status(201).json({ rule: rules[0] });
    } catch (error) {
        console.error('Create alert error:', error);
        res.status(500).json({ error: 'Failed to create alert rule' });
    }
});

// Update alert rule (enable/disable, change threshold)
router.patch('/:id', authMiddleware, async (req, res) => {
    try {
        const { id } = req.params;
        const { enabled, threshold } = req.body;

        // Verify rule belongs to user
        const [rules] = await db.query(
            'SELECT * FROM alert_rules WHERE id = ? AND user_id = ?',
            [id, req.user.id]
        );

        if (rules.length === 0) {
            return res.status(404).json({ error: 'Alert rule not found' });
        }

        const updates = [];
        const values = [];

        if (typeof enabled !== 'undefined') {
            updates.push('enabled = ?');
            values.push(enabled);
        }

        if (typeof threshold !== 'undefined') {
            if (threshold < 1 || threshold > 100) {
                return res.status(400).json({ error: 'Threshold must be between 1 and 100' });
            }
            updates.push('threshold = ?');
            values.push(threshold);
        }

        if (updates.length === 0) {
            return res.status(400).json({ error: 'No updates provided' });
        }

        values.push(id);
        await db.query(
            `UPDATE alert_rules SET ${updates.join(', ')} WHERE id = ?`,
            values
        );

        // Fetch updated rule
        const [updatedRules] = await db.query(
            `SELECT ar.*, s.name as server_name, s.hostname 
             FROM alert_rules ar 
             LEFT JOIN servers s ON ar.server_id = s.id 
             WHERE ar.id = ?`,
            [id]
        );

        res.json({ rule: updatedRules[0] });
    } catch (error) {
        console.error('Update alert error:', error);
        res.status(500).json({ error: 'Failed to update alert rule' });
    }
});

// Delete alert rule
router.delete('/:id', authMiddleware, async (req, res) => {
    try {
        const { id } = req.params;

        // Verify rule belongs to user
        const [rules] = await db.query(
            'SELECT * FROM alert_rules WHERE id = ? AND user_id = ?',
            [id, req.user.id]
        );

        if (rules.length === 0) {
            return res.status(404).json({ error: 'Alert rule not found' });
        }

        await db.query('DELETE FROM alert_rules WHERE id = ?', [id]);

        res.json({ message: 'Alert rule deleted' });
    } catch (error) {
        console.error('Delete alert error:', error);
        res.status(500).json({ error: 'Failed to delete alert rule' });
    }
});

// Get alert history
router.get('/history', authMiddleware, async (req, res) => {
    try {
        const limit = parseInt(req.query.limit) || 50;
        const offset = parseInt(req.query.offset) || 0;

        const [history] = await db.query(
            `SELECT ah.*, s.name as server_name, s.hostname 
             FROM alert_history ah 
             LEFT JOIN servers s ON ah.server_id = s.id 
             WHERE ah.user_id = ? 
             ORDER BY ah.sent_at DESC 
             LIMIT ? OFFSET ?`,
            [req.user.id, limit, offset]
        );

        const [countResult] = await db.query(
            'SELECT COUNT(*) as total FROM alert_history WHERE user_id = ?',
            [req.user.id]
        );

        res.json({ 
            history,
            total: countResult[0].total,
            limit,
            offset
        });
    } catch (error) {
        console.error('Get alert history error:', error);
        res.status(500).json({ error: 'Failed to fetch alert history' });
    }
});

// Acknowledge all unacknowledged alerts (define before the :id route)
router.post('/history/acknowledge-all', authMiddleware, async (req, res) => {
    try {
        const [result] = await db.query(
            'UPDATE alert_history SET acknowledged = 1, acknowledged_at = NOW() WHERE user_id = ? AND acknowledged = 0',
            [req.user.id]
        );
        res.json({ ok: true, count: result.affectedRows });
    } catch (error) {
        console.error('Acknowledge-all error:', error);
        res.status(500).json({ error: 'Failed to acknowledge alerts' });
    }
});

// Acknowledge a single alert (scoped to the caller)
router.post('/history/:id/acknowledge', authMiddleware, async (req, res) => {
    try {
        const [result] = await db.query(
            'UPDATE alert_history SET acknowledged = 1, acknowledged_at = NOW() WHERE id = ? AND user_id = ?',
            [req.params.id, req.user.id]
        );
        if (!result.affectedRows) {
            return res.status(404).json({ error: 'Alert not found' });
        }
        res.json({ ok: true });
    } catch (error) {
        console.error('Acknowledge alert error:', error);
        res.status(500).json({ error: 'Failed to acknowledge alert' });
    }
});

module.exports = router;

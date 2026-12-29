const express = require('express');
const db = require('../config/database');
const authMiddleware = require('../middleware/auth');
const { generateKey } = require('../utils/generateKey');
const { canAddResource, getPlanLimits } = require('../utils/planLimits');

const router = express.Router();

// All routes require authentication
router.use(authMiddleware);

// List dashboards
router.get('/', async (req, res) => {
    try {
        const [dashboards] = await db.query(
            'SELECT id, name, layout, tv_key as `key`, created_at FROM dashboards WHERE user_id = ? ORDER BY created_at DESC',
            [req.user.id]
        );

        res.json({
            dashboards,
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        console.error('List dashboards error:', error);
        res.status(500).json({ 
            error: 'Failed to list dashboards',
            timestamp: new Date().toISOString()
        });
    }
});

// Create dashboard
router.post('/', async (req, res) => {
    try {
        const { name, layout } = req.body;

        if (!name) {
            return res.status(400).json({ 
                error: 'name required',
                timestamp: new Date().toISOString()
            });
        }

        // Get user's plan
        const [users] = await db.query('SELECT plan FROM users WHERE id = ?', [req.user.id]);
        const userPlan = users[0].plan;

        // Generate TV key
        const tv_key = generateKey('bw_tv');

        // Atomic create: lock the user's rows, re-check the cap, then insert (TOCTOU fix)
        const conn = await db.getConnection();
        try {
            await conn.beginTransaction();
            const [dashboardCount] = await conn.query(
                'SELECT COUNT(*) as count FROM dashboards WHERE user_id = ? FOR UPDATE',
                [req.user.id]
            );
            if (!canAddResource(userPlan, 'dashboards', dashboardCount[0].count)) {
                await conn.rollback();
                const limits = getPlanLimits(userPlan);
                return res.status(403).json({
                    error: `Dashboard limit reached for ${userPlan} plan (${limits.dashboards} dashboards)`,
                    timestamp: new Date().toISOString()
                });
            }
            const [result] = await conn.query(
                'INSERT INTO dashboards (user_id, name, layout, tv_key) VALUES (?, ?, ?, ?)',
                [req.user.id, name, JSON.stringify(layout || {}), tv_key]
            );
            await conn.commit();
            res.status(201).json({
                dashboard: {
                    id: result.insertId,
                    name,
                    layout: layout || {},
                    key: tv_key,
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
        console.error('Create dashboard error:', error);
        res.status(500).json({ 
            error: 'Failed to create dashboard',
            timestamp: new Date().toISOString()
        });
    }
});

// Get dashboard
router.get('/:id', async (req, res) => {
    try {
        const [dashboards] = await db.query(
            'SELECT id, user_id, name, layout, tv_key as `key`, created_at FROM dashboards WHERE id = ? AND user_id = ?',
            [req.params.id, req.user.id]
        );

        if (dashboards.length === 0) {
            return res.status(404).json({ 
                error: 'Dashboard not found',
                timestamp: new Date().toISOString()
            });
        }

        res.json({
            dashboard: dashboards[0],
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        console.error('Get dashboard error:', error);
        res.status(500).json({ 
            error: 'Failed to get dashboard',
            timestamp: new Date().toISOString()
        });
    }
});

// Update dashboard
router.patch('/:id', async (req, res) => {
    try {
        const { layout, name } = req.body;

        if (!layout && !name) {
            return res.status(400).json({ 
                error: 'layout or name required',
                timestamp: new Date().toISOString()
            });
        }

        const updates = [];
        const values = [];

        if (layout) {
            updates.push('layout = ?');
            values.push(JSON.stringify(layout));
        }

        if (name) {
            updates.push('name = ?');
            values.push(name);
        }

        values.push(req.params.id, req.user.id);

        const [result] = await db.query(
            `UPDATE dashboards SET ${updates.join(', ')} WHERE id = ? AND user_id = ?`,
            values
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({ 
                error: 'Dashboard not found',
                timestamp: new Date().toISOString()
            });
        }

        res.json({
            message: 'Dashboard updated',
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        console.error('Update dashboard error:', error);
        res.status(500).json({ 
            error: 'Failed to update dashboard',
            timestamp: new Date().toISOString()
        });
    }
});

// Regenerate TV key
router.post('/:id/regenerate-key', async (req, res) => {
    try {
        // Generate new TV key
        const tv_key = generateKey('bw_tv');

        const [result] = await db.query(
            'UPDATE dashboards SET tv_key = ? WHERE id = ? AND user_id = ?',
            [tv_key, req.params.id, req.user.id]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({ 
                error: 'Dashboard not found',
                timestamp: new Date().toISOString()
            });
        }

        res.json({
            key: tv_key,
            message: 'TV key regenerated',
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        console.error('Regenerate key error:', error);
        res.status(500).json({ 
            error: 'Failed to regenerate key',
            timestamp: new Date().toISOString()
        });
    }
});

// Delete dashboard
router.delete('/:id', async (req, res) => {
    try {
        const [result] = await db.query(
            'DELETE FROM dashboards WHERE id = ? AND user_id = ?',
            [req.params.id, req.user.id]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({ 
                error: 'Dashboard not found',
                timestamp: new Date().toISOString()
            });
        }

        res.json({
            message: 'Dashboard deleted',
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        console.error('Delete dashboard error:', error);
        res.status(500).json({ 
            error: 'Failed to delete dashboard',
            timestamp: new Date().toISOString()
        });
    }
});

module.exports = router;

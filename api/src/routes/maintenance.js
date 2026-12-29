const express = require('express');
const db = require('../config/database');
const authMiddleware = require('../middleware/auth');

const router = express.Router();

router.use(authMiddleware);

// List maintenance windows (active + upcoming + recently expired)
router.get('/', async (req, res) => {
    try {
        const [windows] = await db.query(
            `SELECT mw.id, mw.server_id, mw.group_id, mw.title, mw.notes,
                    mw.start_time, mw.end_time, mw.created_at,
                    s.hostname as server_name,
                    g.name as group_name,
                    CASE
                        WHEN NOW() BETWEEN mw.start_time AND mw.end_time THEN 'active'
                        WHEN mw.start_time > NOW() THEN 'upcoming'
                        ELSE 'expired'
                    END as status
             FROM maintenance_windows mw
             LEFT JOIN servers s ON mw.server_id = s.id
             LEFT JOIN server_groups g ON mw.group_id = g.id
             WHERE mw.user_id = ?
             AND mw.end_time > DATE_SUB(NOW(), INTERVAL 24 HOUR)
             ORDER BY mw.start_time ASC`,
            [req.user.id]
        );

        res.json({
            windows,
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        console.error('List maintenance windows error:', error);
        res.status(500).json({
            error: 'Failed to list maintenance windows',
            timestamp: new Date().toISOString()
        });
    }
});

// Create maintenance window
router.post('/', async (req, res) => {
    try {
        const { server_id, group_id, title, notes, start_time, end_time } = req.body;

        if (!title || !title.trim()) {
            return res.status(400).json({
                error: 'Title is required',
                timestamp: new Date().toISOString()
            });
        }

        if (!start_time || !end_time) {
            return res.status(400).json({
                error: 'Start time and end time are required',
                timestamp: new Date().toISOString()
            });
        }

        if (new Date(end_time) <= new Date(start_time)) {
            return res.status(400).json({
                error: 'End time must be after start time',
                timestamp: new Date().toISOString()
            });
        }

        if ((!server_id && !group_id) || (server_id && group_id)) {
            return res.status(400).json({
                error: 'Provide either server_id or group_id, not both',
                timestamp: new Date().toISOString()
            });
        }

        // Validate ownership
        if (server_id) {
            const [servers] = await db.query(
                'SELECT id FROM servers WHERE id = ? AND user_id = ?',
                [server_id, req.user.id]
            );
            if (servers.length === 0) {
                return res.status(404).json({
                    error: 'Server not found',
                    timestamp: new Date().toISOString()
                });
            }
        }

        if (group_id) {
            const [groups] = await db.query(
                'SELECT id FROM server_groups WHERE id = ? AND user_id = ?',
                [group_id, req.user.id]
            );
            if (groups.length === 0) {
                return res.status(404).json({
                    error: 'Group not found',
                    timestamp: new Date().toISOString()
                });
            }
        }

        const [result] = await db.query(
            `INSERT INTO maintenance_windows (user_id, server_id, group_id, title, notes, start_time, end_time)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [req.user.id, server_id || null, group_id || null, title.trim(), notes || null, start_time, end_time]
        );

        res.status(201).json({
            window: {
                id: result.insertId,
                server_id: server_id || null,
                group_id: group_id || null,
                title: title.trim(),
                notes: notes || null,
                start_time,
                end_time,
                created_at: new Date().toISOString()
            },
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        console.error('Create maintenance window error:', error);
        res.status(500).json({
            error: 'Failed to create maintenance window',
            timestamp: new Date().toISOString()
        });
    }
});

// Update maintenance window
router.put('/:id', async (req, res) => {
    try {
        const { title, notes, start_time, end_time } = req.body;

        const updates = [];
        const values = [];

        if (title) { updates.push('title = ?'); values.push(title.trim()); }
        if (notes !== undefined) { updates.push('notes = ?'); values.push(notes); }
        if (start_time) { updates.push('start_time = ?'); values.push(start_time); }
        if (end_time) { updates.push('end_time = ?'); values.push(end_time); }

        if (updates.length === 0) {
            return res.status(400).json({
                error: 'No fields to update',
                timestamp: new Date().toISOString()
            });
        }

        if (start_time && end_time && new Date(end_time) <= new Date(start_time)) {
            return res.status(400).json({
                error: 'End time must be after start time',
                timestamp: new Date().toISOString()
            });
        }

        values.push(req.params.id, req.user.id);

        const [result] = await db.query(
            `UPDATE maintenance_windows SET ${updates.join(', ')} WHERE id = ? AND user_id = ?`,
            values
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({
                error: 'Maintenance window not found',
                timestamp: new Date().toISOString()
            });
        }

        res.json({
            message: 'Maintenance window updated',
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        console.error('Update maintenance window error:', error);
        res.status(500).json({
            error: 'Failed to update maintenance window',
            timestamp: new Date().toISOString()
        });
    }
});

// Delete maintenance window
router.delete('/:id', async (req, res) => {
    try {
        const [result] = await db.query(
            'DELETE FROM maintenance_windows WHERE id = ? AND user_id = ?',
            [req.params.id, req.user.id]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({
                error: 'Maintenance window not found',
                timestamp: new Date().toISOString()
            });
        }

        res.json({
            message: 'Maintenance window deleted',
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        console.error('Delete maintenance window error:', error);
        res.status(500).json({
            error: 'Failed to delete maintenance window',
            timestamp: new Date().toISOString()
        });
    }
});

module.exports = router;

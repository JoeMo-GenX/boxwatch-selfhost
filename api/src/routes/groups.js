const express = require('express');
const db = require('../config/database');
const authMiddleware = require('../middleware/auth');

const router = express.Router();

router.use(authMiddleware);

// List user's groups with server counts
router.get('/', async (req, res) => {
    try {
        const [groups] = await db.query(
            `SELECT g.id, g.name, g.created_at,
                    COUNT(s.id) as server_count
             FROM server_groups g
             LEFT JOIN servers s ON s.group_id = g.id
             WHERE g.user_id = ?
             GROUP BY g.id
             ORDER BY g.name ASC`,
            [req.user.id]
        );

        res.json({
            groups,
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        console.error('List groups error:', error);
        res.status(500).json({
            error: 'Failed to list groups',
            timestamp: new Date().toISOString()
        });
    }
});

// Create group
router.post('/', async (req, res) => {
    try {
        const { name } = req.body;

        if (!name || !name.trim()) {
            return res.status(400).json({
                error: 'Group name is required',
                timestamp: new Date().toISOString()
            });
        }

        const [result] = await db.query(
            'INSERT INTO server_groups (user_id, name) VALUES (?, ?)',
            [req.user.id, name.trim()]
        );

        res.status(201).json({
            group: {
                id: result.insertId,
                name: name.trim(),
                server_count: 0,
                created_at: new Date().toISOString()
            },
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        console.error('Create group error:', error);
        res.status(500).json({
            error: 'Failed to create group',
            timestamp: new Date().toISOString()
        });
    }
});

// Rename group
router.put('/:id', async (req, res) => {
    try {
        const { name } = req.body;

        if (!name || !name.trim()) {
            return res.status(400).json({
                error: 'Group name is required',
                timestamp: new Date().toISOString()
            });
        }

        const [result] = await db.query(
            'UPDATE server_groups SET name = ? WHERE id = ? AND user_id = ?',
            [name.trim(), req.params.id, req.user.id]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({
                error: 'Group not found',
                timestamp: new Date().toISOString()
            });
        }

        res.json({
            message: 'Group renamed',
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        console.error('Rename group error:', error);
        res.status(500).json({
            error: 'Failed to rename group',
            timestamp: new Date().toISOString()
        });
    }
});

// Delete group (servers become ungrouped via ON DELETE SET NULL)
router.delete('/:id', async (req, res) => {
    try {
        const [result] = await db.query(
            'DELETE FROM server_groups WHERE id = ? AND user_id = ?',
            [req.params.id, req.user.id]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({
                error: 'Group not found',
                timestamp: new Date().toISOString()
            });
        }

        res.json({
            message: 'Group deleted',
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        console.error('Delete group error:', error);
        res.status(500).json({
            error: 'Failed to delete group',
            timestamp: new Date().toISOString()
        });
    }
});

module.exports = router;

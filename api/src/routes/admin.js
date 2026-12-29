const express = require('express');
const db = require('../config/database');
const authMiddleware = require('../middleware/auth');
const { deleteUserData } = require('./account');

const router = express.Router();

const adminOnly = (req, res, next) => {
    if (!req.user.is_admin) {
        return res.status(403).json({ error: 'Admin access required', timestamp: new Date().toISOString() });
    }
    next();
};

router.use(authMiddleware);
router.use(adminOnly);

const fail = (res, label, error) => {
    console.error(label, error);
    res.status(500).json({ error: label, timestamp: new Date().toISOString() });
};

// List all users
router.get('/users', async (req, res) => {
    try {
        const [users] = await db.query(`
            SELECT u.id, u.email, u.plan, u.is_admin, u.email_verified, u.created_at,
                   (SELECT COUNT(*) FROM servers WHERE user_id = u.id) AS server_count,
                   (SELECT COUNT(*) FROM alert_rules WHERE user_id = u.id) AS alert_count
            FROM users u
            ORDER BY u.created_at DESC
        `);
        res.json({ users, timestamp: new Date().toISOString() });
    } catch (error) {
        fail(res, 'Failed to list users', error);
    }
});

// Delete user (and all their data). Admins cannot be deleted from here.
router.delete('/users/:id', async (req, res) => {
    try {
        const [rows] = await db.query('SELECT id, is_admin FROM users WHERE id = ?', [req.params.id]);
        if (!rows.length) {
            return res.status(404).json({ error: 'User not found', timestamp: new Date().toISOString() });
        }
        if (rows[0].is_admin) {
            return res.status(403).json({ error: 'Cannot delete an admin user', timestamp: new Date().toISOString() });
        }
        await deleteUserData(rows[0].id);
        res.json({ message: 'User and all associated data deleted', timestamp: new Date().toISOString() });
    } catch (error) {
        fail(res, 'Failed to delete user', error);
    }
});

// Grant or remove the admin role
router.patch('/users/:id/admin', async (req, res) => {
    try {
        const { is_admin } = req.body;
        if (typeof is_admin !== 'boolean') {
            return res.status(400).json({ error: 'is_admin must be true or false' });
        }
        // Not being able to change yourself means there is always at least one admin.
        if (Number(req.params.id) === req.user.id) {
            return res.status(400).json({ error: 'You cannot change your own admin role' });
        }
        const [result] = await db.query('UPDATE users SET is_admin = ? WHERE id = ?', [is_admin, req.params.id]);
        if (!result.affectedRows) return res.status(404).json({ error: 'User not found' });
        res.json({ message: 'Role updated', timestamp: new Date().toISOString() });
    } catch (error) {
        fail(res, 'Failed to update role', error);
    }
});

// Instance stats
router.get('/stats', async (req, res) => {
    try {
        const one = async sql => (await db.query(sql))[0][0];
        const users = await one('SELECT COUNT(*) AS total, SUM(is_admin) AS admins, SUM(created_at > DATE_SUB(NOW(), INTERVAL 7 DAY)) AS recent FROM users');
        const servers = await one("SELECT COUNT(*) AS total, SUM(status = 'online') AS online FROM servers");
        const rules = await one('SELECT COUNT(*) AS total FROM alert_rules');
        const history = await one('SELECT COUNT(*) AS total FROM alert_history');
        const dashboards = await one('SELECT COUNT(*) AS total FROM dashboards');
        const statusPages = await one('SELECT COUNT(*) AS total FROM status_pages');
        res.json({
            users: { total: users.total, admins: Number(users.admins || 0), recent: Number(users.recent || 0) },
            servers: { total: servers.total, online: Number(servers.online || 0) },
            alerts: { rules: rules.total, triggered: history.total },
            dashboards: dashboards.total,
            status_pages: statusPages.total,
            signups_open: process.env.ALLOW_SIGNUPS === 'true',
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        fail(res, 'Failed to get stats', error);
    }
});

module.exports = router;

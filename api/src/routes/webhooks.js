const express = require('express');
const db = require('../config/database');
const authMiddleware = require('../middleware/auth');
const axios = require('axios');

const router = express.Router();
router.use(authMiddleware);

// List webhook endpoints (don't return headers - they contain secrets)
router.get('/', async (req, res) => {
    try {
        const [webhooks] = await db.query(
            `SELECT id, name, url, alert_types, enabled, last_triggered, created_at
             FROM webhook_endpoints WHERE user_id = ? ORDER BY created_at DESC`,
            [req.user.id]
        );
        res.json({ webhooks, timestamp: new Date().toISOString() });
    } catch (error) {
        console.error('List webhooks error:', error);
        res.status(500).json({ error: 'Failed to list webhooks', timestamp: new Date().toISOString() });
    }
});

// Create
router.post('/', async (req, res) => {
    try {
        const { name, url, headers, alert_types, enabled } = req.body;
        if (!name || !name.trim()) return res.status(400).json({ error: 'Name is required', timestamp: new Date().toISOString() });
        if (!url || !url.trim()) return res.status(400).json({ error: 'URL is required', timestamp: new Date().toISOString() });

        const [result] = await db.query(
            `INSERT INTO webhook_endpoints (user_id, name, url, headers, alert_types, enabled) VALUES (?, ?, ?, ?, ?, ?)`,
            [req.user.id, name.trim(), url.trim(), headers ? JSON.stringify(headers) : null, alert_types ? JSON.stringify(alert_types) : null, enabled !== false ? 1 : 0]
        );

        res.status(201).json({
            webhook: { id: result.insertId, name: name.trim(), url: url.trim(), alert_types: alert_types || null, enabled: enabled !== false, created_at: new Date().toISOString() },
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        console.error('Create webhook error:', error);
        res.status(500).json({ error: 'Failed to create webhook', timestamp: new Date().toISOString() });
    }
});

// Update
router.put('/:id', async (req, res) => {
    try {
        const { name, url, headers, alert_types, enabled } = req.body;
        const updates = []; const values = [];
        if (name) { updates.push('name = ?'); values.push(name.trim()); }
        if (url) { updates.push('url = ?'); values.push(url.trim()); }
        if (headers !== undefined) { updates.push('headers = ?'); values.push(JSON.stringify(headers)); }
        if (alert_types !== undefined) { updates.push('alert_types = ?'); values.push(JSON.stringify(alert_types)); }
        if (enabled !== undefined) { updates.push('enabled = ?'); values.push(enabled ? 1 : 0); }
        if (updates.length === 0) return res.status(400).json({ error: 'No fields to update', timestamp: new Date().toISOString() });
        values.push(req.params.id, req.user.id);
        const [result] = await db.query(`UPDATE webhook_endpoints SET ${updates.join(', ')} WHERE id = ? AND user_id = ?`, values);
        if (result.affectedRows === 0) return res.status(404).json({ error: 'Webhook not found', timestamp: new Date().toISOString() });
        res.json({ message: 'Webhook updated', timestamp: new Date().toISOString() });
    } catch (error) {
        console.error('Update webhook error:', error);
        res.status(500).json({ error: 'Failed to update webhook', timestamp: new Date().toISOString() });
    }
});

// Delete
router.delete('/:id', async (req, res) => {
    try {
        const [result] = await db.query('DELETE FROM webhook_endpoints WHERE id = ? AND user_id = ?', [req.params.id, req.user.id]);
        if (result.affectedRows === 0) return res.status(404).json({ error: 'Webhook not found', timestamp: new Date().toISOString() });
        res.json({ message: 'Webhook deleted', timestamp: new Date().toISOString() });
    } catch (error) {
        console.error('Delete webhook error:', error);
        res.status(500).json({ error: 'Failed to delete webhook', timestamp: new Date().toISOString() });
    }
});

// Test webhook
router.post('/:id/test', async (req, res) => {
    try {
        const [webhooks] = await db.query('SELECT url, headers FROM webhook_endpoints WHERE id = ? AND user_id = ?', [req.params.id, req.user.id]);
        if (webhooks.length === 0) return res.status(404).json({ error: 'Webhook not found', timestamp: new Date().toISOString() });
        const webhook = webhooks[0];
        const customHeaders = webhook.headers ? (typeof webhook.headers === 'string' ? JSON.parse(webhook.headers) : webhook.headers) : {};
        const testPayload = {
            event: 'alert.test', timestamp: new Date().toISOString(),
            alert: { type: 'cpu_high', message: 'TEST: CPU usage at 85% (threshold: 80%)' },
            server: { id: 0, hostname: 'test-server', ip: '127.0.0.1', group: 'Test Group' },
            account: { email: req.user.email || 'test@example.com' }
        };
        const response = await axios.post(webhook.url, testPayload, {
            headers: { 'Content-Type': 'application/json', 'User-Agent': 'BoxWatch-Webhook/1.0', ...customHeaders },
            timeout: 10000, validateStatus: () => true
        });
        res.json({
            success: response.status >= 200 && response.status < 300,
            status_code: response.status,
            message: response.status >= 200 && response.status < 300 ? 'Test webhook sent successfully' : `Webhook returned status ${response.status}`,
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        res.json({
            success: false, status_code: null,
            message: error.code === 'ECONNABORTED' ? 'Webhook timed out (10s)' : `Failed: ${error.message}`,
            timestamp: new Date().toISOString()
        });
    }
});

module.exports = router;

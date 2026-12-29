const express = require('express');
const { decryptKey, issueFullKey } = require('../utils/keys');
const db = require('../config/database');
const authMiddleware = require('../middleware/auth');

const router = express.Router();

// All routes require authentication
router.use(authMiddleware);

// List user's API keys
router.get('/', async (req, res) => {
    try {
        const [keys] = await db.query(
            `SELECT id, key_enc, key_prefix, scope, name, created_at, last_used
             FROM api_keys WHERE user_id = ? ORDER BY created_at DESC`,
            [req.user.id]
        );

        res.json({
            keys: keys.map(({ key_enc, ...k }) => ({
                ...k,
                key: decryptKey(key_enc)
            })),
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        console.error('List API keys error:', error);
        res.status(500).json({ 
            error: 'Failed to list API keys',
            timestamp: new Date().toISOString()
        });
    }
});

// Create a new full-scope API key
router.post('/', async (req, res) => {
    try {
        const { name, scope = 'full' } = req.body;

        if (scope !== 'full') {
            return res.status(400).json({ 
                error: 'Only full-scope keys can be created via this endpoint',
                timestamp: new Date().toISOString()
            });
        }

        // Check if user already has a full-scope key
        const [existingKeys] = await db.query(
            'SELECT id FROM api_keys WHERE user_id = ? AND scope = "full"',
            [req.user.id]
        );

        if (existingKeys.length > 0) {
            return res.status(400).json({ 
                error: 'You already have a full-scope API key. Delete it first to create a new one.',
                timestamp: new Date().toISOString()
            });
        }

        const label = name || 'Full Access Key';
        const key = await issueFullKey(db, req.user.id, label);
        const keyPrefix = key.substring(0, 12);

        res.status(201).json({
            key: key,
            key_prefix: keyPrefix,
            scope: 'full',
            name: name || 'Full Access Key',
            message: 'API key created. Save this key - it will not be shown again.',
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        console.error('Create API key error:', error);
        res.status(500).json({ 
            error: 'Failed to create API key',
            timestamp: new Date().toISOString()
        });
    }
});

// Delete an API key
router.delete('/:id', async (req, res) => {
    try {
        const [result] = await db.query(
            'DELETE FROM api_keys WHERE id = ? AND user_id = ?',
            [req.params.id, req.user.id]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({ 
                error: 'API key not found',
                timestamp: new Date().toISOString()
            });
        }

        res.json({
            message: 'API key deleted',
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        console.error('Delete API key error:', error);
        res.status(500).json({ 
            error: 'Failed to delete API key',
            timestamp: new Date().toISOString()
        });
    }
});

module.exports = router;

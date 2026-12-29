const express = require('express');
const router = express.Router();
const db = require('../config/database');

// All routes assume req.user is set by apiOrJwtAuth (mounted in index.js).

// Register / refresh a push token (idempotent upsert by token).
router.post('/', async (req, res) => {
  const { token, platform } = req.body || {};
  if (!token || !platform) {
    return res.status(422).json({ error: { code: 'invalid', message: 'token and platform are required' } });
  }
  try {
    await db.query(
      `INSERT INTO devices (user_id, expo_push_token, platform)
       VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE user_id = VALUES(user_id), platform = VALUES(platform), last_seen = NOW()`,
      [req.user.id, token, platform]
    );
    res.json({ ok: true });
  } catch (err) {
    console.error('[devices] register failed:', err.message);
    res.status(500).json({ error: { code: 'server_error', message: 'Could not register device' } });
  }
});

// List the authenticated user's devices.
router.get('/', async (req, res) => {
  const [rows] = await db.query(
    'SELECT id, platform, enabled, created_at, last_seen FROM devices WHERE user_id = ? ORDER BY last_seen DESC',
    [req.user.id]
  );
  res.json(rows);
});

// Toggle a device's global push on/off.
router.patch('/:id', async (req, res) => {
  const enabled = req.body && req.body.enabled ? 1 : 0;
  const [result] = await db.query(
    'UPDATE devices SET enabled = ? WHERE id = ? AND user_id = ?',
    [enabled, req.params.id, req.user.id]
  );
  if (!result.affectedRows) {
    return res.status(404).json({ error: { code: 'not_found', message: 'Device not found' } });
  }
  res.json({ ok: true, enabled: !!enabled });
});

// Unregister a device.
router.delete('/:id', async (req, res) => {
  const [result] = await db.query(
    'DELETE FROM devices WHERE id = ? AND user_id = ?',
    [req.params.id, req.user.id]
  );
  if (!result.affectedRows) {
    return res.status(404).json({ error: { code: 'not_found', message: 'Device not found' } });
  }
  res.json({ ok: true });
});

module.exports = router;

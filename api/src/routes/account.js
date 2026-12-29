const express = require('express');
const router = express.Router();
const db = require('../config/database');
const authMiddleware = require('../middleware/auth');

// Every table that stores rows owned by a user (verified via information_schema).
// `servers` is last so server-referencing child rows are gone before it.
const USER_TABLES = [
  'alert_history', 'alert_rules', 'alerts', 'api_endpoints', 'api_keys',
  'cron_checks', 'dashboards', 'devices', 'maintenance_windows',
  'server_groups', 'status_pages', 'uptime_checks', 'watched_processes', 'webhook_endpoints',
  'servers',
];

// Shared deletion routine so it can be unit-tested directly against a throwaway user.
async function deleteUserData(userId) {
  const [urows] = await db.query('SELECT id FROM users WHERE id = ?', [userId]);
  if (!urows.length) return { ok: false, reason: 'not_found' };

  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query('SET FOREIGN_KEY_CHECKS=0');
    // metrics are keyed by server_id, not user_id.
    await conn.query('DELETE m FROM metrics m JOIN servers s ON m.server_id = s.id WHERE s.user_id = ?', [userId]);
    for (const t of USER_TABLES) {
      await conn.query('DELETE FROM `' + t + '` WHERE user_id = ?', [userId]);
    }
    await conn.query('DELETE FROM users WHERE id = ?', [userId]);
    await conn.query('SET FOREIGN_KEY_CHECKS=1');
    await conn.commit();
    return { ok: true };
  } catch (err) {
    try { await conn.rollback(); } catch (_) {}
    throw err;
  } finally {
    try { await conn.query('SET FOREIGN_KEY_CHECKS=1'); } catch (_) {}
    conn.release();
  }
}

// DELETE /account. Permanently delete the authenticated user and all their data.
router.delete('/', authMiddleware, async (req, res) => {
  try {
    // Keep the server manageable: the only admin cannot leave other users behind.
    if (req.user.is_admin) {
      const [[c]] = await db.query('SELECT COUNT(*) AS total, SUM(is_admin) AS admins FROM users');
      if (c.total > 1 && Number(c.admins) <= 1) {
        return res.status(409).json({ error: { code: 'last_admin', message: 'Make another user an admin before deleting this account' } });
      }
    }
    const result = await deleteUserData(req.user.id);
    if (!result.ok && result.reason === 'not_found') {
      return res.status(404).json({ error: { code: 'not_found', message: 'User not found' } });
    }
    return res.json({ ok: true });
  } catch (err) {
    console.error('account delete error:', err.message);
    return res.status(500).json({ error: { code: 'server_error', message: 'Account deletion failed' } });
  }
});

module.exports = router;
module.exports.deleteUserData = deleteUserData;

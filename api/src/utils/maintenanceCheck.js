const db = require('../config/database');

/**
 * Check if a server is currently in an active maintenance window.
 * Checks both direct server_id match and group_id match.
 */
async function isInMaintenance(serverId) {
    const [windows] = await db.query(
        `SELECT mw.id FROM maintenance_windows mw
         LEFT JOIN servers s ON s.id = ?
         WHERE NOW() BETWEEN mw.start_time AND mw.end_time
         AND (mw.server_id = ? OR (mw.group_id IS NOT NULL AND mw.group_id = s.group_id))
         LIMIT 1`,
        [serverId, serverId]
    );
    return windows.length > 0;
}

module.exports = { isInMaintenance };

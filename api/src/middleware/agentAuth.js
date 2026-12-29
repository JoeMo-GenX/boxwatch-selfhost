const db = require('../config/database');
const crypto = require('crypto');
const { hashKey } = require('../utils/keys');

async function agentAuthMiddleware(req, res, next) {
    try {
        const agentKey = req.headers['x-agent-key'];
        const { hostname, ip, os } = req.body;

        if (!agentKey || !agentKey.startsWith('bw_')) {
            return res.status(401).json({
                error: 'Invalid agent key',
                timestamp: new Date().toISOString()
            });
        }

        // Resolve a full-access account key to its owner.
        const keyHash = hashKey(agentKey);
        const [users] = await db.query(
            `SELECT u.id, u.plan FROM api_keys k
             JOIN users u ON u.id = k.user_id
             WHERE k.key_hash = ? AND k.scope = 'full'`,
            [keyHash]
        );
        if (users.length > 0) {
            db.query('UPDATE api_keys SET last_used = NOW() WHERE key_hash = ?', [keyHash])
                .catch(err => console.error('Failed to update api_keys.last_used:', err));
        }

        if (users.length > 0) {
            // User-scope key - find or auto-register server
            const user = users[0];

            const [existingServers] = await db.query(
                'SELECT * FROM servers WHERE user_id = ? AND hostname = ?',
                [user.id, hostname || 'unknown']
            );

            if (existingServers.length > 0) {
                req.server = existingServers[0];
                req.userPlan = user.plan;
            } else {
                const [serverCount] = await db.query(
                    'SELECT COUNT(*) as count FROM servers WHERE user_id = ? AND active = TRUE',
                    [user.id]
                );

                const limits = { hobby: 5, pro: 25, team: 100, scale: 999999 };
                const limit = limits[user.plan] || 5;
                const isOverLimit = serverCount[0].count >= limit;

                const serverAgentKey = 'bw_agent_' + crypto.randomBytes(16).toString('hex');
                const serverName = hostname || `server-${Date.now()}`;

                const [result] = await db.query(
                    `INSERT INTO servers (user_id, name, hostname, ip, os, agent_key, status, active, created_at)
                     VALUES (?, ?, ?, ?, ?, ?, 'online', ?, NOW())`,
                    [user.id, String(serverName).slice(0, 255), String(hostname || 'unknown').slice(0, 255), String(ip || 'unknown').slice(0, 45), String(os || 'unknown').slice(0, 255), serverAgentKey, !isOverLimit]
                );

                if (isOverLimit) {
                    console.log(`Server ${serverName} registered as INACTIVE (over ${user.plan} plan limit of ${limit})`);
                }

                const [newServers] = await db.query(
                    'SELECT * FROM servers WHERE id = ?',
                    [result.insertId]
                );

                req.server = newServers[0];
                req.userPlan = user.plan;

                console.log(`Auto-registered new server: ${serverName} (${hostname}) for user ${user.id}`);
            }

            return next();
        }

        // Fall back to per-server agent key (bw_agent_*)
        const [servers] = await db.query(
            'SELECT s.*, u.plan FROM servers s JOIN users u ON s.user_id = u.id WHERE s.agent_key = ?',
            [agentKey]
        );

        if (servers.length === 0) {
            return res.status(401).json({
                error: 'Agent key not found. Make sure you are using your API key from Settings.',
                timestamp: new Date().toISOString()
            });
        }

        req.server = servers[0];
        req.userPlan = servers[0].plan;
        next();
    } catch (error) {
        console.error('Agent auth error:', error);
        return res.status(500).json({
            error: 'Authentication error',
            timestamp: new Date().toISOString()
        });
    }
}

module.exports = agentAuthMiddleware;

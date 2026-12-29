const db = require('../config/database');
const { hashKey } = require('../utils/keys');

async function apiKeyAuthMiddleware(req, res, next) {
    try {
        const apiKey = req.headers['x-api-key'] || req.query.key || req.query.api_key;
        
        if (!apiKey) {
            return res.status(401).json({ 
                error: 'API key required',
                timestamp: new Date().toISOString()
            });
        }

        // Determine key type and validate
        if (apiKey.startsWith('bw_api_')) {
            // Custom endpoint key
            const [endpoints] = await db.query(
                'SELECT * FROM api_endpoints WHERE api_key = ?',
                [apiKey]
            );

            if (endpoints.length === 0) {
                return res.status(401).json({ 
                    error: 'Invalid API key',
                    timestamp: new Date().toISOString()
                });
            }

            req.endpoint = endpoints[0];
            req.authType = 'endpoint';
        } else if (apiKey.startsWith('bw_tv_')) {
            // TV dashboard key
            const [dashboards] = await db.query(
                'SELECT * FROM dashboards WHERE tv_key = ?',
                [apiKey]
            );

            if (dashboards.length === 0) {
                return res.status(401).json({ 
                    error: 'Invalid TV key',
                    timestamp: new Date().toISOString()
                });
            }

            req.dashboard = dashboards[0];
            req.authType = 'tv';
        } else if (apiKey.startsWith('bw_')) {
            // Full account access key
            const [keys] = await db.query(
                'SELECT ak.*, u.plan FROM api_keys ak JOIN users u ON ak.user_id = u.id WHERE ak.key_hash = ? AND ak.scope = "full"',
                [hashKey(apiKey)]
            );

            if (keys.length === 0) {
                return res.status(401).json({ 
                    error: 'Invalid API key',
                    timestamp: new Date().toISOString()
                });
            }

            req.user = { id: keys[0].user_id, plan: keys[0].plan };
            req.authType = 'full';
            
            // Update last_used
            await db.query(
                'UPDATE api_keys SET last_used = NOW() WHERE id = ?',
                [keys[0].id]
            );
        } else {
            return res.status(401).json({ 
                error: 'Invalid API key format',
                timestamp: new Date().toISOString()
            });
        }

        next();
    } catch (error) {
        console.error('API key auth error:', error);
        return res.status(500).json({ 
            error: 'Authentication error',
            timestamp: new Date().toISOString()
        });
    }
}

module.exports = apiKeyAuthMiddleware;

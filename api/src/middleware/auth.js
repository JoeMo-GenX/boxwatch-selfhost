const jwt = require('jsonwebtoken');
const db = require('../config/database');

async function authMiddleware(req, res, next) {
    try {
        // Try to get token from Authorization header first, then from cookie
        let token = null;
        
        const authHeader = req.headers.authorization;
        if (authHeader && authHeader.startsWith('Bearer ')) {
            token = authHeader.substring(7);
        } else if (req.cookies && req.cookies.boxwatch_token) {
            token = req.cookies.boxwatch_token;
        }
        
        if (!token) {
            return res.status(401).json({ 
                error: 'No token provided',
                timestamp: new Date().toISOString()
            });
        }
        
        try {
            const decoded = jwt.verify(token, process.env.JWT_SECRET);
            
            // Fetch current plan from database to avoid stale JWT data
            const [users] = await db.query(
                'SELECT plan, bonus_servers, is_admin FROM users WHERE id = ?',
                [decoded.id]
            );
            
            if (users.length === 0) {
                return res.status(401).json({ 
                    error: 'User not found',
                    timestamp: new Date().toISOString()
                });
            }
            
            // Use fresh plan from DB, not stale JWT
            req.user = {
                ...decoded,
                plan: users[0].plan,
                bonus_servers: users[0].bonus_servers || 0,
                is_admin: !!users[0].is_admin
            };
            
            next();
        } catch (err) {
            return res.status(401).json({ 
                error: 'Invalid or expired token',
                timestamp: new Date().toISOString()
            });
        }
    } catch (error) {
        return res.status(500).json({ 
            error: 'Authentication error',
            timestamp: new Date().toISOString()
        });
    }
}

module.exports = authMiddleware;

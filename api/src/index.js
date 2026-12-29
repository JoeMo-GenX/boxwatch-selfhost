require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const rateLimit = require('express-rate-limit');

// Routes
const authRoutes = require('./routes/auth');
const serversRoutes = require('./routes/servers');
const agentRoutes = require('./routes/agent');
const endpointsRoutes = require('./routes/endpoints');
const dashboardsRoutes = require('./routes/dashboards');
const alertsRoutes = require('./routes/alerts');
const statusPagesRoutes = require('./routes/status-pages');
const reportsRoutes = require('./routes/reports');
const publicRoutes = require('./routes/public');
const apiKeysRoutes = require('./routes/api-keys');
const adminRoutes = require('./routes/admin');
const groupsRoutes = require('./routes/groups');
const maintenanceRoutes = require('./routes/maintenance');
const webhookAlertsRoutes = require('./routes/webhooks');

// Background jobs
const { startOfflineChecker } = require('./jobs/offlineChecker');

const app = express();
const PORT = process.env.PORT || 3000;

// Trust the bundled reverse proxy
app.set('trust proxy', 1);

// Security middleware
app.use(helmet());
app.use(cookieParser());

// CORS
const corsOrigins = process.env.CORS_ORIGINS 
    ? process.env.CORS_ORIGINS.split(',') 
    : ['http://localhost:3000'];

app.use(cors({
    origin: corsOrigins,
    credentials: true
}));

// Body parser
app.use(express.json());

// ============================================
// RATE LIMITING
// ============================================

// Global rate limiter - 100 requests per minute per IP
const globalLimiter = rateLimit({
    windowMs: 60 * 1000, // 1 minute
    max: 100,
    message: { error: 'Too many requests, please slow down' },
    standardHeaders: true,
    legacyHeaders: false,
    skip: (req) => {
        // Skip rate limiting for agent heartbeats (they're authenticated by API key)
        return req.path.startsWith('/agent/');
    }
});

// Strict rate limiter for auth endpoints - 5 requests per 15 minutes
const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 5,
    message: { error: 'Too many attempts, please try again later' },
    standardHeaders: true,
    legacyHeaders: false
});

// API endpoint rate limiter - 30 requests per minute
const apiLimiter = rateLimit({
    windowMs: 60 * 1000, // 1 minute  
    max: 30,
    message: { error: 'API rate limit exceeded' },
    standardHeaders: true,
    legacyHeaders: false
});

// Agent endpoint limiter - generous per-key cap so one key can't flood the ingest path
const agentLimiter = rateLimit({
    windowMs: 60 * 1000, // 1 minute
    max: 120,
    message: { error: 'Too many agent requests' },
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => req.headers['x-agent-key'] || req.ip
});

// Apply global rate limiter to all routes
app.use(globalLimiter);

// Health check (before other routes for monitoring)
app.get('/health', (req, res) => {
    res.json({ 
        status: 'ok',
        timestamp: new Date().toISOString()
    });
});

// Mount routes with appropriate rate limiters
// Auth routes - strict limiting
app.post('/auth/login', authLimiter);
app.post('/auth/register', authLimiter);
app.post('/auth/forgot-password', authLimiter);
app.use('/auth', authRoutes);
app.use('/account', require('./routes/account'));

// Agent routes - skipped from the global limiter; throttled per agent key instead
app.use('/agent', agentLimiter, agentRoutes);

// Admin routes - stricter limiting
app.use('/admin', apiLimiter, adminRoutes);

// Other authenticated routes
app.use('/servers', serversRoutes);
app.use('/endpoints', endpointsRoutes);
app.use('/dashboards', dashboardsRoutes);
app.use('/alerts', alertsRoutes);
app.use('/status-pages', statusPagesRoutes);
app.use('/reports', reportsRoutes);
app.use('/api-keys', apiKeysRoutes);
app.use('/groups', groupsRoutes);
app.use('/maintenance', maintenanceRoutes);
app.use('/webhooks', webhookAlertsRoutes);
app.use('/cron-checks', require('./routes/cron-checks'));
app.use("/uptime-checks", require("./routes/uptime-checks"));
app.use('/servers/:id/processes', require('./routes/processes'));

// ===== Public API v1 (API key OR JWT auth) =====
const apiOrJwtAuth = require('./middleware/apiOrJwtAuth');
const v1Limiter = rateLimit({
    windowMs: 60 * 1000,
    max: 60,
    keyGenerator: (req) => req.headers.authorization || req.headers['x-api-key'] || req.ip,
    handler: (req, res) => res.status(429).json({ error: { code: 'rate_limited', message: 'Too many requests' } }),
    standardHeaders: true,
    legacyHeaders: false,
});
app.use('/v1', v1Limiter);
app.use('/v1/servers', apiOrJwtAuth, serversRoutes);
app.use('/v1/servers/:id/processes', apiOrJwtAuth, require('./routes/processes'));
app.use('/v1/endpoints', apiOrJwtAuth, endpointsRoutes);
app.use('/v1/dashboards', apiOrJwtAuth, dashboardsRoutes);
app.use('/v1/alerts', apiOrJwtAuth, alertsRoutes);
app.use('/v1/status-pages', apiOrJwtAuth, statusPagesRoutes);
app.use('/v1/reports', apiOrJwtAuth, reportsRoutes);
app.use('/v1/groups', apiOrJwtAuth, groupsRoutes);
app.use('/v1/maintenance', apiOrJwtAuth, maintenanceRoutes);
app.use('/v1/webhooks', apiOrJwtAuth, webhookAlertsRoutes);
app.use('/v1/cron-checks', apiOrJwtAuth, require('./routes/cron-checks'));
app.use('/v1/uptime-checks', apiOrJwtAuth, require('./routes/uptime-checks'));
app.use('/v1/devices', apiOrJwtAuth, require('./routes/devices'));
app.get('/v1/auth/me', apiOrJwtAuth, async (req, res) => {
    try {
        const db = require('./config/database');
        const [rows] = await db.query('SELECT id, email, plan, bonus_servers FROM users WHERE id = ?', [req.user.id]);
        res.json(rows[0] || { id: req.user.id, plan: req.user.plan });
    } catch (err) {
        res.status(500).json({ error: { code: 'server_error', message: 'Could not load profile' } });
    }
});

app.use('/', require('./routes/agent-scripts'));
app.use('/', publicRoutes);

// 404 handler
app.use((req, res) => {
    res.status(404).json({ 
        error: 'Not found',
        timestamp: new Date().toISOString()
    });
});

// Error handler
app.use((err, req, res, next) => {
    console.error('Error:', err);
    res.status(500).json({ 
        error: 'Internal server error',
        timestamp: new Date().toISOString()
    });
});

// Start server
app.listen(PORT, () => {
    console.log(`
╔════════════════════════════════════════╗
║         BoxWatch API Server           ║
╠════════════════════════════════════════╣
║  Port: ${PORT}                         ║
║  Environment: ${process.env.NODE_ENV || 'development'}           ║
║  Database: ${process.env.DB_NAME}                  ║
║  Rate Limits: Global 100/min, Auth 5/15min ║
╚════════════════════════════════════════╝
    `);
    
    // Start background jobs
    startOfflineChecker();
    require("./jobs/cronCheckMonitor").start();
});

module.exports = app;

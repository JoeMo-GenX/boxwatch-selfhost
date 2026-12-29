const rateLimit = require('express-rate-limit');

// Per-user cap on user-triggered emails so one account can't drain the shared
// daily quota. Keyed on the authenticated user id (these routes run behind authMiddleware).
module.exports = rateLimit({
    windowMs: 60 * 60 * 1000, // 1 hour
    max: 5,
    message: { error: 'Too many email requests, please try again later' },
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => String(req.user && req.user.id ? req.user.id : req.ip)
});

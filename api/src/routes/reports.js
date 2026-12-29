const express = require('express');
const db = require('../config/database');
const authMiddleware = require('../middleware/auth');
const { generateUserReport, generateMonthlyReports } = require('../jobs/monthly-report');
const { generateWeeklyDigestForUser } = require('../jobs/digest');
const emailLimiter = require('../middleware/emailRateLimit');

const router = express.Router();

// All routes require authentication
router.use(authMiddleware);

// GET /reports/preview - Preview this month's report
router.get('/preview', emailLimiter, async (req, res) => {
    try {
        const result = await generateUserReport(req.user.id);
        
        if (!result.success) {
            return res.status(400).json({ 
                error: result.reason,
                timestamp: new Date().toISOString()
            });
        }
        
        res.json({
            message: 'Report preview generated and sent to your email',
            email: result.email,
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        console.error('Preview report error:', error);
        res.status(500).json({ 
            error: 'Failed to generate report preview',
            timestamp: new Date().toISOString()
        });
    }
});

// POST /reports/send - Manually trigger report send (admin only for now, or self-trigger)
router.post('/send', emailLimiter, async (req, res) => {
    try {
        const { userId } = req.body;
        
        // If userId is provided, check if current user is admin (for future admin panel)
        // For now, users can only send reports to themselves
        const targetUserId = userId || req.user.id;
        
        if (userId && userId !== req.user.id) {
            // TODO: Add admin check here when admin roles are implemented
            return res.status(403).json({ 
                error: 'Unauthorized',
                timestamp: new Date().toISOString()
            });
        }
        
        const result = await generateUserReport(targetUserId);
        
        if (!result.success) {
            return res.status(400).json({ 
                error: result.reason,
                timestamp: new Date().toISOString()
            });
        }
        
        res.json({
            message: 'Report sent successfully',
            email: result.email,
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        console.error('Send report error:', error);
        res.status(500).json({ 
            error: 'Failed to send report',
            timestamp: new Date().toISOString()
        });
    }
});

// POST /reports/send-all - Trigger monthly reports for all users (admin only)
router.post('/send-all', async (req, res) => {
    try {
        if (!req.user.is_admin) {
            return res.status(403).json({
                error: 'Admin only',
                timestamp: new Date().toISOString()
            });
        }
        
        // Run the job in background to avoid timeout
        generateMonthlyReports()
            .then(results => {
                console.log('Monthly reports completed:', results);
            })
            .catch(error => {
                console.error('Monthly reports failed:', error);
            });
        
        res.json({
            message: 'Monthly report generation started',
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        console.error('Send all reports error:', error);
        res.status(500).json({ 
            error: 'Failed to trigger monthly reports',
            timestamp: new Date().toISOString()
        });
    }
});

router.get('/preview-weekly', emailLimiter, async (req, res) => {
    try {
        const [users] = await db.query('SELECT email FROM users WHERE id = ?', [req.user.id]);
        if (users.length === 0) {
            return res.status(404).json({ error: 'User not found', timestamp: new Date().toISOString() });
        }
        await generateWeeklyDigestForUser(req.user.id, users[0].email);
        res.json({ message: 'Weekly digest sent to ' + users[0].email, timestamp: new Date().toISOString() });
    } catch (error) {
        console.error('Preview weekly digest error:', error);
        res.status(500).json({ error: 'Failed to send weekly digest', timestamp: new Date().toISOString() });
    }
});

module.exports = router;

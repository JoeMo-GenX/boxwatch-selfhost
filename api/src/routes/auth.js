const express = require('express');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const db = require('../config/database');
const authMiddleware = require('../middleware/auth');
const { sendVerificationEmail } = require('../utils/email');
const { emailEnabled } = require('../utils/email');
const { decryptKey, issueFullKey } = require('../utils/keys');
const emailLimiter = require('../middleware/emailRateLimit');
const { 
    generateSecret, 
    verifyToken, 
    generateRecoveryCodes, 
    hashRecoveryCode, 
    verifyRecoveryCode 
} = require('../utils/twoFactor');

const router = express.Router();

// Cookie settings for JWT
const COOKIE_OPTIONS = {
    httpOnly: true,
    secure: (process.env.APP_URL || '').startsWith('https://'),
    sameSite: "strict",
    maxAge: 30 * 24 * 60 * 60 * 1000, // 30 days
    path: "/"
};

// Generate verification token
function generateVerificationToken() {
    return crypto.randomBytes(32).toString('hex');
}

// The first account on a fresh server becomes the admin. After that, sign-ups
// stay closed unless ALLOW_SIGNUPS=true. The lock stops two simultaneous
// first registrations from both becoming admin.
async function createUser(email, passwordHash, verificationToken) {
    const conn = await db.getConnection();
    try {
        await conn.query("SELECT GET_LOCK('boxwatch_register', 10)");
        const [[{ count }]] = await conn.query('SELECT COUNT(*) AS count FROM users');
        const isAdmin = count === 0;
        if (!isAdmin && process.env.ALLOW_SIGNUPS !== 'true') return null;

        const [result] = await conn.query(
            'INSERT INTO users (email, password_hash, plan, is_admin, email_verified, verification_token) VALUES (?, ?, ?, ?, ?, ?)',
            [email, passwordHash, 'scale', isAdmin, !verificationToken, verificationToken]
        );
        return { userId: result.insertId, isAdmin };
    } finally {
        await conn.query("SELECT RELEASE_LOCK('boxwatch_register')").catch(() => {});
        conn.release();
    }
}

// Register
router.post('/register', async (req, res) => {
    try {
        const { email, password } = req.body;

        if (!email || !password) {
            return res.status(400).json({ 
                error: 'Email and password required',
                timestamp: new Date().toISOString()
            });
        }

        if (password.length < 8) {
            return res.status(400).json({ 
                error: 'Password must be at least 8 characters',
                timestamp: new Date().toISOString()
            });
        }

        // Check if user exists
        const [existing] = await db.query('SELECT id FROM users WHERE email = ?', [email]);
        if (existing.length > 0) {
            return res.status(400).json({ 
                error: 'Email already registered',
                timestamp: new Date().toISOString()
            });
        }

        // Hash password
        const password_hash = await bcrypt.hash(password, 10);

        // Without SMTP there is no way to send a link, so accounts start verified.
        const verificationToken = emailEnabled() ? generateVerificationToken() : null;

        const created = await createUser(email, password_hash, verificationToken);
        if (!created) {
            return res.status(403).json({
                error: 'Sign-ups are closed on this server',
                timestamp: new Date().toISOString()
            });
        }
        const { userId, isAdmin } = created;
        await issueFullKey(db, userId);

        let emailSent = false;
        if (verificationToken) {
            emailSent = await sendVerificationEmail(email, verificationToken);
        }

        // Generate JWT (can login but with limited access until verified)
        const token = jwt.sign(
            { id: userId, email, verified: !verificationToken },
            process.env.JWT_SECRET,
            { expiresIn: process.env.JWT_EXPIRES_IN }
        );

        res.cookie("boxwatch_token", token, COOKIE_OPTIONS);
        res.status(201).json({
            token,
            user: {
                id: userId,
                email,
                plan: 'scale',
                is_admin: isAdmin,
                email_verified: !verificationToken
            },
            verification_required: !!verificationToken,
            message: !verificationToken
                ? (isAdmin ? 'Admin account created!' : 'Account created!')
                : emailSent
                    ? 'Account created! Please check your email to verify your account.'
                    : 'Account created! Verification email could not be sent.',
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        console.error('Register error:', error);
        res.status(500).json({ 
            error: 'Registration failed',
            timestamp: new Date().toISOString()
        });
    }
});

// Verify email
router.get('/verify', async (req, res) => {
    try {
        const { token } = req.query;

        if (!token) {
            return res.status(400).json({ 
                error: 'Verification token required',
                timestamp: new Date().toISOString()
            });
        }

        // Find user with this token
        const [users] = await db.query(
            'SELECT id, email FROM users WHERE verification_token = ? AND email_verified = false',
            [token]
        );

        if (users.length === 0) {
            return res.status(400).json({ 
                error: 'Invalid or expired verification token',
                timestamp: new Date().toISOString()
            });
        }

        // Mark as verified
        await db.query(
            'UPDATE users SET email_verified = true, verification_token = NULL WHERE id = ?',
            [users[0].id]
        );

        res.cookie("boxwatch_token", token, COOKIE_OPTIONS);
        res.json({
            message: 'Email verified successfully! You can now use all features.',
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        console.error('Verify error:', error);
        res.status(500).json({ 
            error: 'Verification failed',
            timestamp: new Date().toISOString()
        });
    }
});

// Resend verification email
router.post('/resend-verification', authMiddleware, emailLimiter, async (req, res) => {
    try {
        const userId = req.user.id;

        // Get user
        const [users] = await db.query(
            'SELECT email, email_verified FROM users WHERE id = ?',
            [userId]
        );

        if (users.length === 0) {
            return res.status(404).json({ 
                error: 'User not found',
                timestamp: new Date().toISOString()
            });
        }

        if (users[0].email_verified) {
            return res.status(400).json({ 
                error: 'Email already verified',
                timestamp: new Date().toISOString()
            });
        }

        // Generate new token
        const verificationToken = generateVerificationToken();
        await db.query(
            'UPDATE users SET verification_token = ? WHERE id = ?',
            [verificationToken, userId]
        );

        // Send email
        const emailSent = await sendVerificationEmail(users[0].email, verificationToken);

        if (emailSent) {
            res.json({
                message: 'Verification email sent',
                timestamp: new Date().toISOString()
            });
        } else {
            res.status(500).json({
                error: 'Failed to send verification email',
                timestamp: new Date().toISOString()
            });
        }
    } catch (error) {
        console.error('Resend verification error:', error);
        res.status(500).json({ 
            error: 'Failed to resend verification',
            timestamp: new Date().toISOString()
        });
    }
});

// Login
router.post('/login', async (req, res) => {
    try {
        const { email, password, two_factor_code, recovery_code } = req.body;

        if (!email || !password) {
            return res.status(400).json({ 
                error: 'Email and password required',
                timestamp: new Date().toISOString()
            });
        }

        // Find user
        const [users] = await db.query(
            'SELECT id, email, password_hash, plan, email_verified, two_factor_enabled, two_factor_secret, recovery_codes FROM users WHERE email = ?',
            [email]
        );

        if (users.length === 0) {
            return res.status(401).json({ 
                error: 'Invalid credentials',
                timestamp: new Date().toISOString()
            });
        }

        const user = users[0];

        // Verify password
        const valid = await bcrypt.compare(password, user.password_hash);
        if (!valid) {
            return res.status(401).json({ 
                error: 'Invalid credentials',
                timestamp: new Date().toISOString()
            });
        }

        // Check if 2FA is enabled
        if (user.two_factor_enabled) {
            // If no 2FA code provided, require it
            if (!two_factor_code && !recovery_code) {
                return res.status(200).json({
                    requires_2fa: true,
                    message: 'Two-factor authentication required',
                    timestamp: new Date().toISOString()
                });
            }

            // Verify 2FA code or recovery code
            if (two_factor_code) {
                if (!verifyToken(user.two_factor_secret, two_factor_code)) {
                    return res.status(401).json({ 
                        error: 'Invalid two-factor code',
                        timestamp: new Date().toISOString()
                    });
                }
            } else if (recovery_code) {
                // Parse recovery codes if stored as string
                let codes = user.recovery_codes;
                if (typeof codes === 'string') {
                    try {
                        codes = JSON.parse(codes);
                    } catch (e) {
                        codes = [];
                    }
                }
                
                const { valid: recoveryValid, remaining } = verifyRecoveryCode(codes, recovery_code);
                if (!recoveryValid) {
                    return res.status(401).json({ 
                        error: 'Invalid recovery code',
                        timestamp: new Date().toISOString()
                    });
                }
                
                // Update remaining codes
                await db.query(
                    'UPDATE users SET recovery_codes = ? WHERE id = ?',
                    [JSON.stringify(remaining), user.id]
                );
            }
        }

        // Generate JWT
        const token = jwt.sign(
            { id: user.id, email: user.email, verified: user.email_verified },
            process.env.JWT_SECRET,
            { expiresIn: process.env.JWT_EXPIRES_IN }
        );

        res.cookie("boxwatch_token", token, COOKIE_OPTIONS);
        res.json({
            token,
            user: {
                id: user.id,
                email: user.email,
                plan: user.plan,
                email_verified: user.email_verified,
                two_factor_enabled: user.two_factor_enabled
            },
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        console.error('Login error:', error);
        res.status(500).json({ 
            error: 'Login failed',
            timestamp: new Date().toISOString()
        });
    }
});

// ============ 2FA ENDPOINTS ============

// Setup 2FA (generate secret and QR code)
router.post('/2fa/setup', authMiddleware, async (req, res) => {
    try {
        const [users] = await db.query('SELECT email, two_factor_enabled FROM users WHERE id = ?', [req.user.id]);
        
        if (users.length === 0) {
            return res.status(404).json({ 
                error: 'User not found',
                timestamp: new Date().toISOString()
            });
        }

        const user = users[0];

        // Generate new secret
        const { secret, otpauth } = generateSecret(user.email);

        // Generate recovery codes (shown once; only hashes are persisted)
        const recoveryCodes = generateRecoveryCodes(8);
        const recoveryHashes = recoveryCodes.map(hashRecoveryCode);

        // Store secret + hashed recovery codes (not enabled yet)
        await db.query(
            'UPDATE users SET two_factor_secret = ?, recovery_codes = ? WHERE id = ?',
            [secret, JSON.stringify(recoveryHashes), req.user.id]
        );

        res.json({
            secret,
            otpauth, // This is the otpauth:// URL for QR code
            recovery_codes: recoveryCodes,
            message: 'Scan the QR code with your authenticator app, then verify with a code to enable 2FA',
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        console.error('2FA setup error:', error);
        res.status(500).json({ 
            error: 'Failed to setup 2FA',
            timestamp: new Date().toISOString()
        });
    }
});

// Enable 2FA (verify code and activate)
router.post('/2fa/enable', authMiddleware, async (req, res) => {
    try {
        const { code, recovery_codes } = req.body;

        if (!code) {
            return res.status(400).json({ 
                error: 'Verification code required',
                timestamp: new Date().toISOString()
            });
        }

        // Get user's secret
        const [users] = await db.query(
            'SELECT two_factor_secret, two_factor_enabled FROM users WHERE id = ?',
            [req.user.id]
        );

        if (users.length === 0) {
            return res.status(404).json({ 
                error: 'User not found',
                timestamp: new Date().toISOString()
            });
        }

        const user = users[0];

        if (user.two_factor_enabled) {
            return res.status(400).json({ 
                error: '2FA is already enabled',
                timestamp: new Date().toISOString()
            });
        }

        if (!user.two_factor_secret) {
            return res.status(400).json({ 
                error: 'Please setup 2FA first',
                timestamp: new Date().toISOString()
            });
        }

        // Verify code
        if (!verifyToken(user.two_factor_secret, code)) {
            return res.status(400).json({ 
                error: 'Invalid verification code',
                timestamp: new Date().toISOString()
            });
        }

        // Enable 2FA (recovery codes were generated + hashed during setup)
        await db.query(
            'UPDATE users SET two_factor_enabled = true WHERE id = ?',
            [req.user.id]
        );

        res.json({
            message: 'Two-factor authentication enabled successfully',
            recovery_codes: recovery_codes,
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        console.error('2FA enable error:', error);
        res.status(500).json({ 
            error: 'Failed to enable 2FA',
            timestamp: new Date().toISOString()
        });
    }
});

// Disable 2FA
router.delete('/2fa', authMiddleware, async (req, res) => {
    try {
        const { code } = req.body;

        // Get user
        const [users] = await db.query(
            'SELECT two_factor_secret, two_factor_enabled FROM users WHERE id = ?',
            [req.user.id]
        );

        if (users.length === 0) {
            return res.status(404).json({ 
                error: 'User not found',
                timestamp: new Date().toISOString()
            });
        }

        const user = users[0];

        if (!user.two_factor_enabled) {
            return res.status(400).json({ 
                error: '2FA is not enabled',
                timestamp: new Date().toISOString()
            });
        }

        // Verify code before disabling
        if (!code || !verifyToken(user.two_factor_secret, code)) {
            return res.status(400).json({ 
                error: 'Valid verification code required to disable 2FA',
                timestamp: new Date().toISOString()
            });
        }

        // Disable 2FA
        await db.query(
            'UPDATE users SET two_factor_enabled = false, two_factor_secret = NULL, recovery_codes = NULL WHERE id = ?',
            [req.user.id]
        );

        res.json({
            message: 'Two-factor authentication disabled',
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        console.error('2FA disable error:', error);
        res.status(500).json({ 
            error: 'Failed to disable 2FA',
            timestamp: new Date().toISOString()
        });
    }
});

// Regenerate recovery codes
router.post('/2fa/regenerate-codes', authMiddleware, async (req, res) => {
    try {
        const { code } = req.body;

        // Get user
        const [users] = await db.query(
            'SELECT two_factor_secret, two_factor_enabled FROM users WHERE id = ?',
            [req.user.id]
        );

        if (users.length === 0) {
            return res.status(404).json({ 
                error: 'User not found',
                timestamp: new Date().toISOString()
            });
        }

        const user = users[0];

        if (!user.two_factor_enabled) {
            return res.status(400).json({ 
                error: '2FA is not enabled',
                timestamp: new Date().toISOString()
            });
        }

        // Verify code
        if (!code || !verifyToken(user.two_factor_secret, code)) {
            return res.status(400).json({ 
                error: 'Valid verification code required',
                timestamp: new Date().toISOString()
            });
        }

        // Generate new recovery codes
        const recoveryCodes = generateRecoveryCodes(8);
        const recoveryHashes = recoveryCodes.map(hashRecoveryCode);
        
        await db.query(
            'UPDATE users SET recovery_codes = ? WHERE id = ?',
            [JSON.stringify(recoveryHashes), req.user.id]
        );

        res.json({
            recovery_codes: recoveryCodes,
            message: 'New recovery codes generated. Save these codes securely.',
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        console.error('Regenerate recovery codes error:', error);
        res.status(500).json({ 
            error: 'Failed to regenerate recovery codes',
            timestamp: new Date().toISOString()
        });
    }
});

// ============ END 2FA ENDPOINTS ============

// Get current user
router.get('/me', authMiddleware, async (req, res) => {
    try {
        const [users] = await db.query(
            'SELECT id, email, plan, is_admin, email_verified, preferences, slack_webhook, discord_webhook, monthly_report, last_report_sent, alert_mode, bonus_servers, two_factor_enabled, digest_frequency, created_at FROM users WHERE id = ?',
            [req.user.id]
        );

        if (users.length === 0) {
            return res.status(404).json({ 
                error: 'User not found',
                timestamp: new Date().toISOString()
            });
        }

        // Parse preferences JSON
        const user = users[0];
        const [keys] = await db.query(
            "SELECT key_enc FROM api_keys WHERE user_id = ? AND scope = 'full' ORDER BY id DESC LIMIT 1",
            [req.user.id]
        );
        user.api_key = keys.length ? decryptKey(keys[0].key_enc) : null;
        user.is_admin = !!user.is_admin;
        if (user.preferences && typeof user.preferences === 'string') {
            try {
                user.preferences = JSON.parse(user.preferences);
            } catch (e) {
                user.preferences = {};
            }
        }

        res.json({
            user,
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        console.error('Get user error:', error);
        res.status(500).json({ 
            error: 'Failed to get user',
            timestamp: new Date().toISOString()
        });
    }
});

// Update preferences
router.patch('/preferences', authMiddleware, async (req, res) => {
    try {
        const { preferences, alert_mode } = req.body;

        // Handle alert_mode as a direct column update
        if (alert_mode !== undefined) {
            if (!['immediate', 'digest'].includes(alert_mode)) {
                return res.status(400).json({ 
                    error: 'alert_mode must be "immediate" or "digest"',
                    timestamp: new Date().toISOString()
                });
            }
            
            await db.query(
                'UPDATE users SET alert_mode = ? WHERE id = ?',
                [alert_mode, req.user.id]
            );
            
            return res.json({
                message: 'Alert mode updated',
                alert_mode,
                timestamp: new Date().toISOString()
            });
        }

        if (!preferences || typeof preferences !== 'object') {
            return res.status(400).json({ 
                error: 'preferences object required',
                timestamp: new Date().toISOString()
            });
        }

        // Get existing preferences and merge
        const [users] = await db.query('SELECT preferences FROM users WHERE id = ?', [req.user.id]);
        let existingPrefs = {};
        
        if (users[0]?.preferences) {
            if (typeof users[0].preferences === 'string') {
                try {
                    existingPrefs = JSON.parse(users[0].preferences);
                } catch (e) {}
            } else {
                existingPrefs = users[0].preferences;
            }
        }

        // Deep merge preferences (specifically for nested objects like 'servers')
        const mergedPrefs = { ...existingPrefs };
        for (const key of Object.keys(preferences)) {
            if (typeof preferences[key] === 'object' && !Array.isArray(preferences[key])) {
                mergedPrefs[key] = { ...(existingPrefs[key] || {}), ...preferences[key] };
            } else {
                mergedPrefs[key] = preferences[key];
            }
        }

        await db.query(
            'UPDATE users SET preferences = ? WHERE id = ?',
            [JSON.stringify(mergedPrefs), req.user.id]
        );

        res.json({
            preferences: mergedPrefs,
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        console.error('Update preferences error:', error);
        res.status(500).json({ 
            error: 'Failed to update preferences',
            timestamp: new Date().toISOString()
        });
    }
});

// Update webhook URLs
router.patch('/webhooks', authMiddleware, async (req, res) => {
    try {
        const { slack_webhook, discord_webhook } = req.body;

        // Validate webhook URLs if provided
        const webhookUrlRegex = /^https:\/\/.+/;
        
        if (slack_webhook !== undefined && slack_webhook !== null && slack_webhook !== '') {
            if (!webhookUrlRegex.test(slack_webhook)) {
                return res.status(400).json({ 
                    error: 'Invalid Slack webhook URL. Must start with https://',
                    timestamp: new Date().toISOString()
                });
            }
            if (!slack_webhook.includes('hooks.slack.com')) {
                return res.status(400).json({ 
                    error: 'Invalid Slack webhook URL. Must be a Slack webhook.',
                    timestamp: new Date().toISOString()
                });
            }
        }

        if (discord_webhook !== undefined && discord_webhook !== null && discord_webhook !== '') {
            if (!webhookUrlRegex.test(discord_webhook)) {
                return res.status(400).json({ 
                    error: 'Invalid Discord webhook URL. Must start with https://',
                    timestamp: new Date().toISOString()
                });
            }
            if (!discord_webhook.includes('discord.com/api/webhooks')) {
                return res.status(400).json({ 
                    error: 'Invalid Discord webhook URL. Must be a Discord webhook.',
                    timestamp: new Date().toISOString()
                });
            }
        }

        // Build update query dynamically
        const updates = [];
        const values = [];

        if (slack_webhook !== undefined) {
            updates.push('slack_webhook = ?');
            values.push(slack_webhook === '' ? null : slack_webhook);
        }

        if (discord_webhook !== undefined) {
            updates.push('discord_webhook = ?');
            values.push(discord_webhook === '' ? null : discord_webhook);
        }

        if (updates.length === 0) {
            return res.status(400).json({ 
                error: 'No webhook URLs provided',
                timestamp: new Date().toISOString()
            });
        }

        values.push(req.user.id);

        await db.query(
            `UPDATE users SET ${updates.join(', ')} WHERE id = ?`,
            values
        );

        // Get updated user data
        const [users] = await db.query(
            'SELECT slack_webhook, discord_webhook FROM users WHERE id = ?',
            [req.user.id]
        );

        res.json({
            webhooks: users[0],
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        console.error('Update webhooks error:', error);
        res.status(500).json({ 
            error: 'Failed to update webhooks',
            timestamp: new Date().toISOString()
        });
    }
});

// Update monthly report preference
router.patch('/monthly-report', authMiddleware, async (req, res) => {
    try {
        const { monthly_report } = req.body;

        if (typeof monthly_report !== 'boolean') {
            return res.status(400).json({ 
                error: 'monthly_report must be a boolean',
                timestamp: new Date().toISOString()
            });
        }

        await db.query(
            'UPDATE users SET monthly_report = ? WHERE id = ?',
            [monthly_report, req.user.id]
        );

        res.json({
            monthly_report: monthly_report,
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        console.error('Update monthly report error:', error);
        res.status(500).json({ 
            error: 'Failed to update monthly report preference',
            timestamp: new Date().toISOString()
        });
    }
});

// Test webhook
router.post('/test-webhook', authMiddleware, async (req, res) => {
    try {
        const { platform } = req.body;
        const { sendSlackAlert, sendDiscordAlert } = require('../utils/webhooks');

        if (!platform || !['slack', 'discord'].includes(platform)) {
            return res.status(400).json({ 
                error: 'Platform required (slack or discord)',
                timestamp: new Date().toISOString()
            });
        }

        // Get user's webhooks
        const [users] = await db.query(
            'SELECT slack_webhook, discord_webhook FROM users WHERE id = ?',
            [req.user.id]
        );

        if (users.length === 0) {
            return res.status(404).json({ 
                error: 'User not found',
                timestamp: new Date().toISOString()
            });
        }

        const user = users[0];
        const testData = {
            serverName: 'test-server',
            alertType: 'Test Alert',
            value: '99',
            threshold: '80'
        };

        let result;

        if (platform === 'slack') {
            if (!user.slack_webhook) {
                return res.status(400).json({ 
                    error: 'Slack webhook not configured',
                    timestamp: new Date().toISOString()
                });
            }
            result = await sendSlackAlert(user.slack_webhook, testData);
        } else if (platform === 'discord') {
            if (!user.discord_webhook) {
                return res.status(400).json({ 
                    error: 'Discord webhook not configured',
                    timestamp: new Date().toISOString()
                });
            }
            result = await sendDiscordAlert(user.discord_webhook, testData);
        }

        if (result.success) {
            res.json({
                message: `Test ${platform} alert sent successfully`,
                timestamp: new Date().toISOString()
            });
        } else {
            res.status(500).json({
                error: `Failed to send test ${platform} alert: ${result.error}`,
                timestamp: new Date().toISOString()
            });
        }
    } catch (error) {
        console.error('Test webhook error:', error);
        res.status(500).json({ 
            error: 'Failed to send test webhook',
            timestamp: new Date().toISOString()
        });
    }
});



// Update digest frequency
router.patch('/digest-frequency', authMiddleware, async (req, res) => {
    try {
        const { frequency } = req.body;
        const valid = ['none', 'weekly', 'monthly', 'both'];

        if (!valid.includes(frequency)) {
            return res.status(400).json({
                error: 'Invalid frequency. Valid: none, weekly, monthly, both',
                timestamp: new Date().toISOString()
            });
        }

        await db.query(
            'UPDATE users SET digest_frequency = ? WHERE id = ?',
            [frequency, req.user.id]
        );

        res.json({
            message: 'Digest frequency updated',
            digest_frequency: frequency,
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        console.error('Update digest frequency error:', error);
        res.status(500).json({
            error: 'Failed to update digest frequency',
            timestamp: new Date().toISOString()
        });
    }
});


// Regenerate full-scope API key (used by Settings "Regenerate Key" button)
router.post('/regenerate-key', authMiddleware, async (req, res) => {
    try {
        const key = await issueFullKey(db, req.user.id);

        res.json({ api_key: key, timestamp: new Date().toISOString() });
    } catch (error) {
        console.error('Regenerate key error:', error);
        res.status(500).json({
            error: 'Failed to regenerate API key',
            timestamp: new Date().toISOString()
        });
    }
});

// Logout - clear cookie
router.post("/logout", (req, res) => {
    res.clearCookie("boxwatch_token", {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "strict",
        path: "/"
    });
    res.json({ message: "Logged out successfully", timestamp: new Date().toISOString() });
});
module.exports = router;

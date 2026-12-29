const express = require('express');
const { v4: uuidv4 } = require('uuid');
const db = require('../config/database');
const authMiddleware = require('../middleware/auth');
const { canAddResource, getPlanLimits } = require('../utils/planLimits');

const router = express.Router();

// All routes require authentication
router.use(authMiddleware);

// List user's status pages
router.get('/', async (req, res) => {
    try {
        const [statusPages] = await db.query(
            `SELECT id, slug, name, description, logo_url, servers, theme, custom_domain, enabled, created_at
             FROM status_pages WHERE user_id = ? ORDER BY created_at DESC`,
            [req.user.id]
        );
        
        // Parse JSON fields
        const pages = statusPages.map(page => ({
            ...page,
            servers: typeof page.servers === 'string' ? JSON.parse(page.servers) : page.servers
        }));

        res.json({
            status_pages: pages,
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        console.error('List status pages error:', error);
        res.status(500).json({ 
            error: 'Failed to list status pages',
            timestamp: new Date().toISOString()
        });
    }
});

// Create status page
router.post('/', async (req, res) => {
    try {
        const { slug, name, description, logo_url, servers, theme } = req.body;

        if (!slug || !name) {
            return res.status(400).json({ 
                error: 'slug and name are required',
                timestamp: new Date().toISOString()
            });
        }

        // Validate slug format (alphanumeric and hyphens only)
        if (!/^[a-z0-9-]+$/.test(slug)) {
            return res.status(400).json({ 
                error: 'slug must contain only lowercase letters, numbers, and hyphens',
                timestamp: new Date().toISOString()
            });
        }

        // Get user's plan
        const [users] = await db.query('SELECT plan FROM users WHERE id = ?', [req.user.id]);
        const userPlan = users[0].plan;

        // Check if plan allows status pages
        const limits = getPlanLimits(userPlan);
        if (limits.status_pages === 0) {
            return res.status(403).json({ 
                error: 'Public status pages are available on Pro and above. Upgrade to share your server status with customers.',
                upgrade_required: true,
                timestamp: new Date().toISOString()
            });
        }

        // Atomic create: lock the user's rows, re-check the cap, then insert (TOCTOU fix)
        const conn = await db.getConnection();
        try {
            await conn.beginTransaction();
            const [pageCount] = await conn.query(
                'SELECT COUNT(*) as count FROM status_pages WHERE user_id = ? FOR UPDATE',
                [req.user.id]
            );
            if (!canAddResource(userPlan, 'status_pages', pageCount[0].count)) {
                await conn.rollback();
                return res.status(403).json({
                    error: `Status page limit reached for ${userPlan} plan (${limits.status_pages} pages)`,
                    timestamp: new Date().toISOString()
                });
            }

            // Verify servers belong to user
            if (servers && servers.length > 0) {
                const [userServers] = await conn.query(
                    `SELECT id FROM servers WHERE user_id = ? AND id IN (?)`,
                    [req.user.id, servers]
                );
                if (userServers.length !== servers.length) {
                    await conn.rollback();
                    return res.status(400).json({
                        error: 'One or more servers not found',
                        timestamp: new Date().toISOString()
                    });
                }
            }

            // Create status page
            const id = uuidv4();
            await conn.query(
                `INSERT INTO status_pages (id, user_id, slug, name, description, logo_url, servers, theme)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
                [id, req.user.id, slug, name, description || null, logo_url || null,
                 JSON.stringify(servers || []), theme || 'dark']
            );
            await conn.commit();
            res.status(201).json({
                status_page: {
                    id,
                    slug,
                    name,
                    description,
                    logo_url,
                    servers: servers || [],
                    theme: theme || 'dark',
                    enabled: true,
                    created_at: new Date().toISOString()
                },
                timestamp: new Date().toISOString()
            });
        } catch (txErr) {
            try { await conn.rollback(); } catch (_) {}
            throw txErr;
        } finally {
            conn.release();
        }
    } catch (error) {
        console.error('Create status page error:', error);
        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(400).json({ 
                error: 'Slug already taken',
                timestamp: new Date().toISOString()
            });
        }
        res.status(500).json({ 
            error: 'Failed to create status page',
            timestamp: new Date().toISOString()
        });
    }
});

// Get status page details
router.get('/:id', async (req, res) => {
    try {
        const [statusPages] = await db.query(
            `SELECT id, slug, name, description, logo_url, servers, theme, custom_domain, enabled, created_at
             FROM status_pages WHERE id = ? AND user_id = ?`,
            [req.params.id, req.user.id]
        );

        if (statusPages.length === 0) {
            return res.status(404).json({ 
                error: 'Status page not found',
                timestamp: new Date().toISOString()
            });
        }

        const page = {
            ...statusPages[0],
            servers: typeof statusPages[0].servers === 'string' ? 
                JSON.parse(statusPages[0].servers) : statusPages[0].servers
        };

        res.json({
            status_page: page,
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        console.error('Get status page error:', error);
        res.status(500).json({ 
            error: 'Failed to get status page',
            timestamp: new Date().toISOString()
        });
    }
});

// Update status page
router.patch('/:id', async (req, res) => {
    try {
        const { name, description, logo_url, servers, theme, enabled } = req.body;

        const updates = [];
        const values = [];

        if (name !== undefined) {
            updates.push('name = ?');
            values.push(name);
        }

        if (description !== undefined) {
            updates.push('description = ?');
            values.push(description);
        }

        if (logo_url !== undefined) {
            updates.push('logo_url = ?');
            values.push(logo_url);
        }

        if (servers !== undefined) {
            // Convert server IDs to integers (frontend may send strings)
            const serverIds = servers.map(id => parseInt(id, 10)).filter(id => !isNaN(id));
            
            // Verify servers belong to user
            if (serverIds.length > 0) {
                const [userServers] = await db.query(
                    `SELECT id FROM servers WHERE user_id = ? AND id IN (?)`,
                    [req.user.id, serverIds]
                );
                
                if (userServers.length !== serverIds.length) {
                    return res.status(400).json({ 
                        error: 'One or more servers not found',
                        timestamp: new Date().toISOString()
                    });
                }
            }
            updates.push('servers = ?');
            values.push(JSON.stringify(serverIds));
        }

        if (theme !== undefined) {
            updates.push('theme = ?');
            values.push(theme);
        }

        if (enabled !== undefined) {
            updates.push('enabled = ?');
            values.push(enabled);
        }

        if (updates.length === 0) {
            return res.status(400).json({ 
                error: 'No fields to update',
                timestamp: new Date().toISOString()
            });
        }

        values.push(req.params.id, req.user.id);

        const [result] = await db.query(
            `UPDATE status_pages SET ${updates.join(', ')} WHERE id = ? AND user_id = ?`,
            values
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({ 
                error: 'Status page not found',
                timestamp: new Date().toISOString()
            });
        }

        // Fetch and return updated status page
        const [updatedPages] = await db.query(
            `SELECT id, slug, name, description, logo_url, servers, theme, custom_domain, enabled, created_at
             FROM status_pages WHERE id = ? AND user_id = ?`,
            [req.params.id, req.user.id]
        );

        const updatedPage = {
            ...updatedPages[0],
            servers: typeof updatedPages[0].servers === 'string' ? 
                JSON.parse(updatedPages[0].servers) : updatedPages[0].servers
        };

        res.json({
            message: 'Status page updated',
            status_page: updatedPage,
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        console.error('Update status page error:', error);
        res.status(500).json({ 
            error: 'Failed to update status page',
            timestamp: new Date().toISOString()
        });
    }
});

// Delete status page
router.delete('/:id', async (req, res) => {
    try {
        const [result] = await db.query(
            'DELETE FROM status_pages WHERE id = ? AND user_id = ?',
            [req.params.id, req.user.id]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({ 
                error: 'Status page not found',
                timestamp: new Date().toISOString()
            });
        }

        res.json({
            message: 'Status page deleted',
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        console.error('Delete status page error:', error);
        res.status(500).json({ 
            error: 'Failed to delete status page',
            timestamp: new Date().toISOString()
        });
    }
});

// Create incident
router.post('/:id/incidents', async (req, res) => {
    try {
        const { title, status, severity, message, affected_servers } = req.body;

        if (!title || !message) {
            return res.status(400).json({ 
                error: 'title and message are required',
                timestamp: new Date().toISOString()
            });
        }

        // Verify status page belongs to user
        const [statusPages] = await db.query(
            'SELECT id FROM status_pages WHERE id = ? AND user_id = ?',
            [req.params.id, req.user.id]
        );

        if (statusPages.length === 0) {
            return res.status(404).json({ 
                error: 'Status page not found',
                timestamp: new Date().toISOString()
            });
        }

        const incidentId = uuidv4();
        await db.query(
            `INSERT INTO incidents (id, status_page_id, title, status, severity, message, affected_servers)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [incidentId, req.params.id, title, status || 'investigating', 
             severity || 'minor', message, JSON.stringify(affected_servers || [])]
        );

        // Create initial update
        const updateId = uuidv4();
        await db.query(
            'INSERT INTO incident_updates (id, incident_id, status, message) VALUES (?, ?, ?, ?)',
            [updateId, incidentId, status || 'investigating', message]
        );

        res.status(201).json({
            incident: {
                id: incidentId,
                status_page_id: req.params.id,
                title,
                status: status || 'investigating',
                severity: severity || 'minor',
                message,
                affected_servers: affected_servers || [],
                created_at: new Date().toISOString()
            },
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        console.error('Create incident error:', error);
        res.status(500).json({ 
            error: 'Failed to create incident',
            timestamp: new Date().toISOString()
        });
    }
});

// Update incident
router.patch('/incidents/:id', async (req, res) => {
    try {
        const { status, severity, title } = req.body;

        // Verify incident belongs to user's status page
        const [incidents] = await db.query(
            `SELECT i.id, i.status_page_id 
             FROM incidents i
             JOIN status_pages sp ON i.status_page_id = sp.id
             WHERE i.id = ? AND sp.user_id = ?`,
            [req.params.id, req.user.id]
        );

        if (incidents.length === 0) {
            return res.status(404).json({ 
                error: 'Incident not found',
                timestamp: new Date().toISOString()
            });
        }

        const updates = [];
        const values = [];

        if (title !== undefined) {
            updates.push('title = ?');
            values.push(title);
        }

        if (status !== undefined) {
            updates.push('status = ?');
            values.push(status);
            
            // If resolved, set resolved_at
            if (status === 'resolved') {
                updates.push('resolved_at = NOW()');
            }
        }

        if (severity !== undefined) {
            updates.push('severity = ?');
            values.push(severity);
        }

        if (updates.length === 0) {
            return res.status(400).json({ 
                error: 'No fields to update',
                timestamp: new Date().toISOString()
            });
        }

        values.push(req.params.id);

        await db.query(
            `UPDATE incidents SET ${updates.join(', ')} WHERE id = ?`,
            values
        );

        res.json({
            message: 'Incident updated',
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        console.error('Update incident error:', error);
        res.status(500).json({ 
            error: 'Failed to update incident',
            timestamp: new Date().toISOString()
        });
    }
});

// Add incident update
router.post('/incidents/:id/updates', async (req, res) => {
    try {
        const { status, message } = req.body;

        if (!message) {
            return res.status(400).json({ 
                error: 'message is required',
                timestamp: new Date().toISOString()
            });
        }

        // Verify incident belongs to user's status page
        const [incidents] = await db.query(
            `SELECT i.id 
             FROM incidents i
             JOIN status_pages sp ON i.status_page_id = sp.id
             WHERE i.id = ? AND sp.user_id = ?`,
            [req.params.id, req.user.id]
        );

        if (incidents.length === 0) {
            return res.status(404).json({ 
                error: 'Incident not found',
                timestamp: new Date().toISOString()
            });
        }

        const updateId = uuidv4();
        await db.query(
            'INSERT INTO incident_updates (id, incident_id, status, message) VALUES (?, ?, ?, ?)',
            [updateId, req.params.id, status || null, message]
        );

        // Update incident status if provided
        if (status) {
            const updates = ['status = ?'];
            const values = [status];
            
            if (status === 'resolved') {
                updates.push('resolved_at = NOW()');
            }
            
            values.push(req.params.id);
            
            await db.query(
                `UPDATE incidents SET ${updates.join(', ')} WHERE id = ?`,
                values
            );
        }

        res.status(201).json({
            update: {
                id: updateId,
                incident_id: req.params.id,
                status,
                message,
                created_at: new Date().toISOString()
            },
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        console.error('Add incident update error:', error);
        res.status(500).json({ 
            error: 'Failed to add incident update',
            timestamp: new Date().toISOString()
        });
    }
});

module.exports = router;

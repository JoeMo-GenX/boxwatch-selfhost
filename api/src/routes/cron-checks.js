const express = require('express');
const { randomUUID } = require('crypto');
const db = require('../config/database');
const authMiddleware = require('../middleware/auth');
const { getCronCheckLimit } = require('../utils/planLimits');

const router = express.Router();

router.use(authMiddleware);

async function validateCheckPayload(body, userId, isUpdate = false) {
  const errs = [];
  const has = (k) => Object.prototype.hasOwnProperty.call(body, k);

  if (has('name') || !isUpdate) {
    if (typeof body.name !== 'string' || body.name.trim().length < 1 || body.name.length > 100) {
      errs.push({ field: 'name', reason: 'must be 1-100 chars' });
    }
  }
  if (has('interval_seconds') || !isUpdate) {
    const v = Number(body.interval_seconds);
    if (!Number.isInteger(v) || v < 60 || v > 7_776_000) {
      errs.push({ field: 'interval_seconds', reason: 'integer 60..7776000' });
    }
  }
  if (has('grace_seconds')) {
    const g = Number(body.grace_seconds);
    const i = Number(body.interval_seconds);
    if (!Number.isInteger(g) || g < 0) {
      errs.push({ field: 'grace_seconds', reason: 'integer >= 0' });
    } else if (Number.isInteger(i) && g > Math.floor(i / 2)) {
      errs.push({ field: 'grace_seconds', reason: 'max is floor(interval_seconds/2)' });
    }
  }
  if (has('max_duration_seconds') && body.max_duration_seconds !== null) {
    const md = Number(body.max_duration_seconds);
    const i = Number(body.interval_seconds);
    if (!Number.isInteger(md) || md < 1) {
      errs.push({ field: 'max_duration_seconds', reason: 'integer >= 1 or null' });
    } else if (Number.isInteger(i) && md >= i) {
      errs.push({ field: 'max_duration_seconds', reason: 'must be < interval_seconds' });
    }
  }
  if (has('server_id') && body.server_id !== null) {
    const [[row]] = await db.query(
      'SELECT id FROM servers WHERE id = ? AND user_id = ?',
      [body.server_id, userId]
    );
    if (!row) errs.push({ field: 'server_id', reason: 'not found / not owned' });
  }
  if (has('alert_on_long') && body.alert_on_long &&
      !body.max_duration_seconds &&
      !has('max_duration_seconds')) {
    errs.push({ field: 'alert_on_long', reason: 'requires max_duration_seconds' });
  }

  return errs;
}

router.get('/', async (req, res) => {
  try {
    const [checks] = await db.query(
      `SELECT c.*, s.hostname AS server_hostname
       FROM cron_checks c
       LEFT JOIN servers s ON s.id = c.server_id
       WHERE c.user_id = ?
       ORDER BY c.created_at DESC`,
      [req.user.id]
    );
    const limit = getCronCheckLimit(req.user.plan);
    res.json({
      checks,
      plan_limit: limit,
      current_count: checks.length,
      plan: req.user.plan,
    });
  } catch (err) {
    console.error('[cron-checks GET]', err);
    res.status(500).json({ error: 'internal_error' });
  }
});

router.post('/', async (req, res) => {
  try {
    const limit = getCronCheckLimit(req.user.plan);
    if (limit !== null) {
      const [[{ count }]] = await db.query(
        'SELECT COUNT(*) AS count FROM cron_checks WHERE user_id = ?',
        [req.user.id]
      );
      if (count >= limit) {
        return res.status(402).json({
          error: 'plan_limit_reached',
          current: count,
          limit,
          plan: req.user.plan,
        });
      }
    }

    const errs = await validateCheckPayload(req.body || {}, req.user.id, false);
    if (errs.length > 0) {
      return res.status(400).json({ error: 'validation_failed', issues: errs });
    }
    const {
      name, server_id = null, interval_seconds,
      grace_seconds = 300, max_duration_seconds = null,
      alert_on_missed = 1, alert_on_fail = 1,
      alert_on_stuck = 1, alert_on_long = 0,
    } = req.body;

    const slug = randomUUID();
    const conn = await db.getConnection();
    let result;
    try {
      await conn.beginTransaction();
      if (limit !== null) {
        const [[{ count }]] = await conn.query(
          'SELECT COUNT(*) AS count FROM cron_checks WHERE user_id = ? FOR UPDATE',
          [req.user.id]
        );
        if (count >= limit) {
          await conn.rollback();
          return res.status(402).json({ error: 'plan_limit_reached', current: count, limit, plan: req.user.plan });
        }
      }
      [result] = await conn.query(
        `INSERT INTO cron_checks
       (user_id, server_id, name, slug, interval_seconds, grace_seconds,
        max_duration_seconds, alert_on_missed, alert_on_fail, alert_on_stuck, alert_on_long)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          req.user.id, server_id, name, slug,
          interval_seconds, grace_seconds, max_duration_seconds,
          alert_on_missed ? 1 : 0,
          alert_on_fail ? 1 : 0,
          alert_on_stuck ? 1 : 0,
          alert_on_long ? 1 : 0,
        ]
      );
      await conn.commit();
    } catch (txErr) {
      try { await conn.rollback(); } catch (_) {}
      throw txErr;
    } finally {
      conn.release();
    }

    const [[check]] = await db.query(
      'SELECT * FROM cron_checks WHERE id = ?',
      [result.insertId]
    );
    res.status(201).json({ check, ping_urls: buildPingUrls(check.slug) });
  } catch (err) {
    console.error('[cron-checks POST]', err);
    res.status(500).json({ error: 'internal_error' });
  }
});

router.get('/:id', async (req, res) => {
  try {
    const [[check]] = await db.query(
      `SELECT c.*, s.hostname AS server_hostname
       FROM cron_checks c
       LEFT JOIN servers s ON s.id = c.server_id
       WHERE c.id = ? AND c.user_id = ?`,
      [req.params.id, req.user.id]
    );
    if (!check) return res.status(404).json({ error: 'not_found' });

    const offset = Math.max(0, parseInt(req.query.pings_offset || '0', 10));
    const [pings] = await db.query(
      `SELECT * FROM cron_pings
       WHERE check_id = ?
       ORDER BY received_at DESC
       LIMIT 25 OFFSET ?`,
      [check.id, offset]
    );
    const [[{ pings_total }]] = await db.query(
      'SELECT COUNT(*) AS pings_total FROM cron_pings WHERE check_id = ?',
      [check.id]
    );
    res.json({
      check,
      ping_urls: buildPingUrls(check.slug),
      pings,
      pings_total,
    });
  } catch (err) {
    console.error('[cron-checks GET id]', err);
    res.status(500).json({ error: 'internal_error' });
  }
});

router.put('/:id', async (req, res) => {
  try {
    const allowed = [
      'name', 'server_id', 'interval_seconds', 'grace_seconds',
      'max_duration_seconds', 'enabled',
      'alert_on_missed', 'alert_on_fail', 'alert_on_stuck', 'alert_on_long',
    ];
    const updates = [];
    const params = [];
    for (const key of allowed) {
      if (Object.prototype.hasOwnProperty.call(req.body || {}, key)) {
        updates.push(`${key} = ?`);
        params.push(req.body[key]);
      }
    }
    if (updates.length === 0) {
      return res.status(400).json({
        error: 'validation_failed',
        reason: 'no updatable fields',
      });
    }
    const errs = await validateCheckPayload(req.body || {}, req.user.id, true);
    if (errs.length > 0) {
      return res.status(400).json({ error: 'validation_failed', issues: errs });
    }
    params.push(req.params.id, req.user.id);
    const [result] = await db.query(
      `UPDATE cron_checks SET ${updates.join(', ')}
       WHERE id = ? AND user_id = ?`,
      params
    );
    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'not_found' });
    }
    const [[check]] = await db.query(
      'SELECT * FROM cron_checks WHERE id = ?',
      [req.params.id]
    );
    res.json({ check });
  } catch (err) {
    console.error('[cron-checks PUT]', err);
    res.status(500).json({ error: 'internal_error' });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    const [result] = await db.query(
      'DELETE FROM cron_checks WHERE id = ? AND user_id = ?',
      [req.params.id, req.user.id]
    );
    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'not_found' });
    }
    res.json({ ok: true });
  } catch (err) {
    console.error('[cron-checks DELETE]', err);
    res.status(500).json({ error: 'internal_error' });
  }
});

function buildPingUrls(slug) {
  const base = `${process.env.APP_URL}/api`;
  return {
    success: `${base}/ping/${slug}`,
    start: `${base}/ping/${slug}/start`,
    fail: `${base}/ping/${slug}/fail`,
  };
}

module.exports = router;

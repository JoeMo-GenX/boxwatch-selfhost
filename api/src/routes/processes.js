const express = require('express');
const db = require('../config/database');
const authMiddleware = require('../middleware/auth');
const { getProcessLimit } = require('../utils/planLimits');

const router = express.Router({ mergeParams: true });

router.use(authMiddleware);

// Reject these in process names because they're going into a line-delimited cache file
// the agent reads, then into shell variables passed to `pgrep -x` and `ps`.
const FORBIDDEN_CHARS = /[\s;|&$`\\"'<>(){}]/;

function validateProcessPayload(body, isUpdate = false) {
  const errs = [];
  const has = (k) => Object.prototype.hasOwnProperty.call(body, k);

  if (has('process_name') || !isUpdate) {
    const n = (body.process_name || '').toString();
    if (n.length < 1 || n.length > 100) {
      errs.push({ field: 'process_name', reason: 'must be 1-100 chars' });
    } else if (FORBIDDEN_CHARS.test(n) || n.includes('\n')) {
      errs.push({ field: 'process_name', reason: 'cannot contain whitespace, newlines, or shell metacharacters' });
    }
  }
  if (has('cpu_threshold_pct')) {
    const v = Number(body.cpu_threshold_pct);
    if (!Number.isFinite(v) || v < 0.01 || v > 100) {
      errs.push({ field: 'cpu_threshold_pct', reason: 'must be 0.01..100' });
    }
  }
  if (has('memory_threshold_pct')) {
    const v = Number(body.memory_threshold_pct);
    if (!Number.isFinite(v) || v < 0.01 || v > 100) {
      errs.push({ field: 'memory_threshold_pct', reason: 'must be 0.01..100' });
    }
  }
  return errs;
}

async function loadServer(req, res) {
  const [[server]] = await db.query(
    'SELECT id, user_id, hostname, last_agent_version FROM servers WHERE id = ? AND user_id = ?',
    [req.params.id, req.user.id]
  );
  if (!server) {
    res.status(404).json({ error: 'server_not_found' });
    return null;
  }
  return server;
}

function computeStatus(row) {
  if (row.enabled === 0) return 'paused';
  if (row.last_sample_at === null) return 'pending';
  if (row.last_count === 0) return 'down';
  if (row.last_count > 0 && row.alerted_state !== null) return 'alerting';
  return 'up';
}

// GET /servers/:id/processes
router.get('/', async (req, res) => {
  try {
    const server = await loadServer(req, res);
    if (!server) return;

    const [rows] = await db.query(
      'SELECT * FROM watched_processes WHERE server_id = ? ORDER BY process_name',
      [server.id]
    );
    const processes = rows.map((r) => ({ ...r, status: computeStatus(r) }));

    const limit = getProcessLimit(req.user.plan);
    res.json({
      processes,
      plan_limit: limit,
      current_count: processes.length,
      plan: req.user.plan,
      server: { id: server.id, hostname: server.hostname, last_agent_version: server.last_agent_version },
    });
  } catch (err) {
    console.error('[processes GET]', err);
    res.status(500).json({ error: 'internal_error' });
  }
});

// POST /servers/:id/processes
router.post('/', async (req, res) => {
  try {
    const server = await loadServer(req, res);
    if (!server) return;

    const errs = validateProcessPayload(req.body || {}, false);
    if (errs.length > 0) return res.status(400).json({ error: 'validation_failed', issues: errs });

    const limit = getProcessLimit(req.user.plan);
    if (limit !== null) {
      const [[{ count }]] = await db.query(
        'SELECT COUNT(*) AS count FROM watched_processes WHERE server_id = ?',
        [server.id]
      );
      if (count >= limit) {
        return res.status(402).json({
          error: 'plan_limit_reached',
          current: count, limit, plan: req.user.plan, scope: 'per_server',
        });
      }
    }

    const {
      process_name,
      enabled = 1,
      alert_on_down = 1, alert_on_restart = 0,
      alert_on_cpu = 0, alert_on_memory = 0,
      cpu_threshold_pct = 50, memory_threshold_pct = 25,
    } = req.body;

    const conn = await db.getConnection();
    try {
      await conn.beginTransaction();
      if (limit !== null) {
        const [[{ count }]] = await conn.query(
          'SELECT COUNT(*) AS count FROM watched_processes WHERE server_id = ? FOR UPDATE',
          [server.id]
        );
        if (count >= limit) {
          await conn.rollback();
          return res.status(402).json({ error: 'plan_limit_reached', current: count, limit, plan: req.user.plan, scope: 'per_server' });
        }
      }
      const [result] = await conn.query(
        `INSERT INTO watched_processes
         (server_id, user_id, process_name, enabled,
          alert_on_down, alert_on_restart, alert_on_cpu, alert_on_memory,
          cpu_threshold_pct, memory_threshold_pct)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          server.id, req.user.id, process_name.trim(), enabled ? 1 : 0,
          alert_on_down ? 1 : 0, alert_on_restart ? 1 : 0,
          alert_on_cpu ? 1 : 0, alert_on_memory ? 1 : 0,
          cpu_threshold_pct, memory_threshold_pct,
        ]
      );
      await conn.commit();
      const [[row]] = await db.query('SELECT * FROM watched_processes WHERE id = ?', [result.insertId]);
      res.status(201).json({ process: { ...row, status: computeStatus(row) } });
    } catch (err) {
      try { await conn.rollback(); } catch (_) {}
      if (err.code === 'ER_DUP_ENTRY') {
        return res.status(409).json({ error: 'duplicate_process', process_name: process_name.trim() });
      }
      throw err;
    } finally {
      conn.release();
    }
  } catch (err) {
    console.error('[processes POST]', err);
    res.status(500).json({ error: 'internal_error' });
  }
});

// GET /servers/:id/processes/:procId
router.get('/:procId', async (req, res) => {
  try {
    const server = await loadServer(req, res);
    if (!server) return;
    const [[row]] = await db.query(
      'SELECT * FROM watched_processes WHERE id = ? AND server_id = ?',
      [req.params.procId, server.id]
    );
    if (!row) return res.status(404).json({ error: 'not_found' });

    const [samples] = await db.query(
      `SELECT * FROM process_samples
       WHERE watched_process_id = ?
       ORDER BY recorded_at DESC LIMIT 100`,
      [row.id]
    );
    const [[{ samples_total }]] = await db.query(
      'SELECT COUNT(*) AS samples_total FROM process_samples WHERE watched_process_id = ?',
      [row.id]
    );

    const [restartRows] = await db.query(
      `SELECT oldest_start_unix FROM process_samples
       WHERE watched_process_id = ? AND recorded_at >= NOW() - INTERVAL 24 HOUR
       ORDER BY recorded_at ASC`,
      [row.id]
    );
    let recentRestarts = 0;
    let prev = null;
    for (const r of restartRows) {
      if (prev !== null && r.oldest_start_unix > prev && r.oldest_start_unix > 0) recentRestarts++;
      prev = r.oldest_start_unix;
    }

    res.json({
      process: { ...row, status: computeStatus(row) },
      samples,
      samples_total,
      recent_restarts: recentRestarts,
    });
  } catch (err) {
    console.error('[processes GET id]', err);
    res.status(500).json({ error: 'internal_error' });
  }
});

// PUT /servers/:id/processes/:procId
router.put('/:procId', async (req, res) => {
  try {
    const server = await loadServer(req, res);
    if (!server) return;

    const errs = validateProcessPayload(req.body || {}, true);
    if (errs.length > 0) return res.status(400).json({ error: 'validation_failed', issues: errs });

    const allowed = [
      'process_name', 'enabled',
      'alert_on_down', 'alert_on_restart', 'alert_on_cpu', 'alert_on_memory',
      'cpu_threshold_pct', 'memory_threshold_pct',
    ];
    const updates = [];
    const params = [];
    for (const key of allowed) {
      if (Object.prototype.hasOwnProperty.call(req.body || {}, key)) {
        updates.push(`${key} = ?`);
        params.push(key === 'process_name' ? req.body[key].toString().trim() : req.body[key]);
      }
    }
    if (updates.length === 0) {
      return res.status(400).json({ error: 'validation_failed', reason: 'no updatable fields' });
    }
    params.push(req.params.procId, server.id);

    try {
      const [result] = await db.query(
        `UPDATE watched_processes SET ${updates.join(', ')} WHERE id = ? AND server_id = ?`,
        params
      );
      if (result.affectedRows === 0) return res.status(404).json({ error: 'not_found' });
      const [[row]] = await db.query('SELECT * FROM watched_processes WHERE id = ?', [req.params.procId]);
      res.json({ process: { ...row, status: computeStatus(row) } });
    } catch (err) {
      if (err.code === 'ER_DUP_ENTRY') {
        return res.status(409).json({ error: 'duplicate_process' });
      }
      throw err;
    }
  } catch (err) {
    console.error('[processes PUT]', err);
    res.status(500).json({ error: 'internal_error' });
  }
});

// DELETE /servers/:id/processes/:procId
router.delete('/:procId', async (req, res) => {
  try {
    const server = await loadServer(req, res);
    if (!server) return;
    const [result] = await db.query(
      'DELETE FROM watched_processes WHERE id = ? AND server_id = ?',
      [req.params.procId, server.id]
    );
    if (result.affectedRows === 0) return res.status(404).json({ error: 'not_found' });
    res.json({ ok: true });
  } catch (err) {
    console.error('[processes DELETE]', err);
    res.status(500).json({ error: 'internal_error' });
  }
});

module.exports = router;

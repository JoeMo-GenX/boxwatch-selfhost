const express = require("express");
const db = require("../config/database");
const authMiddleware = require("../middleware/auth");
const { getUptimeCheckLimit } = require("../utils/planLimits");

const router = express.Router();
router.use(authMiddleware);

// === Validation ===

const FORBIDDEN_HOST_CHARS = /[\s;|&$`\\"'<>(){}]/;

function validateStatusCodes(s) {
  if (!s) return null;
  const parts = s.split(",").map(x => x.trim());
  for (const p of parts) {
    if (p.includes("-")) {
      const [lo, hi] = p.split("-").map(Number);
      if (!Number.isInteger(lo) || !Number.isInteger(hi)) return "invalid range";
      if (lo < 100 || hi > 599 || lo > hi) return "codes must be 100-599 and ordered";
    } else {
      const n = Number(p);
      if (!Number.isInteger(n) || n < 100 || n > 599) return "each code must be 100-599";
    }
  }
  return null;
}

function validateUptimeCheckPayload(body, isUpdate = false) {
  const errs = [];
  const has = (k) => Object.prototype.hasOwnProperty.call(body, k);

  if (has("name") || !isUpdate) {
    const n = (body.name || "").toString().trim();
    if (n.length < 1 || n.length > 100) errs.push({ field: "name", reason: "must be 1-100 chars" });
  }
  if (has("check_type") || !isUpdate) {
    if (!["http", "tcp", "tls_expiry"].includes(body.check_type)) {
      errs.push({ field: "check_type", reason: "must be http, tcp, or tls_expiry" });
    }
  }
  if (has("target") || !isUpdate) {
    const t = (body.target || "").toString();
    const ct = body.check_type;
    if (ct === "http") {
      if (!/^https?:\/\/[^\s]+$/.test(t) || t.length > 500) {
        errs.push({ field: "target", reason: "must be valid http:// or https:// URL" });
      }
    } else if (ct === "tcp" || ct === "tls_expiry") {
      const m = t.match(/^([^:\s]+):(\d+)$/);
      if (!m || FORBIDDEN_HOST_CHARS.test(m[1])) {
        errs.push({ field: "target", reason: "must be host:port (e.g., example.com:443)" });
      } else {
        const port = Number(m[2]);
        if (port < 1 || port > 65535) errs.push({ field: "target", reason: "port must be 1-65535" });
      }
    }
  }
  if (has("expected_status_codes") && body.expected_status_codes) {
    const err = validateStatusCodes(body.expected_status_codes);
    if (err) errs.push({ field: "expected_status_codes", reason: err });
  }
  if (has("max_latency_ms") && body.max_latency_ms != null) {
    const v = Number(body.max_latency_ms);
    if (!Number.isInteger(v) || v < 1 || v > 60000) errs.push({ field: "max_latency_ms", reason: "integer 1-60000" });
  }
  if (has("body_contains") && body.body_contains != null && body.body_contains !== "") {
    const s = body.body_contains.toString();
    if (s.length > 500 || /[\x00-\x1f]/.test(s)) errs.push({ field: "body_contains", reason: "max 500 chars, no control chars" });
  }
  if (has("tls_warn_days_before_expiry")) {
    const v = Number(body.tls_warn_days_before_expiry);
    if (!Number.isInteger(v) || v < 1 || v > 365) errs.push({ field: "tls_warn_days_before_expiry", reason: "integer 1-365" });
  }
  if (has("timeout_seconds")) {
    const v = Number(body.timeout_seconds);
    if (!Number.isInteger(v) || v < 1 || v > 60) errs.push({ field: "timeout_seconds", reason: "integer 1-60" });
  }
  return errs;
}

function computeProbeServersStatus(check) {
  if (check.enabled === 0) return "paused";
  return check.last_status;
}

// === GET /uptime-checks ===
router.get("/", async (req, res) => {
  try {
    const [checks] = await db.query(
      `SELECT c.*, COUNT(p.server_id) AS probe_count
       FROM uptime_checks c
       LEFT JOIN uptime_check_probes p ON p.check_id = c.id
       WHERE c.user_id = ?
       GROUP BY c.id
       ORDER BY c.created_at DESC`,
      [req.user.id]
    );

    for (const c of checks) {
      const [probes] = await db.query(
        `SELECT p.server_id AS id, s.hostname
         FROM uptime_check_probes p
         JOIN servers s ON s.id = p.server_id
         WHERE p.check_id = ?`,
        [c.id]
      );
      c.probe_servers = probes;
    }

    const limit = getUptimeCheckLimit(req.user.plan);
    res.json({
      checks,
      plan_limit: limit,
      current_count: checks.length,
      plan: req.user.plan,
    });
  } catch (err) {
    console.error("[uptime-checks GET]", err);
    res.status(500).json({ error: "internal_error" });
  }
});

// === POST /uptime-checks ===
router.post("/", async (req, res) => {
  try {
    const errs = validateUptimeCheckPayload(req.body || {}, false);
    if (errs.length > 0) return res.status(400).json({ error: "validation_failed", issues: errs });

    const probeServerIds = Array.isArray(req.body.probe_server_ids) ? req.body.probe_server_ids : [];
    if (probeServerIds.length < 1 || probeServerIds.length > 100) {
      return res.status(400).json({ error: "validation_failed", issues: [{ field: "probe_server_ids", reason: "must have 1-100 entries" }] });
    }

    const placeholders = probeServerIds.map(() => "?").join(",");
    const [owned] = await db.query(
      `SELECT id FROM servers WHERE user_id = ? AND id IN (${placeholders})`,
      [req.user.id, ...probeServerIds]
    );
    if (owned.length !== probeServerIds.length) {
      return res.status(400).json({ error: "validation_failed", issues: [{ field: "probe_server_ids", reason: "one or more servers not owned by user" }] });
    }

    const limit = getUptimeCheckLimit(req.user.plan);
    if (limit !== null) {
      const [[{ count }]] = await db.query(
        "SELECT COUNT(*) AS count FROM uptime_checks WHERE user_id = ?",
        [req.user.id]
      );
      if (count >= limit) {
        return res.status(402).json({
          error: "plan_limit_reached",
          current: count, limit, plan: req.user.plan,
        });
      }
    }

    const {
      name, check_type, target,
      expected_status_codes = null, max_latency_ms = null, body_contains = null,
      follow_redirects = 1, tls_warn_days_before_expiry = 14, timeout_seconds = 10,
      alert_on_down = 1, alert_on_recovery = 0, alert_on_cert_expiry = 1,
    } = req.body;

    const conn = await db.getConnection();
    let checkId;
    try {
      await conn.beginTransaction();
      if (limit !== null) {
        const [[{ count }]] = await conn.query(
          "SELECT COUNT(*) AS count FROM uptime_checks WHERE user_id = ? FOR UPDATE",
          [req.user.id]
        );
        if (count >= limit) {
          await conn.rollback();
          return res.status(402).json({ error: "plan_limit_reached", current: count, limit, plan: req.user.plan });
        }
      }
      const [result] = await conn.query(
        `INSERT INTO uptime_checks
       (user_id, name, check_type, target,
        expected_status_codes, max_latency_ms, body_contains, follow_redirects,
        tls_warn_days_before_expiry, timeout_seconds,
        alert_on_down, alert_on_recovery, alert_on_cert_expiry)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          req.user.id, name.trim(), check_type, target.trim(),
          expected_status_codes || null,
          max_latency_ms != null ? Number(max_latency_ms) : null,
          body_contains || null,
          follow_redirects ? 1 : 0,
          Number(tls_warn_days_before_expiry),
          Number(timeout_seconds),
          alert_on_down ? 1 : 0, alert_on_recovery ? 1 : 0, alert_on_cert_expiry ? 1 : 0,
        ]
      );
      checkId = result.insertId;
      for (const sid of probeServerIds) {
        await conn.query("INSERT INTO uptime_check_probes (check_id, server_id) VALUES (?, ?)", [checkId, sid]);
      }
      await conn.commit();
    } catch (txErr) {
      try { await conn.rollback(); } catch (_) {}
      throw txErr;
    } finally {
      conn.release();
    }

    const [[check]] = await db.query("SELECT * FROM uptime_checks WHERE id = ?", [checkId]);
    res.status(201).json({ check: { ...check, status: computeProbeServersStatus(check) }, probe_server_ids: probeServerIds });
  } catch (err) {
    console.error("[uptime-checks POST]", err);
    res.status(500).json({ error: "internal_error" });
  }
});

// === GET /uptime-checks/:id ===
router.get("/:id", async (req, res) => {
  try {
    const [[check]] = await db.query(
      "SELECT * FROM uptime_checks WHERE id = ? AND user_id = ?",
      [req.params.id, req.user.id]
    );
    if (!check) return res.status(404).json({ error: "not_found" });

    const [probes] = await db.query(
      `SELECT p.server_id, s.hostname, p.last_result_at, p.last_ok
       FROM uptime_check_probes p
       JOIN servers s ON s.id = p.server_id
       WHERE p.check_id = ?`,
      [check.id]
    );
    const perProbeLatest = [];
    for (const p of probes) {
      const [latest] = await db.query(
        `SELECT executed_at, ok, status_code, latency_ms, error_kind, error_message
         FROM uptime_probe_results
         WHERE check_id = ? AND server_id = ?
         ORDER BY executed_at DESC LIMIT 1`,
        [check.id, p.server_id]
      );
      perProbeLatest.push({
        server_id: p.server_id,
        hostname: p.hostname,
        ...(latest[0] || {}),
      });
    }

    const [recentResults] = await db.query(
      `SELECT r.*, s.hostname
       FROM uptime_probe_results r
       JOIN servers s ON s.id = r.server_id
       WHERE r.check_id = ?
       ORDER BY r.executed_at DESC LIMIT 100`,
      [check.id]
    );

    const [[uptimeRow]] = await db.query(
      `SELECT
         COUNT(*) AS total_results,
         SUM(CASE WHEN ok = 1 THEN 1 ELSE 0 END) AS up_results
       FROM uptime_probe_results
       WHERE check_id = ? AND executed_at >= NOW() - INTERVAL 24 HOUR`,
      [check.id]
    );
    const total24h = Number(uptimeRow.total_results) || 0;
    const up24h = Number(uptimeRow.up_results) || 0;
    const uptime_pct_24h = total24h === 0 ? null : Math.round((up24h / total24h) * 10000) / 100;

    res.json({
      check: { ...check, status: computeProbeServersStatus(check) },
      probe_servers: probes.map(p => ({ id: p.server_id, hostname: p.hostname })),
      per_probe_latest: perProbeLatest,
      recent_results: recentResults,
      uptime_pct_24h,
    });
  } catch (err) {
    console.error("[uptime-checks GET id]", err);
    res.status(500).json({ error: "internal_error" });
  }
});

// === PUT /uptime-checks/:id ===
router.put("/:id", async (req, res) => {
  try {
    const [[existing]] = await db.query(
      "SELECT id FROM uptime_checks WHERE id = ? AND user_id = ?",
      [req.params.id, req.user.id]
    );
    if (!existing) return res.status(404).json({ error: "not_found" });

    const errs = validateUptimeCheckPayload(req.body || {}, true);
    if (errs.length > 0) return res.status(400).json({ error: "validation_failed", issues: errs });

    const allowed = [
      "name", "target", "enabled", "timeout_seconds",
      "expected_status_codes", "max_latency_ms", "body_contains", "follow_redirects",
      "tls_warn_days_before_expiry",
      "alert_on_down", "alert_on_recovery", "alert_on_cert_expiry",
    ];
    const updates = [];
    const params = [];
    for (const key of allowed) {
      if (Object.prototype.hasOwnProperty.call(req.body || {}, key)) {
        updates.push(`${key} = ?`);
        params.push(req.body[key]);
      }
    }

    if (updates.length > 0) {
      params.push(req.params.id);
      await db.query(`UPDATE uptime_checks SET ${updates.join(", ")} WHERE id = ?`, params);
    }

    if (Array.isArray(req.body.probe_server_ids)) {
      const newIds = req.body.probe_server_ids;
      if (newIds.length < 1) {
        return res.status(400).json({ error: "validation_failed", issues: [{ field: "probe_server_ids", reason: "at least 1 required" }] });
      }
      const placeholders = newIds.map(() => "?").join(",");
      const [owned] = await db.query(
        `SELECT id FROM servers WHERE user_id = ? AND id IN (${placeholders})`,
        [req.user.id, ...newIds]
      );
      if (owned.length !== newIds.length) {
        return res.status(400).json({ error: "validation_failed", issues: [{ field: "probe_server_ids", reason: "one or more servers not owned" }] });
      }
      const newIdsPh = newIds.map(() => "?").join(",");
      await db.query(
        `DELETE FROM uptime_check_probes WHERE check_id = ? AND server_id NOT IN (${newIdsPh})`,
        [req.params.id, ...newIds]
      );
      for (const sid of newIds) {
        await db.query(
          "INSERT IGNORE INTO uptime_check_probes (check_id, server_id) VALUES (?, ?)",
          [req.params.id, sid]
        );
      }
    }

    const [[check]] = await db.query("SELECT * FROM uptime_checks WHERE id = ?", [req.params.id]);
    res.json({ check: { ...check, status: computeProbeServersStatus(check) } });
  } catch (err) {
    console.error("[uptime-checks PUT]", err);
    res.status(500).json({ error: "internal_error" });
  }
});

// === DELETE /uptime-checks/:id ===
router.delete("/:id", async (req, res) => {
  try {
    const [result] = await db.query(
      "DELETE FROM uptime_checks WHERE id = ? AND user_id = ?",
      [req.params.id, req.user.id]
    );
    if (result.affectedRows === 0) return res.status(404).json({ error: "not_found" });
    res.json({ ok: true });
  } catch (err) {
    console.error("[uptime-checks DELETE]", err);
    res.status(500).json({ error: "internal_error" });
  }
});

module.exports = router;

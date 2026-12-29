const jwt = require('jsonwebtoken');
const { hashKey } = require('../utils/keys');

// Pure-ish, dependency-injected so it is unit-testable without a real DB/JWT.
// Returns { user, authType, keyId } on success, or null on failure.
//   deps.queryFullKey(token)      -> { id, user_id, plan, bonus_servers } | null
//   deps.verifyJwt(token)         -> decoded payload (throws on invalid)
//   deps.queryUser(id)            -> { plan, bonus_servers } | null
async function resolveUser(token, deps) {
  if (!token) return null;

  const keyRow = await deps.queryFullKey(token);
  if (keyRow) {
    return {
      user: { id: keyRow.user_id, plan: keyRow.plan, bonus_servers: keyRow.bonus_servers || 0 },
      authType: 'full',
      keyId: keyRow.id,
    };
  }

  let decoded;
  try {
    decoded = deps.verifyJwt(token);
  } catch (e) {
    return null;
  }
  const userRow = await deps.queryUser(decoded.id);
  if (!userRow) return null;
  return {
    user: { ...decoded, plan: userRow.plan, bonus_servers: userRow.bonus_servers || 0 },
    authType: 'jwt',
  };
}

// Real dependency wiring against the live DB + JWT.
const liveDeps = {
  async queryFullKey(token) {
    const db = require('../config/database');
    const [rows] = await db.query(
      'SELECT ak.id, ak.user_id, u.plan, u.bonus_servers FROM api_keys ak JOIN users u ON ak.user_id = u.id WHERE ak.key_hash = ? AND ak.scope = "full" LIMIT 1',
      [hashKey(token)]
    );
    return rows && rows.length ? rows[0] : null;
  },
  verifyJwt(token) {
    return jwt.verify(token, process.env.JWT_SECRET);
  },
  async queryUser(id) {
    const db = require('../config/database');
    const [rows] = await db.query('SELECT plan, bonus_servers FROM users WHERE id = ?', [id]);
    return rows && rows.length ? rows[0] : null;
  },
};

async function apiOrJwtAuth(req, res, next) {
  const hdr = req.headers.authorization || '';
  const token = hdr.startsWith('Bearer ') ? hdr.slice(7) : (req.headers['x-api-key'] || '');
  if (!token) {
    return res.status(401).json({ error: { code: 'unauthorized', message: 'Missing credentials' } });
  }
  try {
    const result = await resolveUser(token, liveDeps);
    if (!result) {
      return res.status(401).json({ error: { code: 'unauthorized', message: 'Invalid credentials' } });
    }
    req.user = result.user;
    req.authType = result.authType;
    // Bridge: the existing routers re-run their own JWT-only authMiddleware
    // internally (router.use(authMiddleware)). Hand them a short-lived JWT for
    // this user so an API-key request authenticates downstream too.
    const forwardJwt = jwt.sign({ id: result.user.id }, process.env.JWT_SECRET, { expiresIn: '5m' });
    req.headers.authorization = 'Bearer ' + forwardJwt;
    if (result.authType === 'full' && result.keyId) {
      const db = require('../config/database');
      db.query('UPDATE api_keys SET last_used = NOW() WHERE id = ?', [result.keyId]).catch(() => {});
    }
    return next();
  } catch (err) {
    console.error('apiOrJwtAuth error:', err.message);
    return res.status(500).json({ error: { code: 'server_error', message: 'Authentication error' } });
  }
}

module.exports = apiOrJwtAuth;
module.exports.resolveUser = resolveUser;

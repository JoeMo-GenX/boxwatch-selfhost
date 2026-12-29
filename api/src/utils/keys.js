const crypto = require('crypto');

// API keys are never stored as plain text. We keep a SHA-256 hash for lookups,
// plus an AES-256-GCM encrypted copy so Settings can show the key to its owner.
function secret() {
    const value = process.env.KEY_ENC_SECRET;
    if (!value || value.length < 32) {
        throw new Error('KEY_ENC_SECRET must be set to at least 32 characters');
    }
    return crypto.createHash('sha256').update(value).digest();
}

function hashKey(key) {
    return crypto.createHash('sha256').update(String(key)).digest('hex');
}

function encryptKey(key) {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', secret(), iv);
    const data = Buffer.concat([cipher.update(key, 'utf8'), cipher.final()]);
    return ['v1', iv, cipher.getAuthTag(), data]
        .map(p => (Buffer.isBuffer(p) ? p.toString('base64') : p))
        .join(':');
}

// Returns null if the value cannot be read (for example, KEY_ENC_SECRET changed).
function decryptKey(stored) {
    if (!stored) return null;
    try {
        const [version, iv, tag, data] = stored.split(':');
        if (version !== 'v1') return null;
        const decipher = crypto.createDecipheriv('aes-256-gcm', secret(), Buffer.from(iv, 'base64'), { authTagLength: 16 });
        decipher.setAuthTag(Buffer.from(tag, 'base64'));
        return Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]).toString('utf8');
    } catch {
        return null;
    }
}

function generateFullKey() {
    return 'bw_' + crypto.randomBytes(32).toString('hex');
}

// Replace the user's full-access key and return the new one.
async function issueFullKey(db, userId, name = 'Full Access Key') {
    const key = generateFullKey();
    await db.query("DELETE FROM api_keys WHERE user_id = ? AND scope = 'full'", [userId]);
    await db.query(
        "INSERT INTO api_keys (user_id, key_hash, key_enc, key_prefix, scope, name) VALUES (?, ?, ?, ?, 'full', ?)",
        [userId, hashKey(key), encryptKey(key), key.substring(0, 12), name]
    );
    return key;
}

module.exports = { hashKey, encryptKey, decryptKey, generateFullKey, issueFullKey };

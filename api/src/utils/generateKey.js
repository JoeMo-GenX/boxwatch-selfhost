const crypto = require('crypto');
const bcrypt = require('bcrypt');

function generateKey(prefix = 'bw') {
    const randomBytes = crypto.randomBytes(32).toString('hex');
    const key = `${prefix}_${randomBytes}`;
    return key;
}

async function hashKey(key) {
    return await bcrypt.hash(key, 10);
}

function getKeyPrefix(key) {
    const match = key.match(/^(bw_[a-z]+)_/);
    return match ? match[1] : key.substring(0, key.indexOf('_') + 1);
}

async function verifyKey(key, hash) {
    return await bcrypt.compare(key, hash);
}

module.exports = {
    generateKey,
    hashKey,
    getKeyPrefix,
    verifyKey
};

const otplib = require('otplib');
const crypto = require('crypto');

const APP_NAME = 'BoxWatch';

/**
 * Generate a new 2FA secret for a user
 */
function generateSecret(email) {
  const secret = otplib.generateSecret();
  // Generate otpauth:// URL for QR code
  const otpauth = `otpauth://totp/${encodeURIComponent(APP_NAME)}:${encodeURIComponent(email)}?secret=${secret}&issuer=${encodeURIComponent(APP_NAME)}`;
  return { secret, otpauth };
}

/**
 * Verify a TOTP code
 */
function verifyToken(secret, token) {
  try {
    // otplib v13's verify() is async and resolves to an object; verifySync is the
    // synchronous equivalent. Return the boolean .valid, never the truthy result object.
    const result = otplib.verifySync({ secret, token, window: 1 });
    return result && result.valid === true;
  } catch (error) {
    console.error('2FA verify error:', error);
    return false;
  }
}

/**
 * Generate recovery codes
 */
function generateRecoveryCodes(count = 8) {
  const codes = [];
  for (let i = 0; i < count; i++) {
    // 16-char (64-bit) one-time code, shown to the user once
    const code = crypto.randomBytes(8).toString('hex').toUpperCase();
    codes.push(code);
  }
  return codes;
}

/**
 * Verify a recovery code and remove it from the list
 */
// Hash a recovery code for storage/comparison (codes are never stored in plaintext)
function hashRecoveryCode(code) {
  return crypto.createHash('sha256').update(String(code).toUpperCase().trim()).digest('hex');
}

function verifyRecoveryCode(codeHashes, code) {
  if (!codeHashes || !Array.isArray(codeHashes)) return { valid: false, remaining: codeHashes };

  const hash = hashRecoveryCode(code);
  const index = codeHashes.indexOf(hash);

  if (index === -1) {
    return { valid: false, remaining: codeHashes };
  }

  // Remove the used code hash
  const remaining = [...codeHashes.slice(0, index), ...codeHashes.slice(index + 1)];
  return { valid: true, remaining };
}

module.exports = {
  generateSecret,
  verifyToken,
  generateRecoveryCodes,
  hashRecoveryCode,
  verifyRecoveryCode
};

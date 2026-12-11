/**
 Password hashing helpers for the TenantOS authentication module.
 Uses bcrypt with a configurable cost factor (default 12).
 Never logs or returns plain-text passwords.
 Note: bcrypt only uses the first 72 BYTES of a password. Anything longer
 would be silently truncated, so we reject it instead of pretending it works.
 */
const bcrypt = require('bcrypt');

const SALT_ROUNDS = parseInt(process.env.BCRYPT_SALT_ROUNDS, 10) || 12;
const MAX_PASSWORD_BYTES = 72;

function assertValidPassword(plain) {
  if (typeof plain !== 'string' || plain.length === 0) {
    throw new Error('Password must be a non-empty string');
  }
  if (Buffer.byteLength(plain, 'utf8') > MAX_PASSWORD_BYTES) {
    throw new Error(`Password must not exceed ${MAX_PASSWORD_BYTES} bytes`);
  }
}

/**
 * Hash a plain-text password.
 * @param {string} plain
 * @returns {Promise<string>} bcrypt hash (safe to store)
 */
async function hashPassword(plain) {
  assertValidPassword(plain);
  return bcrypt.hash(plain, SALT_ROUNDS);
}

/**
 * Compare a plain-text password with a stored hash.
 * Returns false (instead of throwing) for bad input, so callers can treat
 * every failure as "invalid credentials".
 * @param {string} plain
 * @param {string} hash
 * @returns {Promise<boolean>}
 */
async function comparePassword(plain, hash) {
  if (typeof plain !== 'string' || typeof hash !== 'string' || !hash) {
    return false;
  }
  return bcrypt.compare(plain, hash);
}

/**
 * Burn roughly the same time as a real comparison.
 * Call this at login when the email is not found, so response time doesn't
 * reveal whether an account exists.
 */
let dummyHash;
async function dummyCompare(plain) {
  if (!dummyHash) {
    dummyHash = await bcrypt.hash('tenantos-dummy-password', SALT_ROUNDS);
  }
  await bcrypt.compare(typeof plain === 'string' ? plain : '', dummyHash);
  return false;
}

module.exports = {
  hashPassword,
  comparePassword,
  dummyCompare,
  MAX_PASSWORD_BYTES,
};
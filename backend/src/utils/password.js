import bcrypt from 'bcrypt';

export const MAX_PASSWORD_BYTES = 72;
const DEFAULT_SALT_ROUNDS = 12;

// Read when needed, not when the file loads: with ES modules, imports run
// before .env has necessarily been loaded.
function getSaltRounds() {
  const configured = parseInt(process.env.BCRYPT_SALT_ROUNDS, 10);
  return Number.isInteger(configured) && configured >= 4 && configured <= 15
    ? configured
    : DEFAULT_SALT_ROUNDS;
}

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
export async function hashPassword(plain) {
  assertValidPassword(plain);
  return bcrypt.hash(plain, getSaltRounds());
}

/**
 * Compare a plain-text password with a stored hash.
 * Returns false (instead of throwing) for bad input, so callers can treat
 * every failure as "invalid credentials".
 * @param {string} plain
 * @param {string} hash
 * @returns {Promise<boolean>}
 */
export async function comparePassword(plain, hash) {
  if (typeof plain !== 'string' || typeof hash !== 'string' || !hash) {
    return false;
  }
  return bcrypt.compare(plain, hash);
}

let dummyHash;
export async function dummyCompare(plain) {
  if (!dummyHash) {
    dummyHash = await bcrypt.hash('tenantos-dummy-password', getSaltRounds());
  }
  await bcrypt.compare(typeof plain === 'string' ? plain : '', dummyHash);
  return false;
}
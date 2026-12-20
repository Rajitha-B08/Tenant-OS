const jwt = require('jsonwebtoken');

const ALGORITHM = 'HS256';
const DEFAULT_EXPIRY = '1h';
const ISSUER = 'tenantos';

function getSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error('JWT_SECRET must be set in the environment and be at least 32 characters');
  }
  return secret;
}

/**
 * Create a signed access token for a user.
 * @param {{ _id: any, tenantId: any }} user
 * @param {string} roleName  display name only; authorization reads the live Role
 * @returns {string}
 */
function generateToken(user, roleName) {
  const payload = {
    tenantId: String(user.tenantId),
    role: roleName,
  };

  return jwt.sign(payload, getSecret(), {
    algorithm: ALGORITHM,
    issuer: ISSUER,
    expiresIn: process.env.JWT_EXPIRES_IN || DEFAULT_EXPIRY,
    subject: String(user._id), // becomes the `sub` claim
  });
}

/**
 * Verify signature and expiry. The algorithm is pinned so tokens using
 * `alg: none` or a different algorithm are rejected.
 * Throws jsonwebtoken errors (TokenExpiredError, JsonWebTokenError) on failure.
 * @param {string} token
 * @returns {object} decoded payload
 */
function verifyToken(token) {
  return jwt.verify(token, getSecret(), { algorithms: [ALGORITHM], issuer: ISSUER });
}

module.exports = { generateToken, verifyToken, ALGORITHM, ISSUER };
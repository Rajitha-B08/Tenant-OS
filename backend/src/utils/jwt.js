/*
 * - Signed with HS256 using a secret from the environment .
 * - Always expires.
 * - Payload carries identity only: sub, tenantId, role. Never passwords .
 */
const jwt = require('jsonwebtoken');

const ALGORITHM = 'HS256';
const DEFAULT_EXPIRY = '1h';

function getSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error('JWT_SECRET must be set in the environment and be at least 32 characters');
  }
  return secret;
}

/**
 * Create a signed access token for a user.
 * @param {{ _id: any, tenantId: any, role: string }} user
 * @returns {string}
 */
function generateToken(user) {
  const payload = {
    tenantId: String(user.tenantId),
    role: user.role,
  };

  return jwt.sign(payload, getSecret(), {
    algorithm: ALGORITHM,
    expiresIn: process.env.JWT_EXPIRES_IN || DEFAULT_EXPIRY,
    subject: String(user._id), // becomes the `sub` claim
  });
}

/**
 * Verify signature and expiry. The algorithm is pinned so tokens using
 * `alg: none` or a different algorithm are rejected .
 * Throws jsonwebtoken errors (TokenExpiredError, JsonWebTokenError) on failure.
 * @param {string} token
 * @returns {object} decoded payload
 */
function verifyToken(token) {
  return jwt.verify(token, getSecret(), { algorithms: [ALGORITHM] });
}

module.exports = { generateToken, verifyToken, ALGORITHM };
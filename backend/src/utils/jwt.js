/**
 * jwt.js
 * JWT generation for TenantOS (Day 4). Verification is added on Day 5.
 *
 * - Signed with HS256 using a secret from the environment (JWT-01, SEC-07).
 * - Always expires (JWT-02).
 * - Payload carries identity only: sub, tenantId, role. Never passwords (JWT-05).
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

module.exports = { generateToken, ALGORITHM };
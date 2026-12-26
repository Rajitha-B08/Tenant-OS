import jwt from 'jsonwebtoken';
import { config } from '../config/env.js';

export const ALGORITHM = 'HS256';
export const ISSUER = 'tenantos';

function getSecret() {
  // config/env.js already rejects a secret shorter than 32 characters.
  if (!config.jwtSecret) {
    throw new Error('JWT_SECRET is not set. Add a secret of at least 32 characters to backend/.env');
  }
  return config.jwtSecret;
}

/**
 * Create a signed access token for a user.
 * @param {{ _id: any, tenantId: string }} user
 * @param {string} roleName  display name only
 * @returns {string}
 */
export function generateToken(user, roleName) {
  const payload = {
    tenantId: String(user.tenantId),
    role: roleName,
  };

  return jwt.sign(payload, getSecret(), {
    algorithm: ALGORITHM,
    issuer: ISSUER,
    expiresIn: config.jwtExpiresIn,
    subject: String(user._id), // becomes the `sub` claim
  });
}

/**
 * Verify signature, expiry, algorithm and issuer. The algorithm is pinned so tokens
 * using `alg: none` or a different algorithm are rejected.
 * Throws jsonwebtoken errors (TokenExpiredError, JsonWebTokenError) on failure.
 * @param {string} token
 * @returns {object} decoded payload
 */
export function verifyToken(token) {
  return jwt.verify(token, getSecret(), { algorithms: [ALGORITHM], issuer: ISSUER });
}
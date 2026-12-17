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

function generateToken(user) {
  const payload = {
    tenantId: String(user.tenantId),
    role: user.role,
  };

  return jwt.sign(payload, getSecret(), {
    algorithm: ALGORITHM,
    issuer: ISSUER,
    expiresIn: process.env.JWT_EXPIRES_IN || DEFAULT_EXPIRY,
    subject: String(user._id), // becomes the `sub` claim
  });
}


function verifyToken(token) {
  return jwt.verify(token, getSecret(), { algorithms: [ALGORITHM], issuer: ISSUER });
}

module.exports = { generateToken, verifyToken, ALGORITHM, ISSUER };
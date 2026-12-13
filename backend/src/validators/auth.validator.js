/*
 * Input validation for the authentication endpoints.
 * Dependency-free on purpose; can be swapped for express-validator/Zod later.
 * Covers REG-01, REG-02, REG-06 and SEC-04.
 */
const { sendError } = require('../utils/apiResponse');
const { MAX_PASSWORD_BYTES } = require('../utils/password');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LENGTH = 8;

function validateRegister(req, res, next) {
  const body = req.body || {};
  const details = [];

  // --- name ---
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (!name) {
    details.push({ field: 'name', issue: 'required' });
  } else if (name.length < 2 || name.length > 100) {
    details.push({ field: 'name', issue: 'must be 2-100 characters' });
  }

  // --- email ---
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (!email) {
    details.push({ field: 'email', issue: 'required' });
  } else if (email.length > 254 || !EMAIL_REGEX.test(email)) {
    details.push({ field: 'email', issue: 'invalid_format' });
  }

  // --- password (never trimmed or altered) ---
  const password = body.password;
  if (typeof password !== 'string' || password.length === 0) {
    details.push({ field: 'password', issue: 'required' });
  } else if (password.length < MIN_PASSWORD_LENGTH) {
    details.push({ field: 'password', issue: `must be at least ${MIN_PASSWORD_LENGTH} characters` });
  } else if (Buffer.byteLength(password, 'utf8') > MAX_PASSWORD_BYTES) {
    details.push({ field: 'password', issue: `must not exceed ${MAX_PASSWORD_BYTES} bytes` });
  }

  if (details.length > 0) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid registration data', details);
  }

  // Whitelist: anything else the client sent (role, tenantId, isActive...) is dropped.
  req.body = { name, email, password };
  return next();
}

function validateLogin(req, res, next) {
  const body = req.body || {};
  const details = [];

  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (!email) details.push({ field: 'email', issue: 'required' });

  const password = body.password;
  if (typeof password !== 'string' || password.length === 0) {
    details.push({ field: 'password', issue: 'required' });
  }

  if (details.length > 0) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Email and password are required', details);
  }

  // Deliberately no format/strength checks here: any mismatch is a generic 401 (LOG-06).
  req.body = { email, password };
  return next();
}

module.exports = { validateRegister , validateLogin};
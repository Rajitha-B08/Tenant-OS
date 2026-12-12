/*
 * Security rules applied here:
 * - tenantId comes from the server-side tenant middleware, never from req.body (REG-05).
 * - role is never read from the request; new users get the schema default (REG-07).
 * - the password is hashed before it reaches the database (REG-04).
 */
const User = require('../models/User');
const { hashPassword } = require('../utils/password');
const { sendError } = require('../utils/apiResponse');

/**
 * Read the tenant resolved by Ajay's tenant middleware.
 * ADJUST THIS ONE FUNCTION once his middleware shape is final
 * (e.g. req.tenant._id, req.tenant.id or req.tenantId).
 */
function getTenantId(req) {
  if (req.tenant) return req.tenant._id || req.tenant.id;
  return req.tenantId;
}

async function register(req, res) {
  try {
    const tenantId = getTenantId(req);
    if (!tenantId) {
      return sendError(res, 400, 'TENANT_NOT_RESOLVED', 'Could not determine the tenant for this request');
    }

    const { name, email, password } = req.body; // already validated and whitelisted

    // Friendly duplicate check (the unique index below is the real guarantee).
    const existing = await User.exists({ tenantId, email });
    if (existing) {
      return sendError(res, 409, 'EMAIL_ALREADY_EXISTS', 'An account with this email already exists');
    }

    const passwordHash = await hashPassword(password);

    const user = await User.create({
      name,
      email,
      password: passwordHash,
      tenantId,
    });

    return res.status(201).json({
      message: 'Account created successfully',
      user, // toJSON strips the password hash
    });
  } catch (err) {
    // Two requests racing past the check above: caught by the unique index.
    if (err && err.code === 11000) {
      return sendError(res, 409, 'EMAIL_ALREADY_EXISTS', 'An account with this email already exists');
    }
    if (err && err.name === 'ValidationError') {
      return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid registration data');
    }
    console.error('[auth] register failed:', err.message); // never log the body or password
    return sendError(res, 500, 'INTERNAL_ERROR', 'Something went wrong. Please try again later');
  }
}

module.exports = { register };
/*
 * Security rules applied here:
 * - tenantId comes from the server-side tenant middleware, never from req.body (REG-05).
 * - role is never read from the request; new users get the schema default (REG-07).
 * - the password is hashed before it reaches the database (REG-04).
 */
const User = require('../models/User');
const { hashPassword, comparePassword, dummyCompare } = require('../utils/password');
const { generateToken } = require('../utils/jwt');
const { sendError } = require('../utils/apiResponse');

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

async function login(req, res) {
  try {
    const tenantId = getTenantId(req);
    if (!tenantId) {
      return sendError(res, 400, 'TENANT_NOT_RESOLVED', 'Could not determine the tenant for this request');
    }

    const { email, password } = req.body; // already validated

    // Scoped to the tenant . The hash is opt-in because it is select:false.
    const user = await User.findOne({ tenantId, email }).select('+password');

    // Same generic answer and similar timing whether the email or the password is wrong .
    if (!user) {
      await dummyCompare(password);
      return sendError(res, 401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }

    const passwordOk = await comparePassword(password, user.password);
    if (!passwordOk) {
      return sendError(res, 401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }

    // Only reveal "inactive" once the caller has proven they know the password (LOG-04).
    if (!user.isActive) {
      return sendError(res, 403, 'ACCOUNT_INACTIVE', 'This account has been deactivated');
    }

    const token = generateToken(user); // LOG-05

    return res.status(200).json({
      message: 'Login successful',
      token,
      user: { id: user._id, name: user.name, email: user.email, role: user.role },
    });
  } catch (err) {
    console.error('[auth] login failed:', err.message); // never log the body, password or token
    return sendError(res, 500, 'INTERNAL_ERROR', 'Something went wrong. Please try again later');
  }
}

/**
 * GET /api/auth/me  (protected: runs after authenticate middleware)
 * req.user was loaded from the database by the middleware, so it is current.
 */
function me(req, res) {
  return res.status(200).json({ user: req.user });
}

module.exports = { register , login, me};
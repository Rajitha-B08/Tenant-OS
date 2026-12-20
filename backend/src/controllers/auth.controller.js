const { getModels } = require('../utils/tenantModels');
const { hashPassword, comparePassword, dummyCompare } = require('../utils/password');
const { generateToken } = require('../utils/jwt');
const { sendError } = require('../utils/apiResponse');
const { getTenantId } = require('../utils/tenant');
const { getDefaultRole } = require('../services/role.service');

async function register(req, res) {
  try {
    const tenantId = getTenantId(req);
    if (!tenantId) {
      return sendError(res, 400, 'TENANT_NOT_RESOLVED', 'Could not determine the tenant for this request');
    }

    const { User, Role } = getModels(req); // bound to this tenant's database in per-tenant mode
    const { name, email, password } = req.body; // already validated and whitelisted

    // Friendly duplicate check (the unique index below is the real guarantee).
    const existing = await User.exists({ tenantId, email });
    if (existing) {
      return sendError(res, 409, 'EMAIL_ALREADY_EXISTS', 'An account with this email already exists');
    }

    // The role is never taken from the request: new users always get the default role (RBAC-08).
    const defaultRole = await getDefaultRole(Role, tenantId);
    if (!defaultRole) {
      throw new Error('No default role could be resolved for this tenant');
    }

    const passwordHash = await hashPassword(password);

    const user = await User.create({
      name,
      email,
      password: passwordHash,
      tenantId,
      roleId: defaultRole._id,
    });

    return res.status(201).json({
      message: 'Account created successfully',
      user: { ...user.toJSON(), role: defaultRole.name }, // toJSON strips the password hash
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

    const { User, Role } = getModels(req);
    const { email, password } = req.body; // already validated

    // Scoped to the tenant (LOG-02). The hash is opt-in because it is select:false.
    const user = await User.findOne({ tenantId, email }).select('+password');

    // Same generic answer and similar timing whether the email or the password is wrong (LOG-06).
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

    const role = await Role.findOne({ _id: user.roleId, tenantId });
    if (!role) {
      console.error('[auth] user has no valid role', { userId: String(user._id) });
      return sendError(res, 403, 'NO_ROLE', 'Your account has no valid role. Contact your administrator');
    }

    const token = generateToken(user, role.name); // LOG-05

    return res.status(200).json({
      message: 'Login successful',
      token,
      user: { id: user._id, name: user.name, email: user.email, role: role.name },
    });
  } catch (err) {
    console.error('[auth] login failed:', err.message); // never log the body, password or token
    return sendError(res, 500, 'INTERNAL_ERROR', 'Something went wrong. Please try again later');
  }
}

/**
 * GET /api/auth/me  (protected: runs after authenticate middleware)
 * req.user was loaded from the database by the middleware, so it is current.
 * `permissions` lets the frontend show or hide features; the server still
 * enforces every permission itself.
 */
function me(req, res) {
  const { id, name, email, role, tenantId, permissions } = req.user;
  return res.status(200).json({ user: { id, name, email, role, tenantId, permissions } });
}

module.exports = { register, login, me };
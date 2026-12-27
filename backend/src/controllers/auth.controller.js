import { getTenantModels } from '../utils/tenantModels.js';
import { hashPassword, comparePassword, dummyCompare } from '../utils/password.js';
import { generateToken } from '../utils/jwt.js';
import { sendError, sendSuccess } from '../utils/apiResponse.js';
import { getDefaultRole, RoleError } from '../services/role.service.js';
import { provisionTenantAdmin } from '../services/tenantAdmin.service.js';

// A route mounted without resolveTenant is a programming mistake: fail loudly.
function requireTenant(req) {
  if (!req.tenant || !req.tenant.tenantId) {
    throw new Error('Auth routes need req.tenant: mount resolveTenant before them');
  }
  return req.tenant;
}

/**
 * Builds the handlers. `getModels` can be replaced in tests; production code uses the
 * default and imports the ready-made handlers below.
 */
export function createAuthController({ getModels = getTenantModels } = {}) {
  // POST /api/v1/auth/register
  async function register(req, res, next) {
    try {
      const tenant = requireTenant(req);
      const { tenantId } = tenant;
      const { User, Role } = await getModels(tenant);
      const { name, email, password } = req.body; // already validated and whitelisted

      // Friendly duplicate check (the unique index is the real guarantee).
      if (await User.exists({ tenantId, email })) {
        return sendError(res, 409, 'EMAIL_ALREADY_EXISTS', 'An account with this email already exists');
      }

      // The role is never taken from the request: new users always get the default role.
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

      return sendSuccess(res, 201, {
        user: {
          id: user._id,
          name: user.name,
          email: user.email,
          role: defaultRole.name,
          tenantId: user.tenantId,
          isActive: user.isActive,
          createdAt: user.createdAt,
        },
      });
    } catch (err) {
      // Two requests racing past the check above: caught by the unique index.
      if (err && err.code === 11000) {
        return sendError(res, 409, 'EMAIL_ALREADY_EXISTS', 'An account with this email already exists');
      }
      if (err && err.name === 'ValidationError') {
        return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid registration data');
      }
      return next(err); // never log the request body: it holds the password
    }
  }

  // POST /api/v1/auth/login
  async function login(req, res, next) {
    try {
      const tenant = requireTenant(req);
      const { tenantId } = tenant;
      const { User, Role } = await getModels(tenant);
      const { email, password } = req.body; // already validated

      // Scoped to this tenant's database and tenantId. The hash is opt-in (select: false).
      const user = await User.findOne({ tenantId, email }).select('+password');

      // Same answer, and similar timing, whether the email or the password is wrong.
      if (!user) {
        await dummyCompare(password);
        return sendError(res, 401, 'INVALID_CREDENTIALS', 'Invalid email or password');
      }
      if (!(await comparePassword(password, user.password))) {
        return sendError(res, 401, 'INVALID_CREDENTIALS', 'Invalid email or password');
      }

      // Only say "inactive" once the caller has proven they know the password.
      if (!user.isActive) {
        return sendError(res, 403, 'ACCOUNT_INACTIVE', 'This account has been deactivated');
      }

      const role = await Role.findOne({ _id: user.roleId, tenantId });
      if (!role) {
        console.error('[auth] user has no valid role', { userId: String(user._id) });
        return sendError(res, 403, 'NO_ROLE', 'Your account has no valid role. Contact your administrator');
      }

      return sendSuccess(res, 200, {
        token: generateToken(user, role.name),
        user: { id: user._id, name: user.name, email: user.email, role: role.name },
      });
    } catch (err) {
      return next(err);
    }
  }

  // POST /api/v1/auth/bootstrap-admin  (protected by the platform key, not by a user login)
  // Creates the tenant's FIRST Admin. Refused once the tenant has any Admin.
  async function bootstrapAdmin(req, res, next) {
    try {
      const tenant = requireTenant(req);
      const { name, email, password } = req.body; // already validated and whitelisted

      const { user, role } = await provisionTenantAdmin(await getModels(tenant), {
        tenantId: tenant.tenantId,
        name,
        email,
        password,
      });

      console.info('[audit] tenant admin created', {
        tenantId: tenant.tenantId,
        userId: String(user._id),
      });

      return sendSuccess(res, 201, {
        user: {
          id: user._id,
          name: user.name,
          email: user.email,
          role: role.name,
          tenantId: user.tenantId,
          isActive: user.isActive,
          createdAt: user.createdAt,
        },
      });
    } catch (err) {
      if (err instanceof RoleError) return sendError(res, err.status, err.code, err.message);
      if (err && err.code === 11000) {
        return sendError(res, 409, 'EMAIL_ALREADY_EXISTS', 'An account with this email already exists');
      }
      if (err && err.name === 'ValidationError') {
        return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid administrator data');
      }
      return next(err); // never log the request body: it holds the password
    }
  }

  // GET /api/v1/auth/me  (runs after the authenticate middleware)
  // `permissions` lets the frontend show or hide features; the server still enforces
  // every permission itself.
  function me(req, res) {
    const { id, name, email, role, tenantId, permissions } = req.user;
    return sendSuccess(res, 200, { user: { id, name, email, role, tenantId, permissions } });
  }

  return { register, login, me, bootstrapAdmin };
}

export const { register, login, me, bootstrapAdmin } = createAuthController();
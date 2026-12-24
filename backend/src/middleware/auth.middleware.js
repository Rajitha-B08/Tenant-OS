import { verifyToken } from '../utils/jwt.js';
import { getTenantModels } from '../utils/tenantModels.js';
import { sendError } from '../utils/apiResponse.js';
import { TENANT_ID_PATTERN } from '../constants/tenant.constants.js';

const TOKEN_ERRORS = ['JsonWebTokenError', 'TokenExpiredError', 'NotBeforeError'];
const OBJECT_ID = /^[a-f\d]{24}$/i; // user ids are MongoDB ObjectIds
const invalidToken = (res) => sendError(res, 401, 'INVALID_TOKEN', 'Invalid authentication token');

/**
 * Builds the middleware. `getModels` can be replaced in tests; production code
 * uses the default and imports the ready-made `authenticate` below.
 */
export function createAuthenticate({ getModels = getTenantModels } = {}) {
  return async function authenticate(req, res, next) {
    try {
      // 0. A route mounted without resolveTenant is a programming mistake, not a client error.
      const tenant = req.tenant;
      if (!tenant || !tenant.tenantId) {
        return next(new Error('authenticate needs req.tenant: mount resolveTenant before this route'));
      }

      // 1. Read "Authorization: Bearer <token>"
      const [scheme, token] = (req.headers.authorization || '').split(' ');
      if (!scheme || scheme.toLowerCase() !== 'bearer' || !token) {
        return sendError(res, 401, 'AUTH_REQUIRED', 'Authentication required');
      }

      // 2. Verify signature, expiry, algorithm and issuer
      let payload;
      try {
        payload = verifyToken(token);
      } catch (err) {
        if (err.name === 'TokenExpiredError') {
          return sendError(res, 401, 'TOKEN_EXPIRED', 'Session expired, please log in again');
        }
        if (TOKEN_ERRORS.includes(err.name)) return invalidToken(res);
        throw err; // e.g. JWT_SECRET missing: a server problem, not a bad token
      }

      // 3. A tenant-bound token must carry a well-formed user id and tenant id
      if (
        !OBJECT_ID.test(String(payload.sub)) ||
        typeof payload.tenantId !== 'string' ||
        !TENANT_ID_PATTERN.test(payload.tenantId)
      ) {
        return invalidToken(res);
      }

      // 4. The token's tenant must be the tenant this request resolved to
      if (payload.tenantId !== tenant.tenantId) {
        // Worth watching: a valid token used against another company's address.
        console.warn('[security] tenant mismatch', {
          userId: payload.sub,
          tokenTenantId: payload.tenantId,
          requestTenantId: tenant.tenantId,
        });
        return sendError(res, 403, 'TENANT_MISMATCH', 'This token does not belong to this tenant');
      }

      // 5. Load the user and their role from THIS tenant's database, scoped by tenantId
      const { User, Role } = await getModels(tenant);
      const user = await User.findOne({ _id: payload.sub, tenantId: tenant.tenantId });
      if (!user) return invalidToken(res);
      if (!user.isActive) {
        return sendError(res, 403, 'ACCOUNT_INACTIVE', 'This account has been deactivated');
      }

      const role = await Role.findOne({ _id: user.roleId, tenantId: tenant.tenantId });
      if (!role) {
        console.error('[auth] user has no valid role', { userId: String(user._id) });
        return sendError(res, 403, 'NO_ROLE', 'Your account has no valid role. Contact your administrator');
      }

      // 6. Expose a safe identity. Role and permissions come from the database on every
      //    request, never from the token, so a role change applies immediately.
      req.user = {
        id: user._id,
        name: user.name,
        email: user.email,
        role: role.name,
        roleId: role._id,
        permissions: role.permissions,
        tenantId: user.tenantId,
      };
      return next();
    } catch (err) {
      return next(err); // never log or return the token itself
    }
  };
}

export const authenticate = createAuthenticate();
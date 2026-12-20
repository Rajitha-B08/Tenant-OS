const mongoose = require('mongoose');
const { verifyToken } = require('../utils/jwt');
const { getTenantId } = require('../utils/tenant');
const { getModels } = require('../utils/tenantModels');
const { sendError } = require('../utils/apiResponse');

const TOKEN_ERRORS = ['JsonWebTokenError', 'TokenExpiredError', 'NotBeforeError'];
const invalidToken = (res) => sendError(res, 401, 'INVALID_TOKEN', 'Invalid authentication token');

async function authenticate(req, res, next) {
  try {
    // 1. Read "Authorization: Bearer <token>"
    const [scheme, token] = (req.headers.authorization || '').split(' ');
    if (scheme !== 'Bearer' || !token) {
      return sendError(res, 401, 'AUTH_REQUIRED', 'Authentication required');
    }

    // 2. Verify signature, expiry, algorithm and issuer (all pinned inside verifyToken)
    let payload;
    try {
      payload = verifyToken(token);
    } catch (err) {
      if (err.name === 'TokenExpiredError') {
        return sendError(res, 401, 'TOKEN_EXPIRED', 'Session expired, please log in again');
      }
      if (TOKEN_ERRORS.includes(err.name)) return invalidToken(res);
      throw err; // e.g. missing JWT_SECRET -> handled below as a 500
    }

    // 3. A tenant-bound token must carry a well-formed user and tenant 
    if (!mongoose.isValidObjectId(payload.sub) || !mongoose.isValidObjectId(payload.tenantId)) {
      return invalidToken(res);
    }

    // 4. The token's tenant must match the tenant resolved for THIS request 
    const requestTenantId = getTenantId(req);
    if (!requestTenantId) {
      return sendError(res, 400, 'TENANT_NOT_RESOLVED', 'Could not determine the tenant for this request');
    }
    if (String(requestTenantId) !== String(payload.tenantId)) {
      // Worth watching: a valid token used against another company's address.
      console.warn('[security] tenant mismatch', {
        userId: payload.sub,
        tokenTenantId: payload.tenantId,
        requestTenantId: String(requestTenantId),
      });
      return sendError(res, 403, 'TENANT_MISMATCH', 'This token does not belong to this tenant');
    }

    // 5. Load the user and their role from the tenant's own data, scoped by tenantId
    const { User, Role } = getModels(req);
    const user = await User.findOne({ _id: payload.sub, tenantId: payload.tenantId });
    if (!user) return invalidToken(res);
    if (!user.isActive) {
      return sendError(res, 403, 'ACCOUNT_INACTIVE', 'This account has been deactivated');
    }

    const role = await Role.findOne({ _id: user.roleId, tenantId: payload.tenantId });
    if (!role) {
      console.error('[auth] user has no valid role', { userId: String(user._id) });
      return sendError(res, 403, 'NO_ROLE', 'Your account has no valid role. Contact your administrator');
    }

    // 6. Expose a safe identity for downstream handlers. Role and permissions come
    //    from the database on every request, never from the token.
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
    console.error('[auth] authenticate failed:', err.message); // never log the token
    return sendError(res, 500, 'INTERNAL_ERROR', 'Something went wrong. Please try again later');
  }
}

module.exports = { authenticate };
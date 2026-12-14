/*
 * Usage:  router.get('/something', authenticate, handler)
 * On success it sets req.user = { id, name, email, role, tenantId }.
 */
const mongoose = require('mongoose');
const User = require('../models/User');
const { verifyToken } = require('../utils/jwt');
const { getTenantId } = require('../utils/tenant');
const { sendError } = require('../utils/apiResponse');

const TOKEN_ERRORS = ['JsonWebTokenError', 'TokenExpiredError', 'NotBeforeError'];

async function authenticate(req, res, next) {
  try {
    // 1. Read "Authorization: Bearer <token>"
    const [scheme, token] = (req.headers.authorization || '').split(' ');
    if (scheme !== 'Bearer' || !token) {
      return sendError(res, 401, 'AUTH_REQUIRED', 'Authentication required');
    }

    // 2. Verify signature + expiry (algorithm pinned inside verifyToken)
    let payload;
    try {
      payload = verifyToken(token);
    } catch (err) {
      if (err.name === 'TokenExpiredError') {
        return sendError(res, 401, 'TOKEN_EXPIRED', 'Session expired, please log in again');
      }
      if (TOKEN_ERRORS.includes(err.name)) {
        return sendError(res, 401, 'INVALID_TOKEN', 'Invalid authentication token');
      }
      throw err; // e.g. missing JWT_SECRET -> handled below as a 500
    }

    // 3. The token's tenant must match the tenant resolved for THIS request (JWT-04, SEC-06)
    const requestTenantId = getTenantId(req);
    if (!requestTenantId) {
      return sendError(res, 400, 'TENANT_NOT_RESOLVED', 'Could not determine the tenant for this request');
    }
    if (String(requestTenantId) !== String(payload.tenantId)) {
      return sendError(res, 403, 'TENANT_MISMATCH', 'This token does not belong to this tenant');
    }

    // 4. Load the user fresh from the DB, scoped to the tenant
    if (!mongoose.isValidObjectId(payload.sub)) {
      return sendError(res, 401, 'INVALID_TOKEN', 'Invalid authentication token');
    }
    const user = await User.findOne({ _id: payload.sub, tenantId: payload.tenantId });
    if (!user) {
      return sendError(res, 401, 'INVALID_TOKEN', 'Invalid authentication token');
    }
    if (!user.isActive) {
      return sendError(res, 403, 'ACCOUNT_INACTIVE', 'This account has been deactivated');
    }

    // 5. Expose a safe identity for downstream handlers (role is read from the DB, not the token)
    req.user = {
      id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      tenantId: user.tenantId,
    };
    return next();
  } catch (err) {
    console.error('[auth] authenticate failed:', err.message); // never log the token
    return sendError(res, 500, 'INTERNAL_ERROR', 'Something went wrong. Please try again later');
  }
}

module.exports = { authenticate };
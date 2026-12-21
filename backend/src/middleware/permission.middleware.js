const { isValidPermission } = require('../config/permissions');
const { hasAllPermissions, hasAnyPermission } = require('../utils/authorization');
const { sendError } = require('../utils/apiResponse');

function assertKnownKeys(keys, fnName) {
  if (keys.length === 0) throw new Error(`${fnName}() needs at least one permission`);
  keys.forEach((key) => {
    // A typo here would silently lock everyone out (or in), so fail at startup.
    if (!isValidPermission(key)) throw new Error(`${fnName}(): unknown permission "${key}"`);
  });
}

function buildGuard(keys, check) {
  return function permissionGuard(req, res, next) {
    if (!req.user) {
      return sendError(res, 401, 'AUTH_REQUIRED', 'Authentication required');
    }
    if (!check(req.user.permissions, keys)) {
      console.warn('[security] permission denied', {
        userId: String(req.user.id),
        tenantId: String(req.user.tenantId),
        required: keys,
      });
      return sendError(res, 403, 'FORBIDDEN', 'You do not have permission to perform this action');
    }
    return next();
  };
}

/** The user must hold ALL of the listed permissions. */
function requirePermission(...keys) {
  assertKnownKeys(keys, 'requirePermission');
  return buildGuard(keys, hasAllPermissions);
}

/** The user must hold AT LEAST ONE of the listed permissions. */
function requireAnyPermission(...keys) {
  assertKnownKeys(keys, 'requireAnyPermission');
  return buildGuard(keys, hasAnyPermission);
}

module.exports = { requirePermission, requireAnyPermission };
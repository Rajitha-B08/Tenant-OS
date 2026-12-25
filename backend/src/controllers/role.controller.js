import { getTenantModels } from '../utils/tenantModels.js';
import { sendError, sendSuccess } from '../utils/apiResponse.js';
import { assignRole, RoleError } from '../services/role.service.js';

// A route mounted without resolveTenant is a programming mistake: fail loudly.
function requireTenant(req) {
  if (!req.tenant || !req.tenant.tenantId) {
    throw new Error('Role routes need req.tenant: mount resolveTenant before them');
  }
  return req.tenant;
}

// Only the fields clients need: never internal ones such as the lower-cased name key.
const toPublicRole = (role) => ({
  id: role._id,
  name: role.name,
  description: role.description,
  permissions: [...role.permissions],
  isSystem: role.isSystem,
  isDefault: role.isDefault,
});

/**
 * Builds the handlers. `getModels` can be replaced in tests; production code uses the
 * default and imports the ready-made handlers below.
 */
export function createRoleController({ getModels = getTenantModels } = {}) {
  // GET /api/v1/roles  (roles:read)
  async function listRoles(req, res, next) {
    try {
      const tenant = requireTenant(req);
      const { Role } = await getModels(tenant);
      const roles = await Role.find({ tenantId: tenant.tenantId }).sort({ name: 1 });
      return sendSuccess(res, 200, { roles: roles.map(toPublicRole) });
    } catch (err) {
      return next(err);
    }
  }

  // PUT /api/v1/users/:id/role  (roles:assign)
  async function assignUserRole(req, res, next) {
    try {
      const tenant = requireTenant(req);
      const result = await assignRole(await getModels(tenant), {
        tenantId: tenant.tenantId,
        actor: req.user,
        targetUserId: req.params.id,
        roleId: req.body.roleId,
      });

      if (result.changed) {
        console.info('[audit] role changed', {
          actorId: String(req.user.id),
          targetUserId: String(result.user.id),
          from: result.previousRole,
          to: result.user.role,
        });
      }

      return sendSuccess(res, 200, {
        changed: result.changed,
        previousRole: result.previousRole,
        user: result.user,
      });
    } catch (err) {
      if (err instanceof RoleError) return sendError(res, err.status, err.code, err.message);
      return next(err);
    }
  }

  return { listRoles, assignUserRole };
}

export const { listRoles, assignUserRole } = createRoleController();
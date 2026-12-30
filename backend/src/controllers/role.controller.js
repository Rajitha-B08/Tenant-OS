import { getTenantModels } from '../utils/tenantModels.js';
import { sendError, sendSuccess } from '../utils/apiResponse.js';
import {
  assignRole,
  createRole as createRoleRecord,
  updateRole as updateRoleRecord,
  deleteRole as deleteRoleRecord,
  listPermissionGroups,
  RoleError,
} from '../services/role.service.js';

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

// Expected failures keep their own code; a Mongoose validation failure is the caller's input.
function handleFailure(err, res, next) {
  if (err instanceof RoleError) return sendError(res, err.status, err.code, err.message);
  if (err && err.name === 'ValidationError') return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid role data');
  return next(err);
}

const difference = (from, without) => from.filter((key) => !without.includes(key));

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

  // GET /api/v1/permissions  (roles:read): the catalogue, grouped, for the permission toggles
  function listPermissions(req, res) {
    return sendSuccess(res, 200, { groups: listPermissionGroups(req.user.permissions) });
  }

  // POST /api/v1/roles  (roles:create)
  async function createRole(req, res, next) {
    try {
      const tenant = requireTenant(req);
      const role = await createRoleRecord(await getModels(tenant), {
        tenantId: tenant.tenantId,
        actor: req.user,
        input: req.body,
      });

      console.info('[audit] role created', {
        actorId: String(req.user.id),
        roleId: String(role._id),
        name: role.name,
        permissions: [...role.permissions],
      });

      return sendSuccess(res, 201, { role: toPublicRole(role) });
    } catch (err) {
      return handleFailure(err, res, next);
    }
  }

  // PUT /api/v1/roles/:id  (roles:update)
  async function updateRole(req, res, next) {
    try {
      const tenant = requireTenant(req);
      const { role, before, usersAffected } = await updateRoleRecord(await getModels(tenant), {
        tenantId: tenant.tenantId,
        actor: req.user,
        roleId: req.params.id,
        changes: req.body,
      });

      console.info('[audit] role updated', {
        actorId: String(req.user.id),
        roleId: String(role._id),
        from: before.name,
        to: role.name,
        added: difference(role.permissions, before.permissions),
        removed: difference(before.permissions, role.permissions),
        usersAffected,
      });

      return sendSuccess(res, 200, { role: toPublicRole(role), usersAffected });
    } catch (err) {
      return handleFailure(err, res, next);
    }
  }

  // DELETE /api/v1/roles/:id  (roles:delete)
  async function deleteRole(req, res, next) {
    try {
      const tenant = requireTenant(req);
      const { role } = await deleteRoleRecord(await getModels(tenant), {
        tenantId: tenant.tenantId,
        actor: req.user,
        roleId: req.params.id,
      });

      console.info('[audit] role deleted', {
        actorId: String(req.user.id),
        roleId: String(role._id),
        name: role.name,
      });

      return sendSuccess(res, 200, { deleted: true, id: role._id });
    } catch (err) {
      return handleFailure(err, res, next);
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

  return { listRoles, listPermissions, createRole, updateRole, deleteRole, assignUserRole };
}

export const { listRoles, listPermissions, createRole, updateRole, deleteRole, assignUserRole } = createRoleController();
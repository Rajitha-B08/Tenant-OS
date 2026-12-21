const { getModels } = require('../utils/tenantModels');
const { getTenantId } = require('../utils/tenant');
const { sendError } = require('../utils/apiResponse');
const { assignRole, RoleError } = require('../services/role.service');

function resolveTenant(req, res) {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    sendError(res, 400, 'TENANT_NOT_RESOLVED', 'Could not determine the tenant for this request');
  }
  return tenantId;
}

// GET /api/roles  (roles:read)
async function listRoles(req, res) {
  try {
    const tenantId = resolveTenant(req, res);
    if (!tenantId) return undefined;

    const { Role } = getModels(req);
    const roles = await Role.find({ tenantId }).sort({ name: 1 });
    return res.status(200).json({ roles });
  } catch (err) {
    console.error('[roles] list failed:', err.message);
    return sendError(res, 500, 'INTERNAL_ERROR', 'Something went wrong. Please try again later');
  }
}

// PUT /api/users/:id/role  (roles:assign)
async function assignUserRole(req, res) {
  try {
    const tenantId = resolveTenant(req, res);
    if (!tenantId) return undefined;

    const result = await assignRole(getModels(req), {
      tenantId,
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

    return res.status(200).json({
      message: result.changed ? 'Role updated successfully' : 'User already has this role',
      user: result.user,
    });
  } catch (err) {
    if (err instanceof RoleError) return sendError(res, err.status, err.code, err.message);
    console.error('[roles] assign failed:', err.message);
    return sendError(res, 500, 'INTERNAL_ERROR', 'Something went wrong. Please try again later');
  }
}

module.exports = { listRoles, assignUserRole };
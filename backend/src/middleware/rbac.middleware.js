import { withTenantModels } from "../services/tenantModels.service.js";
import { getMembershipModel } from "../models/tenant/Membership.js";
import { getRoleModel } from "../models/tenant/Role.js";

const normalizeList = (values) =>
  Array.isArray(values)
    ? values.map((v) => String(v).trim().toLowerCase()).filter(Boolean)
    : [];

/**
 * Enforces one or more required permissions against the caller's active
 * tenant membership and role records in the tenant database.
 */
export const requirePermission = (requiredPermissions = []) => {
  const required = normalizeList(requiredPermissions);

  return async (req, res, next) => {
    try {
      if (!req.auth || !req.auth.userId || !req.auth.tenantId) {
        return res.status(401).json({
          success: false,
          error: {
            code: "AUTH_REQUIRED",
            message: "Authentication is required.",
          },
          requestId: req.id || null,
        });
      }

      if (!req.tenant || !req.tenant.tenantId || !req.tenant.databaseName) {
        return res.status(400).json({
          success: false,
          error: {
            code: "TENANT_CONTEXT_REQUIRED",
            message: "Tenant context is required for authorization.",
          },
          requestId: req.id || null,
        });
      }

      if (req.auth.tenantId !== req.tenant.tenantId) {
        return res.status(403).json({
          success: false,
          error: {
            code: "TENANT_MISMATCH",
            message: "Authenticated token does not match the active tenant.",
          },
          requestId: req.id || null,
        });
      }

      const authz = await withTenantModels(req.tenant, async (_models, connection) => {
        const Membership = getMembershipModel(connection);
        const Role = getRoleModel(connection);

        const membership = await Membership.findOne({
          userId: req.auth.userId,
          tenantId: req.tenant.tenantId,
          status: "active",
        }).lean();

        if (!membership) {
          return { allowed: false, roles: [], permissions: [] };
        }

        const roleIds = Array.isArray(membership.roleIds) ? membership.roleIds : [];
        const roles = roleIds.length
          ? await Role.find({ _id: { $in: roleIds } }).lean()
          : [];

        const roleNames = roles.map((r) => String(r.name || "").toLowerCase());
        const granted = new Set();

        for (const role of roles) {
          for (const perm of role.permissions || []) {
            granted.add(String(perm).toLowerCase());
          }
        }

        const allowed =
          granted.has("*") ||
          required.every((perm) => granted.has(perm));

        return {
          allowed,
          roles: roleNames,
          permissions: Array.from(granted),
        };
      });

      if (!authz.allowed) {
        return res.status(403).json({
          success: false,
          error: {
            code: "FORBIDDEN",
            message: "Insufficient permissions for this action.",
          },
          requestId: req.id || null,
        });
      }

      req.rbac = Object.freeze({
        roles: Object.freeze(authz.roles),
        permissions: Object.freeze(authz.permissions),
      });

      return next();
    } catch (err) {
      return next(err);
    }
  };
};

/**
 * Convenience guard requiring at least one matching role name from the
 * tenant's active membership records.
 */
export const requireRole = (allowedRoles = []) => {
  const allowed = new Set(normalizeList(allowedRoles));

  return (req, res, next) => {
    if (!req.auth || !req.auth.userId) {
      return res.status(401).json({
        success: false,
        error: {
          code: "AUTH_REQUIRED",
          message: "Authentication is required.",
        },
        requestId: req.id || null,
      });
    }

    const tokenRoles = normalizeList(req.auth.roles);
    const matched = tokenRoles.some((r) => allowed.has(r));

    if (!matched) {
      return res.status(403).json({
        success: false,
        error: {
          code: "FORBIDDEN",
          message: "Role is not permitted for this action.",
        },
        requestId: req.id || null,
      });
    }

    return next();
  };
};

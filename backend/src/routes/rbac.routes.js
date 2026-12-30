import { Router } from "express";
import { requirePermission } from "../middleware/rbac.middleware.js";
import { withTenantModels } from "../services/tenantModels.service.js";
import { getRoleModel } from "../models/tenant/Role.js";
import { getMembershipModel } from "../models/tenant/Membership.js";
import { RegistryError } from "../services/tenantRegistry.service.js";

const router = Router();

const requireTenant = (req) => {
  if (!req.tenant?.tenantId || !req.tenant?.databaseName) {
    throw new RegistryError(
      400,
      "TENANT_CONTEXT_REQUIRED",
      "Tenant context is required."
    );
  }
  return req.tenant;
};

router.get(
  "/roles",
  requirePermission(["roles:read"]),
  async (req, res, next) => {
    try {
      const tenant = requireTenant(req);
      const roles = await withTenantModels(tenant, async (_models, connection) => {
        const Role = getRoleModel(connection);
        return Role.find({}).lean();
      });

      res.status(200).json({
        success: true,
        data: roles.map((r) => ({
          id: String(r._id),
          name: r.name,
          tenantScoped: Boolean(r.tenantScoped),
          systemRole: Boolean(r.systemRole),
          permissions: Array.isArray(r.permissions) ? r.permissions : [],
        })),
        requestId: req.id || null,
      });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/roles",
  requirePermission(["roles:write"]),
  async (req, res, next) => {
    try {
      const tenant = requireTenant(req);
      const { name, permissions = [] } = req.body ?? {};

      const normalizedName = String(name || "").trim().toLowerCase();
      if (!normalizedName) {
        throw new RegistryError(400, "VALIDATION_ERROR", "Role name is required.");
      }

      const normalizedPermissions = Array.isArray(permissions)
        ? [...new Set(permissions.map((p) => String(p).trim().toLowerCase()).filter(Boolean))]
        : [];

      const created = await withTenantModels(tenant, async (models, connection) => {
        const Role = getRoleModel(connection);

        const existing = await Role.findOne({ name: normalizedName }).lean();
        if (existing) {
          throw new RegistryError(409, "ROLE_EXISTS", "Role already exists.");
        }

        const role = await Role.create({
          name: normalizedName,
          tenantScoped: true,
          systemRole: false,
          permissions: normalizedPermissions,
        });

        await models.AuditLog.create({
          actorId: req.auth?.userId || null,
          tenantId: tenant.tenantId,
          action: "rbac.role.create",
          resource: "roles",
          outcome: "allowed",
          requestId: req.id || null,
          metadata: { roleId: String(role._id), name: role.name },
        });

        return role;
      });

      res.status(201).json({
        success: true,
        data: {
          id: String(created._id),
          name: created.name,
          tenantScoped: created.tenantScoped,
          systemRole: created.systemRole,
          permissions: created.permissions,
        },
        requestId: req.id || null,
      });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/memberships/:userId/roles",
  requirePermission(["memberships:write"]),
  async (req, res, next) => {
    try {
      const tenant = requireTenant(req);
      const { userId } = req.params;
      const { roleIds = [] } = req.body ?? {};

      if (!Array.isArray(roleIds)) {
        throw new RegistryError(
          400,
          "VALIDATION_ERROR",
          "roleIds must be an array."
        );
      }

      const updated = await withTenantModels(tenant, async (models, connection) => {
        const Membership = getMembershipModel(connection);
        const Role = getRoleModel(connection);

        const validRoles = await Role.find({ _id: { $in: roleIds } })
          .select("_id")
          .lean();
        if (validRoles.length !== roleIds.length) {
          throw new RegistryError(
            400,
            "INVALID_ROLE",
            "One or more roleIds do not exist in this tenant."
          );
        }

        const membership = await Membership.findOneAndUpdate(
          { userId, tenantId: tenant.tenantId, status: { $ne: "revoked" } },
          { $set: { roleIds: validRoles.map((r) => r._id) } },
          { returnDocument: "after" }
        ).lean();

        if (!membership) {
          throw new RegistryError(
            404,
            "MEMBERSHIP_NOT_FOUND",
            "Active membership was not found for this user."
          );
        }

        await models.AuditLog.create({
          actorId: req.auth?.userId || null,
          tenantId: tenant.tenantId,
          action: "rbac.membership.roles.update",
          resource: "memberships",
          outcome: "allowed",
          requestId: req.id || null,
          metadata: { userId: String(userId), roleCount: validRoles.length },
        });

        return membership;
      });

      res.status(200).json({
        success: true,
        data: {
          userId: String(updated.userId),
          tenantId: updated.tenantId,
          roleIds: (updated.roleIds || []).map((id) => String(id)),
          status: updated.status,
        },
        requestId: req.id || null,
      });
    } catch (err) {
      next(err);
    }
  }
);

export default router;

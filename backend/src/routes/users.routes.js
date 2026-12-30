import { randomBytes, createHash } from "node:crypto";
import { Router } from "express";
import mongoose from "mongoose";
import { requirePermission } from "../middleware/rbac.middleware.js";
import { withTenantModels } from "../services/tenantModels.service.js";
import { getRoleModel } from "../models/tenant/Role.js";
import { getMembershipModel } from "../models/tenant/Membership.js";
import { getInvitationModel } from "../models/tenant/Invitation.js";
import { RegistryError } from "../services/tenantRegistry.service.js";

const router = Router();
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PUBLIC_USER_STATUSES = new Set(["active", "invited", "suspended"]);
const INVITATION_TTL_MS = 72 * 60 * 60 * 1000;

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

/**
 * POST /api/v1/users/invitations
 * Requires users:invite permission. Stores only a hash of the invite token.
 */
router.post(
  "/invitations",
  requirePermission(["users:invite"]),
  async (req, res, next) => {
    try {
      const tenant = requireTenant(req);
      const { email, roleId } = req.body ?? {};

      const normalizedEmail = String(email || "").trim().toLowerCase();
      const details = [];

      if (!EMAIL_PATTERN.test(normalizedEmail)) {
        details.push({ field: "email", message: "A valid email is required." });
      }
      if (!roleId || !mongoose.isValidObjectId(roleId)) {
        details.push({ field: "roleId", message: "A valid roleId is required." });
      }

      if (details.length > 0) {
        return res.status(400).json({
          success: false,
          error: {
            code: "VALIDATION_ERROR",
            message: "Invalid invitation payload.",
            details,
          },
          requestId: req.id || null,
        });
      }

      const rawToken = randomBytes(32).toString("hex");
      const tokenHash = createHash("sha256").update(rawToken).digest("hex");
      const expiresAt = new Date(Date.now() + INVITATION_TTL_MS);

      const invitation = await withTenantModels(tenant, async (models, connection) => {
        const Role = getRoleModel(connection);
        const Membership = getMembershipModel(connection);
        const Invitation = getInvitationModel(connection);

        const role = await Role.findById(roleId).select("_id name").lean();
        if (!role) {
          throw new RegistryError(
            404,
            "ROLE_NOT_FOUND",
            "The specified role does not exist in this tenant."
          );
        }

        const existingUser = await models.User.findOne({ email: normalizedEmail })
          .select("_id status")
          .lean();

        if (existingUser) {
          const existingMembership = await Membership.findOne({
            userId: existingUser._id,
            tenantId: tenant.tenantId,
            status: { $in: ["active", "invited", "suspended"] },
          }).lean();

          if (existingMembership && existingMembership.status === "active") {
            throw new RegistryError(
              409,
              "USER_ALREADY_EXISTS",
              "That user is already an active member of this tenant."
            );
          }
        }

        const pendingInvite = await Invitation.findOne({
          tenantId: tenant.tenantId,
          email: normalizedEmail,
          status: "invited",
          expiresAt: { $gt: new Date() },
        }).lean();

        if (pendingInvite) {
          throw new RegistryError(
            409,
            "INVITATION_ALREADY_PENDING",
            "A pending invitation already exists for this email."
          );
        }

        const created = await Invitation.create({
          tenantId: tenant.tenantId,
          email: normalizedEmail,
          roleId: role._id,
          tokenHash,
          status: "invited",
          invitedBy: req.auth?.userId || null,
          expiresAt,
        });

        await models.AuditLog.create({
          actorId: req.auth?.userId || null,
          tenantId: tenant.tenantId,
          action: "users.invitation.create",
          resource: "invitations",
          outcome: "allowed",
          requestId: req.id || null,
          metadata: { invitationId: String(created._id), roleId: String(role._id) },
        });

        return created;
      });

      return res.status(201).json({
        success: true,
        data: {
          invitation: {
            id: String(invitation._id),
            email: invitation.email,
            roleId: String(invitation.roleId),
            status: invitation.status,
            expiresAt: invitation.expiresAt.toISOString(),
          },
        },
        requestId: req.id || null,
      });
    } catch (err) {
      return next(err);
    }
  }
);

/**
 * GET /api/v1/users?status=invited&page=1&limit=20
 * Requires users:read permission. Always returns status in { active, invited, suspended }.
 */
router.get(
  "/",
  requirePermission(["users:read"]),
  async (req, res, next) => {
    try {
      const tenant = requireTenant(req);
      const statusFilter = req.query.status
        ? String(req.query.status).trim().toLowerCase()
        : null;

      if (statusFilter && !PUBLIC_USER_STATUSES.has(statusFilter)) {
        return res.status(400).json({
          success: false,
          error: {
            code: "VALIDATION_ERROR",
            message: "status must be active, invited, or suspended.",
          },
          requestId: req.id || null,
        });
      }

      const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
      const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));
      const skip = (page - 1) * limit;

      const items = await withTenantModels(tenant, async (models, connection) => {
        const Membership = getMembershipModel(connection);
        const Invitation = getInvitationModel(connection);

        const membershipQuery = {
          tenantId: tenant.tenantId,
          status: statusFilter ? statusFilter : { $in: ["active", "invited", "suspended"] },
        };

        const memberships = await Membership.find(membershipQuery)
          .select("userId roleIds status")
          .lean();

        const userIds = memberships.map((m) => m.userId);
        const users = userIds.length
          ? await models.User.find({ _id: { $in: userIds } })
              .select("email status")
              .lean()
          : [];
        const userMap = new Map(users.map((u) => [String(u._id), u]));

        const results = memberships
          .map((m) => {
            const u = userMap.get(String(m.userId));
            if (!u) return null;
            return {
              id: String(u._id),
              email: u.email,
              roleIds: (m.roleIds || []).map((id) => String(id)),
              status: PUBLIC_USER_STATUSES.has(m.status) ? m.status : "suspended",
            };
          })
          .filter(Boolean);

        if (!statusFilter || statusFilter === "invited") {
          const invites = await Invitation.find({
            tenantId: tenant.tenantId,
            status: "invited",
            expiresAt: { $gt: new Date() },
          })
            .select("email roleId status")
            .lean();

          for (const inv of invites) {
            results.push({
              id: String(inv._id),
              email: inv.email,
              roleIds: [String(inv.roleId)],
              status: "invited",
            });
          }
        }

        return results;
      });

      return res.status(200).json({
        success: true,
        data: {
          users: items.slice(skip, skip + limit),
          pagination: {
            page,
            limit,
            total: items.length,
          },
        },
        requestId: req.id || null,
      });
    } catch (err) {
      return next(err);
    }
  }
);

export default router;

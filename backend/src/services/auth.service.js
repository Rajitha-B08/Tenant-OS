import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { RegistryError } from "./tenantRegistry.service.js";
import { withTenantModels } from "./tenantModels.service.js";
import { getMembershipModel } from "../models/tenant/Membership.js";

const KEY_LEN = 64;
const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1 };

export const hashPassword = (password) => {
  if (typeof password !== "string" || password.length < 12) {
    throw new RegistryError(
      400,
      "WEAK_PASSWORD",
      "Password must be at least 12 characters."
    );
  }

  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(password, salt, KEY_LEN, SCRYPT_PARAMS).toString(
    "hex"
  );
  return `scrypt$${SCRYPT_PARAMS.N}$${SCRYPT_PARAMS.r}$${SCRYPT_PARAMS.p}$${salt}$${derived}`;
};

export const verifyPassword = (password, storedHash) => {
  if (typeof password !== "string" || typeof storedHash !== "string") {
    return false;
  }

  const parts = storedHash.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") {
    return false;
  }

  const N = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  const salt = parts[4];
  const expectedHex = parts[5];

  if (
    !Number.isInteger(N) ||
    !Number.isInteger(r) ||
    !Number.isInteger(p) ||
    !salt ||
    !expectedHex
  ) {
    return false;
  }

  const expected = Buffer.from(expectedHex, "hex");
  const actual = scryptSync(password, salt, expected.length, { N, r, p });

  if (actual.length !== expected.length) {
    return false;
  }

  return timingSafeEqual(actual, expected);
};

export const registerTenantUser = async (
  tenant,
  { email, password },
  { actorId = null, requestId = null } = {}
) => {
  const normalizedEmail = String(email || "").trim().toLowerCase();
  const passwordHash = hashPassword(password);

  return withTenantModels(tenant, async (models, connection) => {
    const Membership = getMembershipModel(connection);

    const existing = await models.User.findOne({ email: normalizedEmail })
      .select("_id")
      .lean();
    if (existing) {
      throw new RegistryError(
        409,
        "USER_EXISTS",
        "An account with this email already exists in this workspace."
      );
    }

    const user = await models.User.create({
      email: normalizedEmail,
      passwordHash,
      status: "active",
      activatedAt: new Date(),
    });

    await Membership.create({
      userId: user._id,
      tenantId: tenant.tenantId,
      roleIds: [],
      status: "active",
      invitedBy: actorId,
    });

    await models.AuditLog.create({
      actorId: actorId || String(user._id),
      tenantId: tenant.tenantId,
      action: "auth.register",
      resource: "users",
      outcome: "allowed",
      requestId,
      metadata: { userId: String(user._id) },
    });

    return {
      userId: String(user._id),
      email: user.email,
      status: user.status,
      tenantId: tenant.tenantId,
    };
  });
};

export const authenticateTenantUser = async (
  tenant,
  { email, password },
  { requestId = null } = {}
) => {
  const normalizedEmail = String(email || "").trim().toLowerCase();

  return withTenantModels(tenant, async (models, connection) => {
    const Membership = getMembershipModel(connection);

    const user = await models.User.findOne({ email: normalizedEmail }).select(
      "+passwordHash status email activatedAt"
    );

    const genericFailure = () =>
      new RegistryError(401, "INVALID_CREDENTIALS", "Invalid email or password.");

    if (!user || !verifyPassword(password, user.passwordHash)) {
      await models.AuditLog.create({
        actorId: user ? String(user._id) : null,
        tenantId: tenant.tenantId,
        action: "auth.login",
        resource: "session",
        outcome: "denied",
        requestId,
        metadata: { reason: "invalid_credentials" },
      });
      throw genericFailure();
    }

    if (user.status !== "active") {
      throw new RegistryError(
        403,
        "ACCOUNT_INACTIVE",
        "Account is not active for this workspace."
      );
    }

    const membership = await Membership.findOne({
      userId: user._id,
      tenantId: tenant.tenantId,
      status: "active",
    }).lean();

    if (!membership) {
      throw new RegistryError(
        403,
        "MEMBERSHIP_INACTIVE",
        "No active membership exists for this tenant."
      );
    }

    user.lastLoginAt = new Date();
    await user.save();

    await models.AuditLog.create({
      actorId: String(user._id),
      tenantId: tenant.tenantId,
      action: "auth.login",
      resource: "session",
      outcome: "allowed",
      requestId,
      metadata: { membershipId: String(membership._id) },
    });

    return {
      userId: String(user._id),
      email: user.email,
      status: user.status,
      tenantId: tenant.tenantId,
      membershipStatus: membership.status,
    };
  });
};

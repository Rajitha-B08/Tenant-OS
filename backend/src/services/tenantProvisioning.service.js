import { getMasterConnection } from "../config/database.js";
import { getTenantModel, getTenantEventModel } from "../models/master/index.js";
import {
  createTenant,
  findTenantBySlug,
  findTenantByTenantId,
  updateTenantStatus,
  RegistryError,
} from "./tenantRegistry.service.js";
import { validateCreateTenant } from "../validators/tenant.validator.js";
import { DATABASE_NAME_PATTERN } from "../constants/tenant.constants.js";
import { authProvisioningStep } from "./authProvisioning.service.js";

const TENANT_META_COLLECTION = "tenant_meta";

// Gives access to a tenant's own database on the same MongoDB server.
// The name is checked again here as a last safety net.
const getTenantDatabase = (tenant) => {
  if (!DATABASE_NAME_PATTERN.test(tenant.databaseName)) {
    throw new Error("Refusing to use an invalid tenant database name.");
  }

  return getMasterConnection().getClient().db(tenant.databaseName);
};

// The steps that prepare a tenant database. Every step can safely run more
// than once, so a retry after a failure never creates duplicates.
// Later milestones add more steps here (collections, system roles).
export const defaultProvisioningSteps = [
  {
    name: "initialize-database",
    run: async (tenant) => {
      const meta = getTenantDatabase(tenant).collection(TENANT_META_COLLECTION);

      await meta.createIndex({ tenantId: 1 }, { unique: true });
      await meta.updateOne(
        { _id: "tenant" },
        { $setOnInsert: { tenantId: tenant.tenantId, initializedAt: new Date() } },
        { upsert: true }
      );
    },
  },
  authProvisioningStep,
  {
    name: "verify-database",
    run: async (tenant) => {
      const meta = await getTenantDatabase(tenant)
        .collection(TENANT_META_COLLECTION)
        .findOne({ _id: "tenant" });

      // Guards against ever mixing up two tenants' databases
      if (!meta || meta.tenantId !== tenant.tenantId) {
        throw new Error("Tenant database verification failed");
      }
    },
  },
];

// Short, safe code for the audit trail. Never the error message.
const safeErrorCode = (error) =>
  String(error?.code ?? error?.name ?? "UNKNOWN")
    .replace(/[^A-Za-z0-9_.-]/g, "")
    .slice(0, 64) || "UNKNOWN";

// Writes an audit event. A problem here is logged but never stops provisioning.
const recordEvent = async (tenant, action, outcome, extra = {}) => {
  try {
    await getTenantEventModel().create({
      tenantId: tenant.tenantId,
      action,
      outcome,
      step: extra.step,
      errorCode: extra.errorCode,
      requestId:
        typeof extra.requestId === "string"
          ? extra.requestId.slice(0, 100)
          : undefined,
    });
  } catch (error) {
    console.error("[audit] could not record event:", error.message);
  }
};

// Finds the registry record for this request, or creates it.
// A repeat of the same request (same slug and same contact email) resumes the
// existing tenant instead of creating a second one.
const getOrCreateRegistryRecord = async (input) => {
  try {
    return { tenant: await createTenant(input), created: true };
  } catch (error) {
    if (error.code !== "TENANT_SLUG_TAKEN") throw error;

    // createTenant already validated the input, so this cannot fail here
    const { data } = validateCreateTenant(input);
    const existing = await findTenantBySlug(data.slug);

    const isSameRequest =
      existing &&
      existing.contactEmail === data.contactEmail &&
      (existing.status === "provisioning" || existing.status === "active");

    if (!isSameRequest) throw error;

    return { tenant: existing, created: false };
  }
};

// Activates the tenant. If another request got there first, that is fine.
const activate = async (tenantId) => {
  try {
    const tenant = await updateTenantStatus(tenantId, "active");
    return { tenant, activatedByThisCall: true };
  } catch (error) {
    if (error.code === "INVALID_STATUS_TRANSITION") {
      const current = await findTenantByTenantId(tenantId);
      if (current?.status === "active") {
        return { tenant: current, activatedByThisCall: false };
      }
    }
    throw error;
  }
};

// Creates a tenant and prepares its database. The tenant only becomes active
// after every step has succeeded. If a step fails, the tenant stays in
// "provisioning" with the failure recorded, and the same request can be
// repeated safely.
export const provisionTenant = async (
  input,
  { requestId, steps = defaultProvisioningSteps } = {}
) => {
  const { tenant, created } = await getOrCreateRegistryRecord(input);

  // Already finished by an earlier request
  if (tenant.status === "active") {
    return { tenant, created: false };
  }

  const Tenant = getTenantModel();

  await Tenant.updateOne(
    { tenantId: tenant.tenantId },
    {
      $inc: { "provisioning.attempts": 1 },
      $set: { "provisioning.lastAttemptAt": new Date() },
    }
  );
  await recordEvent(tenant, "tenant.provisioning.started", "success", { requestId });

  let currentStep = null;

  try {
    for (const step of steps) {
      currentStep = step.name;
      await step.run(tenant);
    }
  } catch (error) {
    const errorCode = safeErrorCode(error);

    // Details stay in the server log only
    console.error(
      `[provisioning] ${tenant.tenantId} failed at "${currentStep}": ${error.message}`
    );

    try {
      await Tenant.updateOne(
        { tenantId: tenant.tenantId },
        {
          $set: {
            "provisioning.lastFailure": {
              step: currentStep,
              code: errorCode,
              at: new Date(),
            },
          },
        }
      );
    } catch (bookkeepingError) {
      console.error("[provisioning] could not store failure state:", bookkeepingError.message);
    }

    await recordEvent(tenant, "tenant.provisioning.failed", "failure", {
      step: currentStep,
      errorCode,
      requestId,
    });

    throw new RegistryError(
      503,
      "TENANT_PROVISIONING_FAILED",
      "Tenant could not be provisioned. It is safe to retry."
    );
  }

  const { tenant: activeTenant, activatedByThisCall } = await activate(tenant.tenantId);

  if (activatedByThisCall) {
    await Tenant.updateOne(
      { tenantId: tenant.tenantId },
      { $unset: { "provisioning.lastFailure": "" } }
    );
    await recordEvent(tenant, "tenant.provisioning.completed", "success", { requestId });
  }

  return { tenant: activeTenant, created };
};

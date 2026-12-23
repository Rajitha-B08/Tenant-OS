import { getTenantModel } from "../models/master/index.js";
import { RegistryError } from "./tenantRegistry.service.js";
import { validateBranding } from "../validators/tenant.validator.js";
import { TENANT_ID_PATTERN } from "../constants/tenant.constants.js";

// Sets the branding of a tenant, or removes it when null is passed.
// The whole branding object is replaced, so the colour is always present.
export const setTenantBranding = async (tenantId, input) => {
  if (typeof tenantId !== "string" || !TENANT_ID_PATTERN.test(tenantId)) {
    throw new RegistryError(404, "TENANT_NOT_FOUND", "Tenant could not be found.");
  }

  let update;

  if (input === null) {
    update = { $unset: { branding: "" } };
  } else {
    const result = validateBranding(input);

    if (!result.success) {
      throw new RegistryError(
        400,
        "VALIDATION_ERROR",
        "Branding data is invalid.",
        result.errors
      );
    }

    update = { $set: { branding: result.data } };
  }

  // Tenants that are being deleted are treated as gone
  const tenant = await getTenantModel().findOneAndUpdate(
    { tenantId, status: { $nin: ["deleting", "deleted"] } },
    update,
    { returnDocument: "after", runValidators: true }
  );

  if (!tenant) {
    throw new RegistryError(404, "TENANT_NOT_FOUND", "Tenant could not be found.");
  }

  return tenant;
};

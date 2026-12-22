import { resolveTenantBySlug, RegistryError } from "../services/tenantRegistry.service.js";
import { toPublicBranding } from "../utils/branding.js";
import {
  SLUG_MIN_LENGTH,
  SLUG_MAX_LENGTH,
  SLUG_PATTERN,
} from "../constants/tenant.constants.js";

// Reads the tenant from the X-Tenant header (for example "acme"), looks it up
// in the registry and attaches it to req.tenant. Only active tenants pass.
// Express reads header names case-insensitively, so x-tenant works too.
//
// The header only says WHICH tenant the caller wants. It proves nothing about
// who the caller is. Login tokens must carry the tenant ID and be checked
// against req.tenant before any protected data is returned.
export const resolveTenant = async (req, res, next) => {
  try {
    const header = req.get("x-tenant");

    if (header === undefined) {
      throw new RegistryError(
        400,
        "TENANT_REQUIRED",
        "The X-Tenant header is required."
      );
    }

    // Normalise first, then check the format before touching the database
    const slug = header.trim().toLowerCase();

    if (
      slug.length < SLUG_MIN_LENGTH ||
      slug.length > SLUG_MAX_LENGTH ||
      !SLUG_PATTERN.test(slug)
    ) {
      throw new RegistryError(
        400,
        "INVALID_TENANT",
        "The X-Tenant header is not a valid tenant name."
      );
    }

    // Throws 404 (unknown, deleting, deleted), 403 (suspended) or 503 (not ready)
    const tenant = await resolveTenantBySlug(slug);

    // Read-only context for everything that runs after this middleware
    req.tenant = Object.freeze({
      tenantId: tenant.tenantId,
      slug: tenant.slug,
      name: tenant.name,
      plan: tenant.plan,
      status: tenant.status,
      databaseName: tenant.databaseName,
      branding: toPublicBranding(tenant.branding),
    });

    next();
  } catch (error) {
    next(error);
  }
};

export default resolveTenant;

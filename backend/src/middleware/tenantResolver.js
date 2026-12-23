import { config } from "../config/env.js";
import {
  resolveTenantBySlug,
  RegistryError,
} from "../services/tenantRegistry.service.js";
import { parseTenantHost } from "../utils/tenantHost.js";
import { toPublicBranding } from "../utils/branding.js";
import {
  SLUG_MIN_LENGTH,
  SLUG_MAX_LENGTH,
  SLUG_PATTERN,
} from "../constants/tenant.constants.js";

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

const isValidSlugFormat = (slug) =>
  typeof slug === "string" &&
  slug.length >= SLUG_MIN_LENGTH &&
  slug.length <= SLUG_MAX_LENGTH &&
  SLUG_PATTERN.test(slug);

const stripPort = (hostHeader) => {
  if (typeof hostHeader !== "string") return "";
  const trimmed = hostHeader.trim().toLowerCase();
  if (trimmed.startsWith("[")) {
    const endIdx = trimmed.indexOf("]");
    return endIdx !== -1 ? trimmed.slice(0, endIdx + 1) : trimmed;
  }
  const colonIdx = trimmed.indexOf(":");
  return colonIdx !== -1 ? trimmed.slice(0, colonIdx) : trimmed;
};

const isLoopbackOrBaseHost = (hostHeader) => {
  const hostname = stripPort(hostHeader);
  return hostname === config.appBaseDomain || LOOPBACK_HOSTS.has(hostname);
};

const mapHostParseError = (reason, hostHeader) => {
  if (reason === "missing") {
    return new RegistryError(
      400,
      "TENANT_REQUIRED",
      "Tenant subdomain or X-Tenant header is required."
    );
  }
  if (reason === "root-domain") {
    return new RegistryError(
      400,
      "TENANT_REQUIRED",
      "Tenant subdomain or X-Tenant header is required."
    );
  }
  if (reason === "reserved-slug") {
    return new RegistryError(
      404,
      "TENANT_NOT_FOUND",
      "Tenant could not be resolved."
    );
  }
  if (reason === "wrong-domain" && isLoopbackOrBaseHost(hostHeader)) {
    return new RegistryError(
      400,
      "TENANT_REQUIRED",
      "Tenant subdomain or X-Tenant header is required."
    );
  }
  return new RegistryError(
    400,
    "INVALID_TENANT_HOST",
    "Host header is not a valid tenant domain."
  );
};

/**
 * Resolves tenant identity server-side:
 * 1. Parses Host subdomain against config.appBaseDomain.
 * 2. In non-production/test, allows X-Tenant on root/loopback hosts for local tooling & legacy tests.
 * 3. If both Host subdomain and X-Tenant are present, rejects mismatches (403 TENANT_MISMATCH).
 * 4. Verifies active tenant status in the master registry and freezes req.tenant.
 */
export const resolveTenant = async (req, res, next) => {
  try {
    const hostHeader = req.get("host");
    const rawHeaderTenant = req.get("x-tenant");
    const hasHeaderTenant = rawHeaderTenant !== undefined;

    let normalizedHeaderSlug = null;
    if (hasHeaderTenant) {
      normalizedHeaderSlug = String(rawHeaderTenant).trim().toLowerCase();
      if (!isValidSlugFormat(normalizedHeaderSlug)) {
        throw new RegistryError(
          400,
          "INVALID_TENANT",
          "The X-Tenant header is not a valid tenant name."
        );
      }
    }

    const parsedHost = parseTenantHost(hostHeader, config.appBaseDomain);
    let resolvedSlug = null;

    if (parsedHost.ok) {
      resolvedSlug = parsedHost.slug;
      if (hasHeaderTenant && normalizedHeaderSlug !== resolvedSlug) {
        throw new RegistryError(
          403,
          "TENANT_MISMATCH",
          "X-Tenant header does not match the resolved host tenant."
        );
      }
    } else if (
      hasHeaderTenant &&
      !config.isProduction &&
      (parsedHost.reason === "root-domain" ||
        parsedHost.reason === "wrong-domain") &&
      isLoopbackOrBaseHost(hostHeader)
    ) {
      resolvedSlug = normalizedHeaderSlug;
    } else {
      throw mapHostParseError(parsedHost.reason, hostHeader);
    }

    const tenant = await resolveTenantBySlug(resolvedSlug);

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

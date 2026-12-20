export const BASE_DOMAIN = (import.meta.env.VITE_BASE_DOMAIN || "localhost").toLowerCase();

// These rules mirror the backend tenant rules (backend/src/constants/tenant.constants.js)
const SLUG_MIN_LENGTH = 3;
const SLUG_MAX_LENGTH = 63;
const TENANT_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

// Names that can never be a tenant, because they belong to the platform
const RESERVED_SUBDOMAINS = [
  "admin",
  "api",
  "app",
  "assets",
  "auth",
  "billing",
  "cdn",
  "dashboard",
  "docs",
  "ftp",
  "internal",
  "localhost",
  "login",
  "mail",
  "master",
  "root",
  "static",
  "status",
  "support",
  "system",
  "tenantos",
  "www",
];

export function isValidTenantName(name) {
  return (
    typeof name === "string" &&
    name.length >= SLUG_MIN_LENGTH &&
    name.length <= SLUG_MAX_LENGTH &&
    TENANT_PATTERN.test(name) &&
    !RESERVED_SUBDOMAINS.includes(name)
  );
}

export function getSubdomain(hostname) {
  const host = (hostname || "").toLowerCase();

  // The root domain itself (localhost or tenantos.com) has no tenant
  if (host === BASE_DOMAIN) return null;

  // The hostname must end with ".<base domain>", e.g. "acme.localhost"
  const suffix = `.${BASE_DOMAIN}`;
  if (!host.endsWith(suffix)) return null;

  const subdomain = host.slice(0, -suffix.length);

  return isValidTenantName(subdomain) ? subdomain : null;
}
export const BASE_DOMAIN = (import.meta.env.VITE_BASE_DOMAIN || "localhost").toLowerCase();

// Subdomains that belong to the platform itself, not to a tenant
const RESERVED_SUBDOMAINS = ["www", "app", "admin", "api"];

// Valid tenant name: letters, numbers and hyphens (no hyphen at the start or end)
const TENANT_PATTERN = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/;

export function getSubdomain(hostname) {
  const host = (hostname || "").toLowerCase();

  // The root domain itself (localhost or tenantos.com) has no tenant
  if (host === BASE_DOMAIN) return null;

  // The hostname must end with ".<base domain>", e.g. "acme.localhost"
  const suffix = `.${BASE_DOMAIN}`;
  if (!host.endsWith(suffix)) return null;

  const subdomain = host.slice(0, -suffix.length);

  if (RESERVED_SUBDOMAINS.includes(subdomain)) return null;
  if (!TENANT_PATTERN.test(subdomain)) return null;

  return subdomain;
}

export function isValidTenantName(name) {
  return TENANT_PATTERN.test(name) && !RESERVED_SUBDOMAINS.includes(name);
}
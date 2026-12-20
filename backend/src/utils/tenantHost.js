import {
  SLUG_MIN_LENGTH,
  SLUG_MAX_LENGTH,
  SLUG_PATTERN,
  RESERVED_SLUGS,
} from "../constants/tenant.constants.js";

// Why a host was rejected. Used for logs and tests, never shown to clients.
export const TENANT_HOST_ERRORS = Object.freeze({
  MISSING: "missing",
  MALFORMED: "malformed",
  INVALID_PORT: "invalid-port",
  ROOT_DOMAIN: "root-domain",
  WRONG_DOMAIN: "wrong-domain",
  NESTED_SUBDOMAIN: "nested-subdomain",
  INVALID_SLUG: "invalid-slug",
  RESERVED_SLUG: "reserved-slug",
});

// One DNS label: letters, numbers and hyphens, not starting or ending with a hyphen
const DNS_LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

// Longest host we accept: 253 characters of name plus a ":65535" port
const MAX_HOST_LENGTH = 259;

// Leaves room for a 63 character slug and the dot in front of the base domain
const MAX_BASE_DOMAIN_LENGTH = 189;

// Checks and normalises the configured base domain, for example "tenantos.local".
// Throws when it is not usable, so a bad setting stops the app at startup.
export const normalizeBaseDomain = (value) => {
  if (typeof value !== "string") {
    throw new TypeError("Base domain must be a string.");
  }

  const domain = value.trim().toLowerCase();
  const labels = domain.split(".");

  const valid =
    domain.length > 0 &&
    domain.length <= MAX_BASE_DOMAIN_LENGTH &&
    labels.every((label) => DNS_LABEL.test(label)) &&
    // an all-number ending would make it an IP address, not a domain name
    !/^\d+$/.test(labels[labels.length - 1]);

  if (!valid) {
    throw new Error(
      "Invalid base domain. Use a plain domain name such as tenantos.local or localhost."
    );
  }

  return domain;
};

const fail = (reason) => ({ ok: false, reason });

// Takes the value of a Host header (for example "ACME.tenantos.local:5050") and
// returns { ok: true, slug: "acme" } or { ok: false, reason }.
//
// It only says which tenant name the host contains. It does not check that
// the tenant exists, and the result must never be trusted as proof of identity.
export const parseTenantHost = (host, baseDomain) => {
  const base = normalizeBaseDomain(baseDomain);

  if (typeof host !== "string") return fail(TENANT_HOST_ERRORS.MISSING);

  // Only spaces and tabs are trimmed. A stray line break is a malformed host.
  const value = host.replace(/^[ \t]+|[ \t]+$/g, "");

  if (value.length === 0) return fail(TENANT_HOST_ERRORS.MISSING);
  if (value.length > MAX_HOST_LENGTH) return fail(TENANT_HOST_ERRORS.MALFORMED);

  // Split off an optional port. IPv6 literals such as [::1] are never tenants.
  if (value.startsWith("[")) return fail(TENANT_HOST_ERRORS.MALFORMED);

  const colon = value.indexOf(":");
  if (colon !== value.lastIndexOf(":")) return fail(TENANT_HOST_ERRORS.MALFORMED);

  let hostname = value;

  if (colon !== -1) {
    hostname = value.slice(0, colon);
    const port = value.slice(colon + 1);

    if (hostname.length === 0) return fail(TENANT_HOST_ERRORS.MALFORMED);

    if (!/^[1-9]\d{0,4}$/.test(port) || Number(port) > 65535) {
      return fail(TENANT_HOST_ERRORS.INVALID_PORT);
    }
  }

  // Host names are not case sensitive. A single trailing dot is legal DNS.
  hostname = hostname.toLowerCase();
  if (hostname.endsWith(".")) hostname = hostname.slice(0, -1);

  // Plain ASCII letters, numbers, dots and hyphens only. This rejects slashes,
  // @, ?, #, %, spaces, line breaks, null bytes and non-ASCII look-alike letters.
  if (!/^[a-z0-9.-]+$/.test(hostname)) return fail(TENANT_HOST_ERRORS.MALFORMED);

  if (!hostname.split(".").every((label) => DNS_LABEL.test(label))) {
    return fail(TENANT_HOST_ERRORS.MALFORMED);
  }

  if (hostname === base) return fail(TENANT_HOST_ERRORS.ROOT_DOMAIN);

  // The dot matters: "evil-tenantos.local" must not count as a tenant host
  if (!hostname.endsWith(`.${base}`)) return fail(TENANT_HOST_ERRORS.WRONG_DOMAIN);

  const slug = hostname.slice(0, hostname.length - base.length - 1);

  if (slug.includes(".")) return fail(TENANT_HOST_ERRORS.NESTED_SUBDOMAIN);

  if (
    slug.length < SLUG_MIN_LENGTH ||
    slug.length > SLUG_MAX_LENGTH ||
    !SLUG_PATTERN.test(slug)
  ) {
    return fail(TENANT_HOST_ERRORS.INVALID_SLUG);
  }

  if (RESERVED_SLUGS.includes(slug)) return fail(TENANT_HOST_ERRORS.RESERVED_SLUG);

  return { ok: true, slug };
};

// Shortcut: the slug, or null when the host is not a valid tenant host
export const extractTenantSlug = (host, baseDomain) => {
  const result = parseTenantHost(host, baseDomain);
  return result.ok ? result.slug : null;
};

// Shared rules for the tenant registry. The Mongoose model and the request
// validator both import from here so the rules can never drift apart.

export const SLUG_MIN_LENGTH = 3;
export const SLUG_MAX_LENGTH = 63; // a DNS label cannot be longer than 63 characters

// lowercase letters and numbers, with single hyphens between them
export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

// Names that must never become a tenant subdomain
export const RESERVED_SLUGS = Object.freeze([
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
]);

export const TENANT_STATUSES = Object.freeze([
  "provisioning",
  "active",
  "suspended",
  "deleting",
  "deleted",
]);

export const TENANT_PLANS = Object.freeze([
  "free",
  "starter",
  "pro",
  "enterprise",
]);

// tn_ followed by 24 hex characters
export const TENANT_ID_PATTERN = /^tn_[a-f0-9]{24}$/;

// tenant_ followed by the same 24 hex characters
export const DATABASE_NAME_PATTERN = /^tenant_[a-f0-9]{24}$/;

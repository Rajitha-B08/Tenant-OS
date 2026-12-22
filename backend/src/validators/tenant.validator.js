import { z } from "zod";
import {
  SLUG_MIN_LENGTH,
  SLUG_MAX_LENGTH,
  SLUG_PATTERN,
  RESERVED_SLUGS,
  TENANT_PLANS,
} from "../constants/tenant.constants.js";
import {
  BRANDING_COLOR_PATTERN,
  LOGO_URL_MAX_LENGTH,
  parseLogoUrl,
} from "../utils/branding.js";

// One consistent way to normalise a slug before any lookup or comparison
export const normalizeSlug = (value) => String(value).trim().toLowerCase();

// Look of the tenant's login page. The colour is stored in lowercase and the
// logo address in its normalised form. A logo is optional and may be null.
export const brandingSchema = z.strictObject({
  primaryColor: z
    .string()
    .trim()
    .regex(
      BRANDING_COLOR_PATTERN,
      "Primary colour must be a 6-digit hex colour such as #0d9488"
    )
    .transform((value) => value.toLowerCase()),
  logoUrl: z
    .string()
    .max(LOGO_URL_MAX_LENGTH, "Logo URL is too long")
    .nullable()
    .default(null)
    .refine(
      (value) => value === null || parseLogoUrl(value) !== null,
      "Logo URL must be a public https address"
    )
    .transform((value) => (value === null ? null : parseLogoUrl(value))),
});

// strictObject rejects any field that is not listed here, so a client cannot
// send tenantId, databaseName, status and so on.
export const createTenantSchema = z.strictObject({
  name: z
    .string()
    .trim()
    .min(2, "Tenant name must be at least 2 characters")
    .max(100, "Tenant name cannot exceed 100 characters"),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .min(SLUG_MIN_LENGTH, `Slug must be at least ${SLUG_MIN_LENGTH} characters`)
    .max(SLUG_MAX_LENGTH, `Slug cannot exceed ${SLUG_MAX_LENGTH} characters`)
    .regex(
      SLUG_PATTERN,
      "Slug must contain only lowercase letters, numbers, and single hyphens"
    )
    .refine((value) => !RESERVED_SLUGS.includes(value), "This slug is reserved"),
  contactEmail: z
    .string()
    .trim()
    .toLowerCase()
    .max(254, "Email is too long")
    .email("Please provide a valid email address"),
  plan: z.enum(TENANT_PLANS, "Invalid plan").default("free"),
  branding: brandingSchema.optional(),
});

const formatIssues = (issues) =>
  issues.flatMap((issue) => {
    if (issue.code === "unrecognized_keys") {
      return issue.keys.map((key) => ({
        field: key,
        message: "This field is not allowed",
      }));
    }

    return [
      {
        field: issue.path.join(".") || "body",
        message: issue.message,
      },
    ];
  });

// Returns { success: true, data } or { success: false, errors: [{ field, message }] }
export const validateCreateTenant = (input) => {
  const result = createTenantSchema.safeParse(input);

  if (result.success) {
    return { success: true, data: result.data };
  }

  return { success: false, errors: formatIssues(result.error.issues) };
};

// Same checks for a branding update. Returns the same result shape.
export const validateBranding = (input) => {
  const result = brandingSchema.safeParse(input);

  if (result.success) {
    return { success: true, data: result.data };
  }

  return { success: false, errors: formatIssues(result.error.issues) };
};

import { z } from "zod";
import {
  SLUG_MIN_LENGTH,
  SLUG_MAX_LENGTH,
  SLUG_PATTERN,
  RESERVED_SLUGS,
  TENANT_PLANS,
} from "../constants/tenant.constants.js";

// One consistent way to normalise a slug before any lookup or comparison
export const normalizeSlug = (value) => String(value).trim().toLowerCase();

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

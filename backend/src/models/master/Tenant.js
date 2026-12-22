import mongoose from "mongoose";
import { randomBytes } from "node:crypto";
import {
  SLUG_MIN_LENGTH,
  SLUG_MAX_LENGTH,
  SLUG_PATTERN,
  RESERVED_SLUGS,
  TENANT_STATUSES,
  TENANT_PLANS,
  TENANT_ID_PATTERN,
  DATABASE_NAME_PATTERN,
} from "../../constants/tenant.constants.js";
import { BRANDING_COLOR_PATTERN, parseLogoUrl } from "../../utils/branding.js";

// Opaque ID that never changes. It is what signed tokens will carry later.
const generateTenantId = () => `tn_${randomBytes(12).toString("hex")}`;

// The database name is always derived from the tenant ID on the server,
// never from the slug or anything a client sends.
const databaseNameFor = (tenantId) => `tenant_${tenantId.slice(3)}`;

// Optional look of the tenant's login page. A tenant without branding simply
// has no branding field, and the frontend uses its default theme.
const brandingSchema = new mongoose.Schema(
  {
    primaryColor: {
      type: String,
      required: [true, "Primary colour is required"],
      trim: true,
      lowercase: true,
      match: [
        BRANDING_COLOR_PATTERN,
        "Primary colour must be a 6-digit hex colour such as #0d9488",
      ],
    },
    logoUrl: {
      type: String,
      default: null,
      trim: true,
      validate: {
        validator: (value) =>
          value === null || value === undefined || parseLogoUrl(value) !== null,
        message: "Logo URL must be a public https address",
      },
    },
  },
  { _id: false }
);

const tenantSchema = new mongoose.Schema(
  {
    tenantId: {
      type: String,
      required: [true, "Tenant ID is required"],
      unique: true,
      immutable: true,
      default: generateTenantId,
      match: [TENANT_ID_PATTERN, "Invalid tenant ID format"],
    },
    name: {
      type: String,
      required: [true, "Tenant name is required"],
      trim: true,
      minlength: [2, "Tenant name must be at least 2 characters"],
      maxlength: [100, "Tenant name cannot exceed 100 characters"],
    },
    slug: {
      type: String,
      required: [true, "Tenant slug is required"],
      unique: true,
      lowercase: true,
      trim: true,
      minlength: [
        SLUG_MIN_LENGTH,
        `Slug must be at least ${SLUG_MIN_LENGTH} characters`,
      ],
      maxlength: [
        SLUG_MAX_LENGTH,
        `Slug cannot exceed ${SLUG_MAX_LENGTH} characters`,
      ],
      match: [
        SLUG_PATTERN,
        "Slug must contain only lowercase letters, numbers, and single hyphens",
      ],
      validate: {
        validator: (value) => !RESERVED_SLUGS.includes(value),
        message: "This slug is reserved",
      },
    },
    databaseName: {
      type: String,
      required: [true, "Tenant database name is required"],
      unique: true,
      immutable: true,
      match: [DATABASE_NAME_PATTERN, "Invalid database name format"],
    },
    status: {
      type: String,
      enum: {
        values: TENANT_STATUSES,
        message: "{VALUE} is not a valid tenant status",
      },
      default: "provisioning",
      index: true,
    },
    plan: {
      type: String,
      enum: {
        values: TENANT_PLANS,
        message: "{VALUE} is not a valid plan",
      },
      default: "free",
    },
    contactEmail: {
      type: String,
      required: [true, "Primary contact email is required"],
      lowercase: true,
      trim: true,
      match: [/^\S+@\S+\.\S+$/, "Please provide a valid email address"],
    },
    branding: {
      type: brandingSchema,
      default: undefined,
    },
    // Progress of the provisioning workflow. Internal only: never sent to clients.
    // A failure stores the step name and a short code, never the error text.
    provisioning: {
      attempts: { type: Number, default: 0 },
      lastAttemptAt: { type: Date },
      lastFailure: {
        step: { type: String },
        code: { type: String },
        at: { type: Date },
      },
    },
  },
  {
    timestamps: true,
    collection: "tenants",
    toJSON: {
      // Internal details never leave the API
      transform(doc, ret) {
        delete ret._id;
        delete ret.__v;
        delete ret.databaseName;
        delete ret.provisioning;
        return ret;
      },
    },
  }
);

// For a new tenant the database name is always overwritten from the tenant ID,
// so a value supplied by a client is thrown away.
tenantSchema.pre("validate", function () {
  if (this.isNew && this.tenantId) {
    this.databaseName = databaseNameFor(this.tenantId);
  }
});

tenantSchema.methods.isOperational = function () {
  return this.status === "active";
};

export { tenantSchema };

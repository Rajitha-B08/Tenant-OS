import mongoose from "mongoose";

const tenantSchema = new mongoose.Schema(
  {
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
      match: [
        /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
        "Slug must contain only lowercase letters, numbers, and hyphens",
      ],
    },
    domain: {
      type: String,
      unique: true,
      sparse: true,
      lowercase: true,
      trim: true,
      match: [
        /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/,
        "Please provide a valid domain name",
      ],
    },
    status: {
      type: String,
      enum: {
        values: ["provisioning", "active", "suspended", "archived"],
        message: "{VALUE} is not a valid tenant status",
      },
      default: "provisioning",
      index: true,
    },
    plan: {
      type: String,
      enum: ["free", "starter", "pro", "enterprise"],
      default: "free",
    },
    dbConfig: {
      dbName: {
        type: String,
        required: [true, "Tenant database name is required"],
        unique: true,
        trim: true,
        match: [
          /^[a-zA-Z0-9_-]+$/,
          "Database name can only contain letters, numbers, underscores, and hyphens",
        ],
      },
      uri: {
        type: String,
        default: null,
        select: false,
      },
    },
    contactEmail: {
      type: String,
      required: [true, "Primary contact email is required"],
      lowercase: true,
      trim: true,
      match: [/^\S+@\S+\.\S+$/, "Please provide a valid email address"],
    },
    metadata: {
      type: Map,
      of: String,
      default: {},
    },
  },
  {
    timestamps: true,
    collection: "tenants",
  }
);

tenantSchema.pre("validate", function () {
  if (this.slug && (!this.dbConfig || !this.dbConfig.dbName)) {
    const sanitizedSlug = this.slug.replace(/-/g, "_");
    this.dbConfig = {
      ...this.dbConfig,
      dbName: `tenant_${sanitizedSlug}`,
    };
  }
});

tenantSchema.methods.isOperational = function () {
  return this.status === "active";
};

const Tenant = mongoose.models.Tenant || mongoose.model("Tenant", tenantSchema);

export default Tenant;

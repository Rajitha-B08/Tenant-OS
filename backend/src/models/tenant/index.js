import mongoose from "mongoose";

const { Schema } = mongoose;

const userSchema = new Schema(
  {
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
    },
    passwordHash: {
      type: String,
      required: true,
      select: false,
    },
    status: {
      type: String,
      enum: ["invited", "active", "suspended", "disabled"],
      default: "active",
      required: true,
    },
  },
  { timestamps: true }
);
userSchema.index({ email: 1 }, { unique: true });

const membershipSchema = new Schema(
  {
    userId: {
      type: Schema.Types.ObjectId,
      required: true,
      index: true,
    },
    tenantId: {
      type: String,
      required: true,
      index: true,
    },
    roleIds: {
      type: [Schema.Types.ObjectId],
      default: [],
    },
    status: {
      type: String,
      enum: ["active", "invited", "suspended", "revoked"],
      default: "active",
      required: true,
    },
  },
  { timestamps: true }
);
membershipSchema.index(
  { userId: 1, tenantId: 1 },
  { unique: true, partialFilterExpression: { status: { $in: ["active", "invited"] } } }
);

const roleSchema = new Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    tenantScoped: {
      type: Boolean,
      default: true,
      required: true,
    },
    permissions: {
      type: [String],
      default: [],
    },
    systemRole: {
      type: Boolean,
      default: false,
      required: true,
    },
  },
  { timestamps: true }
);
roleSchema.index({ name: 1 }, { unique: true });

const auditLogSchema = new Schema(
  {
    actorId: {
      type: String,
      default: null,
    },
    tenantId: {
      type: String,
      required: true,
      index: true,
    },
    action: {
      type: String,
      required: true,
      trim: true,
    },
    resource: {
      type: String,
      required: true,
      trim: true,
    },
    outcome: {
      type: String,
      enum: ["allowed", "denied", "error"],
      required: true,
    },
    requestId: {
      type: String,
      default: null,
    },
    metadata: {
      type: Schema.Types.Mixed,
      default: {},
    },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);
auditLogSchema.index({ tenantId: 1, createdAt: -1 });

const usageEventSchema = new Schema(
  {
    tenantId: {
      type: String,
      required: true,
      index: true,
    },
    metric: {
      type: String,
      required: true,
      trim: true,
    },
    quantity: {
      type: Number,
      required: true,
      min: 0,
    },
    idempotencyKey: {
      type: String,
      required: true,
      trim: true,
    },
    occurredAt: {
      type: Date,
      default: Date.now,
      required: true,
    },
    aggregationStatus: {
      type: String,
      enum: ["pending", "synced", "failed"],
      default: "pending",
      required: true,
    },
  },
  { timestamps: true }
);
usageEventSchema.index({ tenantId: 1, idempotencyKey: 1 }, { unique: true });

const TENANT_SCHEMAS = Object.freeze({
  User: { schema: userSchema, collection: "users" },
  Membership: { schema: membershipSchema, collection: "memberships" },
  Role: { schema: roleSchema, collection: "roles" },
  AuditLog: { schema: auditLogSchema, collection: "auditLogs" },
  UsageEvent: { schema: usageEventSchema, collection: "usageEvents" },
});

/**
 * Binds all tenant-scoped models to the given Mongoose connection.
 * Never touches mongoose.models (the global default connection registry).
 */
export const getTenantModelsForConnection = (connection) => {
  if (!connection || typeof connection.model !== "function") {
    throw new Error("A valid Mongoose connection is required to bind tenant models.");
  }

  const bound = {};

  for (const [modelName, { schema, collection }] of Object.entries(TENANT_SCHEMAS)) {
    bound[modelName] = connection.models[modelName]
      ? connection.models[modelName]
      : connection.model(modelName, schema, collection);
  }

  return Object.freeze(bound);
};

export const TENANT_MODEL_NAMES = Object.freeze(Object.keys(TENANT_SCHEMAS));

import mongoose from "mongoose";

const { Schema } = mongoose;

export const SYSTEM_ROLES = Object.freeze({
  OWNER: "owner",
  ADMIN: "admin",
  MEMBER: "member",
  VIEWER: "viewer",
});

export const roleSchema = new Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 64,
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
  {
    timestamps: true,
    collection: "roles",
    toJSON: {
      transform(_doc, ret) {
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

roleSchema.index({ name: 1 }, { unique: true });

/**
 * Binds Role to an explicit tenant Mongoose connection.
 * Never falls back to mongoose.models (global default connection).
 */
export const getRoleModel = (connection) => {
  if (!connection || typeof connection.model !== "function") {
    throw new Error("A valid tenant Mongoose connection is required for Role.");
  }
  return connection.models.Role || connection.model("Role", roleSchema, "roles");
};

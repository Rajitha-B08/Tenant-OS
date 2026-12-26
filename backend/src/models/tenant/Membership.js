import mongoose from "mongoose";
import { TENANT_ID_PATTERN } from "../../constants/tenant.constants.js";

const { Schema } = mongoose;

export const MEMBERSHIP_STATUSES = Object.freeze([
  "active",
  "invited",
  "suspended",
  "revoked",
]);

export const membershipSchema = new Schema(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    tenantId: {
      type: String,
      required: true,
      immutable: true,
      match: TENANT_ID_PATTERN,
      index: true,
    },
    roleIds: {
      type: [Schema.Types.ObjectId],
      ref: "Role",
      default: [],
    },
    status: {
      type: String,
      enum: MEMBERSHIP_STATUSES,
      default: "invited",
      required: true,
    },
    invitedBy: {
      type: String,
      default: null,
    },
  },
  {
    timestamps: true,
    collection: "memberships",
    toJSON: {
      transform(_doc, ret) {
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

membershipSchema.index(
  { userId: 1, tenantId: 1 },
  {
    unique: true,
    partialFilterExpression: { status: { $in: ["active", "invited"] } },
  }
);

/**
 * Binds Membership to an explicit tenant Mongoose connection.
 * Never falls back to mongoose.models (global default connection).
 */
export const getMembershipModel = (connection) => {
  if (!connection || typeof connection.model !== "function") {
    throw new Error(
      "A valid tenant Mongoose connection is required for Membership."
    );
  }
  return (
    connection.models.Membership ||
    connection.model("Membership", membershipSchema, "memberships")
  );
};

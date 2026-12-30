import mongoose from "mongoose";
import { TENANT_ID_PATTERN } from "../../constants/tenant.constants.js";

const { Schema } = mongoose;

export const INVITATION_STATUSES = Object.freeze([
  "invited",
  "accepted",
  "revoked",
  "expired",
]);

export const invitationSchema = new Schema(
  {
    tenantId: {
      type: String,
      required: true,
      immutable: true,
      match: TENANT_ID_PATTERN,
      index: true,
    },
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 254,
    },
    roleId: {
      type: Schema.Types.ObjectId,
      ref: "Role",
      required: true,
    },
    tokenHash: {
      type: String,
      required: true,
      select: false,
    },
    status: {
      type: String,
      enum: INVITATION_STATUSES,
      default: "invited",
      required: true,
    },
    invitedBy: {
      type: String,
      default: null,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    acceptedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    collection: "invitations",
    toJSON: {
      transform(_doc, ret) {
        ret.id = String(ret._id);
        delete ret._id;
        delete ret.__v;
        delete ret.tokenHash;
        return ret;
      },
    },
  }
);

invitationSchema.index(
  { tenantId: 1, email: 1 },
  {
    unique: true,
    partialFilterExpression: { status: "invited" },
  }
);

/**
 * Binds Invitation to an explicit tenant Mongoose connection.
 * Never falls back to mongoose.models (global default connection).
 */
export const getInvitationModel = (connection) => {
  if (!connection || typeof connection.model !== "function") {
    throw new Error(
      "A valid tenant Mongoose connection is required for Invitation."
    );
  }
  return (
    connection.models.Invitation ||
    connection.model("Invitation", invitationSchema, "invitations")
  );
};

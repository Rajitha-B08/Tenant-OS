import mongoose from "mongoose";
import { TENANT_ID_PATTERN } from "../../constants/tenant.constants.js";

export const TENANT_EVENT_ACTIONS = Object.freeze([
  "tenant.provisioning.started",
  "tenant.provisioning.completed",
  "tenant.provisioning.failed",
  "tenant.branding.updated",
]);

// Platform-level audit trail for tenant lifecycle and branding events.
// It stores IDs, step names and short codes only. Never error text,
// connection strings, tokens or personal data.
const tenantEventSchema = new mongoose.Schema(
  {
    tenantId: {
      type: String,
      required: true,
      match: [TENANT_ID_PATTERN, "Invalid tenant ID format"],
    },
    action: {
      type: String,
      required: true,
      enum: TENANT_EVENT_ACTIONS,
    },
    outcome: {
      type: String,
      required: true,
      enum: ["success", "failure"],
    },
    step: { type: String, maxlength: 64 },
    errorCode: { type: String, maxlength: 64 },
    requestId: { type: String, maxlength: 100 },
    actorId: { type: String, maxlength: 64 },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    collection: "tenantEvents",
  }
);

tenantEventSchema.index({ tenantId: 1, createdAt: -1 });

export { tenantEventSchema };

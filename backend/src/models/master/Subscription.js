
import mongoose from "mongoose";
import { TENANT_ID_PATTERN } from "../../constants/tenant.constants.js";

const subscriptionSchema = new mongoose.Schema(
  {
    tenantId: {
      type: String,
      required: true,
      immutable: true,
      match: [TENANT_ID_PATTERN, "Invalid tenant ID format"],
      index: true,
    },

    status: {
      type: String,
      enum: ["trialing", "active", "past_due", "canceled", "expired"],
      default: "active",
      required: true,
    },

    billingCycle: {
      type: String,
      enum: ["monthly", "yearly"],
      default: "monthly",
      required: true,
    },

    currency: {
      type: String,
      enum: ["INR"],
      default: "INR",
      required: true,
    },

    currentPeriodStart: {
      type: Date,
      required: true,
    },

    currentPeriodEnd: {
      type: Date,
      required: true,
      validate: {
        validator(value) {
          return !this.currentPeriodStart ||
            value > this.currentPeriodStart;
        },
        message: "Billing period end must be after its start",
      },
    },

    trialEndsAt: {
      type: Date,
      default: null,
    },

    cancelAtPeriodEnd: {
      type: Boolean,
      default: false,
    },

    canceledAt: {
      type: Date,
      default: null,
    },

    startedAt: {
      type: Date,
      default: Date.now,
      required: true,
    },

    nextBillingAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    collection: "subscriptions",
  }
);

// One current subscription record per tenant.
subscriptionSchema.index(
  { tenantId: 1 },
  { unique: true, name: "unique_subscription_per_tenant" }
);

subscriptionSchema.index({ status: 1, nextBillingAt: 1 });

export { subscriptionSchema };

import mongoose from "mongoose";
import { TENANT_ID_PATTERN, TENANT_PLANS } from "../../constants/tenant.constants.js";

const isNonNegativeInteger = (value) =>
  Number.isSafeInteger(value) && value >= 0;

const invoiceLineItemSchema = new mongoose.Schema(
  {
    description: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },

    metric: {
      type: String,
      trim: true,
      default: null,
    },

    quantity: {
      type: Number,
      required: true,
      min: 0,
    },

    unitPricePaise: {
      type: Number,
      required: true,
      validate: {
        validator: isNonNegativeInteger,
        message: "Unit price must be a non-negative integer in paise",
      },
    },

    amountPaise: {
      type: Number,
      required: true,
      validate: {
        validator: isNonNegativeInteger,
        message: "Amount must be a non-negative integer in paise",
      },
    },
  },
  { _id: false }
);

const invoiceSchema = new mongoose.Schema(
  {
    tenantId: {
      type: String,
      required: true,
      immutable: true,
      match: [TENANT_ID_PATTERN, "Invalid tenant ID format"],
    },

    subscriptionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Subscription",
      required: true,
    },

    invoiceNumber: {
      type: String,
      required: true,
      trim: true,
    },

    // Snapshot of the tenant's plan when this invoice was generated.
    plan: {
      type: String,
      enum: TENANT_PLANS,
      required: true,
    },

    currency: {
      type: String,
      enum: ["INR"],
      default: "INR",
      required: true,
    },

    periodStart: {
      type: Date,
      required: true,
    },

    periodEnd: {
      type: Date,
      required: true,
      validate: {
        validator(value) {
          return !this.periodStart || value > this.periodStart;
        },
        message: "Invoice period end must be after its start",
      },
    },

    lineItems: {
      type: [invoiceLineItemSchema],
      default: [],
    },

    subtotalPaise: {
      type: Number,
      required: true,
      default: 0,
      validate: {
        validator: isNonNegativeInteger,
        message: "Subtotal must be a non-negative integer in paise",
      },
    },

    taxRateBps: {
      type: Number,
      default: 0,
      min: 0,
      max: 10000,
    },

    taxAmountPaise: {
      type: Number,
      required: true,
      default: 0,
      validate: {
        validator: isNonNegativeInteger,
        message: "Tax must be a non-negative integer in paise",
      },
    },

    totalPaise: {
      type: Number,
      required: true,
      default: 0,
      validate: {
        validator: isNonNegativeInteger,
        message: "Total must be a non-negative integer in paise",
      },
    },

    status: {
      type: String,
      enum: ["draft", "issued", "paid", "overdue", "void"],
      default: "draft",
      required: true,
    },

    issuedAt: {
      type: Date,
      default: null,
    },

    dueAt: {
      type: Date,
      default: null,
    },

    paidAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    collection: "invoices",
  }
);

// Invoice numbers need only be unique within a tenant.
invoiceSchema.index(
  { tenantId: 1, invoiceNumber: 1 },
  { unique: true, name: "unique_invoice_number_per_tenant" }
);

invoiceSchema.index({ tenantId: 1, createdAt: -1 });
invoiceSchema.index({ status: 1, dueAt: 1 });

export { invoiceSchema };
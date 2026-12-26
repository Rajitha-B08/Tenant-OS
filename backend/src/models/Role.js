import mongoose from 'mongoose';
import { isValidPermission } from '../config/permissions.js';
import { TENANT_ID_PATTERN } from '../constants/tenant.constants.js';

export const roleSchema = new mongoose.Schema(
  {
    // String, not ObjectId: the tenant registry owns this id and its format.
    tenantId: {
      type: String,
      required: [true, 'Tenant is required'],
      match: [TENANT_ID_PATTERN, 'Invalid tenant ID format'],
      immutable: true,
    },

    name: {
      type: String,
      required: [true, 'Role name is required'],
      trim: true,
      minlength: [2, 'Role name must be at least 2 characters'],
      maxlength: [50, 'Role name must not exceed 50 characters'],
    },

    // Lower-cased copy of name: makes "Manager" and "manager" collide.
    nameKey: { type: String, required: true, lowercase: true, trim: true },

    description: { type: String, trim: true, maxlength: 200, default: '' },

    permissions: {
      type: [String],
      default: [],
      validate: {
        validator: (keys) => keys.every(isValidPermission),
        message: 'One or more permissions are not recognised',
      },
    },

    isSystem: { type: Boolean, default: false },
    isDefault: { type: Boolean, default: false },
  },
  { timestamps: true }
);

// An async hook (no `next` callback) works on every Mongoose version, including 9.
roleSchema.pre('validate', async function normalise() {
  if (typeof this.name === 'string') this.nameKey = this.name.trim().toLowerCase();
  if (Array.isArray(this.permissions)) this.permissions = [...new Set(this.permissions)];
});

// Role names are unique within a tenant, not globally.
roleSchema.index({ tenantId: 1, nameKey: 1 }, { unique: true });

// At most one default role per tenant.
roleSchema.index(
  { tenantId: 1 },
  { unique: true, partialFilterExpression: { isDefault: true }, name: 'one_default_role_per_tenant' }
);

roleSchema.set('toJSON', {
  versionKey: false,
  transform: (_doc, ret) => {
    ret.id = ret._id;
    delete ret._id;
    delete ret.nameKey;
    return ret;
  },
});
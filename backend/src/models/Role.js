const mongoose = require('mongoose');
const { isValidPermission } = require('../config/permissions');

const roleSchema = new mongoose.Schema(
  {
    tenantId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Tenant',
      required: [true, 'Tenant is required'],
      index: true,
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

roleSchema.pre('validate', function normalise(next) {
  if (typeof this.name === 'string') this.nameKey = this.name.trim().toLowerCase();
  if (Array.isArray(this.permissions)) this.permissions = [...new Set(this.permissions)];
  next();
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

module.exports = mongoose.models.Role || mongoose.model('Role', roleSchema);
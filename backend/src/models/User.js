/**
  User.js
  Mongoose schema for TenantOS users.
  `password` stores a HASH only and is excluded from queries by default.
  `tenantId` is always set by the server (from tenant middleware), never
  taken from the request body.
  Email is unique per tenant, not globally (compound index below).
 */
const mongoose = require('mongoose');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Name is required'],
      trim: true,
      minlength: [2, 'Name must be at least 2 characters'],
      maxlength: [100, 'Name must not exceed 100 characters'],
    },

    email: {
      type: String,
      required: [true, 'Email is required'],
      lowercase: true,
      trim: true,
      maxlength: 254,
      match: [EMAIL_REGEX, 'Please provide a valid email address'],
    },

    // bcrypt hash only. Never store or return the original password.
    password: {
      type: String,
      required: [true, 'Password hash is required'],
      select: false,
    },

    // Reference to Ajay's tenant model. Adjust `ref` to match his model name.
    tenantId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Tenant',
      required: [true, 'Tenant is required'],
      index: true,
    },

    // Placeholder until the RBAC module (Week 2) defines Admin/Manager/Viewer.
    role: {
      type: String,
      required: true,
      default: 'Viewer',
      trim: true,
    },

    isActive: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true, // adds createdAt and updatedAt
  }
);

// One account per email within a tenant.
userSchema.index({ tenantId: 1, email: 1 }, { unique: true });

// Safe JSON output: no password hash, no __v, `_id` exposed as `id`.
userSchema.set('toJSON', {
  versionKey: false,
  transform: (_doc, ret) => {
    ret.id = ret._id;
    delete ret._id;
    delete ret.password;
    return ret;
  },
});

module.exports = mongoose.models.User || mongoose.model('User', userSchema);
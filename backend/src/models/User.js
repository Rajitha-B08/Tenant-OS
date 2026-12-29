import mongoose from 'mongoose';
import { TENANT_ID_PATTERN } from '../constants/tenant.constants.js';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const userSchema = new mongoose.Schema(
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

    // String, not ObjectId: the tenant registry owns this id and its format.
    tenantId: {
      type: String,
      required: [true, 'Tenant is required'],
      match: [TENANT_ID_PATTERN, 'Invalid tenant ID format'],
      immutable: true,
    },

    // The user's role (one per user). Permissions are read from the Role, never from the token.
    roleId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Role',
      required: [true, 'Role is required'],
      index: true,
    },

    department: { type: String, trim: true, maxlength: 80, default: '' },
    designation: { type: String, trim: true, maxlength: 100, default: '' },
    employmentType: { type: String, enum: ['employee', 'intern', 'contractor'], default: 'employee' },
    joiningDate: { type: Date, default: Date.now },
    mentor: { type: String, trim: true, maxlength: 100, default: '' },

    isActive: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true, // adds createdAt and updatedAt
  }
);

// One account per email within a tenant. Also serves every query that filters by tenantId.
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
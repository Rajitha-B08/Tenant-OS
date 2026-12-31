import mongoose from 'mongoose';
import { TENANT_ID_PATTERN } from '../constants/tenant.constants.js';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const invitationSchema = new mongoose.Schema(
  {
    tenantId: {
      type: String,
      required: true,
      match: [TENANT_ID_PATTERN, 'Invalid tenant ID format'],
      immutable: true,
    },

    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      maxlength: 254,
      match: [EMAIL_REGEX, 'Please provide a valid email address'],
    },

    roleId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      ref: 'Role',
    },

    invitedBy: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      ref: 'User',
    },

    status: {
      type: String,
      enum: ['pending', 'accepted', 'revoked'],
      default: 'pending',
    },

    expiresAt: {
      type: Date,
      required: true,
    },
  },
  { timestamps: true }
);

// Prevent multiple pending invitations for the same email in one tenant.
invitationSchema.index(
  { tenantId: 1, email: 1 },
  {
    unique: true,
    partialFilterExpression: { status: 'pending' },
    name: 'unique_pending_invitation_per_tenant_email',
  }
);

// MongoDB automatically removes expired invitation documents.
invitationSchema.index(
  { expiresAt: 1 },
  { expireAfterSeconds: 0 }
);
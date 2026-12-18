const mongoose = require('mongoose');
const { KEY_FORMAT } = require('../config/permissions');

const permissionSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      required: [true, 'Permission key is required'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [KEY_FORMAT, 'Permission key must look like "resource:action"'],
    },
    resource: { type: String, required: true, lowercase: true, trim: true },
    action: { type: String, required: true, lowercase: true, trim: true },
    group: { type: String, required: true, trim: true },
    description: { type: String, trim: true, maxlength: 200, default: '' },
  },
  { timestamps: true }
);

// resource and action are always derived from the key so they can't drift apart.
permissionSchema.pre('validate', function derive(next) {
  if (typeof this.key === 'string' && this.key.includes(':')) {
    const [resource, action] = this.key.split(':');
    this.resource = resource;
    this.action = action;
  }
  next();
});

module.exports = mongoose.models.Permission || mongoose.model('Permission', permissionSchema);
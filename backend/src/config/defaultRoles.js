const { ALL_PERMISSION_KEYS, isValidPermission } = require('./permissions');

const DEFAULT_ROLES = Object.freeze([
  {
    name: 'Admin',
    description: 'Full access to everything in the tenant',
    permissions: ALL_PERMISSION_KEYS,
    isDefault: false,
  },
  {
    name: 'Manager',
    description: 'Manages people and views settings, usage and billing',
    permissions: [
      'dashboard:view',
      'users:read',
      'users:invite',
      'users:update',
      'roles:read',
      'settings:read',
      'usage:read',
      'billing:read',
    ],
    isDefault: false,
  },
  {
    name: 'Viewer',
    description: 'Read-only access; the default role for new users',
    permissions: ['dashboard:view', 'users:read', 'usage:read'],
    isDefault: true,
  },
]);

// Fail at startup, not at runtime, if a default role names an unknown permission.
DEFAULT_ROLES.forEach((role) => {
  const unknown = role.permissions.filter((key) => !isValidPermission(key));
  if (unknown.length > 0) {
    throw new Error(`Default role "${role.name}" has unknown permissions: ${unknown.join(', ')}`);
  }
});

module.exports = {
  DEFAULT_ROLES,
  ADMIN_ROLE_KEY: 'admin',
};
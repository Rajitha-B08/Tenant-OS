export const PERMISSIONS = Object.freeze([
  // Dashboard
  { key: 'dashboard:view', group: 'Dashboard', description: 'View the tenant dashboard' },

  // Users / employees
  { key: 'users:read', group: 'Users', description: 'View the list of users and their profiles' },
  { key: 'users:invite', group: 'Users', description: 'Invite new users to the tenant' },
  { key: 'users:update', group: 'Users', description: 'Edit user details' },
  { key: 'users:deactivate', group: 'Users', description: 'Activate or deactivate user accounts' },

  // Attendance and employee development
  { key: 'attendance:read', group: 'Attendance', description: 'View attendance records' },
  { key: 'attendance:checkin', group: 'Attendance', description: 'Record your own check-in and check-out' },
  { key: 'attendance:manage', group: 'Attendance', description: 'Correct and manage employee attendance' },
  { key: 'journey:read', group: 'Development', description: 'View employee journey and milestones' },
  { key: 'progress:read', group: 'Development', description: 'View employee progress' },
  { key: 'progress:manage', group: 'Development', description: 'Create and update employee progress items' },

  // Roles
  { key: 'roles:read', group: 'Roles', description: 'View roles and their permissions' },
  { key: 'roles:create', group: 'Roles', description: 'Create custom roles' },
  { key: 'roles:update', group: 'Roles', description: 'Edit custom roles and their permissions' },
  { key: 'roles:delete', group: 'Roles', description: 'Delete custom roles' },
  { key: 'roles:assign', group: 'Roles', description: 'Assign roles to users' },

  // Tenant settings
  { key: 'settings:read', group: 'Settings', description: 'View tenant settings and branding' },
  { key: 'settings:update', group: 'Settings', description: 'Change tenant settings and branding' },

  // Usage and billing
  { key: 'usage:read', group: 'Billing', description: 'View usage information' },
  { key: 'billing:read', group: 'Billing', description: 'View billing details and invoices' },
  { key: 'billing:manage', group: 'Billing', description: 'Change plans and billing settings' },
]);

export const KEY_FORMAT = /^[a-z]+:[a-z]+$/;
export const ALL_PERMISSION_KEYS = Object.freeze(PERMISSIONS.map((p) => p.key));
const PERMISSION_SET = new Set(ALL_PERMISSION_KEYS);

export function isValidPermission(key) {
  return typeof key === 'string' && PERMISSION_SET.has(key);
}

/** Permissions grouped for the permission-toggle UI. */
export function getPermissionsByGroup() {
  return PERMISSIONS.reduce((groups, permission) => {
    (groups[permission.group] ||= []).push(permission);
    return groups;
  }, {});
}
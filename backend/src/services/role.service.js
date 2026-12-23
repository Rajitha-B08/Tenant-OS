import { DEFAULT_ROLES, ADMIN_ROLE_KEY } from '../config/defaultRoles.js';
import { isSubset } from '../utils/authorization.js';

/** An expected, user-facing failure (maps directly to an HTTP error). */
export class RoleError extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = 'RoleError';
    this.status = status;
    this.code = code;
  }
}

async function upsertSystemRole(Role, tenantId, definition) {
  const nameKey = definition.name.toLowerCase();
  return Role.findOneAndUpdate(
    { tenantId, nameKey },
    {
      $set: {
        name: definition.name,
        description: definition.description,
        permissions: [...definition.permissions],
        isSystem: true,
        isDefault: definition.isDefault,
      },
    },
    // returnDocument: 'after' replaces the older `new: true` and works on current Mongoose versions.
    { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true }
  );
}

/**
 * Create or re-sync Admin, Manager and Viewer for a tenant. Safe to run any number
 * of times. System roles are defined by code (they can't be edited by users),
 * so re-syncing simply brings them up to date with config/defaultRoles.js.
 */
export async function seedDefaultRoles(Role, tenantId) {
  const roles = [];
  for (const definition of DEFAULT_ROLES) {
    try {
      roles.push(await upsertSystemRole(Role, tenantId, definition));
    } catch (err) {
      // Two requests seeding the same tenant at once: the loser retries as an update.
      if (err && err.code === 11000) {
        roles.push(await upsertSystemRole(Role, tenantId, definition));
      } else {
        throw err;
      }
    }
  }
  return roles;
}

/**
 * The role new users receive. Tenants that existed before RBAC get their
 * default roles created on first use.
 */
export async function getDefaultRole(Role, tenantId) {
  let role = await Role.findOne({ tenantId, isDefault: true });
  if (!role) {
    await seedDefaultRoles(Role, tenantId);
    role = await Role.findOne({ tenantId, isDefault: true });
  }
  return role;
}

const summarise = (user, role) => ({ id: user._id, name: user.name, email: user.email, role: role.name });

/**
 * Assign a role to a user. Enforces RBAC-01, 04, 05 and 06
 * (docs/rbac-design.md, section 7).
 *
 * @param {{ User: any, Role: any }} models  bound to the tenant's database
 * @param {{ tenantId: string, actor: {id, permissions}, targetUserId: string, roleId: string }} input
 */
export async function assignRole({ User, Role }, { tenantId, actor, targetUserId, roleId }) {
  // RBAC-01: both lookups are tenant-scoped, so other tenants' records look "not found".
  const target = await User.findOne({ _id: targetUserId, tenantId });
  if (!target) throw new RoleError(404, 'USER_NOT_FOUND', 'User not found');

  const newRole = await Role.findOne({ _id: roleId, tenantId });
  if (!newRole) throw new RoleError(404, 'ROLE_NOT_FOUND', 'Role not found');

  // RBAC-05
  if (String(target._id) === String(actor.id)) {
    throw new RoleError(403, 'CANNOT_CHANGE_OWN_ROLE', 'You cannot change your own role');
  }

  const currentRole = await Role.findOne({ _id: target.roleId, tenantId });

  if (currentRole && String(currentRole._id) === String(newRole._id)) {
    return { changed: false, previousRole: currentRole.name, user: summarise(target, newRole) };
  }

  // RBAC-04: you can only hand out what you hold...
  if (!isSubset(newRole.permissions, actor.permissions)) {
    throw new RoleError(403, 'ROLE_EXCEEDS_PERMISSIONS', 'You cannot assign a role with more permissions than your own');
  }
  // ...and you cannot change someone who holds more than you do.
  if (currentRole && !isSubset(currentRole.permissions, actor.permissions)) {
    throw new RoleError(403, 'TARGET_OUTRANKS_ACTOR', 'You cannot change the role of a user with more permissions than yours');
  }

  // RBAC-06: a tenant must always keep at least one active Admin.
  if (currentRole && currentRole.isSystem && currentRole.nameKey === ADMIN_ROLE_KEY && target.isActive) {
    const activeAdmins = await User.countDocuments({ tenantId, roleId: currentRole._id, isActive: true });
    if (activeAdmins <= 1) {
      throw new RoleError(409, 'LAST_ADMIN', 'This is the only active Admin. Assign another Admin first');
    }
  }

  await User.updateOne({ _id: target._id, tenantId }, { roleId: newRole._id });
  return { changed: true, previousRole: currentRole ? currentRole.name : null, user: summarise(target, newRole) };
}
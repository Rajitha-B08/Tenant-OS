import { DEFAULT_ROLES, ADMIN_ROLE_KEY } from '../config/defaultRoles.js';
import { PERMISSIONS } from '../config/permissions.js';
import { isSubset } from '../utils/authorization.js';

/** The most custom roles one tenant may have (protects the database from abuse). */
export const MAX_CUSTOM_ROLES = 50;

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

// =====================================================================
// Custom roles (docs/rbac-design.md, RBAC-02, 03, 04, 07)
// =====================================================================

/**
 * The permission catalogue as groups, ready for a screen with toggles. `grantable` says
 * whether the person asking holds the permission themselves: nobody can hand out
 * what they do not have (RBAC-04), so the screen should disable the others.
 */
export function listPermissionGroups(actorPermissions) {
  const held = new Set(Array.isArray(actorPermissions) ? actorPermissions : []);
  const groups = new Map();
  for (const permission of PERMISSIONS) {
    if (!groups.has(permission.group)) groups.set(permission.group, []);
    groups.get(permission.group).push({
      key: permission.key,
      description: permission.description,
      grantable: held.has(permission.key),
    });
  }
  return [...groups].map(([name, permissions]) => ({ name, permissions }));
}

const nameKeyOf = (name) => String(name).trim().toLowerCase();

// A role that someone with fewer permissions must not be able to change or delete.
function assertManageable(role, actor) {
  if (role.isSystem) {
    // RBAC-02
    throw new RoleError(403, 'SYSTEM_ROLE_LOCKED', 'Admin, Manager and Viewer are built in and cannot be changed or deleted');
  }
  // RBAC-04: you cannot touch a role that holds more than you do.
  if (!isSubset(role.permissions, actor.permissions)) {
    throw new RoleError(403, 'ROLE_OUTRANKS_ACTOR', 'You cannot change a role that has more permissions than yours');
  }
}

async function findRoleOrFail(Role, tenantId, roleId) {
  const role = await Role.findOne({ _id: roleId, tenantId }); // RBAC-01: other tenants' roles look "not found"
  if (!role) throw new RoleError(404, 'ROLE_NOT_FOUND', 'Role not found');
  return role;
}

const nameTaken = () => new RoleError(409, 'ROLE_NAME_TAKEN', 'A role with this name already exists');

/**
 * Create a custom role.
 * @param {{ Role: any }} models
 * @param {{ tenantId: string, actor: {id, permissions}, input: {name, description?, permissions} }} args
 */
export async function createRole({ Role }, { tenantId, actor, input }) {
  // RBAC-04: a role can only hold permissions its creator holds.
  if (!isSubset(input.permissions, actor.permissions)) {
    throw new RoleError(403, 'ROLE_EXCEEDS_PERMISSIONS', 'You cannot give a role more permissions than you have');
  }

  if ((await Role.countDocuments({ tenantId, isSystem: false })) >= MAX_CUSTOM_ROLES) {
    throw new RoleError(409, 'ROLE_LIMIT_REACHED', `A company can have at most ${MAX_CUSTOM_ROLES} custom roles`);
  }
  if (await Role.exists({ tenantId, nameKey: nameKeyOf(input.name) })) throw nameTaken();

  try {
    return await Role.create({
      tenantId,
      name: input.name,
      description: input.description ?? '',
      permissions: input.permissions,
      isSystem: false,
      isDefault: false,
    });
  } catch (err) {
    if (err && err.code === 11000) throw nameTaken(); // two requests with the same name at once
    throw err;
  }
}

/**
 * Change a custom role's name, description and/or permissions.
 * Anyone who holds the role is affected at once (permissions are read on every request).
 * @param {{ User: any, Role: any }} models
 * @param {{ tenantId: string, actor: {id, permissions}, roleId: string, changes: object }} args
 */
export async function updateRole({ User, Role }, { tenantId, actor, roleId, changes }) {
  const role = await findRoleOrFail(Role, tenantId, roleId);
  assertManageable(role, actor);

  if (changes.permissions && !isSubset(changes.permissions, actor.permissions)) {
    throw new RoleError(403, 'ROLE_EXCEEDS_PERMISSIONS', 'You cannot give a role more permissions than you have');
  }

  const before = { name: role.name, permissions: [...role.permissions] };

  if (changes.name !== undefined) {
    const clash = await Role.findOne({ tenantId, nameKey: nameKeyOf(changes.name) });
    if (clash && String(clash._id) !== String(role._id)) throw nameTaken();
    role.name = changes.name;
  }
  if (changes.description !== undefined) role.description = changes.description;
  if (changes.permissions !== undefined) role.permissions = changes.permissions;

  try {
    await role.save();
  } catch (err) {
    if (err && err.code === 11000) throw nameTaken();
    throw err;
  }

  const usersAffected = await User.countDocuments({ tenantId, roleId: role._id });
  return { role, before, usersAffected };
}

/**
 * Delete a custom role that nobody holds (RBAC-07).
 * @param {{ User: any, Role: any }} models
 * @param {{ tenantId: string, actor: {id, permissions}, roleId: string }} args
 */
export async function deleteRole({ User, Role }, { tenantId, actor, roleId }) {
  const role = await findRoleOrFail(Role, tenantId, roleId);
  assertManageable(role, actor);

  if (role.isDefault) {
    throw new RoleError(409, 'DEFAULT_ROLE', 'The default role for new users cannot be deleted');
  }

  const inUse = await User.countDocuments({ tenantId, roleId: role._id });
  if (inUse > 0) {
    throw new RoleError(
      409,
      'ROLE_IN_USE',
      `${inUse} ${inUse === 1 ? 'person still has' : 'people still have'} this role. Give them another role first`
    );
  }

  const result = await Role.deleteOne({ _id: role._id, tenantId, isSystem: false, isDefault: false });
  if (!result || result.deletedCount !== 1) {
    throw new RoleError(404, 'ROLE_NOT_FOUND', 'Role not found'); // removed by someone else meanwhile
  }
  return { role };
}
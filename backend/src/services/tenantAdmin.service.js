import { hashPassword } from '../utils/password.js';
import { ADMIN_ROLE_KEY } from '../config/defaultRoles.js';
import { seedDefaultRoles, RoleError } from './role.service.js';

export async function provisionTenantAdmin({ User, Role }, { tenantId, name, email, password }) {
  await seedDefaultRoles(Role, tenantId);
  const adminRole = await Role.findOne({ tenantId, nameKey: ADMIN_ROLE_KEY });
  if (!adminRole) throw new Error('The Admin role could not be created for this tenant');

  // One bootstrap only: if anyone (active or not) already holds the Admin role, stop.
  if (await User.exists({ tenantId, roleId: adminRole._id })) {
    throw new RoleError(409, 'ADMIN_ALREADY_EXISTS', 'This workspace already has an administrator');
  }

  const user = await User.create({
    name,
    email: String(email).trim().toLowerCase(),
    password: await hashPassword(password),
    tenantId,
    roleId: adminRole._id,
  });
  return { user, role: adminRole };
}
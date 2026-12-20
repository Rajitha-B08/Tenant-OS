const { hashPassword } = require('../utils/password');
const { seedDefaultRoles } = require('./role.service');
const { ADMIN_ROLE_KEY } = require('../config/defaultRoles');

async function provisionTenantAdmin(models, { tenantId, name, email, password }) {
  const { User, Role } = models;

  await seedDefaultRoles(Role, tenantId);
  const adminRole = await Role.findOne({ tenantId, nameKey: ADMIN_ROLE_KEY });

  const passwordHash = await hashPassword(password);
  return User.create({
    name,
    email: String(email).trim().toLowerCase(),
    password: passwordHash,
    tenantId,
    roleId: adminRole._id,
  });
}

module.exports = { provisionTenantAdmin };
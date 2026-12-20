require('dotenv').config();
const mongoose = require('mongoose');
const Role = require('../src/models/Role');
const { seedDefaultRoles } = require('../src/services/role.service');

async function main() {
  const tenantId = process.argv[2];
  if (!mongoose.isValidObjectId(tenantId)) {
    console.error('Usage: node scripts/seed-default-roles.js <tenantId>  (24-character ObjectId)');
    process.exit(1);
  }

  await mongoose.connect(process.env.MONGO_URI);
  await Role.init(); // make sure the unique indexes exist
  const roles = await seedDefaultRoles(Role, tenantId);
  roles.forEach((r) => console.log(`${r.name}: ${r.permissions.length} permissions${r.isDefault ? ' (default)' : ''}`));
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
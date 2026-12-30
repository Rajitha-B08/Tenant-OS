import { connectMasterDatabase, disconnectMasterDatabase, getMasterConnection } from '../src/config/database.js';
import { getTenantModel } from '../src/models/master/index.js';
import { modelsForConnection } from '../src/utils/tenantModels.js';
import { seedDefaultRoles } from '../src/services/role.service.js';

try {
  await connectMasterDatabase();
  const Tenant = getTenantModel();
  const tenants = await Tenant.find({ status: 'active' }).select('tenantId databaseName slug').lean();
  for (const tenant of tenants) {
    const connection = getMasterConnection().useDb(tenant.databaseName, { useCache: true });
    const { Role } = modelsForConnection(connection);
    await Role.init();
    await seedDefaultRoles(Role, tenant.tenantId);
    console.log(`Updated default roles for ${tenant.slug}`);
  }
  console.log(`Finished syncing default roles for ${tenants.length} active tenant(s).`);
} catch (error) {
  console.error('Default-role migration failed:', error.message);
  process.exitCode = 1;
} finally {
  await disconnectMasterDatabase();
}

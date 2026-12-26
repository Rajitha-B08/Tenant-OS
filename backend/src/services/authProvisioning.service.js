import { getMasterConnection } from '../config/database.js';
import { DATABASE_NAME_PATTERN, TENANT_ID_PATTERN } from '../constants/tenant.constants.js';
import { getReadyModels } from '../utils/tenantModels.js';
import { seedDefaultRoles } from './role.service.js';

// Same technique as the platform's connection service: the master connection's pool,
// pointed at the tenant's database.
const openTenantDatabase = (tenant) =>
  getMasterConnection().useDb(tenant.databaseName, { useCache: false });

/** Builds the step. `openDatabase` can be replaced in tests. */
export function createAuthProvisioningStep({ openDatabase = openTenantDatabase } = {}) {
  return {
    name: 'prepare-auth-data',
    run: async (tenant) => {
      // Last safety net: never touch a database whose name or tenant id looks wrong.
      if (
        !tenant ||
        !TENANT_ID_PATTERN.test(String(tenant.tenantId)) ||
        !DATABASE_NAME_PATTERN.test(String(tenant.databaseName))
      ) {
        throw new Error('Refusing to prepare auth data for an invalid tenant.');
      }

      const { Role } = await getReadyModels(openDatabase(tenant)); // waits for the indexes
      await seedDefaultRoles(Role, tenant.tenantId);
    },
  };
}

export const authProvisioningStep = createAuthProvisioningStep();
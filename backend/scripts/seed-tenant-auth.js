import {
  connectMasterDatabase,
  disconnectMasterDatabase,
} from "../src/config/database.js";
import { findTenantBySlug } from "../src/services/tenantRegistry.service.js";
import { authProvisioningStep } from "../src/services/authProvisioning.service.js";

const [slug] = process.argv.slice(2);

const main = async () => {
  if (!slug) {
    console.error("Usage: node scripts/seed-tenant-auth.js <slug>");
    return 1;
  }

  await connectMasterDatabase();

  const tenant = await findTenantBySlug(slug);

  if (!tenant) {
    console.error(`No tenant with the slug "${slug}".`);
    return 1;
  }

  await authProvisioningStep.run(tenant);
  console.log(`Authentication data is ready for "${tenant.slug}" (${tenant.status}).`);

  return 0;
};

let exitCode = 1;

try {
  exitCode = await main();
} catch (error) {
  console.error(error.message);
} finally {
  await disconnectMasterDatabase();
}

process.exitCode = exitCode;
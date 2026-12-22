// Sets or clears the branding of one tenant from the command line.
//
//   node scripts/setTenantBranding.js acme "#0d9488" "https://example.com/acme-logo.png"
//   node scripts/setTenantBranding.js acme "#0d9488"          (colour only, no logo)
//   node scripts/setTenantBranding.js acme --clear            (back to the default theme)
//
// A temporary tool for local development. The configuration API will replace it.
import {
  connectMasterDatabase,
  disconnectMasterDatabase,
} from "../src/config/database.js";
import { findTenantBySlug } from "../src/services/tenantRegistry.service.js";
import { setTenantBranding } from "../src/services/tenantBranding.service.js";

const [slug, colourOrFlag, logoUrl] = process.argv.slice(2);

const USAGE = `Usage:
  node scripts/setTenantBranding.js <slug> <#RRGGBB> [logoUrl]
  node scripts/setTenantBranding.js <slug> --clear`;

const main = async () => {
  if (!slug || !colourOrFlag) {
    console.error(USAGE);
    return 1;
  }

  await connectMasterDatabase();

  const tenant = await findTenantBySlug(slug);

  if (!tenant) {
    console.error(`No tenant with the slug "${slug}".`);
    return 1;
  }

  const input =
    colourOrFlag === "--clear"
      ? null
      : { primaryColor: colourOrFlag, logoUrl: logoUrl ?? null };

  const updated = await setTenantBranding(tenant.tenantId, input);

  console.log(
    `Branding for "${updated.slug}":`,
    JSON.stringify(updated.toJSON().branding ?? null)
  );

  return 0;
};

let exitCode = 1;

try {
  exitCode = await main();
} catch (error) {
  console.error(error.message);

  for (const detail of error.details ?? []) {
    console.error(`  - ${detail.field}: ${detail.message}`);
  }
} finally {
  await disconnectMasterDatabase();
}

process.exitCode = exitCode;

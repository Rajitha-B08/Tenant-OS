import { test, before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";

import {
  connectMasterDatabase,
  disconnectMasterDatabase,
  getMasterConnection,
} from "../src/config/database.js";
import { getTenantModel } from "../src/models/master/index.js";
import {
  createTenant,
  findTenantBySlug,
  findTenantByTenantId,
  resolveTenantBySlug,
  updateTenantStatus,
  RegistryError,
} from "../src/services/tenantRegistry.service.js";

const TEST_URI = "mongodb://127.0.0.1:27017/tenantos_test_registry_service";

const validInput = {
  name: "Acme Corp",
  slug: "acme-corp",
  contactEmail: "admin@acme.com",
};

let dbReady = false;

// Skips the current test when MongoDB is not running
const needsDb = (t) => {
  if (!dbReady) {
    t.skip("MongoDB is not running (start it with: docker compose up -d)");
    return true;
  }
  return false;
};

// Creates a tenant and moves it to the wanted status
const makeTenant = async (status, slug = "acme-corp") => {
  const tenant = await createTenant({ ...validInput, slug });

  const route = {
    provisioning: [],
    active: ["active"],
    suspended: ["active", "suspended"],
    deleting: ["deleting"],
    deleted: ["deleting", "deleted"],
  };

  let current = tenant;
  for (const step of route[status]) {
    current = await updateTenantStatus(tenant.tenantId, step);
  }
  return current;
};

const rejectsWith = (statusCode, code) => (error) => {
  assert.ok(error instanceof RegistryError, "should be a RegistryError");
  assert.equal(error.statusCode, statusCode);
  assert.equal(error.code, code);
  return true;
};

before(async () => {
  try {
    await connectMasterDatabase({
      uri: TEST_URI,
      retries: 1,
      serverSelectionTimeoutMS: 1500,
    });
    dbReady = true;
  } catch {
    dbReady = false;
  }
});

beforeEach(async () => {
  if (dbReady) await getTenantModel().deleteMany({});
});

after(async () => {
  if (dbReady) await getMasterConnection().dropDatabase();
  await disconnectMasterDatabase();
});

// ---------- create ----------

test("createTenant stores a provisioning tenant with generated IDs", async (t) => {
  if (needsDb(t)) return;

  const tenant = await createTenant({ ...validInput, slug: "  ACME-Corp " });

  assert.equal(tenant.slug, "acme-corp");
  assert.equal(tenant.status, "provisioning");
  assert.equal(tenant.plan, "free");
  assert.match(tenant.tenantId, /^tn_[a-f0-9]{24}$/);
  assert.equal(tenant.databaseName, `tenant_${tenant.tenantId.slice(3)}`);
});

test("createTenant rejects invalid input with field details", async (t) => {
  if (needsDb(t)) return;

  await assert.rejects(
    createTenant({ ...validInput, slug: "Bad Slug!" }),
    (error) => {
      rejectsWith(400, "VALIDATION_ERROR")(error);
      assert.ok(error.details.some((d) => d.field === "slug"));
      return true;
    }
  );

  assert.equal(await getTenantModel().countDocuments(), 0);
});

test("createTenant refuses a client-supplied databaseName or status", async (t) => {
  if (needsDb(t)) return;

  await assert.rejects(
    createTenant({ ...validInput, databaseName: "tenant_evil", status: "active" }),
    rejectsWith(400, "VALIDATION_ERROR")
  );

  assert.equal(await getTenantModel().countDocuments(), 0);
});

// ---------- duplicates ----------

test("a duplicate slug returns 409, even with different letter case", async (t) => {
  if (needsDb(t)) return;

  await createTenant(validInput);

  await assert.rejects(
    createTenant({ ...validInput, name: "Another" }),
    rejectsWith(409, "TENANT_SLUG_TAKEN")
  );
  await assert.rejects(
    createTenant({ ...validInput, slug: "ACME-CORP" }),
    rejectsWith(409, "TENANT_SLUG_TAKEN")
  );

  assert.equal(await getTenantModel().countDocuments(), 1);
});

test("two requests for the same slug at once create only one tenant", async (t) => {
  if (needsDb(t)) return;

  const results = await Promise.allSettled([
    createTenant(validInput),
    createTenant(validInput),
    createTenant(validInput),
  ]);

  const created = results.filter((r) => r.status === "fulfilled");
  const rejected = results.filter((r) => r.status === "rejected");

  assert.equal(created.length, 1);
  assert.equal(rejected.length, 2);
  for (const r of rejected) {
    assert.equal(r.reason.code, "TENANT_SLUG_TAKEN");
  }
  assert.equal(await getTenantModel().countDocuments(), 1);
});

// ---------- lookup ----------

test("findTenantBySlug finds a tenant whatever the letter case", async (t) => {
  if (needsDb(t)) return;

  const created = await createTenant(validInput);
  const found = await findTenantBySlug("  Acme-CORP ");

  assert.equal(found.tenantId, created.tenantId);
});

test("findTenantBySlug returns null for unknown, malformed or non-string input", async (t) => {
  if (needsDb(t)) return;

  await createTenant(validInput);

  assert.equal(await findTenantBySlug("nobody"), null);
  assert.equal(await findTenantBySlug("bad slug!"), null);
  assert.equal(await findTenantBySlug(""), null);
  assert.equal(await findTenantBySlug(undefined), null);
  assert.equal(await findTenantBySlug({ $ne: null }), null); // injection attempt
});

test("findTenantByTenantId finds a tenant and rejects bad IDs", async (t) => {
  if (needsDb(t)) return;

  const created = await createTenant(validInput);

  assert.equal((await findTenantByTenantId(created.tenantId)).slug, "acme-corp");
  assert.equal(await findTenantByTenantId("tn_000000000000000000000000"), null);
  assert.equal(await findTenantByTenantId("not-an-id"), null);
  assert.equal(await findTenantByTenantId({ $ne: null }), null);
});

// ---------- resolving by status ----------

test("resolveTenantBySlug returns an active tenant", async (t) => {
  if (needsDb(t)) return;

  await makeTenant("active");
  const tenant = await resolveTenantBySlug("acme-corp");

  assert.equal(tenant.status, "active");
});

test("resolveTenantBySlug rejects a suspended tenant with 403", async (t) => {
  if (needsDb(t)) return;

  await makeTenant("suspended");

  await assert.rejects(
    resolveTenantBySlug("acme-corp"),
    rejectsWith(403, "TENANT_SUSPENDED")
  );
});

test("resolveTenantBySlug rejects a provisioning tenant with 503", async (t) => {
  if (needsDb(t)) return;

  await makeTenant("provisioning");

  await assert.rejects(
    resolveTenantBySlug("acme-corp"),
    rejectsWith(503, "TENANT_NOT_READY")
  );
});

test("resolveTenantBySlug treats unknown, deleting and deleted tenants as not found", async (t) => {
  if (needsDb(t)) return;

  await assert.rejects(resolveTenantBySlug("nobody"), rejectsWith(404, "TENANT_NOT_FOUND"));

  await makeTenant("deleting", "going-away");
  await assert.rejects(resolveTenantBySlug("going-away"), rejectsWith(404, "TENANT_NOT_FOUND"));

  await makeTenant("deleted", "gone-for-good");
  await assert.rejects(resolveTenantBySlug("gone-for-good"), rejectsWith(404, "TENANT_NOT_FOUND"));
});

// ---------- status changes ----------

test("updateTenantStatus follows the lifecycle", async (t) => {
  if (needsDb(t)) return;

  const tenant = await createTenant(validInput);

  assert.equal((await updateTenantStatus(tenant.tenantId, "active")).status, "active");
  assert.equal((await updateTenantStatus(tenant.tenantId, "suspended")).status, "suspended");
  assert.equal((await updateTenantStatus(tenant.tenantId, "active")).status, "active");
  assert.equal((await updateTenantStatus(tenant.tenantId, "deleting")).status, "deleting");
  assert.equal((await updateTenantStatus(tenant.tenantId, "deleted")).status, "deleted");
});

test("updateTenantStatus refuses moves the lifecycle does not allow", async (t) => {
  if (needsDb(t)) return;

  const tenant = await createTenant(validInput); // provisioning

  await assert.rejects(
    updateTenantStatus(tenant.tenantId, "suspended"),
    rejectsWith(409, "INVALID_STATUS_TRANSITION")
  );
  await assert.rejects(
    updateTenantStatus(tenant.tenantId, "provisioning"),
    rejectsWith(409, "INVALID_STATUS_TRANSITION")
  );

  // The failed attempts changed nothing
  assert.equal((await findTenantByTenantId(tenant.tenantId)).status, "provisioning");

  // A deleted tenant can never come back
  const gone = await makeTenant("deleted", "gone-for-good");
  await assert.rejects(
    updateTenantStatus(gone.tenantId, "active"),
    rejectsWith(409, "INVALID_STATUS_TRANSITION")
  );
});

test("updateTenantStatus handles unknown tenants and unknown statuses", async (t) => {
  if (needsDb(t)) return;

  await assert.rejects(
    updateTenantStatus("tn_000000000000000000000000", "active"),
    rejectsWith(404, "TENANT_NOT_FOUND")
  );
  await assert.rejects(
    updateTenantStatus("not-an-id", "active"),
    rejectsWith(404, "TENANT_NOT_FOUND")
  );

  const tenant = await createTenant(validInput);
  await assert.rejects(
    updateTenantStatus(tenant.tenantId, "archived"),
    rejectsWith(400, "INVALID_STATUS")
  );
});

test("two status changes at once: only one succeeds", async (t) => {
  if (needsDb(t)) return;

  const tenant = await createTenant(validInput);

  const results = await Promise.allSettled([
    updateTenantStatus(tenant.tenantId, "active"),
    updateTenantStatus(tenant.tenantId, "active"),
    updateTenantStatus(tenant.tenantId, "active"),
  ]);

  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  for (const r of results.filter((r) => r.status === "rejected")) {
    assert.equal(r.reason.code, "INVALID_STATUS_TRANSITION");
  }
});

import { test, before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";

import {
  connectMasterDatabase,
  disconnectMasterDatabase,
  getMasterConnection,
} from "../src/config/database.js";
import { getTenantModel, getTenantEventModel } from "../src/models/master/index.js";
import {
  provisionTenant,
  defaultProvisioningSteps,
} from "../src/services/tenantProvisioning.service.js";
import { resolveTenantBySlug } from "../src/services/tenantRegistry.service.js";

const TEST_URI = "mongodb://127.0.0.1:27017/tenantos_test_provisioning";

const validInput = {
  name: "Acme Corp",
  slug: "acme-corp",
  contactEmail: "admin@acme.com",
};

let dbReady = false;

const needsDb = (t) => {
  if (!dbReady) {
    t.skip("MongoDB is not running (start it with: docker compose up -d)");
    return true;
  }
  return false;
};

// Provisioning creates a real database per tenant, so tests must remove them
const cleanUp = async () => {
  const client = getMasterConnection().getClient();
  const tenants = await getTenantModel().find({}, "databaseName").lean();

  for (const tenant of tenants) {
    await client.db(tenant.databaseName).dropDatabase();
  }

  await getTenantModel().deleteMany({});
  await getTenantEventModel().deleteMany({});
};

const readMeta = (databaseName) =>
  getMasterConnection()
    .getClient()
    .db(databaseName)
    .collection("tenant_meta")
    .findOne({ _id: "tenant" });

const failingStep = (code = "E_BOOM") => ({
  name: "explode",
  run: async () => {
    const error = new Error("secret mongodb://admin:hunter2@db.internal failed");
    error.code = code;
    throw error;
  },
});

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
  if (dbReady) await cleanUp();
});

after(async () => {
  if (dbReady) {
    await cleanUp();
    await getMasterConnection().dropDatabase();
  }
  await disconnectMasterDatabase();
});

test("provisioning creates an active tenant and prepares its database", async (t) => {
  if (needsDb(t)) return;

  const { tenant, created } = await provisionTenant(validInput, {
    requestId: "req_test-0001",
  });

  assert.equal(created, true);
  assert.equal(tenant.status, "active");

  const meta = await readMeta(tenant.databaseName);
  assert.equal(meta.tenantId, tenant.tenantId);

  const resolved = await resolveTenantBySlug("acme-corp");
  assert.equal(resolved.tenantId, tenant.tenantId);
});

test("provisioning records started and completed audit events", async (t) => {
  if (needsDb(t)) return;

  const { tenant } = await provisionTenant(validInput, { requestId: "req_test-0001" });

  const events = await getTenantEventModel()
    .find({ tenantId: tenant.tenantId })
    .sort({ createdAt: 1 })
    .lean();

  assert.deepEqual(
    events.map((e) => [e.action, e.outcome]),
    [
      ["tenant.provisioning.started", "success"],
      ["tenant.provisioning.completed", "success"],
    ]
  );
  assert.equal(events[0].requestId, "req_test-0001");
});

test("repeating the same request does not create a second tenant", async (t) => {
  if (needsDb(t)) return;

  const first = await provisionTenant(validInput);
  const second = await provisionTenant({ ...validInput, slug: "ACME-Corp" });

  assert.equal(first.created, true);
  assert.equal(second.created, false);
  assert.equal(second.tenant.tenantId, first.tenant.tenantId);
  assert.equal(second.tenant.status, "active");
  assert.equal(await getTenantModel().countDocuments(), 1);
  assert.equal(await getTenantEventModel().countDocuments(), 2); // no new events
});

test("someone else cannot take over an existing slug", async (t) => {
  if (needsDb(t)) return;

  await provisionTenant(validInput);

  await assert.rejects(
    provisionTenant({ ...validInput, contactEmail: "attacker@evil.com" }),
    (error) => error.statusCode === 409 && error.code === "TENANT_SLUG_TAKEN"
  );
  assert.equal(await getTenantModel().countDocuments(), 1);
});

test("invalid input creates nothing, not even a database", async (t) => {
  if (needsDb(t)) return;

  await assert.rejects(
    provisionTenant({ ...validInput, slug: "Bad Slug!" }),
    (error) => error.statusCode === 400 && error.code === "VALIDATION_ERROR"
  );
  await assert.rejects(
    provisionTenant({ ...validInput, databaseName: "tenant_evil" }),
    (error) => error.code === "VALIDATION_ERROR"
  );

  assert.equal(await getTenantModel().countDocuments(), 0);
  assert.equal(await getTenantEventModel().countDocuments(), 0);
});

test("a failed step never leaves the tenant active", async (t) => {
  if (needsDb(t)) return;

  await assert.rejects(
    provisionTenant(validInput, {
      requestId: "req_test-0002",
      steps: [defaultProvisioningSteps[0], failingStep()],
    }),
    (error) =>
      error.statusCode === 503 &&
      error.code === "TENANT_PROVISIONING_FAILED" &&
      error.expose === true
  );

  const stored = await getTenantModel().findOne({ slug: "acme-corp" }).lean();

  assert.equal(stored.status, "provisioning");
  assert.equal(stored.provisioning.attempts, 1);
  assert.equal(stored.provisioning.lastFailure.step, "explode");
  assert.equal(stored.provisioning.lastFailure.code, "E_BOOM");

  // Not usable until provisioning finishes
  await assert.rejects(
    resolveTenantBySlug("acme-corp"),
    (error) => error.statusCode === 503 && error.code === "TENANT_NOT_READY"
  );
});

test("a failure is audited without leaking error details", async (t) => {
  if (needsDb(t)) return;

  await assert.rejects(
    provisionTenant(validInput, {
      requestId: "req_test-0002",
      steps: [failingStep()],
    })
  );

  const stored = await getTenantModel().findOne({ slug: "acme-corp" }).lean();
  const events = await getTenantEventModel().find({ tenantId: stored.tenantId }).lean();
  const failed = events.find((e) => e.action === "tenant.provisioning.failed");

  assert.equal(failed.outcome, "failure");
  assert.equal(failed.step, "explode");
  assert.equal(failed.errorCode, "E_BOOM");
  assert.equal(failed.requestId, "req_test-0002");

  const everythingStored = JSON.stringify([stored, events]);
  assert.ok(!everythingStored.includes("hunter2"));
  assert.ok(!everythingStored.includes("mongodb://"));
});

test("a failed provisioning can be retried and then completes", async (t) => {
  if (needsDb(t)) return;

  await assert.rejects(
    provisionTenant(validInput, { steps: [defaultProvisioningSteps[0], failingStep()] })
  );
  const failedTenant = await getTenantModel().findOne({ slug: "acme-corp" }).lean();

  const { tenant, created } = await provisionTenant(validInput);

  assert.equal(created, false);
  assert.equal(tenant.tenantId, failedTenant.tenantId); // same tenant, no duplicate
  assert.equal(tenant.status, "active");
  assert.equal(await getTenantModel().countDocuments(), 1);

  const stored = await getTenantModel().findOne({ slug: "acme-corp" }).lean();
  assert.equal(stored.provisioning.attempts, 2);
  assert.equal(stored.provisioning.lastFailure, undefined);

  const meta = await readMeta(stored.databaseName);
  assert.equal(meta.tenantId, stored.tenantId);

  const events = await getTenantEventModel().find({ tenantId: stored.tenantId }).lean();
  const count = (action) => events.filter((e) => e.action === action).length;
  assert.equal(count("tenant.provisioning.started"), 2);
  assert.equal(count("tenant.provisioning.failed"), 1);
  assert.equal(count("tenant.provisioning.completed"), 1);
});

test("three identical requests at once create one tenant and activate it once", async (t) => {
  if (needsDb(t)) return;

  const results = await Promise.all([
    provisionTenant(validInput),
    provisionTenant(validInput),
    provisionTenant(validInput),
  ]);

  assert.equal(results.filter((r) => r.created).length, 1);
  assert.equal(new Set(results.map((r) => r.tenant.tenantId)).size, 1);
  for (const r of results) assert.equal(r.tenant.status, "active");

  assert.equal(await getTenantModel().countDocuments(), 1);

  const completed = await getTenantEventModel().countDocuments({
    action: "tenant.provisioning.completed",
  });
  assert.equal(completed, 1);
});

test("two different tenants get two separate databases", async (t) => {
  if (needsDb(t)) return;

  const a = await provisionTenant(validInput);
  const b = await provisionTenant({
    name: "Beta Corp",
    slug: "beta-corp",
    contactEmail: "admin@beta.com",
  });

  assert.notEqual(a.tenant.databaseName, b.tenant.databaseName);
  assert.equal((await readMeta(a.tenant.databaseName)).tenantId, a.tenant.tenantId);
  assert.equal((await readMeta(b.tenant.databaseName)).tenantId, b.tenant.tenantId);
});

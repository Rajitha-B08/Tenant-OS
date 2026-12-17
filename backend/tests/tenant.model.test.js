import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";

import { tenantSchema } from "../src/models/master/Tenant.js";

// A connection object that is never opened. Enough to build documents and
// run validation without a database.
const offlineConnection = mongoose.createConnection();
const OfflineTenant = offlineConnection.model("Tenant", tenantSchema);

const validData = {
  name: "Acme Corp",
  slug: "acme-corp",
  contactEmail: "admin@acme.com",
};

const errorPaths = async (doc) => {
  try {
    await doc.validate();
    return [];
  } catch (error) {
    return Object.keys(error.errors);
  }
};

test("a new tenant gets a tenantId and a derived databaseName", async () => {
  const tenant = new OfflineTenant(validData);
  await tenant.validate();

  assert.match(tenant.tenantId, /^tn_[a-f0-9]{24}$/);
  assert.equal(tenant.databaseName, `tenant_${tenant.tenantId.slice(3)}`);
  assert.equal(tenant.status, "provisioning");
  assert.equal(tenant.plan, "free");
});

test("two tenants never share an ID or a database name", async () => {
  const a = new OfflineTenant(validData);
  const b = new OfflineTenant({ ...validData, slug: "beta-corp" });
  await Promise.all([a.validate(), b.validate()]);

  assert.notEqual(a.tenantId, b.tenantId);
  assert.notEqual(a.databaseName, b.databaseName);
});

test("a client-supplied databaseName is ignored", async () => {
  const tenant = new OfflineTenant({
    ...validData,
    databaseName: "tenant_evil",
  });
  await tenant.validate();

  assert.notEqual(tenant.databaseName, "tenant_evil");
  assert.equal(tenant.databaseName, `tenant_${tenant.tenantId.slice(3)}`);
});

test("slug is normalised and invalid slugs are rejected", async () => {
  const ok = new OfflineTenant({ ...validData, slug: "  ACME-Corp " });
  await ok.validate();
  assert.equal(ok.slug, "acme-corp");

  for (const slug of ["ab", "-acme", "acme-", "ac me", "acme_corp", "www"]) {
    const bad = new OfflineTenant({ ...validData, slug });
    assert.ok(
      (await errorPaths(bad)).includes("slug"),
      `slug "${slug}" should be rejected`
    );
  }
});

test("only the five lifecycle statuses are accepted", async () => {
  for (const status of [
    "provisioning",
    "active",
    "suspended",
    "deleting",
    "deleted",
  ]) {
    const tenant = new OfflineTenant({ ...validData, status });
    assert.deepEqual(await errorPaths(tenant), [], `${status} should be valid`);
  }

  const archived = new OfflineTenant({ ...validData, status: "archived" });
  assert.ok((await errorPaths(archived)).includes("status"));
});

test("required fields and bad values are rejected", async () => {
  assert.ok((await errorPaths(new OfflineTenant({}))).includes("name"));
  assert.ok(
    (
      await errorPaths(new OfflineTenant({ ...validData, contactEmail: "nope" }))
    ).includes("contactEmail")
  );
  assert.ok(
    (
      await errorPaths(new OfflineTenant({ ...validData, plan: "platinum" }))
    ).includes("plan")
  );
});

test("tenantId and databaseName cannot be changed on a saved tenant", () => {
  const saved = OfflineTenant.hydrate({
    tenantId: "tn_aaaaaaaaaaaaaaaaaaaaaaaa",
    databaseName: "tenant_aaaaaaaaaaaaaaaaaaaaaaaa",
    ...validData,
  });

  saved.tenantId = "tn_bbbbbbbbbbbbbbbbbbbbbbbb";
  saved.databaseName = "tenant_bbbbbbbbbbbbbbbbbbbbbbbb";

  assert.equal(saved.tenantId, "tn_aaaaaaaaaaaaaaaaaaaaaaaa");
  assert.equal(saved.databaseName, "tenant_aaaaaaaaaaaaaaaaaaaaaaaa");
});

test("toJSON hides the database name and internal fields", async () => {
  const tenant = new OfflineTenant(validData);
  await tenant.validate();
  const json = tenant.toJSON();

  assert.equal(json.databaseName, undefined);
  assert.equal(json._id, undefined);
  assert.equal(json.__v, undefined);
  assert.equal(json.slug, "acme-corp");
  assert.ok(json.tenantId);
});

// ---- Tests that need a real MongoDB (skipped when it is not running) ----

const TEST_URI = "mongodb://127.0.0.1:27017/tenantos_test_registry";
let dbConnection = null;
let DbTenant = null;

before(async () => {
  const connection = mongoose.createConnection(TEST_URI, {
    serverSelectionTimeoutMS: 1500,
  });

  try {
    await connection.asPromise();
    dbConnection = connection;
    DbTenant = connection.model("Tenant", tenantSchema);
    await DbTenant.init(); // waits until the unique indexes exist
  } catch {
    await connection.close().catch(() => {});
  }
});

after(async () => {
  await offlineConnection.close();

  if (dbConnection) {
    await dbConnection.dropDatabase();
    await dbConnection.close();
  }
});

test("unique indexes exist on tenantId, slug and databaseName", async (t) => {
  if (!dbConnection) return t.skip("MongoDB is not running");

  const indexes = await DbTenant.collection.indexes();
  const uniqueKeys = indexes
    .filter((index) => index.unique)
    .map((index) => Object.keys(index.key)[0]);

  for (const key of ["tenantId", "slug", "databaseName"]) {
    assert.ok(uniqueKeys.includes(key), `${key} should have a unique index`);
  }
});

test("a duplicate slug is rejected by the database", async (t) => {
  if (!dbConnection) return t.skip("MongoDB is not running");

  await DbTenant.create(validData);

  await assert.rejects(
    DbTenant.create({ ...validData, name: "Another Acme" }),
    (error) => error.code === 11000
  );
});

test("a slug that differs only by case counts as a duplicate", async (t) => {
  if (!dbConnection) return t.skip("MongoDB is not running");

  await assert.rejects(
    DbTenant.create({ ...validData, slug: "ACME-CORP" }),
    (error) => error.code === 11000
  );
});

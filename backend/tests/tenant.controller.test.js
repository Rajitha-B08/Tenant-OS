import { test, before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";

// The key must be set before the app is loaded, so the app and database
// modules are imported dynamically below.
const PLATFORM_KEY = "k".repeat(40);
process.env.PLATFORM_ADMIN_KEY = PLATFORM_KEY;

const { default: app } = await import("../src/app.js");
const { connectMasterDatabase, disconnectMasterDatabase, getMasterConnection } =
  await import("../src/config/database.js");
const { getTenantModel, getTenantEventModel } = await import("../src/models/master/index.js");

const TEST_URI = "mongodb://127.0.0.1:27017/tenantos_test_controller";

const validBody = {
  name: "Acme Corp",
  slug: "acme-corp",
  contactEmail: "admin@acme.com",
};

let server;
let baseUrl;
let dbReady = false;

const needsDb = (t) => {
  if (!dbReady) {
    t.skip("MongoDB is not running (start it with: docker compose up -d)");
    return true;
  }
  return false;
};

const cleanUp = async () => {
  const client = getMasterConnection().getClient();
  const tenants = await getTenantModel().find({}, "databaseName").lean();

  for (const tenant of tenants) {
    await client.db(tenant.databaseName).dropDatabase();
  }

  await getTenantModel().deleteMany({});
  await getTenantEventModel().deleteMany({});
};

const post = (body, headers = {}) =>
  fetch(`${baseUrl}/api/v1/tenants`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

const withKey = { "X-Platform-Key": PLATFORM_KEY };

before(async () => {
  server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;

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
  server.close();
  if (dbReady) {
    await cleanUp();
    await getMasterConnection().dropDatabase();
  }
  await disconnectMasterDatabase();
});

test("requests without the platform key are rejected with 401", async (t) => {
  if (needsDb(t)) return;

  const res = await post(validBody);
  const body = await res.json();

  assert.equal(res.status, 401);
  assert.equal(body.success, false);
  assert.equal(body.error.code, "UNAUTHORIZED");
  assert.equal(await getTenantModel().countDocuments(), 0);
});

test("a wrong platform key is rejected and never echoed back", async (t) => {
  if (needsDb(t)) return;

  const res = await post(validBody, { "X-Platform-Key": "wrong-key-value" });
  const text = await res.text();

  assert.equal(res.status, 401);
  assert.ok(!text.includes("wrong-key-value"));
  assert.ok(!text.includes(PLATFORM_KEY));
  assert.equal(await getTenantModel().countDocuments(), 0);
});

test("POST /api/v1/tenants creates an active tenant (201)", async (t) => {
  if (needsDb(t)) return;

  const res = await post(validBody, withKey);
  const body = await res.json();

  assert.equal(res.status, 201);
  assert.equal(body.success, true);
  assert.equal(body.data.slug, "acme-corp");
  assert.equal(body.data.status, "active");
  assert.match(body.data.tenantId, /^tn_[a-f0-9]{24}$/);
  assert.equal(body.requestId, res.headers.get("x-request-id"));

  // Internal details are never sent to the client
  assert.equal(body.data.databaseName, undefined);
  assert.equal(body.data.provisioning, undefined);
  assert.ok(!JSON.stringify(body).includes("tenant_"));
});

test("repeating the same request returns 200 and the same tenant", async (t) => {
  if (needsDb(t)) return;

  const first = await (await post(validBody, withKey)).json();
  const res = await post(validBody, withKey);
  const second = await res.json();

  assert.equal(res.status, 200);
  assert.equal(second.data.tenantId, first.data.tenantId);
  assert.equal(await getTenantModel().countDocuments(), 1);
});

test("a taken slug with a different contact email returns 409", async (t) => {
  if (needsDb(t)) return;

  await post(validBody, withKey);
  const res = await post({ ...validBody, contactEmail: "other@evil.com" }, withKey);
  const body = await res.json();

  assert.equal(res.status, 409);
  assert.equal(body.error.code, "TENANT_SLUG_TAKEN");
});

test("invalid input returns 400 with the failing fields", async (t) => {
  if (needsDb(t)) return;

  const badSlug = await post({ ...validBody, slug: "Bad Slug!" }, withKey);
  const badSlugBody = await badSlug.json();

  assert.equal(badSlug.status, 400);
  assert.equal(badSlugBody.error.code, "VALIDATION_ERROR");
  assert.ok(badSlugBody.error.details.some((d) => d.field === "slug"));

  const forbidden = await post({ ...validBody, databaseName: "tenant_evil" }, withKey);
  const forbiddenBody = await forbidden.json();

  assert.equal(forbidden.status, 400);
  assert.ok(forbiddenBody.error.details.some((d) => d.field === "databaseName"));

  const malformed = await post("{ not json", withKey);
  assert.equal(malformed.status, 400);

  const empty = await fetch(`${baseUrl}/api/v1/tenants`, {
    method: "POST",
    headers: withKey,
  });
  assert.equal(empty.status, 400);

  assert.equal(await getTenantModel().countDocuments(), 0);
});

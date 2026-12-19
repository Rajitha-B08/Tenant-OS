import { test, before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";

// A platform key is set so we can check that the tenant-creation route asks
// for it instead of for X-Tenant. It must be set before the app is loaded,
// so the app and database modules are imported dynamically below.
process.env.PLATFORM_ADMIN_KEY = "k".repeat(40);

const { default: app } = await import("../src/app.js");
const { connectMasterDatabase, disconnectMasterDatabase, getMasterConnection } =
  await import("../src/config/database.js");
const { getTenantModel } = await import("../src/models/master/index.js");
const { createTenant, updateTenantStatus } =
  await import("../src/services/tenantRegistry.service.js");

const TEST_URI = "mongodb://127.0.0.1:27017/tenantos_test_resolver";
const ORIGIN = "http://acme.localhost:5173";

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

const makeTenant = async (slug, status) => {
  const tenant = await createTenant({
    name: `${slug} Inc`,
    slug,
    contactEmail: `admin@${slug}.com`,
  });

  const route = {
    provisioning: [],
    active: ["active"],
    suspended: ["active", "suspended"],
    deleted: ["deleting", "deleted"],
  };

  for (const step of route[status]) {
    await updateTenantStatus(tenant.tenantId, step);
  }
};

const getCurrent = (headers = {}) =>
  fetch(`${baseUrl}/api/v1/tenants/current`, { headers });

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
  if (dbReady) await getTenantModel().deleteMany({});
});

after(async () => {
  server.close();
  if (dbReady) await getMasterConnection().dropDatabase();
  await disconnectMasterDatabase();
});

// ---------- X-Tenant header ----------

test("a valid X-Tenant resolves the tenant", async (t) => {
  if (needsDb(t)) return;

  await makeTenant("acme", "active");

  const res = await getCurrent({ "X-Tenant": "acme" });
  const body = await res.json();

  assert.equal(res.status, 200);
  assert.equal(body.success, true);
  assert.deepEqual(body.data, { slug: "acme", name: "acme Inc", status: "active" });

  // Internal details are never sent to the client
  const text = JSON.stringify(body);
  assert.ok(!text.includes("databaseName"));
  assert.ok(!text.includes("tenant_"));
  assert.ok(!text.includes("tn_"));
});

test("the header name and the value are not case sensitive", async (t) => {
  if (needsDb(t)) return;

  await makeTenant("acme", "active");

  for (const headers of [
    { "x-tenant": "acme" },
    { "X-TENANT": "ACME" },
    { "X-Tenant": "Acme" },
  ]) {
    const res = await getCurrent(headers);
    assert.equal(res.status, 200, JSON.stringify(headers));
    assert.equal((await res.json()).data.slug, "acme");
  }
});

test("a missing X-Tenant header returns 400", async (t) => {
  if (needsDb(t)) return;

  const res = await getCurrent();
  const body = await res.json();

  assert.equal(res.status, 400);
  assert.equal(body.error.code, "TENANT_REQUIRED");
});

test("the old x-tenant-id header is no longer accepted", async (t) => {
  if (needsDb(t)) return;

  await makeTenant("acme", "active");

  const res = await getCurrent({ "x-tenant-id": "acme" });
  const body = await res.json();

  assert.equal(res.status, 400);
  assert.equal(body.error.code, "TENANT_REQUIRED");
});

test("malformed X-Tenant values return 400 and never reach the database", async (t) => {
  if (needsDb(t)) return;

  const badValues = [
    "",
    "   ",
    "a",
    "-acme",
    "acme-",
    "ac me",
    "acme_corp",
    "acme.localhost",
    "acme:5173",
    "../etc/passwd",
    '{"$ne":null}',
    "acme, evil",
    "a".repeat(64),
  ];

  for (const value of badValues) {
    const res = await getCurrent({ "X-Tenant": value });
    const body = await res.json();

    assert.equal(res.status, 400, `"${value}" should return 400`);
    assert.equal(body.error.code, "INVALID_TENANT");
  }
});

test("an unknown tenant returns 404", async (t) => {
  if (needsDb(t)) return;

  const res = await getCurrent({ "X-Tenant": "nobody" });
  const body = await res.json();

  assert.equal(res.status, 404);
  assert.equal(body.error.code, "TENANT_NOT_FOUND");
});

test("suspended, provisioning and deleted tenants are refused", async (t) => {
  if (needsDb(t)) return;

  await makeTenant("frozen", "suspended");
  await makeTenant("building", "provisioning");
  await makeTenant("removed", "deleted");

  const suspended = await getCurrent({ "X-Tenant": "frozen" });
  assert.equal(suspended.status, 403);
  assert.equal((await suspended.json()).error.code, "TENANT_SUSPENDED");

  const provisioning = await getCurrent({ "X-Tenant": "building" });
  assert.equal(provisioning.status, 503);
  assert.equal((await provisioning.json()).error.code, "TENANT_NOT_READY");

  const deleted = await getCurrent({ "X-Tenant": "removed" });
  assert.equal(deleted.status, 404);
  assert.equal((await deleted.json()).error.code, "TENANT_NOT_FOUND");
});

// ---------- routes that must not need X-Tenant ----------

test("public routes and platform routes work without X-Tenant", async () => {
  for (const path of ["/", "/health", "/api/v1/health"]) {
    const res = await fetch(`${baseUrl}${path}`);
    assert.equal(res.status, 200, path);
  }

  // The platform route asks for the platform key, not for X-Tenant
  const res = await fetch(`${baseUrl}/api/v1/tenants`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}",
  });
  const body = await res.json();

  assert.equal(res.status, 401);
  assert.equal(body.error.code, "UNAUTHORIZED");
});

// ---------- CORS ----------

test("a preflight from a tenant subdomain is allowed and lists X-Tenant", async () => {
  const res = await fetch(`${baseUrl}/api/v1/tenants/current`, {
    method: "OPTIONS",
    headers: {
      Origin: ORIGIN,
      "Access-Control-Request-Method": "GET",
      "Access-Control-Request-Headers": "x-tenant,content-type,authorization",
    },
  });

  assert.equal(res.status, 204);
  assert.equal(res.headers.get("access-control-allow-origin"), ORIGIN);
  assert.equal(res.headers.get("access-control-allow-credentials"), "true");

  const allowedHeaders = res.headers.get("access-control-allow-headers").toLowerCase();
  for (const name of ["content-type", "authorization", "x-tenant"]) {
    assert.ok(allowedHeaders.includes(name), `${name} should be allowed`);
  }

  const allowedMethods = res.headers.get("access-control-allow-methods");
  for (const method of ["GET", "POST", "PUT", "PATCH", "DELETE"]) {
    assert.ok(allowedMethods.includes(method), `${method} should be allowed`);
  }
});

test("a preflight does not need X-Tenant or a real tenant", async () => {
  const res = await fetch(`${baseUrl}/api/v1/auth/login`, {
    method: "OPTIONS",
    headers: {
      Origin: ORIGIN,
      "Access-Control-Request-Method": "POST",
      "Access-Control-Request-Headers": "x-tenant,content-type",
    },
  });

  assert.equal(res.status, 204);
});

test("an actual request from a tenant subdomain gets CORS headers", async (t) => {
  if (needsDb(t)) return;

  await makeTenant("acme", "active");

  const res = await getCurrent({ Origin: ORIGIN, "X-Tenant": "acme" });

  assert.equal(res.status, 200);
  assert.equal(res.headers.get("access-control-allow-origin"), ORIGIN);
  assert.equal(res.headers.get("access-control-allow-credentials"), "true");
  assert.ok(res.headers.get("access-control-expose-headers").includes("X-Request-Id"));
});

test("a preflight from an unknown origin is refused", async () => {
  const res = await fetch(`${baseUrl}/api/v1/tenants/current`, {
    method: "OPTIONS",
    headers: {
      Origin: "http://evil.example.com",
      "Access-Control-Request-Method": "GET",
      "Access-Control-Request-Headers": "x-tenant",
    },
  });

  assert.equal(res.status, 403);
  assert.equal(res.headers.get("access-control-allow-origin"), null);
});

test("lookalike origins are refused", async () => {
  for (const origin of [
    "http://acme.localhost:5173.evil.com",
    "http://evil.com/.localhost:5173",
    "https://acme.localhost:5173",
    "http://acme.localhost:9999",
  ]) {
    const res = await fetch(`${baseUrl}/health`, { headers: { Origin: origin } });
    assert.equal(res.status, 403, origin);
  }
});

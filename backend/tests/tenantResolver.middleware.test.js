import { test, before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";

const PLATFORM_KEY = "k".repeat(40);
process.env.PLATFORM_ADMIN_KEY = PLATFORM_KEY;

const { default: app } = await import("../src/app.js");
const { config } = await import("../src/config/env.js");
const {
  connectMasterDatabase,
  disconnectMasterDatabase,
  getMasterConnection,
} = await import("../src/config/database.js");
const {
  getTenantModel,
  getTenantEventModel,
} = await import("../src/models/master/index.js");
const {
  createTenant,
  updateTenantStatus,
} = await import("../src/services/tenantRegistry.service.js");

const TEST_URI = "mongodb://127.0.0.1:27017/tenantos_test_resolver_mw";
const BASE_DOMAIN = config.appBaseDomain;

let server;
let port;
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

const makeTenant = async (slug, status = "active") => {
  const tenant = await createTenant({
    name: `${slug} Corp`,
    slug,
    contactEmail: `admin@${slug}.example.com`,
  });

  if (status === "active") {
    await updateTenantStatus(tenant.tenantId, "active");
  } else if (status === "suspended") {
    await updateTenantStatus(tenant.tenantId, "active");
    await updateTenantStatus(tenant.tenantId, "suspended");
  } else if (status === "deleting" || status === "deleted") {
    await updateTenantStatus(tenant.tenantId, "active");
    await updateTenantStatus(tenant.tenantId, "deleting");
    if (status === "deleted") {
      await updateTenantStatus(tenant.tenantId, "deleted");
    }
  }

  return tenant;
};

const requestCurrent = ({ host, xTenant }) =>
  new Promise((resolve, reject) => {
    const headers = {};
    if (host !== undefined) headers.Host = host;
    if (xTenant !== undefined) headers["X-Tenant"] = xTenant;

    const req = http.request(
      {
        hostname: "127.0.0.1",
        port,
        path: "/api/v1/tenants/current",
        method: "GET",
        headers,
      },
      (res) => {
        let raw = "";
        res.on("data", (chunk) => {
          raw += chunk;
        });
        res.on("end", () => {
          try {
            resolve({ status: res.statusCode, body: JSON.parse(raw) });
          } catch (err) {
            reject(err);
          }
        });
      }
    );
    req.on("error", reject);
    req.end();
  });

before(async () => {
  server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  port = server.address().port;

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

test("resolves active tenant from Host subdomain", async (t) => {
  if (needsDb(t)) return;

  await makeTenant("mw-acme", "active");
  const { status, body } = await requestCurrent({
    host: `MW-ACME.${BASE_DOMAIN}:${port}`,
  });

  assert.equal(status, 200);
  assert.equal(body.success, true);
  assert.equal(body.data.slug, "mw-acme");
  assert.equal(body.data.status, "active");
});

test("rejects root domain, wrong domain, and reserved subdomain", async (t) => {
  if (needsDb(t)) return;

  await makeTenant("mw-acme", "active");

  const root = await requestCurrent({ host: `${BASE_DOMAIN}:${port}` });
  assert.equal(root.status, 400);
  assert.equal(root.body.error.code, "TENANT_REQUIRED");

  const wrong = await requestCurrent({ host: `evil-${BASE_DOMAIN}:${port}` });
  assert.equal(wrong.status, 400);
  assert.equal(wrong.body.error.code, "INVALID_TENANT_HOST");

  const reserved = await requestCurrent({ host: `www.${BASE_DOMAIN}:${port}` });
  assert.equal(reserved.status, 404);
  assert.equal(reserved.body.error.code, "TENANT_NOT_FOUND");
});

test("rejects X-Tenant mismatch against Host with 403", async (t) => {
  if (needsDb(t)) return;

  await makeTenant("mw-acme", "active");
  await makeTenant("mw-globex", "active");

  const { status, body } = await requestCurrent({
    host: `mw-acme.${BASE_DOMAIN}:${port}`,
    xTenant: "mw-globex",
  });

  assert.equal(status, 403);
  assert.equal(body.error.code, "TENANT_MISMATCH");
});

test("allows matching X-Tenant header", async (t) => {
  if (needsDb(t)) return;

  await makeTenant("mw-acme", "active");

  const { status, body } = await requestCurrent({
    host: `mw-acme.${BASE_DOMAIN}:${port}`,
    xTenant: "MW-ACME",
  });

  assert.equal(status, 200);
  assert.equal(body.data.slug, "mw-acme");
});

test("rejects suspended and unknown tenants", async (t) => {
  if (needsDb(t)) return;

  await makeTenant("mw-suspended", "suspended");

  const suspended = await requestCurrent({
    host: `mw-suspended.${BASE_DOMAIN}:${port}`,
  });
  assert.equal(suspended.status, 403);
  assert.equal(suspended.body.error.code, "TENANT_SUSPENDED");

  const missing = await requestCurrent({
    host: `mw-ghost.${BASE_DOMAIN}:${port}`,
  });
  assert.equal(missing.status, 404);
  assert.equal(missing.body.error.code, "TENANT_NOT_FOUND");
});

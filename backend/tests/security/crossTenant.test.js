import { test, before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";

const PLATFORM_KEY = "k".repeat(40);
process.env.PLATFORM_ADMIN_KEY = PLATFORM_KEY;

const { default: app } = await import("../../src/app.js");
const { config } = await import("../../src/config/env.js");
const {
  connectMasterDatabase,
  disconnectMasterDatabase,
  getMasterConnection,
} = await import("../../src/config/database.js");
const {
  getTenantModel,
  getTenantEventModel,
} = await import("../../src/models/master/index.js");
const {
  createTenant,
  updateTenantStatus,
} = await import("../../src/services/tenantRegistry.service.js");
import { resetTenantConnectionManager } from "../../src/services/tenantConnection.service.js";
import { withTenantModels } from "../../src/services/tenantModels.service.js";

const TEST_URI = "mongodb://127.0.0.1:27017/tenantos_test_cross_tenant_sec";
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
  resetTenantConnectionManager();
  const client = getMasterConnection().getClient();
  const tenants = await getTenantModel().find({}, "databaseName").lean();

  for (const tenant of tenants) {
    await client.db(tenant.databaseName).dropDatabase();
  }

  await getTenantModel().deleteMany({});
  await getTenantEventModel().deleteMany({});
};

const provisionTenant = async (slug, status = "active") => {
  const created = await createTenant({
    name: `${slug} Corp`,
    slug,
    contactEmail: `admin@${slug}.example.com`,
  });

  if (status === "active") {
    return updateTenantStatus(created.tenantId, "active");
  }
  if (status === "suspended") {
    await updateTenantStatus(created.tenantId, "active");
    return updateTenantStatus(created.tenantId, "suspended");
  }
  return created;
};

const requestJson = ({ method = "GET", path, host, headers = {}, body }) =>
  new Promise((resolve, reject) => {
    const payload = body === undefined ? null : JSON.stringify(body);
    const reqHeaders = { ...headers };
    if (host !== undefined) reqHeaders.Host = host;
    if (payload !== null) {
      reqHeaders["Content-Type"] = "application/json";
      reqHeaders["Content-Length"] = Buffer.byteLength(payload);
    }

    const req = http.request(
      {
        hostname: "127.0.0.1",
        port,
        path,
        method,
        headers: reqHeaders,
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
    if (payload !== null) req.write(payload);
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
  resetTenantConnectionManager();
  await disconnectMasterDatabase();
});

test("rejects X-Tenant header mismatch against Host subdomain", async (t) => {
  if (needsDb(t)) return;

  const tenantA = await provisionTenant("sec-alpha", "active");
  await provisionTenant("sec-beta", "active");

  await withTenantModels(tenantA, async (models) => {
    await models.User.create({
      email: "secret-alpha@example.com",
      passwordHash: "$2b$12$secretHashValue1234567890123456",
    });
  });

  const res = await requestJson({
    path: "/api/v1/tenants/current",
    host: `sec-beta.${BASE_DOMAIN}:${port}`,
    headers: { "X-Tenant": "sec-alpha" },
  });

  assert.equal(res.status, 403);
  assert.equal(res.body.error.code, "TENANT_MISMATCH");
  assert.equal(JSON.stringify(res.body).includes("secret-alpha"), false);
});

test("client-supplied tenantId and databaseName cannot override host tenant", async (t) => {
  if (needsDb(t)) return;

  await provisionTenant("sec-alpha", "active");
  const tenantB = await provisionTenant("sec-beta", "active");

  const res = await requestJson({
    method: "GET",
    path: `/api/v1/tenants/current?tenantId=${tenantB.tenantId}&databaseName=${tenantB.databaseName}`,
    host: `sec-alpha.${BASE_DOMAIN}:${port}`,
    headers: {
      "X-Tenant-Id": tenantB.tenantId,
      "X-Database-Name": tenantB.databaseName,
    },
  });

  assert.equal(res.status, 200);
  assert.equal(res.body.data.slug, "sec-alpha");
  assert.equal(res.body.data.databaseName, undefined);
  assert.equal(res.body.data.tenantId, undefined);
  assert.notEqual(res.body.data.slug, tenantB.slug);
});

test("rejects suspended tenant and malformed host headers safely", async (t) => {
  if (needsDb(t)) return;

  await provisionTenant("sec-suspended", "suspended");

  const suspended = await requestJson({
    path: "/api/v1/tenants/current",
    host: `sec-suspended.${BASE_DOMAIN}:${port}`,
  });
  assert.equal(suspended.status, 403);
  assert.equal(suspended.body.error.code, "TENANT_SUSPENDED");

  const malformed = await requestJson({
    path: "/api/v1/tenants/current",
    host: "evil.example.com:5050",
  });
  assert.equal(malformed.status, 400);
  assert.equal(malformed.body.error.code, "INVALID_TENANT_HOST");
});

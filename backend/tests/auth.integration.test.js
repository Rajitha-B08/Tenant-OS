import { test, before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import http from "node:http";

process.env.PLATFORM_ADMIN_KEY = process.env.PLATFORM_ADMIN_KEY || "k".repeat(40);
process.env.JWT_SECRET = process.env.JWT_SECRET || "s".repeat(48);

const { signJwt } = await import("../src/utils/jwt.js");
const { requireAuth } = await import("../src/middleware/auth.middleware.js");
const { resolveTenant } = await import("../src/middleware/tenantResolver.js");
const requestIdMod = await import("../src/middleware/requestId.js");
const errorMod = await import("../src/middleware/error.middleware.js");
const rbacRoutes = await import("../src/routes/rbac.routes.js");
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
import { resetTenantConnectionManager } from "../src/services/tenantConnection.service.js";
import { withTenantModels } from "../src/services/tenantModels.service.js";
import { getRoleModel } from "../src/models/tenant/Role.js";
import { getMembershipModel } from "../src/models/tenant/Membership.js";

const requestIdMiddleware = requestIdMod.requestId || requestIdMod.default;
const errorMiddleware = errorMod.errorHandler || errorMod.default;

const TEST_URI = "mongodb://127.0.0.1:27017/tenantos_test_auth_integration";
const JWT_SECRET = process.env.JWT_SECRET;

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

const requestJson = ({ method = "GET", path, headers = {}, body }) =>
  new Promise((resolve, reject) => {
    const payload = body === undefined ? null : JSON.stringify(body);
    const reqHeaders = { ...headers };
    if (payload !== null) {
      reqHeaders["Content-Type"] = "application/json";
      reqHeaders["Content-Length"] = Buffer.byteLength(payload);
    }

    const req = http.request(
      { hostname: "127.0.0.1", port, path, method, headers: reqHeaders },
      (res) => {
        let raw = "";
        res.on("data", (chunk) => {
          raw += chunk;
        });
        res.on("end", () => {
          let parsed = null;
          try {
            parsed = JSON.parse(raw);
          } catch {
            parsed = raw;
          }
          resolve({ status: res.statusCode, body: parsed });
        });
      }
    );
    req.on("error", reject);
    if (payload !== null) req.write(payload);
    req.end();
  });

before(async () => {
  const app = express();
  if (typeof requestIdMiddleware === "function") {
    app.use(requestIdMiddleware);
  }
  app.use(express.json());
  app.use(
    "/api/v1/rbac",
    resolveTenant,
    requireAuth({ secret: JWT_SECRET }),
    rbacRoutes.default
  );
  if (typeof errorMiddleware === "function") {
    app.use(errorMiddleware);
  }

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
  server?.close();
  if (dbReady) {
    await cleanUp();
    await getMasterConnection().dropDatabase();
  }
  resetTenantConnectionManager();
  await disconnectMasterDatabase();
});

test("rejects missing, expired, and tampered tokens with 401", async (t) => {
  if (needsDb(t)) return;

  const created = await createTenant({
    name: "Alpha Corp",
    slug: "alpha-corp",
    contactEmail: "admin@alpha.example.com",
  });
  const tenant = await updateTenantStatus(created.tenantId, "active");

  const missing = await requestJson({
    path: "/api/v1/rbac/roles",
    headers: { "X-Tenant": "alpha-corp" },
  });
  assert.equal(missing.status, 401);

  const expired = signJwt(
    { sub: "usr_1", tid: tenant.tenantId },
    { secret: JWT_SECRET, expiresInSeconds: -30 }
  );
  const expiredRes = await requestJson({
    path: "/api/v1/rbac/roles",
    headers: { "X-Tenant": "alpha-corp", Authorization: `Bearer ${expired}` },
  });
  assert.equal(expiredRes.status, 401);

  const valid = signJwt({ sub: "usr_1", tid: tenant.tenantId }, { secret: JWT_SECRET });
  const tampered = `${valid.slice(0, -1)}x`;
  const tamperedRes = await requestJson({
    path: "/api/v1/rbac/roles",
    headers: { "X-Tenant": "alpha-corp", Authorization: `Bearer ${tampered}` },
  });
  assert.equal(tamperedRes.status, 401);
});

test("blocks cross-tenant token replay with 403 and isolates roles per tenant", async (t) => {
  if (needsDb(t)) return;

  const alphaRaw = await createTenant({
    name: "Alpha Corp",
    slug: "alpha-corp",
    contactEmail: "admin@alpha.example.com",
  });
  const alpha = await updateTenantStatus(alphaRaw.tenantId, "active");

  const betaRaw = await createTenant({
    name: "Beta Corp",
    slug: "beta-corp",
    contactEmail: "admin@beta.example.com",
  });
  const beta = await updateTenantStatus(betaRaw.tenantId, "active");

  let alphaAdminId;
  await withTenantModels(alpha, async (models, connection) => {
    const Role = getRoleModel(connection);
    const Membership = getMembershipModel(connection);
    const adminRole = await Role.create({
      name: "admin",
      permissions: ["roles:read", "roles:write"],
      systemRole: true,
    });
    const user = await models.User.create({
      email: "admin@alpha.example.com",
      passwordHash: "$2b$12$examplehashvalue1234567890",
      status: "active",
    });
    alphaAdminId = String(user._id);
    await Membership.create({
      userId: user._id,
      tenantId: alpha.tenantId,
      roleIds: [adminRole._id],
      status: "active",
    });
  });

  await withTenantModels(beta, async (_models, connection) => {
    const Role = getRoleModel(connection);
    await Role.create({
      name: "beta-only-role",
      permissions: ["roles:read"],
      systemRole: false,
    });
  });

  const alphaToken = signJwt({ sub: alphaAdminId, tid: alpha.tenantId }, { secret: JWT_SECRET });

  // Replay Alpha token against Beta tenant -> 403
  const mismatch = await requestJson({
    path: "/api/v1/rbac/roles",
    headers: { "X-Tenant": "beta-corp", Authorization: `Bearer ${alphaToken}` },
  });
  assert.equal(mismatch.status, 403);

  // Alpha sees only Alpha roles (not beta-only-role)
  const alphaRoles = await requestJson({
    path: "/api/v1/rbac/roles",
    headers: { "X-Tenant": "alpha-corp", Authorization: `Bearer ${alphaToken}` },
  });
  assert.equal(alphaRoles.status, 200);
  const names = alphaRoles.body.data.map((r) => r.name);
  assert.ok(names.includes("admin"));
  assert.ok(!names.includes("beta-only-role"));
});

test("rejects suspended tenant requests before reaching protected routes", async (t) => {
  if (needsDb(t)) return;

  const created = await createTenant({
    name: "Paused Corp",
    slug: "paused-corp",
    contactEmail: "admin@paused.example.com",
  });
  await updateTenantStatus(created.tenantId, "active");
  const suspended = await updateTenantStatus(created.tenantId, "suspended");

  const token = signJwt({ sub: "usr_1", tid: suspended.tenantId }, { secret: JWT_SECRET });
  const res = await requestJson({
    path: "/api/v1/rbac/roles",
    headers: { "X-Tenant": "paused-corp", Authorization: `Bearer ${token}` },
  });
  assert.equal(res.status, 403);
});

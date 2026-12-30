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

const TEST_URI = "mongodb://127.0.0.1:27017/tenantos_test_rbac_routes";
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
          resolve({ status: res.statusCode, body: JSON.parse(raw) });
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

test("RBAC routes enforce 401, 403, and allow authorized role management", async (t) => {
  if (needsDb(t)) return;

  const created = await createTenant({
    name: "RBAC Corp",
    slug: "rbac-corp",
    contactEmail: "admin@rbac.example.com",
  });
  const tenant = await updateTenantStatus(created.tenantId, "active");

  let userId;
  let viewerUserId;
  await withTenantModels(tenant, async (models, connection) => {
    const Role = getRoleModel(connection);
    const Membership = getMembershipModel(connection);

    const adminRole = await Role.create({
      name: "admin",
      permissions: ["roles:read", "roles:write", "memberships:write"],
      systemRole: true,
    });
    const viewerRole = await Role.create({
      name: "viewer",
      permissions: ["roles:read"],
      systemRole: true,
    });

    const user = await models.User.create({
      email: "owner@rbac.example.com",
      passwordHash: "$2b$12$examplehashvalue1234567890",
      status: "active",
    });
    userId = String(user._id);

    await Membership.create({
      userId: user._id,
      tenantId: tenant.tenantId,
      roleIds: [adminRole._id],
      status: "active",
    });

    const viewerUser = await models.User.create({
      email: "viewer@rbac.example.com",
      passwordHash: "$2b$12$examplehashvalue1234567890",
      status: "active",
    });
    viewerUserId = String(viewerUser._id);

    await Membership.create({
      userId: viewerUser._id,
      tenantId: tenant.tenantId,
      roleIds: [viewerRole._id],
      status: "active",
    });
  });

  // 1. Unauthenticated -> 401
  const unauth = await requestJson({
    path: "/api/v1/rbac/roles",
    headers: { "X-Tenant": "rbac-corp" },
  });
  assert.equal(unauth.status, 401);

  // 2. Viewer lacks roles:write -> 403
  const viewerToken = signJwt({ sub: viewerUserId, tid: tenant.tenantId }, { secret: JWT_SECRET });
  const forbidden = await requestJson({
    method: "POST",
    path: "/api/v1/rbac/roles",
    headers: {
      "X-Tenant": "rbac-corp",
      Authorization: `Bearer ${viewerToken}`,
    },
    body: { name: "auditor", permissions: ["roles:read"] },
  });
  assert.equal(forbidden.status, 403);

  // 3. Admin creates role -> 201 and lists roles -> 200
  const adminToken = signJwt({ sub: userId, tid: tenant.tenantId }, { secret: JWT_SECRET });
  const createdRole = await requestJson({
    method: "POST",
    path: "/api/v1/rbac/roles",
    headers: {
      "X-Tenant": "rbac-corp",
      Authorization: `Bearer ${adminToken}`,
    },
    body: { name: "auditor", permissions: ["roles:read"] },
  });
  assert.equal(createdRole.status, 201);
  assert.equal(createdRole.body.data.name, "auditor");

  const listRoles = await requestJson({
    path: "/api/v1/rbac/roles",
    headers: {
      "X-Tenant": "rbac-corp",
      Authorization: `Bearer ${adminToken}`,
    },
  });
  assert.equal(listRoles.status, 200);
  assert.equal(listRoles.body.data.length, 3);
});

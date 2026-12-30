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
const usersRoutes = await import("../src/routes/users.routes.js");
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

const TEST_URI = "mongodb://127.0.0.1:27017/tenantos_test_users_routes";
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
    "/api/v1/users",
    resolveTenant,
    requireAuth({ secret: JWT_SECRET }),
    usersRoutes.default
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

test("POST /invitations creates invite safely and GET /users returns status", async (t) => {
  if (needsDb(t)) return;

  const created = await createTenant({
    name: "Invite Corp",
    slug: "invite-corp",
    contactEmail: "admin@invite.example.com",
  });
  const tenant = await updateTenantStatus(created.tenantId, "active");

  let adminId;
  let viewerId;
  let viewerRoleId;
  await withTenantModels(tenant, async (models, connection) => {
    const Role = getRoleModel(connection);
    const Membership = getMembershipModel(connection);

    const adminRole = await Role.create({
      name: "admin",
      permissions: ["users:invite", "users:read"],
      systemRole: true,
    });
    const viewerRole = await Role.create({
      name: "viewer",
      permissions: ["users:read"],
      systemRole: true,
    });
    viewerRoleId = String(viewerRole._id);

    const admin = await models.User.create({
      email: "admin@invite.example.com",
      passwordHash: "$2b$12$examplehashvalue1234567890",
      status: "active",
    });
    adminId = String(admin._id);
    await Membership.create({
      userId: admin._id,
      tenantId: tenant.tenantId,
      roleIds: [adminRole._id],
      status: "active",
    });

    const viewer = await models.User.create({
      email: "viewer@invite.example.com",
      passwordHash: "$2b$12$examplehashvalue1234567890",
      status: "active",
    });
    viewerId = String(viewer._id);
    await Membership.create({
      userId: viewer._id,
      tenantId: tenant.tenantId,
      roleIds: [viewerRole._id],
      status: "active",
    });
  });

  const adminToken = signJwt({ sub: adminId, tid: tenant.tenantId }, { secret: JWT_SECRET });
  const viewerToken = signJwt({ sub: viewerId, tid: tenant.tenantId }, { secret: JWT_SECRET });

  // Viewer cannot invite -> 403
  const forbidden = await requestJson({
    method: "POST",
    path: "/api/v1/users/invitations",
    headers: { "X-Tenant": "invite-corp", Authorization: `Bearer ${viewerToken}` },
    body: { email: "jane@invite.example.com", roleId: viewerRoleId },
  });
  assert.equal(forbidden.status, 403);

  // Admin creates invitation -> 201 (and no raw token leaked)
  const invite = await requestJson({
    method: "POST",
    path: "/api/v1/users/invitations",
    headers: { "X-Tenant": "invite-corp", Authorization: `Bearer ${adminToken}` },
    body: { email: "jane@invite.example.com", roleId: viewerRoleId },
  });
  assert.equal(invite.status, 201);
  assert.equal(invite.body.data.invitation.status, "invited");
  assert.equal(invite.body.data.invitation.token, undefined);
  assert.equal(invite.body.data.invitation.tokenHash, undefined);

  // Duplicate pending invite -> 409
  const duplicate = await requestJson({
    method: "POST",
    path: "/api/v1/users/invitations",
    headers: { "X-Tenant": "invite-corp", Authorization: `Bearer ${adminToken}` },
    body: { email: "jane@invite.example.com", roleId: viewerRoleId },
  });
  assert.equal(duplicate.status, 409);
  assert.equal(duplicate.body.error.code, "INVITATION_ALREADY_PENDING");

  // GET /users?status=invited returns invited user
  const listInvited = await requestJson({
    path: "/api/v1/users?status=invited",
    headers: { "X-Tenant": "invite-corp", Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(listInvited.status, 200);
  assert.equal(listInvited.body.data.users.length, 1);
  assert.equal(listInvited.body.data.users[0].status, "invited");
  assert.equal(listInvited.body.data.users[0].email, "jane@invite.example.com");
});

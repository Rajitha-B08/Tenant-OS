import { test, before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";

import {
  connectMasterDatabase,
  disconnectMasterDatabase,
  getMasterConnection,
} from "../../src/config/database.js";
import {
  getTenantModel,
  getTenantEventModel,
} from "../../src/models/master/index.js";
import {
  createTenant,
  updateTenantStatus,
} from "../../src/services/tenantRegistry.service.js";
import {
  getTenantConnection,
  resetTenantConnectionManager,
} from "../../src/services/tenantConnection.service.js";
import {
  withTenantModels,
  ensureTenantIndexes,
} from "../../src/services/tenantModels.service.js";

const TEST_URI = "mongodb://127.0.0.1:27017/tenantos_test_isolation_int";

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

const provisionActiveTenant = async (slug) => {
  const created = await createTenant({
    name: `${slug} Workspace`,
    slug,
    contactEmail: `admin@${slug}.example.com`,
  });
  const active = await updateTenantStatus(created.tenantId, "active");
  await ensureTenantIndexes(active);
  return active;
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
  if (dbReady) await cleanUp();
});

after(async () => {
  if (dbReady) {
    await cleanUp();
    await getMasterConnection().dropDatabase();
  }
  resetTenantConnectionManager();
  await disconnectMasterDatabase();
});

test("read and write isolation across Tenant A and Tenant B databases", async (t) => {
  if (needsDb(t)) return;

  const tenantA = await provisionActiveTenant("iso-alpha");
  const tenantB = await provisionActiveTenant("iso-beta");

  assert.notEqual(tenantA.databaseName, tenantB.databaseName);

  await withTenantModels(tenantA, async (models) => {
    await models.User.create({
      email: "shared-name@example.com",
      passwordHash: "$2b$12$alphaHashValue123456789012345",
    });
    await models.AuditLog.create({
      actorId: "usr_alpha_1",
      tenantId: tenantA.tenantId,
      action: "tenant.seed",
      resource: "users",
      outcome: "allowed",
      requestId: "req_alpha_1",
      metadata: { marker: "alpha-only" },
    });
  });

  await withTenantModels(tenantB, async (models) => {
    await models.User.create({
      email: "shared-name@example.com",
      passwordHash: "$2b$12$betaHashValue123456789012345",
    });
  });

  const logsInA = await withTenantModels(tenantA, (models) =>
    models.AuditLog.find({ tenantId: tenantA.tenantId }).lean()
  );
  const logsInB = await withTenantModels(tenantB, (models) =>
    models.AuditLog.find({}).lean()
  );

  assert.equal(logsInA.length, 1);
  assert.equal(logsInA[0].metadata.marker, "alpha-only");
  assert.equal(logsInB.length, 0);
});

test("concurrent requests across multiple tenants keep connections and data isolated", async (t) => {
  if (needsDb(t)) return;

  const tenants = await Promise.all([
    provisionActiveTenant("conc-one"),
    provisionActiveTenant("conc-two"),
    provisionActiveTenant("conc-three"),
  ]);

  const results = await Promise.all(
    tenants.flatMap((tenant, idx) =>
      Array.from({ length: 4 }, (_, attempt) =>
        withTenantModels(tenant, async (models, connection) => {
          const email = `worker-${idx}-${attempt}@${tenant.slug}.test`;
          await models.User.create({
            email,
            passwordHash: "$2b$12$concurrentHashValue1234567890",
          });
          const found = await models.User.findOne({ email }).lean();
          return {
            tenantId: tenant.tenantId,
            expectedDb: tenant.databaseName,
            actualDb: connection.name,
            foundEmail: found?.email ?? null,
          };
        })
      )
    )
  );

  for (const row of results) {
    assert.equal(row.actualDb, row.expectedDb);
    assert.ok(row.foundEmail?.endsWith(".test"));
  }

  const connA = await getTenantConnection(tenants[0]);
  const connB = await getTenantConnection(tenants[1]);
  const countA = await connA.db.collection("users").countDocuments();
  const countB = await connB.db.collection("users").countDocuments();

  assert.equal(countA, 4);
  assert.equal(countB, 4);
});

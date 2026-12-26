import { test, before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";

import {
  connectMasterDatabase,
  disconnectMasterDatabase,
  getMasterConnection,
} from "../src/config/database.js";
import { resetTenantConnectionManager } from "../src/services/tenantConnection.service.js";
import {
  getTenantModels,
  withTenantModels,
  ensureTenantIndexes,
} from "../src/services/tenantModels.service.js";
import { TENANT_MODEL_NAMES } from "../src/models/tenant/index.js";

const TEST_URI = "mongodb://127.0.0.1:27017/tenantos_test_models";

const makeTenant = (hex) => ({
  tenantId: `tn_${hex}`,
  databaseName: `tenant_${hex}`,
  status: "active",
});

const tenantA = makeTenant("1".repeat(24));
const tenantB = makeTenant("2".repeat(24));

let dbReady = false;

const needsDb = (t) => {
  if (!dbReady) {
    t.skip("MongoDB is not running (start it with: docker compose up -d)");
    return true;
  }
  return false;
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

beforeEach(() => {
  resetTenantConnectionManager();
});

after(async () => {
  if (dbReady) {
    const client = getMasterConnection().getClient();
    for (const tenant of [tenantA, tenantB]) {
      await client.db(tenant.databaseName).dropDatabase();
    }
    await getMasterConnection().dropDatabase();
  }
  resetTenantConnectionManager();
  await disconnectMasterDatabase();
});

test("binds all expected tenant models without leaking to global mongoose.models", async (t) => {
  if (needsDb(t)) return;

  const modelsA = await getTenantModels(tenantA);

  for (const name of TENANT_MODEL_NAMES) {
    assert.ok(modelsA[name], `Missing bound model ${name}`);
    assert.equal(
      Object.prototype.hasOwnProperty.call(mongoose.models, name),
      false,
      `Model ${name} leaked onto global mongoose.models`
    );
  }
});

test("tenant A and tenant B models point to separate databases and isolate data", async (t) => {
  if (needsDb(t)) return;

  const modelsA = await getTenantModels(tenantA);
  const modelsB = await getTenantModels(tenantB);

  assert.notEqual(modelsA.User.db, modelsB.User.db);
  assert.equal(modelsA.User.db.name, tenantA.databaseName);
  assert.equal(modelsB.User.db.name, tenantB.databaseName);

  await modelsA.User.create({
    email: "alice@acme.test",
    passwordHash: "$2b$12$examplehashvalue1234567890",
  });

  const inA = await modelsA.User.find({ email: "alice@acme.test" }).lean();
  const inB = await modelsB.User.find({ email: "alice@acme.test" }).lean();

  assert.equal(inA.length, 1);
  assert.equal(inB.length, 0);
});

test("ensureTenantIndexes is deterministic and idempotent per connection", async (t) => {
  if (needsDb(t)) return;

  const first = await ensureTenantIndexes(tenantA);
  const second = await ensureTenantIndexes(tenantA);

  assert.equal(first.initialized, true);
  assert.equal(second.alreadyInitialized, true);

  await withTenantModels(tenantA, async (models) => {
    const indexes = await models.User.collection.indexes();
    const hasEmailUnique = indexes.some(
      (idx) => idx.key && idx.key.email === 1 && idx.unique === true
    );
    assert.equal(hasEmailUnique, true);
  });
});

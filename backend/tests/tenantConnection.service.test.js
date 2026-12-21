import { test, before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";

import {
  connectMasterDatabase,
  disconnectMasterDatabase,
  getMasterConnection,
} from "../src/config/database.js";
import {
  configureTenantConnectionManager,
  getTenantConnection,
  withTenantConnection,
  evictIdleTenantConnections,
  closeTenantConnection,
  closeAllTenantConnections,
  getTenantConnectionMetrics,
  resetTenantConnectionManager,
} from "../src/services/tenantConnection.service.js";

const TEST_URI = "mongodb://127.0.0.1:27017/tenantos_test_connections";

const makeTenant = (hex, status = "active") => ({
  tenantId: `tn_${hex}`,
  databaseName: `tenant_${hex}`,
  status,
});

const tenantA = makeTenant("a".repeat(24));
const tenantB = makeTenant("b".repeat(24));
const tenantC = makeTenant("c".repeat(24));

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
    for (const tenant of [tenantA, tenantB, tenantC]) {
      await client.db(tenant.databaseName).dropDatabase();
    }
    await getMasterConnection().dropDatabase();
  }
  resetTenantConnectionManager();
  await disconnectMasterDatabase();
});

test("reuses a cached connection on repeated calls", async (t) => {
  if (needsDb(t)) return;

  const first = await getTenantConnection(tenantA);
  const second = await getTenantConnection(tenantA);

  assert.equal(first, second);
  assert.equal(first.name, tenantA.databaseName);

  const m = getTenantConnectionMetrics();
  assert.equal(m.activeConnections, 1);
  assert.equal(m.cacheMisses, 1);
  assert.equal(m.cacheHits, 1);
});

test("concurrent first requests share one single-flight connection", async (t) => {
  if (needsDb(t)) return;

  let calls = 0;
  const slowConnector = async (dbName) => {
    calls += 1;
    await new Promise((resolve) => setTimeout(resolve, 25));
    return getMasterConnection().useDb(dbName, { useCache: false });
  };

  const results = await Promise.all([
    getTenantConnection(tenantA, { connector: slowConnector }),
    getTenantConnection(tenantA, { connector: slowConnector }),
    getTenantConnection(tenantA, { connector: slowConnector }),
  ]);

  assert.equal(calls, 1);
  assert.equal(results[0], results[1]);
  assert.equal(results[1], results[2]);

  const m = getTenantConnectionMetrics();
  assert.equal(m.activeConnections, 1);
  assert.equal(m.inFlightConnections, 0);
  assert.equal(m.cacheMisses, 1);
  assert.equal(m.cacheHits, 2);
});

test("failed connection does not poison cache or inFlight map", async () => {
  let attempt = 0;
  const flakyConnector = async (dbName) => {
    attempt += 1;
    if (attempt === 1) {
      throw new Error("transient network error");
    }
    return { name: dbName, fake: true };
  };

  await assert.rejects(
    getTenantConnection(tenantA, { connector: flakyConnector }),
    /transient network error/
  );

  let m = getTenantConnectionMetrics();
  assert.equal(m.activeConnections, 0);
  assert.equal(m.inFlightConnections, 0);
  assert.equal(m.connectionFailures, 1);

  const conn = await getTenantConnection(tenantA, { connector: flakyConnector });
  assert.equal(conn.name, tenantA.databaseName);

  m = getTenantConnectionMetrics();
  assert.equal(m.activeConnections, 1);
  assert.equal(m.connectionFailures, 1);
});

test("rejects invalid, suspended, and provisioning tenants", async () => {
  await assert.rejects(
    getTenantConnection(null),
    (err) => err.statusCode === 400 && err.code === "INVALID_TENANT"
  );

  await assert.rejects(
    getTenantConnection({ tenantId: "bad", databaseName: "tenant_bad", status: "active" }),
    (err) => err.statusCode === 400 && err.code === "INVALID_TENANT"
  );

  await assert.rejects(
    getTenantConnection({ tenantId: tenantA.tenantId, databaseName: "evil_db", status: "active" }),
    (err) => err.statusCode === 400 && err.code === "INVALID_TENANT_DB"
  );

  await assert.rejects(
    getTenantConnection(makeTenant("d".repeat(24), "suspended")),
    (err) => err.statusCode === 403 && err.code === "TENANT_SUSPENDED"
  );

  await assert.rejects(
    getTenantConnection(makeTenant("e".repeat(24), "provisioning")),
    (err) => err.statusCode === 503 && err.code === "TENANT_NOT_READY"
  );

  assert.equal(getTenantConnectionMetrics().activeConnections, 0);
});

test("evicts least-recently-used idle connection when maxConnections is reached", async (t) => {
  if (needsDb(t)) return;

  configureTenantConnectionManager({ maxConnections: 2 });

  await getTenantConnection(tenantA);
  await getTenantConnection(tenantB);
  // Touch A so B becomes the least recently used
  await getTenantConnection(tenantA);
  await getTenantConnection(tenantC);

  const m = getTenantConnectionMetrics();
  assert.equal(m.activeConnections, 2);
  assert.equal(m.evictions, 1);

  // Closing B returns false because it was already evicted
  assert.equal(closeTenantConnection(tenantB.tenantId), false);
  assert.equal(closeTenantConnection(tenantA.tenantId), true);
  assert.equal(closeTenantConnection(tenantC.tenantId), true);
});

test("does not close or evict a connection while in use", async (t) => {
  if (needsDb(t)) return;

  configureTenantConnectionManager({ maxConnections: 1 });

  await withTenantConnection(tenantA, async () => {
    assert.throws(
      () => closeTenantConnection(tenantA.tenantId),
      /while 1 request\(s\) are active/
    );
    // Loading B cannot evict A while A is in use
    await getTenantConnection(tenantB);
    assert.equal(getTenantConnectionMetrics().activeConnections, 2);
  });

  // Once released, A can be closed safely
  assert.equal(closeTenantConnection(tenantA.tenantId), true);
});

test("evictIdleTenantConnections removes expired idle entries", async (t) => {
  if (needsDb(t)) return;

  configureTenantConnectionManager({ idleTimeoutMs: 0 });
  await getTenantConnection(tenantA);

  const removed = evictIdleTenantConnections();
  assert.equal(removed, 1);
  assert.equal(getTenantConnectionMetrics().activeConnections, 0);
  assert.equal(getTenantConnectionMetrics().evictions, 1);
});

test("closeAllTenantConnections clears all cached connections", async (t) => {
  if (needsDb(t)) return;

  await getTenantConnection(tenantA);
  await getTenantConnection(tenantB);

  const closed = closeAllTenantConnections();
  assert.equal(closed, 2);
  assert.equal(getTenantConnectionMetrics().activeConnections, 0);
});

test("tenant connections are strictly isolated by database", async (t) => {
  if (needsDb(t)) return;

  const connA = await getTenantConnection(tenantA);
  const connB = await getTenantConnection(tenantB);

  await connA.db.collection("items").insertOne({ owner: "A", secret: "alpha-only" });
  const inB = await connB.db.collection("items").find({}).toArray();

  assert.equal(inB.length, 0);
});

import { test, after } from "node:test";
import assert from "node:assert/strict";

import {
  connectMasterDatabase,
  disconnectMasterDatabase,
  getMasterConnection,
  isMasterConnected,
  pingMasterDatabase,
} from "../src/config/database.js";
import { getTenantModel } from "../src/models/master/index.js";

after(async () => {
  await disconnectMasterDatabase();
});

test("connection failure is handled and leaves nothing behind", async () => {
  await assert.rejects(
    connectMasterDatabase({
      uri: "mongodb://127.0.0.1:1/tenantos_unreachable",
      retries: 1,
      retryDelayMs: 10,
      serverSelectionTimeoutMS: 500,
    }),
    /Could not connect to the master database/
  );

  assert.equal(isMasterConnected(), false);
  assert.throws(() => getMasterConnection(), /not been initialised/);
});

test("connects, pings, binds the Tenant model and closes", async (t) => {
  try {
    await connectMasterDatabase({
      retries: 1,
      serverSelectionTimeoutMS: 1500,
    });
  } catch {
    t.skip("MongoDB is not running (start it with: docker compose up -d)");
    return;
  }

  assert.equal(isMasterConnected(), true);
  assert.equal(await pingMasterDatabase(), true);

  // Calling connect again reuses the same connection
  assert.equal(await connectMasterDatabase(), getMasterConnection());

  // Tenant model uses the master connection, not the global default one
  assert.equal(getTenantModel().db, getMasterConnection());

  await disconnectMasterDatabase();
  assert.equal(isMasterConnected(), false);
});

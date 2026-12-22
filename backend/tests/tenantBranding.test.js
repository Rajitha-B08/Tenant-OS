import { test, before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";

// Set before the app loads, so the app and database modules are imported
// dynamically below.
const PLATFORM_KEY = "k".repeat(40);
process.env.PLATFORM_ADMIN_KEY = PLATFORM_KEY;

const { default: app } = await import("../src/app.js");
const { connectMasterDatabase, disconnectMasterDatabase, getMasterConnection } =
  await import("../src/config/database.js");
const { getTenantModel, getTenantEventModel } = await import("../src/models/master/index.js");
const { createTenant, updateTenantStatus } =
  await import("../src/services/tenantRegistry.service.js");
const { setTenantBranding } = await import("../src/services/tenantBranding.service.js");

const TEST_URI = "mongodb://127.0.0.1:27017/tenantos_test_branding";

const BRANDING = {
  primaryColor: "#0d9488",
  logoUrl: "https://example.com/acme-logo.png",
};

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

const cleanUp = async () => {
  const client = getMasterConnection().getClient();
  const tenants = await getTenantModel().find({}, "databaseName").lean();

  for (const tenant of tenants) {
    await client.db(tenant.databaseName).dropDatabase();
  }

  await getTenantModel().deleteMany({});
  await getTenantEventModel().deleteMany({});
};

const makeActiveTenant = async (slug = "acme", branding) => {
  const tenant = await createTenant({
    name: "Acme Corporation",
    slug,
    contactEmail: `admin@${slug}.com`,
    ...(branding && { branding }),
  });
  await updateTenantStatus(tenant.tenantId, "active");
  return tenant;
};

const getCurrent = async (slug = "acme") => {
  const res = await fetch(`${baseUrl}/api/v1/tenants/current`, {
    headers: { "X-Tenant": slug },
  });
  return { status: res.status, body: await res.json() };
};

const post = (body) =>
  fetch(`${baseUrl}/api/v1/tenants`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Platform-Key": PLATFORM_KEY },
    body: JSON.stringify(body),
  });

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

// ---------- GET /api/v1/tenants/current ----------

test("current returns the branding object when the tenant has branding", async (t) => {
  if (needsDb(t)) return;

  await makeActiveTenant("acme", BRANDING);
  const { status, body } = await getCurrent();

  assert.equal(status, 200);
  assert.equal(body.success, true);
  assert.deepEqual(body.data, {
    slug: "acme",
    name: "Acme Corporation",
    status: "active",
    branding: {
      primaryColor: "#0d9488",
      logoUrl: "https://example.com/acme-logo.png",
    },
  });
});

test("current leaves branding out when the tenant has none", async (t) => {
  if (needsDb(t)) return;

  await makeActiveTenant("acme");
  const { status, body } = await getCurrent();

  assert.equal(status, 200);
  assert.deepEqual(body.data, {
    slug: "acme",
    name: "Acme Corporation",
    status: "active",
  });
  assert.equal("branding" in body.data, false);
});

test("a tenant with a colour but no logo returns logoUrl as null", async (t) => {
  if (needsDb(t)) return;

  await makeActiveTenant("acme", { primaryColor: "#0D9488" });
  const { body } = await getCurrent();

  assert.deepEqual(body.data.branding, { primaryColor: "#0d9488", logoUrl: null });
});

test("current never exposes internal fields next to the branding", async (t) => {
  if (needsDb(t)) return;

  await makeActiveTenant("acme", BRANDING);
  const { body } = await getCurrent();
  const text = JSON.stringify(body);

  assert.ok(!text.includes("databaseName"));
  assert.ok(!text.includes("tenant_"));
  assert.ok(!text.includes("tn_"));
  assert.ok(!text.includes("provisioning"));
  assert.ok(!text.includes("contactEmail"));
});

test("each tenant gets its own branding", async (t) => {
  if (needsDb(t)) return;

  await makeActiveTenant("acme", BRANDING);
  await makeActiveTenant("globex", { primaryColor: "#b91c1c" });

  assert.equal((await getCurrent("acme")).body.data.branding.primaryColor, "#0d9488");
  assert.equal((await getCurrent("globex")).body.data.branding.primaryColor, "#b91c1c");
});

test("bad branding that got into the database is not sent to browsers", async (t) => {
  if (needsDb(t)) return;

  const tenant = await makeActiveTenant("acme", BRANDING);

  // Written straight to the collection, skipping every check
  await getTenantModel().collection.updateOne(
    { tenantId: tenant.tenantId },
    { $set: { "branding.logoUrl": "javascript:alert(1)" } }
  );
  const badLogo = await getCurrent();
  assert.deepEqual(badLogo.body.data.branding, { primaryColor: "#0d9488", logoUrl: null });

  await getTenantModel().collection.updateOne(
    { tenantId: tenant.tenantId },
    { $set: { "branding.primaryColor": "red; background:url(x)" } }
  );
  const badColour = await getCurrent();
  assert.equal("branding" in badColour.body.data, false);
});

// ---------- POST /api/v1/tenants with branding ----------

test("provisioning accepts branding and stores it normalised", async (t) => {
  if (needsDb(t)) return;

  const res = await post({
    name: "Acme Corporation",
    slug: "acme",
    contactEmail: "admin@acme.com",
    branding: { primaryColor: "#0D9488", logoUrl: "https://EXAMPLE.com/acme-logo.png" },
  });
  const body = await res.json();

  assert.equal(res.status, 201);
  assert.deepEqual(body.data.branding, BRANDING);

  assert.deepEqual((await getCurrent()).body.data.branding, BRANDING);
});

test("provisioning rejects bad branding with 400 and creates nothing", async (t) => {
  if (needsDb(t)) return;

  const badColour = await post({
    name: "Acme",
    slug: "acme",
    contactEmail: "admin@acme.com",
    branding: { primaryColor: "teal" },
  });
  const badColourBody = await badColour.json();

  assert.equal(badColour.status, 400);
  assert.equal(badColourBody.error.code, "VALIDATION_ERROR");
  assert.ok(badColourBody.error.details.some((d) => d.field === "branding.primaryColor"));

  const badLogo = await post({
    name: "Acme",
    slug: "acme",
    contactEmail: "admin@acme.com",
    branding: { primaryColor: "#0d9488", logoUrl: "http://example.com/a.png" },
  });
  const badLogoBody = await badLogo.json();

  assert.equal(badLogo.status, 400);
  assert.ok(badLogoBody.error.details.some((d) => d.field === "branding.logoUrl"));

  assert.equal(await getTenantModel().countDocuments(), 0);
});

// ---------- setTenantBranding ----------

test("setTenantBranding sets, replaces and removes branding", async (t) => {
  if (needsDb(t)) return;

  const tenant = await makeActiveTenant("acme");

  const set = await setTenantBranding(tenant.tenantId, BRANDING);
  assert.equal(set.branding.primaryColor, "#0d9488");
  assert.deepEqual((await getCurrent()).body.data.branding, BRANDING);

  await setTenantBranding(tenant.tenantId, { primaryColor: "#B91C1C" });
  assert.deepEqual((await getCurrent()).body.data.branding, {
    primaryColor: "#b91c1c",
    logoUrl: null,
  });

  await setTenantBranding(tenant.tenantId, null);
  assert.equal("branding" in (await getCurrent()).body.data, false);
});

test("setTenantBranding refuses bad input and unknown tenants", async (t) => {
  if (needsDb(t)) return;

  const tenant = await makeActiveTenant("acme", BRANDING);

  await assert.rejects(
    setTenantBranding(tenant.tenantId, { primaryColor: "teal" }),
    (error) => error.statusCode === 400 && error.code === "VALIDATION_ERROR"
  );
  await assert.rejects(
    setTenantBranding(tenant.tenantId, undefined),
    (error) => error.code === "VALIDATION_ERROR"
  );
  await assert.rejects(
    setTenantBranding("tn_000000000000000000000000", BRANDING),
    (error) => error.statusCode === 404 && error.code === "TENANT_NOT_FOUND"
  );
  await assert.rejects(
    setTenantBranding("not-an-id", BRANDING),
    (error) => error.code === "TENANT_NOT_FOUND"
  );

  // A failed update changed nothing
  assert.deepEqual((await getCurrent()).body.data.branding, BRANDING);
});

test("setTenantBranding does not touch tenants that are being deleted", async (t) => {
  if (needsDb(t)) return;

  const tenant = await makeActiveTenant("acme", BRANDING);
  await updateTenantStatus(tenant.tenantId, "deleting");

  await assert.rejects(
    setTenantBranding(tenant.tenantId, { primaryColor: "#000000" }),
    (error) => error.code === "TENANT_NOT_FOUND"
  );

  const stored = await getTenantModel().findOne({ tenantId: tenant.tenantId }).lean();
  assert.equal(stored.branding.primaryColor, "#0d9488");
});

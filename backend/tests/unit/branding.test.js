import { test } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";

import {
  parseLogoUrl,
  toPublicBranding,
  BRANDING_COLOR_PATTERN,
} from "../../src/utils/branding.js";
import {
  validateBranding,
  validateCreateTenant,
} from "../../src/validators/tenant.validator.js";
import { tenantSchema } from "../../src/models/master/Tenant.js";

const fieldsOf = (result) => result.errors.map((error) => error.field);

// ---------- colour ----------

test("the colour pattern accepts only 6-digit hex colours", () => {
  for (const good of ["#0d9488", "#0D9488", "#000000", "#ffffff", "#AbCdEf"]) {
    assert.ok(BRANDING_COLOR_PATTERN.test(good), good);
  }

  const bad = [
    "0d9488", // no #
    "#0d948", // 5 digits
    "#0d94888", // 7 digits
    "#0d9488ff", // 8 digits (with alpha)
    "#fff", // short form
    "#0d948g", // not hex
    "#0d 488",
    " #0d9488",
    "#0d9488 ",
    "#0d9488\n",
    "red",
    "rgb(1,2,3)",
    "url(javascript:alert(1))",
    "",
  ];

  for (const value of bad) {
    assert.ok(!BRANDING_COLOR_PATTERN.test(value), JSON.stringify(value));
  }
});

// ---------- logo address ----------

test("parseLogoUrl accepts public https addresses and normalises them", () => {
  assert.equal(
    parseLogoUrl("https://example.com/acme-logo.png"),
    "https://example.com/acme-logo.png"
  );
  assert.equal(
    parseLogoUrl("  https://EXAMPLE.com/Logo.png  "),
    "https://example.com/Logo.png"
  );
  assert.equal(
    parseLogoUrl("https://cdn.example.co.uk/a/b/logo.svg?v=3"),
    "https://cdn.example.co.uk/a/b/logo.svg?v=3"
  );
  assert.equal(
    parseLogoUrl("https://example.com:8443/logo.png"),
    "https://example.com:8443/logo.png"
  );
});

test("parseLogoUrl rejects anything that is not a public https address", () => {
  const bad = [
    "",
    "   ",
    "acme-logo.png",
    "//example.com/logo.png",
    "http://example.com/logo.png", // not encrypted
    "javascript:alert(1)",
    "JaVaScRiPt:alert(1)",
    "data:image/png;base64,iVBORw0KGgo=",
    "file:///etc/passwd",
    "ftp://example.com/logo.png",
    "https://user:pass@example.com/logo.png", // credentials in the address
    "https://user@example.com/logo.png",
    "https://localhost/logo.png",
    "https://intranet/logo.png", // single-name host
    "https://127.0.0.1/logo.png",
    "https://10.0.0.5/logo.png",
    "https://192.168.1.1/logo.png",
    "https://169.254.169.254/latest/meta-data",
    "https://[::1]/logo.png",
    "https://printer.local/logo.png",
    "https://server.internal/logo.png",
    "https://app.localhost/logo.png",
    "https://example.com/logo .png", // space
    "https://example.com/lo\ngo.png", // line break inside the address
    "https://example.com/\u0000logo.png",
    "https://example.com/logo.png\r\nX-Evil: 1",
    `https://example.com/${"a".repeat(2048)}`, // too long
  ];

  for (const value of bad) {
    assert.equal(parseLogoUrl(value), null, JSON.stringify(value));
  }

  for (const value of [undefined, null, 5, {}, [], true]) {
    assert.equal(parseLogoUrl(value), null, JSON.stringify(value));
  }
});

// ---------- validator ----------

test("validateBranding accepts the example from the frontend team", () => {
  const result = validateBranding({
    primaryColor: "#0d9488",
    logoUrl: "https://example.com/acme-logo.png",
  });

  assert.equal(result.success, true);
  assert.deepEqual(result.data, {
    primaryColor: "#0d9488",
    logoUrl: "https://example.com/acme-logo.png",
  });
});

test("the colour is stored in lowercase and logoUrl defaults to null", () => {
  const upper = validateBranding({ primaryColor: "#0D9488" });

  assert.equal(upper.success, true);
  assert.deepEqual(upper.data, { primaryColor: "#0d9488", logoUrl: null });

  const explicitNull = validateBranding({ primaryColor: "#0d9488", logoUrl: null });
  assert.equal(explicitNull.data.logoUrl, null);
});

test("validateBranding rejects bad colours and bad logo addresses", () => {
  assert.deepEqual(fieldsOf(validateBranding({ primaryColor: "teal" })), ["primaryColor"]);
  assert.deepEqual(fieldsOf(validateBranding({ primaryColor: "#fff" })), ["primaryColor"]);
  assert.deepEqual(fieldsOf(validateBranding({})), ["primaryColor"]);

  for (const logoUrl of [
    "http://example.com/a.png",
    "javascript:alert(1)",
    "https://127.0.0.1/a.png",
    "",
    "not a url",
  ]) {
    const result = validateBranding({ primaryColor: "#0d9488", logoUrl });
    assert.equal(result.success, false, logoUrl);
    assert.deepEqual(fieldsOf(result), ["logoUrl"], logoUrl);
  }

  assert.equal(validateBranding({ primaryColor: "#0d9488", logoUrl: 5 }).success, false);
});

test("validateBranding rejects unknown fields and non-objects", () => {
  const extra = validateBranding({ primaryColor: "#0d9488", fontFamily: "Comic Sans" });
  assert.equal(extra.success, false);
  assert.ok(fieldsOf(extra).includes("fontFamily"));

  for (const value of [undefined, null, "teal", 5, []]) {
    assert.equal(validateBranding(value).success, false, JSON.stringify(value));
  }
});

test("creating a tenant accepts optional branding and still rejects bad branding", () => {
  const base = { name: "Acme Corp", slug: "acme", contactEmail: "admin@acme.com" };

  const without = validateCreateTenant(base);
  assert.equal(without.success, true);
  assert.equal("branding" in without.data, false);

  const withBranding = validateCreateTenant({
    ...base,
    branding: { primaryColor: "#0D9488", logoUrl: "https://example.com/acme-logo.png" },
  });
  assert.equal(withBranding.success, true);
  assert.deepEqual(withBranding.data.branding, {
    primaryColor: "#0d9488",
    logoUrl: "https://example.com/acme-logo.png",
  });

  const bad = validateCreateTenant({ ...base, branding: { primaryColor: "teal" } });
  assert.equal(bad.success, false);
  assert.deepEqual(fieldsOf(bad), ["branding.primaryColor"]);
});

// ---------- model ----------

const offlineConnection = mongoose.createConnection();
const OfflineTenant = offlineConnection.model("Tenant", tenantSchema);

const tenantData = { name: "Acme Corp", slug: "acme", contactEmail: "admin@acme.com" };

const errorPaths = async (doc) => {
  try {
    await doc.validate();
    return [];
  } catch (error) {
    return Object.keys(error.errors);
  }
};

test("a tenant without branding has no branding field", async () => {
  const tenant = new OfflineTenant(tenantData);
  await tenant.validate();

  assert.equal(tenant.branding, undefined);
  assert.equal("branding" in tenant.toJSON(), false);
});

test("the model validates the colour and the logo address", async () => {
  const good = new OfflineTenant({
    ...tenantData,
    branding: { primaryColor: "#0D9488", logoUrl: "https://example.com/a.png" },
  });
  assert.deepEqual(await errorPaths(good), []);
  assert.equal(good.branding.primaryColor, "#0d9488");

  const noLogo = new OfflineTenant({ ...tenantData, branding: { primaryColor: "#0d9488" } });
  assert.deepEqual(await errorPaths(noLogo), []);
  assert.equal(noLogo.branding.logoUrl, null);

  const badColour = new OfflineTenant({ ...tenantData, branding: { primaryColor: "teal" } });
  assert.deepEqual(await errorPaths(badColour), ["branding.primaryColor"]);

  const badLogo = new OfflineTenant({
    ...tenantData,
    branding: { primaryColor: "#0d9488", logoUrl: "javascript:alert(1)" },
  });
  assert.deepEqual(await errorPaths(badLogo), ["branding.logoUrl"]);

  const noColour = new OfflineTenant({ ...tenantData, branding: { logoUrl: null } });
  assert.deepEqual(await errorPaths(noColour), ["branding.primaryColor"]);
});

// ---------- public branding ----------

test("toPublicBranding returns the safe shape, or null", () => {
  assert.deepEqual(
    toPublicBranding({ primaryColor: "#0D9488", logoUrl: "https://example.com/a.png" }),
    { primaryColor: "#0d9488", logoUrl: "https://example.com/a.png" }
  );
  assert.deepEqual(toPublicBranding({ primaryColor: "#0d9488" }), {
    primaryColor: "#0d9488",
    logoUrl: null,
  });

  for (const value of [undefined, null, {}, { logoUrl: "https://example.com/a.png" }, "teal"]) {
    assert.equal(toPublicBranding(value), null, JSON.stringify(value));
  }
});

test("toPublicBranding drops bad stored values instead of passing them on", () => {
  assert.equal(toPublicBranding({ primaryColor: "red; background:url(x)" }), null);

  assert.deepEqual(
    toPublicBranding({ primaryColor: "#0d9488", logoUrl: "javascript:alert(1)" }),
    { primaryColor: "#0d9488", logoUrl: null }
  );
});

test("the public branding object cannot be changed", () => {
  const branding = toPublicBranding({ primaryColor: "#0d9488" });

  assert.ok(Object.isFrozen(branding));
});

import { test } from "node:test";
import assert from "node:assert/strict";

import {
  validateCreateTenant,
  normalizeSlug,
} from "../src/validators/tenant.validator.js";

const validInput = {
  name: "Acme Corp",
  slug: "acme-corp",
  contactEmail: "admin@acme.com",
};

const fieldsOf = (result) => result.errors.map((error) => error.field);

test("valid input passes and plan defaults to free", () => {
  const result = validateCreateTenant(validInput);

  assert.equal(result.success, true);
  assert.equal(result.data.plan, "free");
});

test("slug and email are normalised", () => {
  const result = validateCreateTenant({
    ...validInput,
    slug: "  ACME-Corp  ",
    contactEmail: "  Admin@Acme.COM ",
  });

  assert.equal(result.success, true);
  assert.equal(result.data.slug, "acme-corp");
  assert.equal(result.data.contactEmail, "admin@acme.com");
  assert.equal(normalizeSlug("  Foo-Bar "), "foo-bar");
});

test("invalid slugs are rejected", () => {
  const badSlugs = [
    "ab", // too short
    "a".repeat(64), // too long
    "-acme", // starts with hyphen
    "acme-", // ends with hyphen
    "ac--me", // double hyphen
    "ac me", // space
    "acme_corp", // underscore
    "acme.corp", // dot
    "acme/corp", // slash
    "acmé", // non-ASCII
    "",
  ];

  for (const slug of badSlugs) {
    const result = validateCreateTenant({ ...validInput, slug });
    assert.equal(result.success, false, `slug "${slug}" should be rejected`);
    assert.ok(fieldsOf(result).includes("slug"));
  }
});

test("reserved slugs are rejected", () => {
  for (const slug of ["www", "api", "admin", "WWW"]) {
    const result = validateCreateTenant({ ...validInput, slug });
    assert.equal(result.success, false, `slug "${slug}" should be rejected`);
  }
});

test("client-supplied tenantId, databaseName and status are rejected", () => {
  const result = validateCreateTenant({
    ...validInput,
    tenantId: "tn_000000000000000000000000",
    databaseName: "tenant_evil",
    status: "active",
  });

  assert.equal(result.success, false);
  assert.deepEqual(fieldsOf(result).sort(), [
    "databaseName",
    "status",
    "tenantId",
  ]);
});

test("missing fields, bad email and unknown plan are rejected", () => {
  assert.equal(validateCreateTenant({}).success, false);
  assert.equal(validateCreateTenant(null).success, false);
  assert.equal(
    validateCreateTenant({ ...validInput, contactEmail: "not-an-email" })
      .success,
    false
  );
  assert.equal(
    validateCreateTenant({ ...validInput, plan: "platinum" }).success,
    false
  );
});

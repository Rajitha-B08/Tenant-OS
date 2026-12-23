import { test } from "node:test";
import assert from "node:assert/strict";

import {
  parseTenantHost,
  extractTenantSlug,
  normalizeBaseDomain,
  TENANT_HOST_ERRORS as E,
} from "../../src/utils/tenantHost.js";

const BASE = "tenantos.local";

const slugOf = (host, base = BASE) => {
  const result = parseTenantHost(host, base);
  assert.equal(result.ok, true, `"${host}" should be accepted`);
  return result.slug;
};

const reasonOf = (host, base = BASE) => {
  const result = parseTenantHost(host, base);
  assert.equal(result.ok, false, `${JSON.stringify(host)} should be rejected`);
  return result.reason;
};

// For values that contain a colon the parser may report a bad port instead of
// a malformed host. Either way the host is refused.
const assertRefused = (host) => {
  const reason = reasonOf(host);
  assert.ok(
    reason === E.MALFORMED || reason === E.INVALID_PORT,
    `${JSON.stringify(host)} was refused for an unexpected reason: ${reason}`
  );
};

// ---------- valid hosts ----------

test("a valid tenant host returns the slug", () => {
  assert.equal(slugOf("acme.tenantos.local"), "acme");
  assert.equal(slugOf("my-company.tenantos.local"), "my-company");
  assert.equal(slugOf("a1b2c3.tenantos.local"), "a1b2c3");
  assert.equal(slugOf("123.tenantos.local"), "123");
});

test("uppercase letters are normalised to lowercase", () => {
  assert.equal(slugOf("ACME.TENANTOS.LOCAL"), "acme");
  assert.equal(slugOf("Acme.Tenantos.Local"), "acme");
});

test("a port is ignored", () => {
  assert.equal(slugOf("acme.tenantos.local:5050"), "acme");
  assert.equal(slugOf("acme.tenantos.local:80"), "acme");
  assert.equal(slugOf("acme.tenantos.local:65535"), "acme");
  assert.equal(slugOf("ACME.Tenantos.Local:5173"), "acme");
});

test("surrounding spaces and a trailing dot are tolerated", () => {
  assert.equal(slugOf("  acme.tenantos.local  "), "acme");
  assert.equal(slugOf("\tacme.tenantos.local\t"), "acme");
  assert.equal(slugOf("acme.tenantos.local."), "acme");
  assert.equal(slugOf("acme.tenantos.local.:5050"), "acme");
});

test("slug length limits are enforced", () => {
  assert.equal(slugOf("abc.tenantos.local"), "abc");
  assert.equal(slugOf(`${"a".repeat(63)}.tenantos.local`), "a".repeat(63));
  assert.equal(reasonOf("ab.tenantos.local"), E.INVALID_SLUG);
  assert.equal(reasonOf("a.tenantos.local"), E.INVALID_SLUG);
  assert.equal(reasonOf(`${"a".repeat(64)}.tenantos.local`), E.MALFORMED);
});

test("the local development setup works with localhost as the base domain", () => {
  assert.equal(slugOf("acme.localhost:5173", "localhost"), "acme");
  assert.equal(slugOf("tenant-a.localhost", "localhost"), "tenant-a");
  assert.equal(reasonOf("localhost:5050", "localhost"), E.ROOT_DOMAIN);
  assert.equal(reasonOf("127.0.0.1:5050", "localhost"), E.WRONG_DOMAIN);
});

// ---------- root domain and wrong domains ----------

test("the root domain itself is not a tenant", () => {
  assert.equal(reasonOf("tenantos.local"), E.ROOT_DOMAIN);
  assert.equal(reasonOf("tenantos.local:5050"), E.ROOT_DOMAIN);
  assert.equal(reasonOf("TENANTOS.LOCAL"), E.ROOT_DOMAIN);
  assert.equal(reasonOf("tenantos.local."), E.ROOT_DOMAIN);
});

test("hosts under another domain are rejected", () => {
  assert.equal(reasonOf("acme.evil.com"), E.WRONG_DOMAIN);
  assert.equal(reasonOf("acme.tenantos.local.evil.com"), E.WRONG_DOMAIN);
  assert.equal(reasonOf("acme.tenantos.com"), E.WRONG_DOMAIN);
  assert.equal(reasonOf("acme.local"), E.WRONG_DOMAIN);
  assert.equal(reasonOf("localhost"), E.WRONG_DOMAIN);
  assert.equal(reasonOf("127.0.0.1:5050"), E.WRONG_DOMAIN);
});

test("look-alike domains without the dot are rejected", () => {
  assert.equal(reasonOf("evil-tenantos.local"), E.WRONG_DOMAIN);
  assert.equal(reasonOf("acmetenantos.local"), E.WRONG_DOMAIN);
  assert.equal(reasonOf("xtenantos.local"), E.WRONG_DOMAIN);
});

test("sub-sub-domains are rejected", () => {
  assert.equal(reasonOf("a.b.tenantos.local"), E.NESTED_SUBDOMAIN);
  assert.equal(reasonOf("acme.www.tenantos.local"), E.NESTED_SUBDOMAIN);
});

test("reserved names are not tenants", () => {
  for (const name of ["www", "api", "admin", "app", "login", "tenantos"]) {
    assert.equal(reasonOf(`${name}.tenantos.local`), E.RESERVED_SLUG, name);
  }
  assert.equal(reasonOf("WWW.tenantos.local"), E.RESERVED_SLUG);
});

// ---------- ports ----------

test("invalid ports are rejected", () => {
  for (const port of ["abc", "0", "65536", "70000", "-1", "05050", "80a", "8 0", ""]) {
    assert.equal(
      reasonOf(`acme.tenantos.local:${port}`),
      E.INVALID_PORT,
      `port "${port}"`
    );
  }
});

test("more than one colon is malformed", () => {
  assert.equal(reasonOf("acme.tenantos.local:5050:80"), E.MALFORMED);
  assert.equal(reasonOf("acme.tenantos.local::"), E.MALFORMED);
  assert.equal(reasonOf(":5050"), E.MALFORMED);
});

// ---------- malicious and malformed values ----------

test("missing or non-text hosts are rejected", () => {
  for (const value of [undefined, null, "", "   ", "\t", 123, {}, [], true]) {
    assert.equal(reasonOf(value), E.MISSING, JSON.stringify(value));
  }
});

test("URL tricks and special characters are rejected", () => {
  const hosts = [
    "acme.tenantos.local/path",
    "acme.tenantos.local/",
    "acme.tenantos.local?x=1",
    "acme.tenantos.local#frag",
    "user@acme.tenantos.local",
    "evil.com@acme.tenantos.local",
    "acme.tenantos.local@evil.com",
    "acme.tenantos.local\\@evil.com",
    "http://acme.tenantos.local",
    "acme%2eevil.tenantos.local",
    "acme%00.tenantos.local",
    "acme;evil.tenantos.local",
    "acme,evil.tenantos.local",
    "acme evil.tenantos.local",
    "ac me.tenantos.local",
    "*.tenantos.local",
    "acme*.tenantos.local",
  ];

  for (const host of hosts) {
    assertRefused(host);
  }
});

test("header injection and control characters are rejected", () => {
  const hosts = [
    "acme.tenantos.local\r\nX-Evil: 1",
    "acme.tenantos.local\r\n",
    "acme.tenantos.local\n",
    "acme\u0000.tenantos.local",
    "acme.tenantos.local\u0000",
    "acme\t.tenantos.local",
    "acme.tenantos.local\u200b",
  ];

  for (const host of hosts) {
    assertRefused(host);
  }
});

test("non-ASCII look-alike letters are rejected", () => {
  assert.equal(reasonOf("аcme.tenantos.local"), E.MALFORMED); // Cyrillic "а"
  assert.equal(reasonOf("acmé.tenantos.local"), E.MALFORMED);
  assert.equal(reasonOf("ａｃｍｅ.tenantos.local"), E.MALFORMED); // full-width letters
  assert.equal(reasonOf("acme.tenantos.local".replace("o", "ο")), E.MALFORMED);
});

test("broken dots and hyphens are rejected", () => {
  assert.equal(reasonOf("acme..tenantos.local"), E.MALFORMED);
  assert.equal(reasonOf(".acme.tenantos.local"), E.MALFORMED);
  assert.equal(reasonOf("..tenantos.local"), E.MALFORMED);
  assert.equal(reasonOf("-acme.tenantos.local"), E.MALFORMED);
  assert.equal(reasonOf("acme-.tenantos.local"), E.MALFORMED);
  assert.equal(reasonOf("acme_corp.tenantos.local"), E.MALFORMED);
  assert.equal(reasonOf("ac--me.tenantos.local"), E.INVALID_SLUG);
  assert.equal(reasonOf("xn--acme-abc.tenantos.local"), E.INVALID_SLUG);
});

test("injection style strings are rejected", () => {
  const hosts = [
    "' OR 1=1 --.tenantos.local",
    '{"$ne":null}.tenantos.local',
    "$where.tenantos.local",
    "../../etc/passwd.tenantos.local",
    "<script>alert(1)</script>.tenantos.local",
    "acme'.tenantos.local",
  ];

  for (const host of hosts) {
    assertRefused(host);
  }
});

test("IPv6 addresses and very long hosts are rejected", () => {
  assert.equal(reasonOf("[::1]:5050"), E.MALFORMED);
  assert.equal(reasonOf("[::1]"), E.MALFORMED);
  assert.equal(reasonOf("::1"), E.MALFORMED);
  assert.equal(reasonOf(`${"a".repeat(300)}.tenantos.local`), E.MALFORMED);
  assert.equal(reasonOf(`${"a.".repeat(150)}tenantos.local`), E.MALFORMED);
});

// ---------- helpers ----------

test("extractTenantSlug returns the slug or null", () => {
  assert.equal(extractTenantSlug("acme.tenantos.local:5050", BASE), "acme");
  assert.equal(extractTenantSlug("tenantos.local", BASE), null);
  assert.equal(extractTenantSlug("evil.com", BASE), null);
  assert.equal(extractTenantSlug(undefined, BASE), null);
});

test("the base domain is normalised before use", () => {
  assert.equal(slugOf("acme.tenantos.local", "  TENANTOS.Local "), "acme");
});

test("normalizeBaseDomain accepts plain domain names", () => {
  assert.equal(normalizeBaseDomain("tenantos.local"), "tenantos.local");
  assert.equal(normalizeBaseDomain("LOCALHOST"), "localhost");
  assert.equal(normalizeBaseDomain(" Example.COM "), "example.com");
  assert.equal(normalizeBaseDomain("app.tenantos.example.com"), "app.tenantos.example.com");
});

test("normalizeBaseDomain rejects anything else", () => {
  const bad = [
    "",
    "   ",
    "http://tenantos.local",
    "tenantos.local:5050",
    "tenantos.local/",
    ".tenantos.local",
    "tenantos.local.",
    "tenantos..local",
    "-tenantos.local",
    "tenantos_local",
    "*.tenantos.local",
    "127.0.0.1",
    "10.0.0.1",
    "a".repeat(64) + ".com",
    "a".repeat(200) + ".com",
  ];

  for (const value of bad) {
    assert.throws(() => normalizeBaseDomain(value), /Invalid base domain/, value);
  }

  for (const value of [undefined, null, 5, {}]) {
    assert.throws(() => normalizeBaseDomain(value), TypeError);
  }
});

test("parseTenantHost refuses an unusable base domain instead of guessing", () => {
  assert.throws(() => parseTenantHost("acme.tenantos.local", ""), /Invalid base domain/);
  assert.throws(() => parseTenantHost("acme.tenantos.local", undefined), TypeError);
});

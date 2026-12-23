import { test, before, after } from "node:test";
import assert from "node:assert/strict";

// An empty key means platform administration is switched off.
// Set before the app loads, so the app is imported dynamically.
process.env.PLATFORM_ADMIN_KEY = "";

const { default: app } = await import("../src/app.js");

let server;
let baseUrl;

before(async () => {
  server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(() => {
  server.close();
});

test("tenant creation is switched off when no platform key is configured", async () => {
  const res = await fetch(`${baseUrl}/api/v1/tenants`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Platform-Key": "anything" },
    body: JSON.stringify({ name: "Acme", slug: "acme-corp", contactEmail: "a@b.co" }),
  });
  const body = await res.json();

  assert.equal(res.status, 503);
  assert.equal(body.error.code, "PLATFORM_AUTH_NOT_CONFIGURED");
});

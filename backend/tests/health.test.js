import { test, before, after } from "node:test";
import assert from "node:assert/strict";

import app from "../src/app.js";
import {
  registerReadinessCheck,
  unregisterReadinessCheck,
} from "../src/services/health.service.js";

let server;
let baseUrl;

before(async () => {
  server = app.listen(0); // port 0 = any free port
  await new Promise((resolve) => server.once("listening", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(() => {
  server.close();
});

test("GET /health returns 200 and a request ID", async () => {
  const res = await fetch(`${baseUrl}/health`);
  const body = await res.json();

  assert.equal(res.status, 200);
  assert.equal(body.success, true);
  assert.ok(res.headers.get("x-request-id"));
  assert.equal(body.requestId, res.headers.get("x-request-id"));
});

test("GET /api/v1/health still works", async () => {
  const res = await fetch(`${baseUrl}/api/v1/health`);
  assert.equal(res.status, 200);
});

test("GET /ready returns 200 when all checks pass", async () => {
  registerReadinessCheck("fake-ok", async () => true);
  const res = await fetch(`${baseUrl}/ready`);
  unregisterReadinessCheck("fake-ok");

  assert.equal(res.status, 200);
});

test("GET /ready returns 503 when a dependency is down", async () => {
  registerReadinessCheck("fake-down", async () => {
    throw new Error("connection refused");
  });
  const res = await fetch(`${baseUrl}/ready`);
  const body = await res.json();
  unregisterReadinessCheck("fake-down");

  assert.equal(res.status, 503);
  assert.equal(body.data.checks["fake-down"].status, "down");
  assert.ok(!JSON.stringify(body).includes("connection refused"));
});

test("unknown route returns the standard 404 format", async () => {
  const res = await fetch(`${baseUrl}/this-route-does-not-exist`);
  const body = await res.json();

  assert.equal(res.status, 404);
  assert.equal(body.success, false);
  assert.equal(body.error.code, "ROUTE_NOT_FOUND");
});

test("malformed JSON returns 400 without a stack trace", async () => {
  const res = await fetch(`${baseUrl}/anything`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{ bad json",
  });
  const body = await res.json();

  assert.equal(res.status, 400);
  assert.equal(body.error.code, "INVALID_JSON");
  assert.ok(!JSON.stringify(body).includes("stack"));
});

test("disallowed CORS origin returns 403", async () => {
  const res = await fetch(`${baseUrl}/health`, {
    headers: { Origin: "http://evil.example.com" },
  });
  const body = await res.json();

  assert.equal(res.status, 403);
  assert.equal(body.error.code, "ORIGIN_NOT_ALLOWED");
});

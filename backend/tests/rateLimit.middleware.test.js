import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createRateLimiter,
  invitationRateLimiter,
} from "../src/middleware/rateLimit.middleware.js";

const makeRes = () => {
  const headers = new Map();
  const state = { statusCode: 200, body: null, headers };
  return {
    state,
    setHeader(name, value) {
      headers.set(name.toLowerCase(), String(value));
    },
    status(code) {
      state.statusCode = code;
      return this;
    },
    json(payload) {
      state.body = payload;
      return this;
    },
  };
};

test("enforces per-tenant rate limits and returns 429 with Retry-After", () => {
  const limiter = createRateLimiter({
    windowMs: 60_000,
    maxRequests: 2,
    keyPrefix: "invite",
  });

  const reqA = { id: "r1", ip: "10.0.0.1", tenant: { tenantId: "tn_aaa" } };
  const reqB = { id: "r2", ip: "10.0.0.1", tenant: { tenantId: "tn_bbb" } };

  let nextCount = 0;
  const next = () => {
    nextCount += 1;
  };

  const res1 = makeRes();
  limiter(reqA, res1, next);
  assert.equal(nextCount, 1);
  assert.equal(res1.state.headers.get("x-ratelimit-remaining"), "1");

  const res2 = makeRes();
  limiter(reqA, res2, next);
  assert.equal(nextCount, 2);
  assert.equal(res2.state.headers.get("x-ratelimit-remaining"), "0");

  const res3 = makeRes();
  limiter(reqA, res3, next);
  assert.equal(nextCount, 2);
  assert.equal(res3.state.statusCode, 429);
  assert.equal(res3.state.body.error.code, "RATE_LIMIT_EXCEEDED");
  assert.ok(res3.state.headers.get("retry-after"));

  const resB = makeRes();
  limiter(reqB, resB, next);
  assert.equal(nextCount, 3);
  assert.equal(resB.state.statusCode, 200);

  limiter.reset();
});

test("invitationRateLimiter returns TOO_MANY_REQUESTS after maxRequests", () => {
  invitationRateLimiter.reset();
  const req = { id: "inv1", ip: "10.0.0.2", tenant: { tenantId: "tn_ccc" } };
  let calls = 0;
  const next = () => {
    calls += 1;
  };

  for (let i = 0; i < 20; i += 1) {
    const res = makeRes();
    invitationRateLimiter(req, res, next);
    assert.equal(res.state.statusCode, 200);
  }

  const blocked = makeRes();
  invitationRateLimiter(req, blocked, next);
  assert.equal(calls, 20);
  assert.equal(blocked.state.statusCode, 429);
  assert.equal(blocked.state.body.error.code, "TOO_MANY_REQUESTS");

  invitationRateLimiter.reset();
});

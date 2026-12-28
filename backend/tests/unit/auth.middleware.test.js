import { test } from "node:test";
import assert from "node:assert/strict";
import { signJwt, verifyJwt } from "../../src/utils/jwt.js";
import { requireAuth } from "../../src/middleware/auth.middleware.js";

const SECRET = "s".repeat(48);
const TENANT_A = `tn_${"a".repeat(24)}`;
const TENANT_B = `tn_${"b".repeat(24)}`;

const makeRes = () => {
  const state = { statusCode: 200, body: null };
  return {
    state,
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

test("signJwt and verifyJwt round-trip valid claims", () => {
  const token = signJwt({ sub: "usr_1", tid: TENANT_A, roles: ["admin"] }, { secret: SECRET });
  const claims = verifyJwt(token, { secret: SECRET });

  assert.equal(claims.sub, "usr_1");
  assert.equal(claims.tid, TENANT_A);
  assert.equal(Object.isFrozen(claims), true);
});

test("verifyJwt rejects expired, tampered, or alg-none tokens", () => {
  const now = Math.floor(Date.now() / 1000);
  const expired = signJwt({ sub: "usr_1", tid: TENANT_A }, { secret: SECRET, expiresInSeconds: -10 });
  assert.throws(() => verifyJwt(expired, { secret: SECRET, nowSeconds: now }), /expired/i);

  const valid = signJwt({ sub: "usr_1", tid: TENANT_A }, { secret: SECRET });
  const tampered = `${valid.slice(0, -1)}x`;
  assert.throws(() => verifyJwt(tampered, { secret: SECRET }), /signature/i);

  const headerNone = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(JSON.stringify({ sub: "usr_1", tid: TENANT_A, exp: now + 900 })).toString("base64url");
  assert.throws(() => verifyJwt(`${headerNone}.${payload}.`, { secret: SECRET }), /algorithm/i);
});

test("requireAuth enforces Bearer token, tenant binding, and freezes req.auth", () => {
  const middleware = requireAuth({ secret: SECRET });

  // Missing header -> 401
  const resMissing = makeRes();
  let nextCalled = false;
  middleware({ id: "req_1", headers: {}, get: () => undefined }, resMissing, () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, false);
  assert.equal(resMissing.state.statusCode, 401);
  assert.equal(resMissing.state.body.error.code, "AUTH_REQUIRED");

  // Tenant mismatch -> 403
  const tokenA = signJwt({ sub: "usr_1", tid: TENANT_A }, { secret: SECRET });
  const resMismatch = makeRes();
  middleware(
    {
      id: "req_2",
      headers: { authorization: `Bearer ${tokenA}` },
      get: (k) => (k.toLowerCase() === "authorization" ? `Bearer ${tokenA}` : undefined),
      tenant: { tenantId: TENANT_B },
    },
    resMismatch,
    () => {
      nextCalled = true;
    }
  );
  assert.equal(nextCalled, false);
  assert.equal(resMismatch.state.statusCode, 403);
  assert.equal(resMismatch.state.body.error.code, "TENANT_MISMATCH");

  // Valid match -> next() + frozen req.auth
  const reqOk = {
    id: "req_3",
    headers: { authorization: `Bearer ${tokenA}` },
    get: (k) => (k.toLowerCase() === "authorization" ? `Bearer ${tokenA}` : undefined),
    tenant: { tenantId: TENANT_A },
  };
  const resOk = makeRes();
  middleware(reqOk, resOk, () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, true);
  assert.equal(reqOk.auth.userId, "usr_1");
  assert.equal(reqOk.auth.tenantId, TENANT_A);
  assert.equal(Object.isFrozen(reqOk.auth), true);
});

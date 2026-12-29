import { test } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";

import { getRoleModel, roleSchema } from "../../src/models/tenant/Role.js";
import { requireRole } from "../../src/middleware/rbac.middleware.js";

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

test("Role schema binds per connection without leaking to global mongoose.models", async () => {
  const connA = mongoose.createConnection();
  const connB = mongoose.createConnection();

  const RoleA = getRoleModel(connA);
  const RoleB = getRoleModel(connB);

  assert.notEqual(RoleA, RoleB);
  assert.equal(Object.prototype.hasOwnProperty.call(mongoose.models, "Role"), false);

  const doc = new RoleA({
    name: "ADMIN",
    permissions: ["users:read", "users:write"],
    systemRole: true,
  });
  await doc.validate();
  assert.equal(doc.name, "admin");
  assert.ok(roleSchema.indexes().some(([k, o]) => k.name === 1 && o.unique));
});

test("requireRole enforces 401 when unauthenticated, 403 when disallowed, and passes on match", () => {
  const guard = requireRole(["admin", "owner"]);

  const resUnauth = makeRes();
  let nextCalled = false;
  guard({ id: "req_1" }, resUnauth, () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, false);
  assert.equal(resUnauth.state.statusCode, 401);

  const resForbidden = makeRes();
  guard(
    { id: "req_2", auth: { userId: "usr_1", roles: ["viewer"] } },
    resForbidden,
    () => {
      nextCalled = true;
    }
  );
  assert.equal(nextCalled, false);
  assert.equal(resForbidden.state.statusCode, 403);

  const resAllowed = makeRes();
  guard(
    { id: "req_3", auth: { userId: "usr_1", roles: ["Admin"] } },
    resAllowed,
    () => {
      nextCalled = true;
    }
  );
  assert.equal(nextCalled, true);
});

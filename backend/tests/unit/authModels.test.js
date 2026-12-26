import { test } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";

import { userSchema, getUserModel } from "../../src/models/tenant/User.js";
import {
  membershipSchema,
  getMembershipModel,
} from "../../src/models/tenant/Membership.js";

test("User and Membership schemas enforce required fields and hide passwordHash", async () => {
  const connA = mongoose.createConnection();
  const connB = mongoose.createConnection();

  const UserA = getUserModel(connA);
  const UserB = getUserModel(connB);
  const MembershipA = getMembershipModel(connA);

  assert.notEqual(UserA, UserB);
  assert.equal(Object.prototype.hasOwnProperty.call(mongoose.models, "User"), false);
  assert.equal(
    Object.prototype.hasOwnProperty.call(mongoose.models, "Membership"),
    false
  );

  const userDoc = new UserA({
    email: "ADMIN@ACME.COM",
    passwordHash: "$2b$12$hashedpasswordvalue1234567890",
    status: "active",
  });
  await userDoc.validate();
  assert.equal(userDoc.email, "admin@acme.com");

  const json = userDoc.toJSON();
  assert.equal(json.passwordHash, undefined);
  assert.equal(json._id, undefined);

  const memDoc = new MembershipA({
    userId: userDoc._id,
    tenantId: `tn_${"a".repeat(24)}`,
    status: "active",
  });
  await memDoc.validate();
  assert.equal(memDoc.tenantId, `tn_${"a".repeat(24)}`);

  const badTenantMembership = new MembershipA({
    userId: userDoc._id,
    tenantId: "not-a-tenant-id",
  });
  await assert.rejects(badTenantMembership.validate());

  assert.ok(userSchema.indexes().some(([k, o]) => k.email === 1 && o.unique));
  assert.ok(
    membershipSchema
      .indexes()
      .some(([k, o]) => k.userId === 1 && k.tenantId === 1 && o.unique)
  );
});

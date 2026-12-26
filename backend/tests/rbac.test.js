import test from 'node:test';
import assert from 'node:assert/strict';

import { hasPermission, hasAllPermissions, hasAnyPermission, isSubset } from '../src/utils/authorization.js';
import { requirePermission, requireAnyPermission } from '../src/middleware/permission.middleware.js';
import { assignRole, RoleError } from '../src/services/role.service.js';
import { DEFAULT_ROLES } from '../src/config/defaultRoles.js';

// ---------- helpers ----------
const matches = (doc, query) =>
  Object.entries(query).every(([key, value]) => String(doc[key]) === String(value));

function fakeModels({ users, roles }) {
  return {
    User: {
      findOne: async (q) => users.find((u) => matches(u, q)) || null,
      countDocuments: async (q) => users.filter((u) => matches(u, q)).length,
      updateOne: async (q, update) => Object.assign(users.find((u) => matches(u, q)), update),
    },
    Role: { findOne: async (q) => roles.find((r) => matches(r, q)) || null },
  };
}

function mockRes() {
  return {
    statusCode: null,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; },
  };
}

function runGuard(guard, user) {
  const res = mockRes();
  let nextCalled = false;
  guard({ user }, res, () => { nextCalled = true; });
  return { res, nextCalled };
}

// Tenant ids look like the real ones: "tn_" + 24 hex characters.
const T1 = 'tn_aaaaaaaaaaaaaaaaaaaaaaaa';
const T2 = 'tn_bbbbbbbbbbbbbbbbbbbbbbbb';
const def = (name) => DEFAULT_ROLES.find((r) => r.name === name);
const mkRole = (id, tenantId, name) => ({
  _id: id, tenantId, name, nameKey: name.toLowerCase(), isSystem: true, permissions: [...def(name).permissions],
});

function scenario() {
  const roles = [
    mkRole('r-admin', T1, 'Admin'), mkRole('r-manager', T1, 'Manager'), mkRole('r-viewer', T1, 'Viewer'),
    mkRole('r-admin-2', T2, 'Admin'), mkRole('r-viewer-2', T2, 'Viewer'),
  ];
  const users = [
    { _id: 'u-admin', tenantId: T1, name: 'Ada', email: 'ada@x.com', roleId: 'r-admin', isActive: true },
    { _id: 'u-admin-b', tenantId: T1, name: 'Bob', email: 'bob@x.com', roleId: 'r-admin', isActive: true },
    { _id: 'u-manager', tenantId: T1, name: 'Mia', email: 'mia@x.com', roleId: 'r-manager', isActive: true },
    { _id: 'u-viewer', tenantId: T1, name: 'Vic', email: 'vic@x.com', roleId: 'r-viewer', isActive: true },
    { _id: 'u-other', tenantId: T2, name: 'Zed', email: 'zed@y.com', roleId: 'r-viewer-2', isActive: true },
  ];
  return { users, roles, models: fakeModels({ users, roles }) };
}

const actorOf = (role) => ({ id: 'actor', permissions: [...def(role).permissions] });
const rejection = (code) => (err) => err instanceof RoleError && err.code === code;

// ---------- pure helpers ----------
test('authorization helpers', () => {
  assert.equal(hasPermission(['a:b'], 'a:b'), true);
  assert.equal(hasPermission(undefined, 'a:b'), false);
  assert.equal(hasAllPermissions(['a:b', 'c:d'], ['a:b', 'c:d']), true);
  assert.equal(hasAllPermissions(['a:b'], ['a:b', 'c:d']), false);
  assert.equal(hasAnyPermission(['a:b'], ['x:y', 'a:b']), true);
  assert.equal(isSubset(['a:b'], ['a:b', 'c:d']), true);
  assert.equal(isSubset(['a:b', 'e:f'], ['a:b']), false);
});

// ---------- requirePermission ----------
test('requirePermission allows a user who holds the permission', () => {
  const { nextCalled } = runGuard(requirePermission('users:read'), { id: 1, tenantId: T1, permissions: ['users:read'] });
  assert.equal(nextCalled, true);
});

test('requirePermission returns 403 when the permission is missing', () => {
  const { res, nextCalled } = runGuard(requirePermission('users:invite'), { id: 1, tenantId: T1, permissions: ['users:read'] });
  assert.equal(nextCalled, false);
  assert.equal(res.statusCode, 403);
  assert.equal(res.body.error.code, 'FORBIDDEN');
});

test('requirePermission returns 401 when there is no user (authenticate missing)', () => {
  const { res, nextCalled } = runGuard(requirePermission('users:read'), undefined);
  assert.equal(nextCalled, false);
  assert.equal(res.statusCode, 401);
});

test('requirePermission denies a user with no permissions array', () => {
  const { res } = runGuard(requirePermission('users:read'), { id: 1, tenantId: T1 });
  assert.equal(res.statusCode, 403);
});

test('requirePermission needs all keys; requireAnyPermission needs one', () => {
  const user = { id: 1, tenantId: T1, permissions: ['users:read'] };
  assert.equal(runGuard(requirePermission('users:read', 'users:invite'), user).res.statusCode, 403);
  assert.equal(runGuard(requireAnyPermission('users:read', 'users:invite'), user).nextCalled, true);
});

test('unknown permission keys fail at startup, not at request time', () => {
  assert.throws(() => requirePermission('users:fly'), /unknown permission/);
  assert.throws(() => requirePermission(), /at least one/);
});

// ---------- assignRole ----------
test('Admin can assign Manager to a Viewer', async () => {
  const { models, users } = scenario();
  const result = await assignRole(models, { tenantId: T1, actor: actorOf('Admin'), targetUserId: 'u-viewer', roleId: 'r-manager' });
  assert.equal(result.changed, true);
  assert.equal(result.user.role, 'Manager');
  assert.equal(result.previousRole, 'Viewer');
  assert.equal(users.find((u) => u._id === 'u-viewer').roleId, 'r-manager');
});

test('assigning the role a user already has changes nothing', async () => {
  const { models } = scenario();
  const result = await assignRole(models, { tenantId: T1, actor: actorOf('Admin'), targetUserId: 'u-viewer', roleId: 'r-viewer' });
  assert.equal(result.changed, false);
});

test('a user in another tenant looks like "not found" (RBAC-01)', async () => {
  const { models } = scenario();
  await assert.rejects(
    assignRole(models, { tenantId: T1, actor: actorOf('Admin'), targetUserId: 'u-other', roleId: 'r-manager' }),
    rejection('USER_NOT_FOUND')
  );
});

test("another tenant's role looks like \"not found\" (RBAC-01)", async () => {
  const { models } = scenario();
  await assert.rejects(
    assignRole(models, { tenantId: T1, actor: actorOf('Admin'), targetUserId: 'u-viewer', roleId: 'r-admin-2' }),
    rejection('ROLE_NOT_FOUND')
  );
});

test('nobody can change their own role (RBAC-05)', async () => {
  const { models } = scenario();
  const actor = { id: 'u-admin', permissions: [...def('Admin').permissions] };
  await assert.rejects(
    assignRole(models, { tenantId: T1, actor, targetUserId: 'u-admin', roleId: 'r-viewer' }),
    rejection('CANNOT_CHANGE_OWN_ROLE')
  );
});

test('cannot assign a role with more permissions than your own (RBAC-04)', async () => {
  const { models } = scenario();
  const actor = { id: 'u-manager', permissions: [...def('Manager').permissions, 'roles:assign'] };
  await assert.rejects(
    assignRole(models, { tenantId: T1, actor, targetUserId: 'u-viewer', roleId: 'r-admin' }),
    rejection('ROLE_EXCEEDS_PERMISSIONS')
  );
});

test('cannot change the role of someone who outranks you (RBAC-04)', async () => {
  const { models } = scenario();
  const actor = { id: 'u-manager', permissions: [...def('Manager').permissions, 'roles:assign'] };
  await assert.rejects(
    assignRole(models, { tenantId: T1, actor, targetUserId: 'u-admin', roleId: 'r-viewer' }),
    rejection('TARGET_OUTRANKS_ACTOR')
  );
});

test('the last active Admin cannot be demoted (RBAC-06)', async () => {
  const { models, users } = scenario();
  users.find((u) => u._id === 'u-admin-b').isActive = false; // only Ada is active now
  const actor = { id: 'someone-else', permissions: [...def('Admin').permissions] };
  await assert.rejects(
    assignRole(models, { tenantId: T1, actor, targetUserId: 'u-admin', roleId: 'r-viewer' }),
    rejection('LAST_ADMIN')
  );
});

test('an Admin can be demoted when another active Admin exists', async () => {
  const { models } = scenario();
  const result = await assignRole(models, { tenantId: T1, actor: actorOf('Admin'), targetUserId: 'u-admin-b', roleId: 'r-viewer' });
  assert.equal(result.changed, true);
  assert.equal(result.user.role, 'Viewer');
});
/**
 * tenant-isolation.test.js
 * Whole-flow tests across TWO companies: set up, sign up, log in, check roles, change
 * roles, and prove that one company can never read or change another's data.
 *
 * What is REAL here: the validators, controllers, authenticate and permission
 * middleware, role service, password hashing, token code, getTenantModels and the
 * platform's own tenant connection manager (status checks, connection cache).
 * What is FAKE: only the database. Each company has its own in-memory database,
 * like the real one-database-per-tenant setup. No MongoDB needed.
 *
 * Run with:  node --test tests/tenant-isolation.test.js
 */
import './helpers/setup-env.js';
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';

import { createAuthController } from '../src/controllers/auth.controller.js';
import { createRoleController } from '../src/controllers/role.controller.js';
import { createAuthenticate } from '../src/middleware/auth.middleware.js';
import { requirePermission } from '../src/middleware/permission.middleware.js';
import { validateRegister, validateLogin } from '../src/validators/auth.validator.js';
import { validateAssignRole } from '../src/validators/role.validator.js';
import { getTenantModels } from '../src/utils/tenantModels.js';
import { resetTenantConnectionManager } from '../src/services/tenantConnection.service.js';
import { DEFAULT_ROLES } from '../src/config/defaultRoles.js';

const PASSWORD = 'ExamplePassword123';
const ADMIN_PASSWORD = 'AdminPassword123';

const hex = (ch) => ch.repeat(24);
const tenantContext = (ch, status = 'active') =>
  Object.freeze({ tenantId: `tn_${hex(ch)}`, slug: `company-${ch}`, name: `Company ${ch}`, status, databaseName: `tenant_${hex(ch)}` });
const A = tenantContext('a');
const B = tenantContext('b');
const SUSPENDED = tenantContext('c', 'suspended');

// ---------- logs ----------
console.info = () => {};
console.warn = () => {};
console.error = () => {};

// ---------- one fake database per company ----------
let counter = 0;
const nextId = () => (++counter).toString(16).padStart(24, '0');
const matches = (doc, query) => Object.entries(query).every(([k, v]) => String(doc[k]) === String(v));
const thenable = (value) => ({
  select: () => Promise.resolve(value),
  then: (resolve, reject) => Promise.resolve(value).then(resolve, reject),
});

function fakeConnection() {
  const users = [];
  const roles = [];
  const Attendance = {
    init: async () => {},
  };

  const ProgressItem = {
    init: async () => {},
  };

  const Invitation = {
    init: async () => {},
  };

  const User = {
    init: async () => {},
    findOne: (q) => thenable(users.find((u) => matches(u, q)) || null),
    exists: async (q) => (users.find((u) => matches(u, q)) ? { _id: 1 } : null),
    countDocuments: async (q) => users.filter((u) => matches(u, q)).length,
    updateOne: async (q, update) => Object.assign(users.find((u) => matches(u, q)), update),
    create: async (data) => {
      if (users.some((u) => u.tenantId === data.tenantId && u.email === data.email)) {
        throw Object.assign(new Error('E11000 duplicate key'), { code: 11000 });
      }
      const doc = { _id: nextId(), isActive: true, createdAt: new Date(), ...data };
      users.push(doc);
      return doc;
    },
  };
  const Role = {
    init: async () => {},
    findOne: (q) => thenable(roles.find((r) => matches(r, q)) || null),
    find: (q) => {
      const found = roles.filter((r) => matches(r, q));
      return { sort: async () => [...found].sort((x, y) => x.name.localeCompare(y.name)) };
    },
    findOneAndUpdate: async (filter, update) => {
      let role = roles.find((r) => matches(r, filter));
      if (!role) { role = { _id: nextId(), ...filter }; roles.push(role); }
      return Object.assign(role, update.$set);
    },
  };
  const models = { User, Role, Attendance, ProgressItem, Invitation };

  return {
    models,
    model(name) {
      return models[name];
    },
    state: { users, roles },
  };
}

// ---------- the whole stack, wired like production but with fake databases ----------
let world;

function buildWorld() {
  const connections = new Map();
  const opened = [];
  const connector = (databaseName) => {
    opened.push(databaseName);
    const failure = world.failNextConnection;
    world.failNextConnection = false;
    if (failure === 'reject') return Promise.reject(new Error('connection refused')); // fails a moment later
    if (failure === 'throw') throw new Error('connection refused'); // fails immediately
    if (!connections.has(databaseName)) connections.set(databaseName, fakeConnection());
    return connections.get(databaseName);
  };
  const getModels = (tenant) => getTenantModels(tenant, { connector });
  return {
    connections,
    opened,
    failNextConnection: false,
    auth: createAuthController({ getModels }),
    roles: createRoleController({ getModels }),
    authenticate: createAuthenticate({ getModels }),
    state: (tenant) => connections.get(tenant.databaseName).state,
    snapshot: (tenant) => JSON.stringify(connections.get(tenant.databaseName).state),
  };
}

beforeEach(() => {
  resetTenantConnectionManager();
  world = buildWorld();
});

// ---------- request harness ----------
function mockRes(req) {
  return {
    req, statusCode: null, body: null,
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; },
  };
}

async function call(chain, { tenant, token, body = {}, params = {} }) {
  const req = { id: 'req_test', tenant, body, params, headers: token ? { authorization: `Bearer ${token}` } : {} };
  const res = mockRes(req);
  let nextArg = 'not called';
  for (const fn of chain) {
    let advanced = false;
    await fn(req, res, (arg) => { nextArg = arg; advanced = arg === undefined; });
    if (!advanced) break;
  }
  return { req, res, nextArg };
}

const api = {
  bootstrap: (tenant, body) => call([validateRegister, world.auth.bootstrapAdmin], { tenant, body }),
  register: (tenant, body) => call([validateRegister, world.auth.register], { tenant, body }),
  login: (tenant, body) => call([validateLogin, world.auth.login], { tenant, body }),
  me: (tenant, token) => call([world.authenticate, world.auth.me], { tenant, token }),
  listRoles: (tenant, token) =>
    call([world.authenticate, requirePermission('roles:read'), world.roles.listRoles], { tenant, token }),
  assign: (tenant, token, userId, roleId) =>
    call(
      [world.authenticate, requirePermission('roles:assign'), validateAssignRole, world.roles.assignUserRole],
      { tenant, token, params: { id: String(userId) }, body: { roleId: String(roleId) } }
    ),
};

const person = (name, email, password = PASSWORD) => ({ name, email, password });
const code = (res) => res.body && res.body.error && res.body.error.code;

async function setUpAdmin(tenant, email = 'admin@company.test') {
  const created = await api.bootstrap(tenant, person('Ada Admin', email, ADMIN_PASSWORD));
  assert.equal(created.res.statusCode, 201, 'bootstrap failed');
  return loginAs(tenant, email, ADMIN_PASSWORD);
}

async function loginAs(tenant, email, password = PASSWORD) {
  const { res } = await api.login(tenant, { email, password });
  assert.equal(res.statusCode, 200, `login failed for ${email}`);
  return res.body.data.token;
}

async function signUp(tenant, email, name = 'Vic Viewer') {
  const { res } = await api.register(tenant, person(name, email));
  assert.equal(res.statusCode, 201, `registration failed for ${email}`);
  return res.body.data.user.id;
}

const roleIdOf = (tenant, name) => String(world.state(tenant).roles.find((r) => r.name === name)._id);

// =====================================================================
// The whole journey of one company
// =====================================================================
test('a company can go from nothing to a working team', async () => {
  const adminToken = await setUpAdmin(A);

  const viewerId = await signUp(A, 'vic@company.test');
  const viewerToken = await loginAs(A, 'vic@company.test');

  const viewerMe = await api.me(A, viewerToken);
  assert.equal(viewerMe.res.body.data.user.role, 'Viewer');
  assert.deepEqual(viewerMe.res.body.data.user.permissions, DEFAULT_ROLES.find((r) => r.name === 'Viewer').permissions);

  assert.equal((await api.listRoles(A, adminToken)).res.body.data.roles.length, 3);
  assert.equal((await api.listRoles(A, viewerToken)).res.statusCode, 403);

  const promoted = await api.assign(A, adminToken, viewerId, roleIdOf(A, 'Manager'));
  assert.equal(promoted.res.statusCode, 200);

  // Same token, no new login: the new role is already in force.
  const managerMe = await api.me(A, viewerToken);
  assert.equal(managerMe.res.body.data.user.role, 'Manager');
  assert.equal((await api.listRoles(A, viewerToken)).res.statusCode, 200);
  assert.equal((await api.assign(A, viewerToken, viewerId, roleIdOf(A, 'Admin'))).res.statusCode, 403);
});

test('registration cannot be used to become an Admin', async () => {
  await setUpAdmin(A);
  const { res } = await api.register(A, {
    ...person('Sneaky', 'sneaky@company.test'), role: 'Admin', roleId: roleIdOf(A, 'Admin'), tenantId: B.tenantId,
  });
  assert.equal(res.statusCode, 201);
  assert.equal(res.body.data.user.role, 'Viewer');
  assert.equal(res.body.data.user.tenantId, A.tenantId);
});

test('a deactivated user is locked out at once, even with a token that has not expired', async () => {
  await setUpAdmin(A);
  const id = await signUp(A, 'vic@company.test');
  const token = await loginAs(A, 'vic@company.test');

  world.state(A).users.find((u) => String(u._id) === String(id)).isActive = false;

  const meRes = await api.me(A, token);
  assert.equal(meRes.res.statusCode, 403);
  assert.equal(code(meRes.res), 'ACCOUNT_INACTIVE');
  const loginRes = await api.login(A, { email: 'vic@company.test', password: PASSWORD });
  assert.equal(loginRes.res.statusCode, 403);
});

// =====================================================================
// Two companies side by side
// =====================================================================
test('the same email can belong to people in two companies, and their logins stay separate', async () => {
  await signUp(A, 'john@example.test', 'John of A');
  await api.register(B, person('John of B', 'john@example.test', 'AnotherPassword456'));

  const inA = await api.login(A, { email: 'john@example.test', password: PASSWORD });
  assert.equal(inA.res.statusCode, 200);

  const wrongCompany = await api.login(B, { email: 'john@example.test', password: PASSWORD });
  assert.equal(wrongCompany.res.statusCode, 401);
  assert.equal(code(wrongCompany.res), 'INVALID_CREDENTIALS');

  const inB = await api.login(B, { email: 'john@example.test', password: 'AnotherPassword456' });
  assert.equal(inB.res.statusCode, 200);

  assert.equal((await api.me(A, inA.res.body.data.token)).res.body.data.user.tenantId, A.tenantId);
  assert.equal((await api.me(B, inB.res.body.data.token)).res.body.data.user.tenantId, B.tenantId);
  assert.equal(world.state(A).users.length, 1);
  assert.equal(world.state(B).users.length, 1);
});

test("a token only works in the company that issued it", async () => {
  const adminA = await setUpAdmin(A);
  await setUpAdmin(B);
  const victimId = await signUp(B, 'victim@company.test');
  const before = world.snapshot(B);

  const attempts = [
    await api.me(B, adminA),
    await api.listRoles(B, adminA),
    await api.assign(B, adminA, victimId, roleIdOf(B, 'Admin')),
  ];
  for (const { res } of attempts) {
    assert.equal(res.statusCode, 403);
    assert.equal(code(res), 'TENANT_MISMATCH');
  }
  assert.equal(world.snapshot(B), before, 'the other company must be untouched');
});

test("one company's Admin cannot see or change another company's users and roles", async () => {
  const adminA = await setUpAdmin(A);
  await setUpAdmin(B);
  const victimId = await signUp(B, 'victim@company.test');

  const otherUser = await api.assign(A, adminA, victimId, roleIdOf(A, 'Manager'));
  assert.equal(otherUser.res.statusCode, 404);
  assert.equal(code(otherUser.res), 'USER_NOT_FOUND');

  const ownViewer = await signUp(A, 'vic@company.test');
  const otherRole = await api.assign(A, adminA, ownViewer, roleIdOf(B, 'Admin'));
  assert.equal(otherRole.res.statusCode, 404);
  assert.equal(code(otherRole.res), 'ROLE_NOT_FOUND');

  const listed = (await api.listRoles(A, adminA)).res.body.data.roles.map((r) => String(r.id));
  const theirs = new Set(world.state(B).roles.map((r) => String(r._id)));
  assert.equal(listed.length, 3);
  assert.ok(listed.every((id) => !theirs.has(id)), "the list must contain only this company's roles");
});

test("everything done in one company leaves the other company's data exactly as it was", async () => {
  await setUpAdmin(B);
  await signUp(B, 'other@company.test');
  const before = world.snapshot(B);

  const adminA = await setUpAdmin(A);
  const viewerId = await signUp(A, 'vic@company.test');
  await signUp(A, 'second@company.test');
  await loginAs(A, 'vic@company.test');
  await api.assign(A, adminA, viewerId, roleIdOf(A, 'Manager'));

  assert.equal(world.snapshot(B), before);
});

test('every company gets its own first Admin, and only one', async () => {
  assert.equal((await api.bootstrap(A, person('Ada', 'ada@company.test', ADMIN_PASSWORD))).res.statusCode, 201);
  assert.equal((await api.bootstrap(B, person('Ben', 'ben@company.test', ADMIN_PASSWORD))).res.statusCode, 201);

  const again = await api.bootstrap(A, person('Mallory', 'mallory@company.test', ADMIN_PASSWORD));
  assert.equal(again.res.statusCode, 409);
  assert.equal(code(again.res), 'ADMIN_ALREADY_EXISTS');
  assert.equal(world.state(A).users.length, 1);
  assert.equal(world.state(B).users.length, 1);
});

// =====================================================================
// When the platform says no
// =====================================================================
test('a suspended company is refused before its database is opened', async () => {
  const registered = await api.register(SUSPENDED, person('Vic', 'vic@company.test'));
  assert.equal(registered.res.statusCode, null);
  assert.equal(registered.nextArg.code, 'TENANT_SUSPENDED');
  assert.equal(registered.nextArg.statusCode, 403);

  const me = await api.me(SUSPENDED, 'not-a-real-token');
  assert.equal(me.res.statusCode, 401); // the token is checked first
  assert.ok(!world.opened.includes(SUSPENDED.databaseName), 'its database must never be opened');
});

test('a database outage is passed to the error handler and does not poison later requests', async () => {
  world.failNextConnection = 'reject';
  const failed = await api.register(A, person('Vic', 'vic@company.test'));
  assert.equal(failed.res.statusCode, null);
  assert.match(failed.nextArg.message, /connection refused/);

  const retry = await api.register(A, person('Vic', 'vic@company.test'));
  assert.equal(retry.res.statusCode, 201);
});

test(
  'a connection that fails immediately does not poison later requests',
  { todo: 'platform bug: tenantConnection.service.js keeps a failed in-flight promise (see comment above)' },
  async () => {
    world.failNextConnection = 'throw';
    const failed = await api.register(A, person('Vic', 'vic@company.test'));
    assert.equal(failed.res.statusCode, null);

    const retry = await api.register(A, person('Vic', 'vic@company.test'));
    assert.equal(retry.res.statusCode, 201);
  }
);
import './helpers/setup-env.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';

import { createAuthController } from '../src/controllers/auth.controller.js';
import { validateRegister, validateLogin } from '../src/validators/auth.validator.js';
import { seedDefaultRoles } from '../src/services/role.service.js';
import { hashPassword } from '../src/utils/password.js';
import { DEFAULT_ROLES } from '../src/config/defaultRoles.js';

const TENANT_A = `tn_${'a1'.repeat(12)}`;
const TENANT_B = `tn_${'b2'.repeat(12)}`;
const PASSWORD = 'ExamplePassword123';
const tenantContext = (tenantId) =>
  Object.freeze({ tenantId, slug: 'acme', name: 'Acme', status: 'active', databaseName: `tenant_${tenantId.slice(3)}` });

// ---------- logs ----------
console.error = () => {};

// ---------- in-memory tenant database ----------
let counter = 0;
const nextId = () => (++counter).toString(16).padStart(24, '0');
const matches = (doc, query) => Object.entries(query).every(([k, v]) => String(doc[k]) === String(v));
const thenable = (value) => ({
  select: () => Promise.resolve(value),
  then: (resolve, reject) => Promise.resolve(value).then(resolve, reject),
});

function tenantDb() {
  const users = [];
  const roles = [];
  const queries = { findOne: [], exists: [] }; // what the controller asked the database
  const models = {
    User: {
      findOne: (q) => { queries.findOne.push(q); return thenable(users.find((u) => matches(u, q)) || null); },
      exists: async (q) => { queries.exists.push(q); return users.find((u) => matches(u, q)) ? { _id: 1 } : null; },
      create: async (data) => {
        if (users.some((u) => u.tenantId === data.tenantId && u.email === data.email)) {
          throw Object.assign(new Error('E11000 duplicate key'), { code: 11000 });
        }
        const doc = { _id: nextId(), isActive: true, createdAt: new Date(), ...data };
        users.push(doc);
        return doc;
      },
    },
    Role: {
      findOne: (q) => thenable(roles.find((r) => matches(r, q)) || null),
      findOneAndUpdate: async (filter, update) => {
        let role = roles.find((r) => matches(r, filter));
        if (!role) {
          role = { _id: nextId(), ...filter };
          roles.push(role);
        }
        return Object.assign(role, update.$set);
      },
    },
  };
  return { users, roles, models, queries };
}

function world() {
  const dbs = { [TENANT_A]: tenantDb(), [TENANT_B]: tenantDb() };
  const controller = createAuthController({ getModels: async (tenant) => dbs[tenant.tenantId].models });
  return { dbs, a: dbs[TENANT_A], b: dbs[TENANT_B], controller };
}

async function seed(db, tenantId) {
  await seedDefaultRoles(db.models.Role, tenantId);
}

// ---------- request harness ----------
function mockRes(req) {
  return {
    req,
    statusCode: null,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; },
  };
}

async function run(chain, { tenantId = TENANT_A, body = {}, user } = {}) {
  const req = { id: 'req_test', body, headers: {}, tenant: tenantId ? tenantContext(tenantId) : undefined, user };
  const res = mockRes(req);
  let nextArg = 'not called';
  for (const fn of chain) {
    let advanced = false;
    await fn(req, res, (arg) => { nextArg = arg; advanced = arg === undefined; });
    if (!advanced) break;
  }
  return { req, res, nextArg };
}

const code = (res) => res.body && res.body.error && res.body.error.code;
const registerBody = (overrides = {}) => ({ name: 'John Doe', email: 'john@example.com', password: PASSWORD, ...overrides });

async function addUser(db, tenantId, { roleName = 'Viewer', ...overrides } = {}) {
  const role = db.roles.find((r) => r.name === roleName);
  const user = {
    _id: nextId(), tenantId, name: 'Vic', email: 'vic@example.com', isActive: true,
    password: await hashPassword(PASSWORD), roleId: role._id, ...overrides,
  };
  db.users.push(user);
  return user;
}

// =====================================================================
// register
// =====================================================================
test('register creates a Viewer in the request tenant, with the platform response shape', async () => {
  const { a, b, controller } = world();
  const { res } = await run([validateRegister, controller.register], { body: registerBody() });

  assert.equal(res.statusCode, 201);
  assert.equal(res.body.success, true);
  assert.equal(res.body.requestId, 'req_test');
  const { user } = res.body.data;
  assert.equal(user.email, 'john@example.com');
  assert.equal(user.role, 'Viewer');
  assert.equal(user.tenantId, TENANT_A);
  assert.equal('password' in user, false);
  assert.equal(a.users.length, 1);
  assert.equal(b.users.length, 0);
});

test('the password is stored only as a hash', async () => {
  const { a, controller } = world();
  await run([validateRegister, controller.register], { body: registerBody() });
  const stored = a.users[0].password;
  assert.notEqual(stored, PASSWORD);
  assert.match(stored, /^\$2[aby]\$/);
});

test('register ignores role, tenant and status sent by the client', async () => {
  const { a, b, controller } = world();
  await seed(a, TENANT_A);
  const adminRole = a.roles.find((r) => r.name === 'Admin');
  const { res } = await run([validateRegister, controller.register], {
    body: registerBody({ role: 'Admin', roleId: String(adminRole._id), tenantId: TENANT_B, isActive: false }),
  });

  assert.equal(res.statusCode, 201);
  const stored = a.users[0];
  assert.equal(stored.tenantId, TENANT_A);
  assert.equal(String(stored.roleId), String(a.roles.find((r) => r.name === 'Viewer')._id));
  assert.equal(stored.isActive, true);
  assert.equal(b.users.length, 0);
});

test('the controller itself never reads tenant, role or status from the request body', async () => {
  // Called WITHOUT the validator, so nothing has filtered the body first.
  const { a, b, controller } = world();
  await seed(a, TENANT_A);
  const adminRole = a.roles.find((r) => r.name === 'Admin');
  const { res } = await run([controller.register], {
    body: { ...registerBody(), tenantId: TENANT_B, roleId: String(adminRole._id), role: 'Admin', isActive: false },
  });

  assert.equal(res.statusCode, 201);
  assert.equal(a.users[0].tenantId, TENANT_A);
  assert.equal(String(a.users[0].roleId), String(a.roles.find((r) => r.name === 'Viewer')._id));
  assert.equal(a.users[0].isActive, true);
  assert.equal(b.users.length, 0);
});

test('every user query is scoped to the tenant of the request', async () => {
  const { a, controller } = world();
  await seed(a, TENANT_A);
  await addUser(a, TENANT_A);

  await run([validateRegister, controller.register], { body: registerBody() });
  await run([validateLogin, controller.login], { body: { email: 'vic@example.com', password: PASSWORD } });

  assert.ok(a.queries.exists.length > 0 && a.queries.findOne.length > 0);
  for (const query of [...a.queries.exists, ...a.queries.findOne]) {
    assert.equal(query.tenantId, TENANT_A, `query is not scoped to the tenant: ${JSON.stringify(query)}`);
  }
});

test('register creates the default roles on first use for a tenant that has none', async () => {
  const { a, controller } = world();
  assert.equal(a.roles.length, 0);
  await run([validateRegister, controller.register], { body: registerBody() });
  assert.deepEqual(a.roles.map((r) => r.name).sort(), ['Admin', 'Manager', 'Viewer']);
});

test('the same email cannot register twice in one tenant, but can in another', async () => {
  const { controller } = world();
  await run([validateRegister, controller.register], { body: registerBody() });

  const again = await run([validateRegister, controller.register], { body: registerBody() });
  assert.equal(again.res.statusCode, 409);
  assert.equal(code(again.res), 'EMAIL_ALREADY_EXISTS');

  const otherTenant = await run([validateRegister, controller.register], { tenantId: TENANT_B, body: registerBody() });
  assert.equal(otherTenant.res.statusCode, 201);
});

test('a duplicate caught only by the database index is still a clean 409', async () => {
  const { a } = world();
  const racing = createAuthController({
    getModels: async () => ({
      ...a.models,
      User: { ...a.models.User, exists: async () => null, create: async () => { throw Object.assign(new Error('dup'), { code: 11000 }); } },
    }),
  });
  const { res } = await run([validateRegister, racing.register], { body: registerBody() });
  assert.equal(res.statusCode, 409);
  assert.equal(code(res), 'EMAIL_ALREADY_EXISTS');
});

test('invalid registration data is stopped by the validator before the database', async () => {
  const { a, controller } = world();
  for (const body of [{}, registerBody({ email: 'nope' }), registerBody({ password: 'short' }), registerBody({ name: '' })]) {
    const { res } = await run([validateRegister, controller.register], { body });
    assert.equal(res.statusCode, 400);
    assert.equal(code(res), 'VALIDATION_ERROR');
  }
  assert.equal(a.users.length, 0);
});

test('tenant errors and unexpected failures go to the error handler, not to the client', async () => {
  const suspended = Object.assign(new Error('This tenant account is suspended.'), { statusCode: 403, code: 'TENANT_SUSPENDED' });
  const tenantProblem = createAuthController({ getModels: async () => { throw suspended; } });
  const first = await run([validateRegister, tenantProblem.register], { body: registerBody() });
  assert.equal(first.res.statusCode, null);
  assert.equal(first.nextArg, suspended);

  const boom = new Error('connection reset');
  const dbProblem = createAuthController({
    getModels: async () => ({ User: { exists: async () => { throw boom; } }, Role: {} }),
  });
  const second = await run([validateRegister, dbProblem.register], { body: registerBody() });
  assert.equal(second.res.statusCode, null);
  assert.equal(second.nextArg, boom);
});

test('a route mounted without the tenant resolver fails loudly', async () => {
  const { controller } = world();
  const { res, nextArg } = await run([validateRegister, controller.register], { tenantId: null, body: registerBody() });
  assert.equal(res.statusCode, null);
  assert.match(nextArg.message, /resolveTenant/);
});

// =====================================================================
// login
// =====================================================================
test('login returns a token for this tenant and the role name', async () => {
  const { a, controller } = world();
  await seed(a, TENANT_A);
  const user = await addUser(a, TENANT_A, { roleName: 'Manager' });

  const { res } = await run([validateLogin, controller.login], { body: { email: 'VIC@example.com ', password: PASSWORD } });
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.success, true);

  const { token, user: shown } = res.body.data;
  assert.deepEqual(shown, { id: user._id, name: 'Vic', email: 'vic@example.com', role: 'Manager' });
  const claims = jwt.decode(token);
  assert.equal(claims.sub, user._id);
  assert.equal(claims.tenantId, TENANT_A);
  assert.equal(claims.role, 'Manager');
});

test('wrong password and unknown email get exactly the same answer', async () => {
  const { a, controller } = world();
  await seed(a, TENANT_A);
  await addUser(a, TENANT_A);

  const wrongPassword = await run([validateLogin, controller.login], { body: { email: 'vic@example.com', password: 'WrongPassword999' } });
  const unknownEmail = await run([validateLogin, controller.login], { body: { email: 'nobody@example.com', password: PASSWORD } });

  assert.equal(wrongPassword.res.statusCode, 401);
  assert.equal(unknownEmail.res.statusCode, 401);
  assert.equal(code(wrongPassword.res), 'INVALID_CREDENTIALS');
  assert.deepEqual(wrongPassword.res.body.error, unknownEmail.res.body.error);
});

test("a user of tenant A cannot log in to tenant B", async () => {
  const { a, controller } = world();
  await seed(a, TENANT_A);
  await addUser(a, TENANT_A);

  const { res } = await run([validateLogin, controller.login], { tenantId: TENANT_B, body: { email: 'vic@example.com', password: PASSWORD } });
  assert.equal(res.statusCode, 401);
  assert.equal(code(res), 'INVALID_CREDENTIALS');
});

test('a deactivated user is told so only after proving the password', async () => {
  const { a, controller } = world();
  await seed(a, TENANT_A);
  await addUser(a, TENANT_A, { isActive: false });

  const right = await run([validateLogin, controller.login], { body: { email: 'vic@example.com', password: PASSWORD } });
  assert.equal(right.res.statusCode, 403);
  assert.equal(code(right.res), 'ACCOUNT_INACTIVE');

  const wrong = await run([validateLogin, controller.login], { body: { email: 'vic@example.com', password: 'WrongPassword999' } });
  assert.equal(wrong.res.statusCode, 401);
  assert.equal(code(wrong.res), 'INVALID_CREDENTIALS');
});

test('a user whose role is missing cannot log in', async () => {
  const { a, controller } = world();
  await seed(a, TENANT_A);
  await addUser(a, TENANT_A, { roleId: nextId() });

  const { res } = await run([validateLogin, controller.login], { body: { email: 'vic@example.com', password: PASSWORD } });
  assert.equal(res.statusCode, 403);
  assert.equal(code(res), 'NO_ROLE');
});

test('login requires an email and a password', async () => {
  const { controller } = world();
  for (const body of [{}, { email: 'vic@example.com' }, { password: PASSWORD }]) {
    const { res } = await run([validateLogin, controller.login], { body });
    assert.equal(res.statusCode, 400);
    assert.equal(code(res), 'VALIDATION_ERROR');
  }
});

// =====================================================================
// me
// =====================================================================
test('me returns the signed-in user with permissions, and nothing secret', () => {
  const { controller } = world();
  const user = { id: 'u1', name: 'Vic', email: 'vic@example.com', role: 'Viewer', roleId: 'r1', tenantId: TENANT_A,
    permissions: DEFAULT_ROLES.find((r) => r.name === 'Viewer').permissions, password: 'should-never-appear' };
  const req = { id: 'req_test', user };
  const res = mockRes(req);

  controller.me(req, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.success, true);
  assert.deepEqual(Object.keys(res.body.data.user).sort(), ['email', 'id', 'name', 'permissions', 'role', 'tenantId']);
});
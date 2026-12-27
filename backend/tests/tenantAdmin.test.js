import './helpers/setup-env.js';
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';

import { createAuthController } from '../src/controllers/auth.controller.js';
import { validateRegister } from '../src/validators/auth.validator.js';
import { provisionTenantAdmin } from '../src/services/tenantAdmin.service.js';

const TENANT_A = `tn_${'a1'.repeat(12)}`;
const TENANT_B = `tn_${'b2'.repeat(12)}`;
const PASSWORD = 'AdminPassword123';
const tenantContext = (tenantId) =>
  Object.freeze({ tenantId, slug: 'acme', name: 'Acme', status: 'active', databaseName: `tenant_${tenantId.slice(3)}` });

// ---------- logs ----------
const logs = { info: [], error: [] };
console.info = (...args) => logs.info.push(args);
console.error = (...args) => logs.error.push(args);
beforeEach(() => { logs.info.length = 0; logs.error.length = 0; });

// ---------- in-memory tenant database ----------
let counter = 0;
const nextId = () => (++counter).toString(16).padStart(24, '0');
const matches = (doc, query) => Object.entries(query).every(([k, v]) => String(doc[k]) === String(v));
const thenable = (value) => ({ then: (resolve, reject) => Promise.resolve(value).then(resolve, reject) });

function tenantDb() {
  const users = [];
  const roles = [];
  const models = {
    User: {
      exists: async (q) => (users.find((u) => matches(u, q)) ? { _id: 1 } : null),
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
        if (!role) { role = { _id: nextId(), ...filter }; roles.push(role); }
        return Object.assign(role, update.$set);
      },
    },
  };
  return { users, roles, models };
}

function world() {
  const dbs = { [TENANT_A]: tenantDb(), [TENANT_B]: tenantDb() };
  const controller = createAuthController({ getModels: async (tenant) => dbs[tenant.tenantId].models });
  return { a: dbs[TENANT_A], b: dbs[TENANT_B], controller };
}

// ---------- request harness ----------
function mockRes(req) {
  return {
    req, statusCode: null, body: null,
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; },
  };
}

async function bootstrap(controller, { tenantId = TENANT_A, body, skipValidator = false } = {}) {
  const req = { id: 'req_test', body, headers: {}, tenant: tenantContext(tenantId) };
  const res = mockRes(req);
  let nextArg = 'not called';
  for (const fn of skipValidator ? [controller.bootstrapAdmin] : [validateRegister, controller.bootstrapAdmin]) {
    let advanced = false;
    await fn(req, res, (arg) => { nextArg = arg; advanced = arg === undefined; });
    if (!advanced) break;
  }
  return { res, nextArg };
}

const adminBody = (overrides = {}) => ({ name: 'Ada Admin', email: 'ada@acme.test', password: PASSWORD, ...overrides });
const code = (res) => res.body && res.body.error && res.body.error.code;

// =====================================================================
test('the first administrator is created with the Admin role and a hashed password', async () => {
  const { a, controller } = world();
  const { res } = await bootstrap(controller, { body: adminBody() });

  assert.equal(res.statusCode, 201);
  assert.equal(res.body.success, true);
  const { user } = res.body.data;
  assert.equal(user.role, 'Admin');
  assert.equal(user.tenantId, TENANT_A);
  assert.equal(user.email, 'ada@acme.test');
  assert.equal('password' in user, false);

  assert.equal(a.users.length, 1);
  assert.notEqual(a.users[0].password, PASSWORD);
  assert.match(a.users[0].password, /^\$2[aby]\$/);
  assert.equal(String(a.users[0].roleId), String(a.roles.find((r) => r.name === 'Admin')._id));
});

test('the default roles are created along the way', async () => {
  const { a, controller } = world();
  await bootstrap(controller, { body: adminBody() });
  assert.deepEqual(a.roles.map((r) => r.name).sort(), ['Admin', 'Manager', 'Viewer']);
});

test('the creation is written to the audit log', async () => {
  const { controller } = world();
  await bootstrap(controller, { body: adminBody() });
  assert.equal(logs.info.length, 1);
  assert.equal(logs.info[0][0], '[audit] tenant admin created');
  assert.equal(logs.info[0][1].tenantId, TENANT_A);
});

test('a second bootstrap is refused, even with another email', async () => {
  const { a, controller } = world();
  await bootstrap(controller, { body: adminBody() });

  const again = await bootstrap(controller, { body: adminBody({ email: 'second@acme.test' }) });
  assert.equal(again.res.statusCode, 409);
  assert.equal(code(again.res), 'ADMIN_ALREADY_EXISTS');
  assert.equal(a.users.length, 1);
});

test('a deactivated administrator still counts, so bootstrap cannot be used to get around it', async () => {
  const { a, controller } = world();
  await bootstrap(controller, { body: adminBody() });
  a.users[0].isActive = false;

  const again = await bootstrap(controller, { body: adminBody({ email: 'second@acme.test' }) });
  assert.equal(again.res.statusCode, 409);
  assert.equal(code(again.res), 'ADMIN_ALREADY_EXISTS');
});

test('a workspace with only ordinary users can still get its first administrator', async () => {
  const { a, controller } = world();
  const viewerRoleId = nextId();
  a.users.push({ _id: nextId(), tenantId: TENANT_A, email: 'vic@acme.test', roleId: viewerRoleId, isActive: true });

  const { res } = await bootstrap(controller, { body: adminBody() });
  assert.equal(res.statusCode, 201);
  assert.equal(a.users.length, 2);
});

test('an email that is already registered is refused with a clear error', async () => {
  const { a, controller } = world();
  a.users.push({ _id: nextId(), tenantId: TENANT_A, email: 'ada@acme.test', roleId: nextId(), isActive: true });

  const { res } = await bootstrap(controller, { body: adminBody() });
  assert.equal(res.statusCode, 409);
  assert.equal(code(res), 'EMAIL_ALREADY_EXISTS');
});

test('every tenant gets its own first administrator, separately', async () => {
  const { a, b, controller } = world();
  assert.equal((await bootstrap(controller, { tenantId: TENANT_A, body: adminBody() })).res.statusCode, 201);
  assert.equal((await bootstrap(controller, { tenantId: TENANT_B, body: adminBody() })).res.statusCode, 201);
  assert.equal(a.users.length, 1);
  assert.equal(b.users.length, 1);
  assert.notEqual(a.users[0].tenantId, b.users[0].tenantId);
});

test('tenant, role and status sent in the body are ignored', async () => {
  const { a, b, controller } = world();
  const { res } = await bootstrap(controller, {
    body: adminBody({ tenantId: TENANT_B, role: 'Viewer', roleId: nextId(), isActive: false }),
  });
  assert.equal(res.statusCode, 201);
  assert.equal(a.users[0].tenantId, TENANT_A);
  assert.equal(a.users[0].isActive, true);
  assert.equal(b.users.length, 0);
  assert.equal(res.body.data.user.role, 'Admin');
});

test('the controller itself never takes the tenant from the request body', async () => {
  // Called WITHOUT the validator, so nothing has filtered the body first.
  const { a, b, controller } = world();
  const { res } = await bootstrap(controller, { body: adminBody({ tenantId: TENANT_B }), skipValidator: true });
  assert.equal(res.statusCode, 201);
  assert.equal(a.users.length, 1);
  assert.equal(a.users[0].tenantId, TENANT_A);
  assert.equal(b.users.length, 0);
});

test('invalid data is stopped by the validator', async () => {
  const { a, controller } = world();
  for (const body of [{}, adminBody({ email: 'nope' }), adminBody({ password: 'short' }), adminBody({ name: '' })]) {
    const { res } = await bootstrap(controller, { body });
    assert.equal(res.statusCode, 400);
    assert.equal(code(res), 'VALIDATION_ERROR');
  }
  assert.equal(a.users.length, 0);
});

test('unexpected failures go to the error handler, not to the client', async () => {
  const boom = new Error('connection reset');
  const broken = createAuthController({ getModels: async () => { throw boom; } });
  const { res, nextArg } = await bootstrap(broken, { body: adminBody() });
  assert.equal(res.statusCode, null);
  assert.equal(nextArg, boom);
});

test('provisionTenantAdmin returns the new user and the Admin role', async () => {
  const { a } = world();
  const { user, role } = await provisionTenantAdmin(a.models, { tenantId: TENANT_A, name: 'Ada', email: ' ADA@Acme.test ', password: PASSWORD });
  assert.equal(user.email, 'ada@acme.test');
  assert.equal(role.name, 'Admin');
  assert.equal(String(user.roleId), String(role._id));
});
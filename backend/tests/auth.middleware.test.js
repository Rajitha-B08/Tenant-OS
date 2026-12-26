import './helpers/setup-env.js';
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';

import { createAuthenticate } from '../src/middleware/auth.middleware.js';
import { generateToken } from '../src/utils/jwt.js';
import { DEFAULT_ROLES } from '../src/config/defaultRoles.js';

const SECRET = process.env.JWT_SECRET;
const TENANT_A = `tn_${'a1'.repeat(12)}`;
const TENANT_B = `tn_${'b2'.repeat(12)}`;
const tenantContext = (tenantId) =>
  Object.freeze({ tenantId, slug: 'acme', name: 'Acme', status: 'active', databaseName: `tenant_${tenantId.slice(3)}` });

// ---------- logs ----------
const logs = { warn: [], error: [] };
console.warn = (...args) => logs.warn.push(args);
console.error = (...args) => logs.error.push(args);
beforeEach(() => { logs.warn.length = 0; logs.error.length = 0; });

// ---------- in-memory tenant databases ----------
let counter = 0;
const nextId = () => (++counter).toString(16).padStart(24, '0');
const matches = (doc, query) => Object.entries(query).every(([k, v]) => String(doc[k]) === String(v));

function tenantDb(tenantId) {
  const users = [];
  const roles = [];
  const calls = { userFindOne: [] };
  for (const def of DEFAULT_ROLES) {
    roles.push({ _id: nextId(), tenantId, name: def.name, permissions: [...def.permissions] });
  }
  const models = {
    User: {
      findOne: async (query) => {
        calls.userFindOne.push(query);
        return users.find((u) => matches(u, query)) || null;
      },
    },
    Role: { findOne: async (query) => roles.find((r) => matches(r, query)) || null },
  };
  const addUser = (roleName, overrides = {}) => {
    const role = roles.find((r) => r.name === roleName);
    const user = { _id: nextId(), tenantId, name: 'Vic', email: 'vic@x.com', roleId: role._id, isActive: true, ...overrides };
    users.push(user);
    return user;
  };
  return { users, roles, models, calls, addUser };
}

function world() {
  const dbs = { [TENANT_A]: tenantDb(TENANT_A), [TENANT_B]: tenantDb(TENANT_B) };
  const authenticate = createAuthenticate({ getModels: async (tenant) => dbs[tenant.tenantId].models });
  return { dbs, a: dbs[TENANT_A], b: dbs[TENANT_B], authenticate };
}

// ---------- request harness ----------
function mockRes() {
  return {
    statusCode: null,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; },
  };
}

async function call(authenticate, { tenantId = TENANT_A, token, authorization, noTenant = false } = {}) {
  const req = { headers: {}, tenant: noTenant ? undefined : tenantContext(tenantId) };
  if (authorization) req.headers.authorization = authorization;
  else if (token) req.headers.authorization = `Bearer ${token}`;
  const res = mockRes();
  let nextArg = 'not called';
  await authenticate(req, res, (arg) => { nextArg = arg; });
  return { req, res, nextArg, passed: nextArg === undefined };
}

const code = (res) => res.body && res.body.error && res.body.error.code;
const forge = ({ payload, sub, issuer = 'tenantos', expiresIn = '1h', secret = SECRET }) => {
  const options = { algorithm: 'HS256', subject: sub };
  if (issuer) options.issuer = issuer;
  if (expiresIn !== null) options.expiresIn = expiresIn;
  return jwt.sign(payload, secret, options);
};

// =====================================================================
test('a valid token lets the request through and loads user, role and permissions', async () => {
  const { a, authenticate } = world();
  const user = a.addUser('Manager');
  const { req, passed } = await call(authenticate, { token: generateToken(user, 'Manager') });

  assert.equal(passed, true);
  assert.equal(req.user.role, 'Manager');
  assert.equal(req.user.tenantId, TENANT_A);
  assert.deepEqual(req.user.permissions, DEFAULT_ROLES.find((r) => r.name === 'Manager').permissions);
  assert.equal(String(req.user.id), String(user._id));
});

test('the user is looked up with the tenant id of the request, in that tenant only', async () => {
  const { a, b, authenticate } = world();
  const user = a.addUser('Viewer');
  await call(authenticate, { token: generateToken(user, 'Viewer') });

  assert.deepEqual(a.calls.userFindOne, [{ _id: user._id, tenantId: TENANT_A }]);
  assert.equal(b.calls.userFindOne.length, 0);
});

test('role changes apply immediately, with the same token', async () => {
  const { a, authenticate } = world();
  const user = a.addUser('Viewer');
  const token = generateToken(user, 'Viewer');

  assert.equal((await call(authenticate, { token })).req.user.role, 'Viewer');
  user.roleId = a.roles.find((r) => r.name === 'Admin')._id; // promoted in the database
  const after = await call(authenticate, { token });
  assert.equal(after.req.user.role, 'Admin');
  assert.equal(after.req.user.permissions.length, DEFAULT_ROLES.find((r) => r.name === 'Admin').permissions.length);
});

test('requests without a bearer token get 401 AUTH_REQUIRED', async () => {
  const { authenticate } = world();
  for (const opts of [{}, { authorization: 'Basic abc' }, { authorization: 'Bearer' }, { authorization: 'Bearer ' }]) {
    const { res, passed } = await call(authenticate, opts);
    assert.equal(passed, false);
    assert.equal(res.statusCode, 401);
    assert.equal(code(res), 'AUTH_REQUIRED');
  }
});

test('the word "bearer" is accepted in any letter case', async () => {
  const { a, authenticate } = world();
  const token = generateToken(a.addUser('Viewer'), 'Viewer');
  assert.equal((await call(authenticate, { authorization: `bearer ${token}` })).passed, true);
});

test('garbage and expired tokens are rejected with the right codes', async () => {
  const { a, authenticate } = world();
  const user = a.addUser('Viewer');

  const garbage = await call(authenticate, { token: 'not.a.token' });
  assert.equal(garbage.res.statusCode, 401);
  assert.equal(code(garbage.res), 'INVALID_TOKEN');

  const expired = await call(authenticate, { token: forge({ sub: String(user._id), expiresIn: -10, payload: { tenantId: TENANT_A } }) });
  assert.equal(expired.res.statusCode, 401);
  assert.equal(code(expired.res), 'TOKEN_EXPIRED');
});

const badTokens = {
  'signed with the wrong secret': (u) =>
    forge({ sub: String(u._id), secret: 'another-secret'.padEnd(48, 'y'), payload: { tenantId: TENANT_A } }),
  'without an issuer': (u) => forge({ sub: String(u._id), issuer: null, payload: { tenantId: TENANT_A } }),
  'with algorithm "none"': (u) => {
    const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
    return `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ sub: String(u._id), tenantId: TENANT_A, iss: 'tenantos' })}.`;
  },
  'without a tenant': (u) => forge({ sub: String(u._id), payload: { role: 'Viewer' } }),
  'with an ObjectId-style tenant': (u) => forge({ sub: String(u._id), payload: { tenantId: '665f1b0a9b1e8a0012a4c001' } }),
  'with a malformed tenant': (u) => forge({ sub: String(u._id), payload: { tenantId: 'abc' } }),
  'with a tenant that is not text': (u) => forge({ sub: String(u._id), payload: { tenantId: { $ne: null } } }),
  'with a malformed user id': () => forge({ sub: 'not-an-object-id', payload: { tenantId: TENANT_A } }),
};
for (const [name, build] of Object.entries(badTokens)) {
  test(`rejects a token ${name}`, async () => {
    const { a, authenticate } = world();
    const { res, passed } = await call(authenticate, { token: build(a.addUser('Viewer')) });
    assert.equal(passed, false);
    assert.equal(res.statusCode, 401);
    assert.equal(code(res), 'INVALID_TOKEN');
  });
}

test("a token from tenant A is rejected on tenant B, and the attempt is logged", async () => {
  const { a, authenticate } = world();
  const token = generateToken(a.addUser('Admin'), 'Admin');

  const { res, passed } = await call(authenticate, { tenantId: TENANT_B, token });
  assert.equal(passed, false);
  assert.equal(res.statusCode, 403);
  assert.equal(code(res), 'TENANT_MISMATCH');
  assert.ok(logs.warn.some(([label]) => label === '[security] tenant mismatch'));
});

test("a token naming tenant B for a user who only exists in tenant A finds nobody", async () => {
  const { a, authenticate } = world();
  const user = a.addUser('Admin');
  const token = forge({ sub: String(user._id), payload: { tenantId: TENANT_B, role: 'Admin' } });

  const { res, passed } = await call(authenticate, { tenantId: TENANT_B, token });
  assert.equal(passed, false);
  assert.equal(res.statusCode, 401);
  assert.equal(code(res), 'INVALID_TOKEN');
});

test('a deactivated user is refused even with a valid token', async () => {
  const { a, authenticate } = world();
  const user = a.addUser('Viewer', { isActive: false });
  const { res, passed } = await call(authenticate, { token: generateToken(user, 'Viewer') });
  assert.equal(passed, false);
  assert.equal(res.statusCode, 403);
  assert.equal(code(res), 'ACCOUNT_INACTIVE');
});

test('a user whose role no longer exists is refused', async () => {
  const { a, authenticate } = world();
  const user = a.addUser('Viewer', { roleId: nextId() });
  const { res, passed } = await call(authenticate, { token: generateToken(user, 'Viewer') });
  assert.equal(passed, false);
  assert.equal(res.statusCode, 403);
  assert.equal(code(res), 'NO_ROLE');
});

test('a route mounted without the tenant resolver fails loudly instead of guessing', async () => {
  const { a, authenticate } = world();
  const token = generateToken(a.addUser('Viewer'), 'Viewer');
  const { res, nextArg } = await call(authenticate, { token, noTenant: true });
  assert.equal(res.statusCode, null, 'no response must be sent');
  assert.ok(nextArg instanceof Error);
  assert.match(nextArg.message, /resolveTenant/);
});

test('errors from the tenant connection (for example a suspended tenant) go to the error handler unchanged', async () => {
  const suspended = Object.assign(new Error('This tenant account is suspended.'), { statusCode: 403, code: 'TENANT_SUSPENDED' });
  const { a } = world();
  const authenticate = createAuthenticate({ getModels: async () => { throw suspended; } });
  const token = generateToken(a.addUser('Viewer'), 'Viewer');

  const { res, nextArg } = await call(authenticate, { token });
  assert.equal(res.statusCode, null);
  assert.equal(nextArg, suspended);
});

test('unexpected database errors are not swallowed or shown to the client', async () => {
  const { a } = world();
  const boom = new Error('connection reset');
  const authenticate = createAuthenticate({
    getModels: async () => ({ User: { findOne: async () => { throw boom; } }, Role: {} }),
  });
  const { res, nextArg } = await call(authenticate, { token: generateToken(a.addUser('Viewer'), 'Viewer') });
  assert.equal(res.statusCode, null);
  assert.equal(nextArg, boom);
});
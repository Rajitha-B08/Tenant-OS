process.env.TENANT_DB_MODE = 'per-tenant';
process.env.JWT_SECRET = 'test-secret-'.padEnd(48, 'x');
process.env.BCRYPT_SALT_ROUNDS = '4'; // fast hashing for tests
process.env.NODE_ENV = 'test';

const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');

const { validateRegister, validateLogin } = require('../src/validators/auth.validator');
const { validateAssignRole } = require('../src/validators/role.validator');
const { register, login, me } = require('../src/controllers/auth.controller');
const { assignUserRole } = require('../src/controllers/role.controller');
const { authenticate } = require('../src/middleware/auth.middleware');
const { requirePermission } = require('../src/middleware/permission.middleware');
const { modelsForConnection } = require('../src/utils/tenantModels');
const { provisionTenantAdmin } = require('../src/services/tenantProvisioning');
const { DEFAULT_ROLES } = require('../src/config/defaultRoles');

const SECRET = process.env.JWT_SECRET;
const PASSWORD = 'ExamplePassword123';
const ADMIN_PASSWORD = 'AdminPassword123';

// ---------- capture logs instead of printing them ----------
const logs = { warn: [], error: [], info: [] };
['warn', 'error', 'info'].forEach((level) => {
  console[level] = (...args) => logs[level].push(args);
});

// ---------- in-memory tenant database ----------
let idCounter = 0;
const nextId = () => (++idCounter).toString(16).padStart(24, '0'); // looks like an ObjectId
const matches = (doc, query) => Object.entries(query).every(([k, v]) => String(doc[k]) === String(v));
const thenable = (value) => ({
  select: () => Promise.resolve(value),
  sort: () => Promise.resolve(value),
  then: (resolve, reject) => Promise.resolve(value).then(resolve, reject),
});

function makeUserDoc(data) {
  const doc = { ...data };
  Object.defineProperty(doc, 'toJSON', {
    enumerable: false,
    value: () => {
      const { password, _id, ...rest } = doc; // eslint-disable-line no-unused-vars
      return { ...rest, id: _id };
    },
  });
  return doc;
}

function createTenantDb() {
  const users = [];
  const roles = [];

  const User = {
    findOne: (q) => thenable(users.find((u) => matches(u, q)) || null),
    exists: async (q) => (users.find((u) => matches(u, q)) ? { _id: 1 } : null),
    countDocuments: async (q) => users.filter((u) => matches(u, q)).length,
    updateOne: async (q, update) => {
      const user = users.find((u) => matches(u, q));
      if (user) Object.assign(user, update);
      return { matchedCount: user ? 1 : 0 };
    },
    create: async (data) => {
      if (users.some((u) => String(u.tenantId) === String(data.tenantId) && u.email === data.email)) {
        const err = new Error('E11000 duplicate key');
        err.code = 11000;
        throw err;
      }
      const doc = makeUserDoc({ _id: nextId(), isActive: true, ...data });
      users.push(doc);
      return doc;
    },
  };

  const Role = {
    findOne: (q) => thenable(roles.find((r) => matches(r, q)) || null),
    find: (q) => thenable(roles.filter((r) => matches(r, q))),
    findOneAndUpdate: async (filter, update) => {
      let role = roles.find((r) => matches(r, filter));
      if (!role) {
        role = { _id: nextId(), ...filter };
        roles.push(role);
      }
      Object.assign(role, update.$set);
      return role;
    },
  };

  return { users, roles, connection: { models: { User, Role } } };
}

// ---------- two tenants, each with its own database and its own Admin ----------
async function makeWorld() {
  Object.values(logs).forEach((list) => { list.length = 0; });
  const world = {};
  for (const key of ['A', 'B']) {
    const db = createTenantDb();
    const tenantId = nextId();
    const models = modelsForConnection(db.connection);
    const admin = await provisionTenantAdmin(models, {
      tenantId,
      name: `Admin ${key}`,
      email: `admin@${key.toLowerCase()}.com`,
      password: ADMIN_PASSWORD,
    });
    world[key] = { ...db, tenantId, models, adminId: String(admin._id) };
  }
  return world;
}

// ---------- tiny request harness ----------
function mockRes() {
  return {
    statusCode: null,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; },
  };
}

async function runChain(chain, req) {
  const res = mockRes();
  for (const fn of chain) {
    let advanced = false;
    await fn(req, res, () => { advanced = true; });
    if (!advanced) return res;
  }
  return res;
}

function makeReq(world, tenantKey, { body, token, params } = {}) {
  const t = world[tenantKey];
  return {
    tenant: { _id: t.tenantId },
    tenantConnection: t.connection,
    body: body || {},
    params: params || {},
    headers: token ? { authorization: `Bearer ${token}` } : {},
  };
}

const doRegister = (w, k, body) => runChain([validateRegister, register], makeReq(w, k, { body }));
const doLogin = (w, k, body) => runChain([validateLogin, login], makeReq(w, k, { body }));
const doMe = (w, k, token) => runChain([authenticate, me], makeReq(w, k, { token }));
const doAssign = (w, k, token, userId, roleId) =>
  runChain(
    [authenticate, requirePermission('roles:assign'), validateAssignRole, assignUserRole],
    makeReq(w, k, { token, params: { id: userId }, body: { roleId } })
  );

async function tokenFor(w, k, email, password) {
  const res = await doLogin(w, k, { email, password });
  assert.equal(res.statusCode, 200, `login failed for ${email}`);
  return res.body.token;
}
const adminToken = (w, k) => tokenFor(w, k, `admin@${k.toLowerCase()}.com`, ADMIN_PASSWORD);

async function addViewer(w, k, email = 'viewer@example.com') {
  const res = await doRegister(w, k, { name: 'Vic Viewer', email, password: PASSWORD });
  assert.equal(res.statusCode, 201);
  return res.body.user.id;
}

const roleId = (w, k, name) => String(w[k].roles.find((r) => r.nameKey === name.toLowerCase())._id);
const userRecord = (w, k, id) => w[k].users.find((u) => String(u._id) === String(id));
const code = (res) => res.body && res.body.error && res.body.error.code;

function forge({ payload, sub, issuer = 'tenantos', algorithm = 'HS256', expiresIn = '1h', secret = SECRET }) {
  const options = { algorithm, subject: sub };
  if (issuer) options.issuer = issuer;
  if (expiresIn !== null) options.expiresIn = expiresIn;
  return jwt.sign(payload, secret, options);
}

// =====================================================================
// A. Authentication across tenants
// =====================================================================

test('the same email can register in two tenants, in separate databases', async () => {
  const w = await makeWorld();
  const a = await doRegister(w, 'A', { name: 'John', email: 'john@example.com', password: PASSWORD });
  const b = await doRegister(w, 'B', { name: 'John', email: 'john@example.com', password: PASSWORD });

  assert.equal(a.statusCode, 201);
  assert.equal(b.statusCode, 201);
  assert.equal(w.A.users.filter((u) => u.email === 'john@example.com').length, 1);
  assert.equal(w.B.users.filter((u) => u.email === 'john@example.com').length, 1);
  assert.notEqual(a.body.user.id, b.body.user.id);
  assert.equal('password' in a.body.user, false, 'the hash must never be returned');
  assert.equal(a.body.user.role, 'Viewer');
});

test('registering the same email twice in one tenant is rejected', async () => {
  const w = await makeWorld();
  await addViewer(w, 'A', 'dup@example.com');
  const again = await doRegister(w, 'A', { name: 'Dup', email: 'dup@example.com', password: PASSWORD });
  assert.equal(again.statusCode, 409);
  assert.equal(code(again), 'EMAIL_ALREADY_EXISTS');
});

test('registration ignores role, tenant and status sent by the client', async () => {
  const w = await makeWorld();
  const res = await doRegister(w, 'A', {
    name: 'Sneaky', email: 'sneaky@example.com', password: PASSWORD,
    role: 'Admin', roleId: roleId(w, 'A', 'Admin'), tenantId: w.B.tenantId, isActive: false,
  });
  assert.equal(res.statusCode, 201);
  const stored = w.A.users.find((u) => u.email === 'sneaky@example.com');
  assert.equal(String(stored.tenantId), w.A.tenantId);
  assert.equal(String(stored.roleId), roleId(w, 'A', 'Viewer'));
  assert.equal(stored.isActive, true);
  assert.equal(w.B.users.some((u) => u.email === 'sneaky@example.com'), false);
});

test("a user cannot log in to another tenant, and the error doesn't reveal why", async () => {
  const w = await makeWorld();
  await addViewer(w, 'A', 'john@example.com');

  const crossTenant = await doLogin(w, 'B', { email: 'john@example.com', password: PASSWORD });
  const wrongPassword = await doLogin(w, 'A', { email: 'john@example.com', password: 'WrongPassword999' });

  assert.equal(crossTenant.statusCode, 401);
  assert.equal(wrongPassword.statusCode, 401);
  assert.equal(code(crossTenant), 'INVALID_CREDENTIALS');
  assert.equal(crossTenant.body.error.message, wrongPassword.body.error.message);
});

test('a valid token works in its own tenant', async () => {
  const w = await makeWorld();
  await addViewer(w, 'A', 'john@example.com');
  const token = await tokenFor(w, 'A', 'john@example.com', PASSWORD);

  const res = await doMe(w, 'A', token);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.user.role, 'Viewer');
  assert.equal(res.body.user.tenantId, w.A.tenantId);
  assert.deepEqual(res.body.user.permissions, DEFAULT_ROLES.find((r) => r.name === 'Viewer').permissions);
});

test("a token from tenant A is rejected on tenant B, and the attempt is logged", async () => {
  const w = await makeWorld();
  const token = await adminToken(w, 'A');

  const res = await doMe(w, 'B', token);
  assert.equal(res.statusCode, 403);
  assert.equal(code(res), 'TENANT_MISMATCH');
  assert.ok(logs.warn.some(([label]) => label === '[security] tenant mismatch'));
});

test("a token naming tenant B for a user who only exists in tenant A is rejected", async () => {
  const w = await makeWorld();
  // Claims say tenant B and the request is on tenant B, but this user id lives in A's database.
  const token = forge({ sub: w.A.adminId, payload: { tenantId: w.B.tenantId, role: 'Admin' } });

  const res = await doMe(w, 'B', token);
  assert.equal(res.statusCode, 401);
  assert.equal(code(res), 'INVALID_TOKEN');
});

const badTokens = {
  'a token without a tenant': (w) => forge({ sub: w.A.adminId, payload: { role: 'Admin' } }),
  'a token with a malformed tenant id': (w) => forge({ sub: w.A.adminId, payload: { tenantId: 'abc', role: 'Admin' } }),
  'a token with no issuer': (w) => forge({ sub: w.A.adminId, issuer: null, payload: { tenantId: w.A.tenantId } }),
  'a token signed with the wrong secret': (w) =>
    forge({ sub: w.A.adminId, secret: 'another-secret'.padEnd(48, 'y'), payload: { tenantId: w.A.tenantId } }),
  'a token with algorithm "none"': (w) => {
    const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const claims = { sub: w.A.adminId, tenantId: w.A.tenantId, iss: 'tenantos', exp: Math.floor(Date.now() / 1000) + 3600 };
    return `${b64({ alg: 'none', typ: 'JWT' })}.${b64(claims)}.`;
  },
};
for (const [name, build] of Object.entries(badTokens)) {
  test(`rejects ${name}`, async () => {
    const w = await makeWorld();
    const res = await doMe(w, 'A', build(w));
    assert.equal(res.statusCode, 401);
    assert.equal(code(res), 'INVALID_TOKEN');
  });
}

test('rejects an expired token with a clear code', async () => {
  const w = await makeWorld();
  const token = forge({ sub: w.A.adminId, expiresIn: -10, payload: { tenantId: w.A.tenantId } });
  const res = await doMe(w, 'A', token);
  assert.equal(res.statusCode, 401);
  assert.equal(code(res), 'TOKEN_EXPIRED');
});

test('rejects requests with no token', async () => {
  const w = await makeWorld();
  const res = await doMe(w, 'A', undefined);
  assert.equal(res.statusCode, 401);
  assert.equal(code(res), 'AUTH_REQUIRED');
});

test('fails closed when the tenant database connection is missing', async () => {
  const w = await makeWorld();
  const token = await adminToken(w, 'A');
  const req = makeReq(w, 'A', { token });
  delete req.tenantConnection; // the tenant middleware did not run

  // Spy on the DEFAULT database: a fail-open bug would quietly query it instead.
  const DefaultUser = require('../src/models/User');
  const original = DefaultUser.findOne;
  let defaultDatabaseTouched = false;
  DefaultUser.findOne = () => {
    defaultDatabaseTouched = true;
    return thenable(null);
  };

  try {
    const res = await runChain([authenticate, me], req);
    assert.equal(res.statusCode, 500);
    assert.equal(code(res), 'INTERNAL_ERROR');
    assert.equal(defaultDatabaseTouched, false, 'must never fall back to the default database');
  } finally {
    DefaultUser.findOne = original;
  }
});

test('a deactivated user cannot log in, and an existing token stops working', async () => {
  const w = await makeWorld();
  const id = await addViewer(w, 'A', 'john@example.com');
  const token = await tokenFor(w, 'A', 'john@example.com', PASSWORD);

  userRecord(w, 'A', id).isActive = false;

  const loginRes = await doLogin(w, 'A', { email: 'john@example.com', password: PASSWORD });
  assert.equal(loginRes.statusCode, 403);
  assert.equal(code(loginRes), 'ACCOUNT_INACTIVE');
  const meRes = await doMe(w, 'A', token);
  assert.equal(meRes.statusCode, 403);
  assert.equal(code(meRes), 'ACCOUNT_INACTIVE');
});

// =====================================================================
// B. Role assignment across tenants
// =====================================================================

test('each tenant gets its own, separate default roles', async () => {
  const w = await makeWorld();
  assert.equal(w.A.roles.length, 3);
  assert.equal(w.B.roles.length, 3);
  const idsA = new Set(w.A.roles.map((r) => String(r._id)));
  assert.equal(w.B.roles.some((r) => idsA.has(String(r._id))), false);
  assert.ok(w.A.roles.every((r) => String(r.tenantId) === w.A.tenantId && r.isSystem));
});

test('an Admin can assign a role inside their own tenant, effective immediately', async () => {
  const w = await makeWorld();
  const viewerId = await addViewer(w, 'A');
  const viewerToken = await tokenFor(w, 'A', 'viewer@example.com', PASSWORD);

  const res = await doAssign(w, 'A', await adminToken(w, 'A'), viewerId, roleId(w, 'A', 'Manager'));
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.user.role, 'Manager');

  const after = await doMe(w, 'A', viewerToken); // same token, no new login
  assert.equal(after.body.user.role, 'Manager');
  assert.equal(after.body.user.permissions.length, DEFAULT_ROLES.find((r) => r.name === 'Manager').permissions.length);
});

test("an Admin of tenant A cannot see or change a user of tenant B", async () => {
  const w = await makeWorld();
  const victimId = await addViewer(w, 'B', 'victim@example.com');

  // Same request through A's own context: B's user id doesn't exist in A's database.
  const res = await doAssign(w, 'A', await adminToken(w, 'A'), victimId, roleId(w, 'A', 'Manager'));
  assert.equal(res.statusCode, 404);
  assert.equal(code(res), 'USER_NOT_FOUND');
  assert.equal(String(userRecord(w, 'B', victimId).roleId), roleId(w, 'B', 'Viewer'));
});

test("an Admin of tenant A cannot assign one of tenant B's roles", async () => {
  const w = await makeWorld();
  const viewerId = await addViewer(w, 'A');

  const res = await doAssign(w, 'A', await adminToken(w, 'A'), viewerId, roleId(w, 'B', 'Admin'));
  assert.equal(res.statusCode, 404);
  assert.equal(code(res), 'ROLE_NOT_FOUND');
  assert.equal(String(userRecord(w, 'A', viewerId).roleId), roleId(w, 'A', 'Viewer'));
});

test("tenant A's Admin token cannot be used to assign roles on tenant B", async () => {
  const w = await makeWorld();
  const victimId = await addViewer(w, 'B', 'victim@example.com');
  const tokenA = await adminToken(w, 'A');

  const res = await doAssign(w, 'B', tokenA, victimId, roleId(w, 'B', 'Admin'));
  assert.equal(res.statusCode, 403);
  assert.equal(code(res), 'TENANT_MISMATCH');
  assert.equal(String(userRecord(w, 'B', victimId).roleId), roleId(w, 'B', 'Viewer'));
});

test('a Viewer cannot assign roles (and the attempt is logged)', async () => {
  const w = await makeWorld();
  const viewerId = await addViewer(w, 'A');
  const viewerToken = await tokenFor(w, 'A', 'viewer@example.com', PASSWORD);

  const res = await doAssign(w, 'A', viewerToken, viewerId, roleId(w, 'A', 'Admin'));
  assert.equal(res.statusCode, 403);
  assert.equal(code(res), 'FORBIDDEN');
  assert.ok(logs.warn.some(([label]) => label === '[security] permission denied'));
});

test('an Admin cannot change their own role', async () => {
  const w = await makeWorld();
  const res = await doAssign(w, 'A', await adminToken(w, 'A'), w.A.adminId, roleId(w, 'A', 'Viewer'));
  assert.equal(res.statusCode, 403);
  assert.equal(code(res), 'CANNOT_CHANGE_OWN_ROLE');
});

test("changing roles in tenant A leaves tenant B completely untouched", async () => {
  const w = await makeWorld();
  const viewerId = await addViewer(w, 'A');
  await addViewer(w, 'B', 'other@example.com');
  const snapshotB = JSON.stringify([w.B.users, w.B.roles]);

  const res = await doAssign(w, 'A', await adminToken(w, 'A'), viewerId, roleId(w, 'A', 'Manager'));
  assert.equal(res.statusCode, 200);
  assert.equal(JSON.stringify([w.B.users, w.B.roles]), snapshotB);
});
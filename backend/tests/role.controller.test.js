import './helpers/setup-env.js';
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';

import { createRoleController } from '../src/controllers/role.controller.js';
import { createAuthenticate } from '../src/middleware/auth.middleware.js';
import { requirePermission } from '../src/middleware/permission.middleware.js';
import { validateAssignRole } from '../src/validators/role.validator.js';
import { generateToken } from '../src/utils/jwt.js';
import { DEFAULT_ROLES } from '../src/config/defaultRoles.js';

const TENANT_A = `tn_${'a1'.repeat(12)}`;
const TENANT_B = `tn_${'b2'.repeat(12)}`;
const tenantContext = (tenantId) =>
  Object.freeze({ tenantId, slug: 'acme', name: 'Acme', status: 'active', databaseName: `tenant_${tenantId.slice(3)}` });

// ---------- logs ----------
const logs = { info: [], warn: [], error: [] };
console.info = (...args) => logs.info.push(args);
console.warn = (...args) => logs.warn.push(args);
console.error = (...args) => logs.error.push(args);
beforeEach(() => { Object.values(logs).forEach((l) => { l.length = 0; }); });

// ---------- in-memory tenant database ----------
let counter = 0;
const nextId = () => (++counter).toString(16).padStart(24, '0');
const matches = (doc, query) => Object.entries(query).every(([k, v]) => String(doc[k]) === String(v));

function tenantDb(tenantId) {
  const users = [];
  const roles = DEFAULT_ROLES.map((def) => ({
    _id: nextId(), tenantId, name: def.name, nameKey: def.name.toLowerCase(), description: def.description,
    permissions: [...def.permissions], isSystem: true, isDefault: def.isDefault,
  }));
  const queries = { roleFind: [] };
  const models = {
    User: {
      findOne: async (q) => users.find((u) => matches(u, q)) || null,
      countDocuments: async (q) => users.filter((u) => matches(u, q)).length,
      updateOne: async (q, update) => Object.assign(users.find((u) => matches(u, q)), update),
    },
    Role: {
      findOne: async (q) => roles.find((r) => matches(r, q)) || null,
      find: (q) => {
        queries.roleFind.push(q);
        const found = roles.filter((r) => matches(r, q));
        return { sort: async () => [...found].sort((x, y) => x.name.localeCompare(y.name)) };
      },
    },
  };
  const roleId = (name) => roles.find((r) => r.name === name)._id;
  const addUser = (roleName, overrides = {}) => {
    const user = { _id: nextId(), tenantId, name: roleName, email: `${roleName.toLowerCase()}${nextId().slice(-4)}@x.com`, roleId: roleId(roleName), isActive: true, ...overrides };
    users.push(user);
    return user;
  };
  return { users, roles, models, queries, roleId, addUser };
}

function world() {
  const dbs = { [TENANT_A]: tenantDb(TENANT_A), [TENANT_B]: tenantDb(TENANT_B) };
  const getModels = async (tenant) => dbs[tenant.tenantId].models;
  return {
    a: dbs[TENANT_A],
    b: dbs[TENANT_B],
    authenticate: createAuthenticate({ getModels }),
    controller: createRoleController({ getModels }),
  };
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

async function run(chain, { tenantId = TENANT_A, token, params = {}, body = {} } = {}) {
  const req = {
    id: 'req_test', headers: token ? { authorization: `Bearer ${token}` } : {}, params, body,
    tenant: tenantId ? tenantContext(tenantId) : undefined,
  };
  const res = mockRes(req);
  let nextArg = 'not called';
  for (const fn of chain) {
    let advanced = false;
    await fn(req, res, (arg) => { nextArg = arg; advanced = arg === undefined; });
    if (!advanced) break;
  }
  return { req, res, nextArg };
}

const listChain = (w) => [w.authenticate, requirePermission('roles:read'), w.controller.listRoles];
const assignChain = (w) => [w.authenticate, requirePermission('roles:assign'), validateAssignRole, w.controller.assignUserRole];
const tokenOf = (user, roleName) => generateToken(user, roleName);
const code = (res) => res.body && res.body.error && res.body.error.code;

// =====================================================================
// list roles
// =====================================================================
test('an Admin sees the three roles of their own tenant, in the public shape', async () => {
  const w = world();
  const admin = w.a.addUser('Admin');
  const { res } = await run(listChain(w), { token: tokenOf(admin, 'Admin') });

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.success, true);
  const { roles } = res.body.data;
  assert.deepEqual(roles.map((r) => r.name), ['Admin', 'Manager', 'Viewer']);
  assert.deepEqual(Object.keys(roles[0]).sort(), ['description', 'id', 'isDefault', 'isSystem', 'name', 'permissions']);
  assert.ok(roles.every((r) => w.a.roles.some((own) => String(own._id) === String(r.id))), 'only this tenant roles');
});

test('the role list is always filtered by the tenant of the request', async () => {
  const w = world();
  await run(listChain(w), { token: tokenOf(w.a.addUser('Admin'), 'Admin') });
  assert.deepEqual(w.a.queries.roleFind, [{ tenantId: TENANT_A }]);
  assert.equal(w.b.queries.roleFind.length, 0);
});

test('a Manager can list roles but a Viewer cannot', async () => {
  const w = world();
  const manager = await run(listChain(w), { token: tokenOf(w.a.addUser('Manager'), 'Manager') });
  assert.equal(manager.res.statusCode, 200);

  const viewer = await run(listChain(w), { token: tokenOf(w.a.addUser('Viewer'), 'Viewer') });
  assert.equal(viewer.res.statusCode, 403);
  assert.equal(code(viewer.res), 'FORBIDDEN');
});

// =====================================================================
// assign a role
// =====================================================================
test('an Admin can assign a role, and it applies immediately with the same token', async () => {
  const w = world();
  const admin = w.a.addUser('Admin');
  const viewer = w.a.addUser('Viewer');
  const viewerToken = tokenOf(viewer, 'Viewer');

  const { res } = await run(assignChain(w), {
    token: tokenOf(admin, 'Admin'), params: { id: String(viewer._id) }, body: { roleId: String(w.a.roleId('Manager')) },
  });

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.success, true);
  assert.equal(res.body.data.changed, true);
  assert.equal(res.body.data.previousRole, 'Viewer');
  assert.equal(res.body.data.user.role, 'Manager');
  assert.equal(String(viewer.roleId), String(w.a.roleId('Manager')));

  const after = await run([w.authenticate], { token: viewerToken });
  assert.equal(after.req.user.role, 'Manager');
});

test('every change is written to the audit log; a no-op is not', async () => {
  const w = world();
  const admin = w.a.addUser('Admin');
  const viewer = w.a.addUser('Viewer');
  const call = (roleName) => run(assignChain(w), {
    token: tokenOf(admin, 'Admin'), params: { id: String(viewer._id) }, body: { roleId: String(w.a.roleId(roleName)) },
  });

  await call('Manager');
  assert.equal(logs.info.length, 1);
  assert.equal(logs.info[0][0], '[audit] role changed');
  assert.deepEqual(logs.info[0][1], { actorId: String(admin._id), targetUserId: String(viewer._id), from: 'Viewer', to: 'Manager' });

  const again = await call('Manager');
  assert.equal(again.res.body.data.changed, false);
  assert.equal(logs.info.length, 1);
});

test('people without roles:assign cannot assign, and nothing changes', async () => {
  const w = world();
  const viewer = w.a.addUser('Viewer');
  for (const roleName of ['Viewer', 'Manager']) {
    const actor = w.a.addUser(roleName);
    const { res } = await run(assignChain(w), {
      token: tokenOf(actor, roleName), params: { id: String(viewer._id) }, body: { roleId: String(w.a.roleId('Admin')) },
    });
    assert.equal(res.statusCode, 403);
    assert.equal(code(res), 'FORBIDDEN');
  }
  assert.equal(String(viewer.roleId), String(w.a.roleId('Viewer')));
});

test("an Admin of tenant A cannot see or change a user of tenant B", async () => {
  const w = world();
  const victim = w.b.addUser('Viewer');
  const { res } = await run(assignChain(w), {
    token: tokenOf(w.a.addUser('Admin'), 'Admin'), params: { id: String(victim._id) }, body: { roleId: String(w.a.roleId('Manager')) },
  });
  assert.equal(res.statusCode, 404);
  assert.equal(code(res), 'USER_NOT_FOUND');
  assert.equal(String(victim.roleId), String(w.b.roleId('Viewer')));
});

test("an Admin of tenant A cannot assign a role that belongs to tenant B", async () => {
  const w = world();
  const viewer = w.a.addUser('Viewer');
  const { res } = await run(assignChain(w), {
    token: tokenOf(w.a.addUser('Admin'), 'Admin'), params: { id: String(viewer._id) }, body: { roleId: String(w.b.roleId('Admin')) },
  });
  assert.equal(res.statusCode, 404);
  assert.equal(code(res), 'ROLE_NOT_FOUND');
  assert.equal(String(viewer.roleId), String(w.a.roleId('Viewer')));
});

test("tenant A's Admin token cannot be used on tenant B", async () => {
  const w = world();
  const victim = w.b.addUser('Viewer');
  const { res } = await run(assignChain(w), {
    tenantId: TENANT_B, token: tokenOf(w.a.addUser('Admin'), 'Admin'),
    params: { id: String(victim._id) }, body: { roleId: String(w.b.roleId('Admin')) },
  });
  assert.equal(res.statusCode, 403);
  assert.equal(code(res), 'TENANT_MISMATCH');
  assert.equal(String(victim.roleId), String(w.b.roleId('Viewer')));
});

test('business rules from the role service reach the client with their own codes', async () => {
  const w = world();
  const admin = w.a.addUser('Admin');
  const { res } = await run(assignChain(w), {
    token: tokenOf(admin, 'Admin'), params: { id: String(admin._id) }, body: { roleId: String(w.a.roleId('Viewer')) },
  });
  assert.equal(res.statusCode, 403);
  assert.equal(code(res), 'CANNOT_CHANGE_OWN_ROLE');
});

test('malformed ids are stopped by the validator', async () => {
  const w = world();
  const token = tokenOf(w.a.addUser('Admin'), 'Admin');
  for (const input of [
    { params: { id: 'abc' }, body: { roleId: String(w.a.roleId('Viewer')) } },
    { params: { id: String(w.a.addUser('Viewer')._id) }, body: { roleId: 'nope' } },
    { params: { id: String(w.a.addUser('Viewer')._id) }, body: {} },
  ]) {
    const { res } = await run(assignChain(w), { token, ...input });
    assert.equal(res.statusCode, 400);
    assert.equal(code(res), 'VALIDATION_ERROR');
  }
});

// =====================================================================
// failures
// =====================================================================
test('tenant errors and unexpected failures go to the error handler, not to the client', async () => {
  const suspended = Object.assign(new Error('This tenant account is suspended.'), { statusCode: 403, code: 'TENANT_SUSPENDED' });
  const tenantProblem = createRoleController({ getModels: async () => { throw suspended; } });
  const admin = { id: 'u1', permissions: ['roles:read', 'roles:assign'] };

  const list = await run([(req, res, next) => { req.user = admin; next(); }, tenantProblem.listRoles]);
  assert.equal(list.res.statusCode, null);
  assert.equal(list.nextArg, suspended);

  const boom = new Error('connection reset');
  const dbProblem = createRoleController({ getModels: async () => ({ User: { findOne: async () => { throw boom; } }, Role: {} }) });
  const assign = await run(
    [(req, res, next) => { req.user = admin; next(); }, dbProblem.assignUserRole],
    { params: { id: nextId() }, body: { roleId: nextId() } }
  );
  assert.equal(assign.res.statusCode, null);
  assert.equal(assign.nextArg, boom);
});

test('a route mounted without the tenant resolver fails loudly', async () => {
  const w = world();
  const { res, nextArg } = await run([w.controller.listRoles], { tenantId: null });
  assert.equal(res.statusCode, null);
  assert.match(nextArg.message, /resolveTenant/);
});
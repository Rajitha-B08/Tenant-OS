import './helpers/setup-env.js';
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';

import { createRoleController } from '../src/controllers/role.controller.js';
import { createAuthenticate } from '../src/middleware/auth.middleware.js';
import { requirePermission } from '../src/middleware/permission.middleware.js';
import {
  validateAssignRole,
  validateCreateRole,
  validateUpdateRole,
  validateRoleIdParam,
} from '../src/validators/role.validator.js';
import { MAX_CUSTOM_ROLES } from '../src/services/role.service.js';
import { generateToken } from '../src/utils/jwt.js';
import { DEFAULT_ROLES } from '../src/config/defaultRoles.js';
import { ALL_PERMISSION_KEYS } from '../src/config/permissions.js';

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
  const roles = [];
  const queries = { findOne: [], countDocuments: [], exists: [], deleteOne: [] };

  // Stands in for the Role schema: the lower-cased name key, no duplicate permissions,
  // and the unique {tenantId, nameKey} index. (The real hooks and index are covered in models.test.js.)
  function prepare(doc) {
    doc.nameKey = doc.name.trim().toLowerCase();
    doc.permissions = [...new Set(doc.permissions)];
    if (roles.some((r) => r !== doc && r.tenantId === doc.tenantId && r.nameKey === doc.nameKey)) {
      throw Object.assign(new Error('E11000 duplicate key'), { code: 11000 });
    }
  }
  function makeRole(data) {
    const doc = { _id: nextId(), description: '', isSystem: false, isDefault: false, ...data };
    Object.defineProperty(doc, 'save', {
      enumerable: false,
      value: async () => { prepare(doc); return doc; },
    });
    return doc;
  }
  for (const def of DEFAULT_ROLES) {
    roles.push(makeRole({ tenantId, name: def.name, nameKey: def.name.toLowerCase(), description: def.description, permissions: [...def.permissions], isSystem: true, isDefault: def.isDefault }));
  }

  const models = {
    User: {
      findOne: async (q) => users.find((u) => matches(u, q)) || null,
      countDocuments: async (q) => users.filter((u) => matches(u, q)).length,
      updateOne: async (q, update) => Object.assign(users.find((u) => matches(u, q)), update),
    },
    Role: {
      findOne: async (q) => { queries.findOne.push(q); return roles.find((r) => matches(r, q)) || null; },
      find: (q) => {
        const found = roles.filter((r) => matches(r, q));
        return { sort: async () => [...found].sort((x, y) => x.name.localeCompare(y.name)) };
      },
      exists: async (q) => { queries.exists.push(q); return roles.find((r) => matches(r, q)) ? { _id: 1 } : null; },
      countDocuments: async (q) => { queries.countDocuments.push(q); return roles.filter((r) => matches(r, q)).length; },
      create: async (data) => {
        const doc = makeRole(data);
        prepare(doc);
        roles.push(doc);
        return doc;
      },
      deleteOne: async (q) => {
        queries.deleteOne.push(q);
        const index = roles.findIndex((r) => matches(r, q));
        if (index === -1) return { deletedCount: 0 };
        roles.splice(index, 1);
        return { deletedCount: 1 };
      },
    },
  };

  const roleId = (name) => roles.find((r) => r.name === name)._id;
  const addUser = (roleName, overrides = {}) => {
    const user = { _id: nextId(), tenantId, name: roleName, email: `${roleName.toLowerCase().replace(/\W/g, '')}${nextId().slice(-4)}@x.com`, roleId: roleId(roleName), isActive: true, ...overrides };
    users.push(user);
    return user;
  };
  const addRole = (data) => { const doc = makeRole({ tenantId, ...data }); prepare(doc); roles.push(doc); return doc; };
  return { users, roles, models, queries, roleId, addUser, addRole };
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
    req, statusCode: null, body: null,
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; },
  };
}

async function run(chain, { tenantId = TENANT_A, token, params = {}, body = {} } = {}) {
  const req = { id: 'req_test', headers: token ? { authorization: `Bearer ${token}` } : {}, params, body, tenant: tenantContext(tenantId) };
  const res = mockRes(req);
  let nextArg = 'not called';
  for (const fn of chain) {
    let advanced = false;
    await fn(req, res, (arg) => { nextArg = arg; advanced = arg === undefined; });
    if (!advanced) break;
  }
  return { req, res, nextArg };
}

// The same middleware order as the real routes (routes/role.routes.js).
const api = (w) => ({
  permissions: (token, o) => run([w.authenticate, requirePermission('roles:read'), w.controller.listPermissions], { token, ...o }),
  list: (token, o) => run([w.authenticate, requirePermission('roles:read'), w.controller.listRoles], { token, ...o }),
  create: (token, body, o) => run([w.authenticate, requirePermission('roles:create'), validateCreateRole, w.controller.createRole], { token, body, ...o }),
  update: (token, id, body, o) => run([w.authenticate, requirePermission('roles:update'), validateUpdateRole, w.controller.updateRole], { token, params: { id: String(id) }, body, ...o }),
  remove: (token, id, o) => run([w.authenticate, requirePermission('roles:delete'), validateRoleIdParam, w.controller.deleteRole], { token, params: { id: String(id) }, ...o }),
  assign: (token, userId, roleId) => run([w.authenticate, requirePermission('roles:assign'), validateAssignRole, w.controller.assignUserRole], { token, params: { id: String(userId) }, body: { roleId: String(roleId) } }),
});

const tokenOf = (user, roleName) => generateToken(user, roleName);
const code = (res) => res.body && res.body.error && res.body.error.code;
const names = (db) => db.roles.map((r) => r.name).sort();

// A tenant with an Admin, plus a "Role Editor": a custom role that can manage roles but
// holds only a few permissions, assigned to one person (a delegated administrator).
const EDITOR_PERMISSIONS = ['roles:read', 'roles:create', 'roles:update', 'roles:delete', 'users:read'];
function company() {
  const w = world();
  const admin = w.a.addUser('Admin');
  const editorRole = w.a.addRole({ name: 'Role Editor', permissions: [...EDITOR_PERMISSIONS] });
  const editor = w.a.addUser('Viewer', { roleId: editorRole._id });
  return {
    w, call: api(w), admin, editor, editorRole,
    adminToken: tokenOf(admin, 'Admin'),
    editorToken: tokenOf(editor, 'Role Editor'),
  };
}

// =====================================================================
// the permission list
// =====================================================================
test('the permission list is the whole catalogue in groups, all grantable for an Admin', async () => {
  const { call, adminToken } = company();
  const { res } = await call.permissions(adminToken);

  assert.equal(res.statusCode, 200);
  const { groups } = res.body.data;
  assert.deepEqual(groups.map((g) => g.name), ['Dashboard','Users','Attendance','Development','Roles','Settings','Billing',]);
  const all = groups.flatMap((g) => g.permissions);
  assert.deepEqual(all.map((p) => p.key).sort(), [...ALL_PERMISSION_KEYS].sort());
  assert.ok(all.every((p) => p.grantable === true && typeof p.description === 'string'));
});

test('for someone with fewer permissions, only the ones they hold are grantable', async () => {
  const { call, editorToken } = company();
  const { res } = await call.permissions(editorToken);
  const grantable = res.body.data.groups.flatMap((g) => g.permissions).filter((p) => p.grantable).map((p) => p.key);
  assert.deepEqual(grantable.sort(), [...EDITOR_PERMISSIONS].sort());
});

test('a Viewer cannot see the permission list', async () => {
  const w = world();
  const { res } = await api(w).permissions(tokenOf(w.a.addUser('Viewer'), 'Viewer'));
  assert.equal(res.statusCode, 403);
  assert.equal(code(res), 'FORBIDDEN');
});

// =====================================================================
// create
// =====================================================================
test('an Admin creates a custom role', async () => {
  const { w, call, adminToken, admin } = company();
  const { res } = await call.create(adminToken, { name: ' Support Lead ', description: 'Helps the team', permissions: ['users:read', 'dashboard:view', 'users:read'] });

  assert.equal(res.statusCode, 201);
  assert.equal(res.body.success, true);
  const { role } = res.body.data;
  assert.deepEqual(Object.keys(role).sort(), ['description', 'id', 'isDefault', 'isSystem', 'name', 'permissions']);
  assert.equal(role.name, 'Support Lead');
  assert.deepEqual(role.permissions, ['users:read', 'dashboard:view']);
  assert.equal(role.isSystem, false);
  assert.equal(role.isDefault, false);

  const stored = w.a.roles.find((r) => r.name === 'Support Lead');
  assert.equal(stored.tenantId, TENANT_A);
  assert.equal(w.b.roles.some((r) => r.name === 'Support Lead'), false);

  assert.equal(logs.info.at(-1)[0], '[audit] role created');
  assert.equal(logs.info.at(-1)[1].actorId, String(admin._id));
});

test('what the client says about system status, default status and tenant is ignored', async () => {
  const { w, call, adminToken } = company();
  const { res } = await call.create(adminToken, { name: 'Sneaky', permissions: [], isSystem: true, isDefault: true, tenantId: TENANT_B, nameKey: 'admin' });
  assert.equal(res.statusCode, 201);
  const stored = w.a.roles.find((r) => r.name === 'Sneaky');
  assert.equal(stored.isSystem, false);
  assert.equal(stored.isDefault, false);
  assert.equal(stored.tenantId, TENANT_A);
  assert.equal(stored.nameKey, 'sneaky');
  assert.equal(w.b.roles.length, 3);
});

test('a role name already in use is refused, whatever the letter case, including the built-in names', async () => {
  const { w, call, adminToken } = company();
  for (const name of ['Role Editor', 'role editor', 'ADMIN', 'viewer']) {
    const { res } = await call.create(adminToken, { name, permissions: [] });
    assert.equal(res.statusCode, 409, name);
    assert.equal(code(res), 'ROLE_NAME_TAKEN');
  }
  assert.equal(w.a.roles.length, 4);
});

test('two requests creating the same name at once end in a clean 409', async () => {
  const { w, call, adminToken } = company();
  const racing = createRoleController({
    getModels: async () => ({ ...w.a.models, Role: { ...w.a.models.Role, exists: async () => null, create: async () => { throw Object.assign(new Error('dup'), { code: 11000 }); } } }),
  });
  const { res } = await run([w.authenticate, requirePermission('roles:create'), validateCreateRole, racing.createRole], { token: adminToken, body: { name: 'Racer', permissions: [] } });
  assert.equal(res.statusCode, 409);
  assert.equal(code(res), 'ROLE_NAME_TAKEN');
  void call;
});

test('a delegated administrator can only hand out permissions they hold', async () => {
  const { w, call, editorToken } = company();

  const tooMuch = await call.create(editorToken, { name: 'Money', permissions: ['users:read', 'billing:manage'] });
  assert.equal(tooMuch.res.statusCode, 403);
  assert.equal(code(tooMuch.res), 'ROLE_EXCEEDS_PERMISSIONS');
  assert.equal(w.a.roles.some((r) => r.name === 'Money'), false);

  const fine = await call.create(editorToken, { name: 'Reader', permissions: ['users:read'] });
  assert.equal(fine.res.statusCode, 201);
});

test('people without roles:create cannot create roles, and nothing is created', async () => {
  const w = world();
  const call = api(w);
  for (const roleName of ['Viewer', 'Manager']) {
    const { res } = await call.create(tokenOf(w.a.addUser(roleName), roleName), { name: `By ${roleName}`, permissions: [] });
    assert.equal(res.statusCode, 403);
    assert.equal(code(res), 'FORBIDDEN');
  }
  assert.equal(w.a.roles.length, 3);
});

test('bad input is stopped by the validator, with details', async () => {
  const { w, call, adminToken } = company();
  const bad = [
    {},
    { name: '', permissions: [] },
    { name: 'X', permissions: [] },
    { name: 'Y'.repeat(51), permissions: [] },
    { name: 'Tab\tName', permissions: [] },
    { name: 'Fine', permissions: 'users:read' },
    { name: 'Fine', permissions: [42] },
    { name: 'Fine', permissions: ['users:fly'] },
    { name: 'Fine', permissions: [], description: 'D'.repeat(201) },
    { name: 'Fine', permissions: [], description: 7 },
  ];
  for (const body of bad) {
    const { res } = await call.create(adminToken, body);
    assert.equal(res.statusCode, 400, JSON.stringify(body));
    assert.equal(code(res), 'VALIDATION_ERROR');
    assert.ok(res.body.error.details.length > 0);
  }
  assert.equal(w.a.roles.length, 4);
});

test('the validators keep only the fields they know', () => {
  const noRes = { status() { return this; }, json() { return this; } };

  const create = { body: { name: 'Fine', permissions: [], isSystem: true, isDefault: true, tenantId: 'x', nameKey: 'admin' }, params: {} };
  validateCreateRole(create, noRes, () => {});
  assert.deepEqual(Object.keys(create.body).sort(), ['description', 'name', 'permissions']);

  const update = { body: { name: 'Fine', isSystem: true, tenantId: 'x' }, params: { id: nextId() } };
  validateUpdateRole(update, noRes, () => {});
  assert.deepEqual(Object.keys(update.body), ['name']);
});

test('an unknown permission is named in the error', async () => {
  const { call, adminToken } = company();
  const { res } = await call.create(adminToken, { name: 'Fine', permissions: ['users:fly', 'users:read', 'x:y'] });
  assert.equal(res.body.error.details[0].field, 'permissions');
  assert.match(res.body.error.details[0].issue, /users:fly, x:y/);
});

test(`a company can have at most ${MAX_CUSTOM_ROLES} custom roles`, async () => {
  const { w, call, adminToken } = company();
  while (w.a.roles.filter((r) => !r.isSystem).length < MAX_CUSTOM_ROLES) {
    w.a.addRole({ name: `Filler ${nextId()}`, permissions: [] });
  }
  const { res } = await call.create(adminToken, { name: 'One too many', permissions: [] });
  assert.equal(res.statusCode, 409);
  assert.equal(code(res), 'ROLE_LIMIT_REACHED');
});

// =====================================================================
// update
// =====================================================================
test('an Admin changes a custom role, and the people who hold it feel it at once', async () => {
  const { w, call, adminToken, editor, editorToken } = company();
  const before = await w.authenticate;
  void before;

  const { res } = await call.update(adminToken, editor.roleId, { name: 'Roles Lead', permissions: ['roles:read', 'users:read', 'dashboard:view'] });
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.data.role.name, 'Roles Lead');
  assert.deepEqual(res.body.data.role.permissions, ['roles:read', 'users:read', 'dashboard:view']);
  assert.equal(res.body.data.usersAffected, 1);

  const audit = logs.info.at(-1);
  assert.equal(audit[0], '[audit] role updated');
  assert.deepEqual(audit[1].added, ['dashboard:view']);
  assert.deepEqual(audit[1].removed.sort(), ['roles:create', 'roles:delete', 'roles:update']);

  // Same token, new permissions: creating a role is no longer allowed.
  const denied = await call.create(editorToken, { name: 'Late', permissions: [] });
  assert.equal(denied.res.statusCode, 403);
});

test('only the fields that are sent change', async () => {
  const { w, call, adminToken, editorRole } = company();
  const { res } = await call.update(adminToken, editorRole._id, { description: 'New text' });
  assert.equal(res.statusCode, 200);
  const stored = w.a.roles.find((r) => String(r._id) === String(editorRole._id));
  assert.equal(stored.name, 'Role Editor');
  assert.deepEqual(stored.permissions, EDITOR_PERMISSIONS);
  assert.equal(stored.description, 'New text');
});

test('the built-in roles cannot be changed, not even by an Admin', async () => {
  const { w, call, adminToken } = company();
  for (const name of ['Admin', 'Manager', 'Viewer']) {
    const { res } = await call.update(adminToken, w.a.roleId(name), { permissions: ['dashboard:view'] });
    assert.equal(res.statusCode, 403, name);
    assert.equal(code(res), 'SYSTEM_ROLE_LOCKED');
  }
  assert.deepEqual(w.a.roles.find((r) => r.name === 'Admin').permissions, DEFAULT_ROLES[0].permissions);
});

test('a delegated administrator cannot grant what they lack, or edit a role above them', async () => {
  const { w, call, editorToken, editorRole } = company();
  const powerful = w.a.addRole({ name: 'Finance', permissions: ['billing:manage', 'billing:read'] });

  const grant = await call.update(editorToken, editorRole._id, { permissions: [...EDITOR_PERMISSIONS, 'billing:manage'] });
  assert.equal(grant.res.statusCode, 403);
  assert.equal(code(grant.res), 'ROLE_EXCEEDS_PERMISSIONS');

  const above = await call.update(editorToken, powerful._id, { name: 'Finance 2' });
  assert.equal(above.res.statusCode, 403);
  assert.equal(code(above.res), 'ROLE_OUTRANKS_ACTOR');
  assert.equal(powerful.name, 'Finance');
});

test('renaming to a name that is taken is refused; keeping the name in another letter case is fine', async () => {
  const { w, call, adminToken, editorRole } = company();
  w.a.addRole({ name: 'Auditor', permissions: [] });

  const taken = await call.update(adminToken, editorRole._id, { name: 'auditor' });
  assert.equal(taken.res.statusCode, 409);
  assert.equal(code(taken.res), 'ROLE_NAME_TAKEN');

  const sameRole = await call.update(adminToken, editorRole._id, { name: 'ROLE EDITOR' });
  assert.equal(sameRole.res.statusCode, 200);
  assert.equal(sameRole.res.body.data.role.name, 'ROLE EDITOR');
});

test('an unknown role, or another company\'s role, looks like "not found"', async () => {
  const { w, call, adminToken } = company();
  const theirs = w.b.addRole({ name: 'Theirs', permissions: [] });

  for (const id of [nextId(), theirs._id]) {
    const { res } = await call.update(adminToken, id, { name: 'Hijacked' });
    assert.equal(res.statusCode, 404);
    assert.equal(code(res), 'ROLE_NOT_FOUND');
  }
  assert.equal(theirs.name, 'Theirs');
});

test('an update that changes nothing, or has bad data, is refused', async () => {
  const { call, adminToken, editorRole } = company();
  for (const body of [{}, { name: '' }, { permissions: ['users:fly'] }, { permissions: 'x' }, { description: 5 }]) {
    const { res } = await call.update(adminToken, editorRole._id, body);
    assert.equal(res.statusCode, 400, JSON.stringify(body));
  }
  const badId = await call.update(adminToken, 'abc', { name: 'Fine' });
  assert.equal(badId.res.statusCode, 400);
});

// =====================================================================
// delete
// =====================================================================
test('an Admin deletes a custom role that nobody holds', async () => {
  const { w, call, adminToken } = company();
  const spare = w.a.addRole({ name: 'Spare', permissions: [] });

  const { res } = await call.remove(adminToken, spare._id);
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body.data, { deleted: true, id: spare._id });
  assert.equal(w.a.roles.some((r) => r.name === 'Spare'), false);
  assert.equal(logs.info.at(-1)[0], '[audit] role deleted');
});

test('a role that people still hold cannot be deleted', async () => {
  const { w, call, adminToken, editorRole } = company();
  const { res } = await call.remove(adminToken, editorRole._id);
  assert.equal(res.statusCode, 409);
  assert.equal(code(res), 'ROLE_IN_USE');
  assert.match(res.body.error.message, /1 person still has/);
  assert.ok(w.a.roles.includes(editorRole));
});

test('the built-in roles cannot be deleted', async () => {
  const { w, call, adminToken } = company();
  for (const name of ['Admin', 'Manager', 'Viewer']) {
    const { res } = await call.remove(adminToken, w.a.roleId(name));
    assert.equal(res.statusCode, 403, name);
    assert.equal(code(res), 'SYSTEM_ROLE_LOCKED');
  }
  assert.equal(w.a.roles.filter((r) => r.isSystem).length, 3);
});

test('a custom default role cannot be deleted', async () => {
  const { w, call, adminToken } = company();
  const fallback = w.a.addRole({ name: 'Fallback', permissions: [], isDefault: true });
  const { res } = await call.remove(adminToken, fallback._id);
  assert.equal(res.statusCode, 409);
  assert.equal(code(res), 'DEFAULT_ROLE');
});

test('a delegated administrator cannot delete a role above them', async () => {
  const { w, call, editorToken } = company();
  const powerful = w.a.addRole({ name: 'Finance', permissions: ['billing:manage'] });
  const { res } = await call.remove(editorToken, powerful._id);
  assert.equal(res.statusCode, 403);
  assert.equal(code(res), 'ROLE_OUTRANKS_ACTOR');
  assert.ok(w.a.roles.includes(powerful));
});

test("another company's role cannot be deleted, and bad ids are refused", async () => {
  const { w, call, adminToken } = company();
  const theirs = w.b.addRole({ name: 'Theirs', permissions: [] });
  const gone = await call.remove(adminToken, theirs._id);
  assert.equal(gone.res.statusCode, 404);
  assert.ok(w.b.roles.includes(theirs));

  const bad = await call.remove(adminToken, 'nope');
  assert.equal(bad.res.statusCode, 400);
});

test('a role vanishing between the checks and the delete is reported, not hidden', async () => {
  const { w, adminToken } = company();
  const spare = w.a.addRole({ name: 'Spare', permissions: [] });
  const racing = createRoleController({
    getModels: async () => ({ ...w.a.models, Role: { ...w.a.models.Role, deleteOne: async () => ({ deletedCount: 0 }) } }),
  });
  const { res } = await run([w.authenticate, requirePermission('roles:delete'), validateRoleIdParam, racing.deleteRole], { token: adminToken, params: { id: String(spare._id) } });
  assert.equal(res.statusCode, 404);
});

// =====================================================================
// across companies, and when things go wrong
// =====================================================================
test("a token from one company cannot manage roles in another", async () => {
  const { w, call, adminToken } = company();
  const bAdmin = w.b.addUser('Admin');
  const { res } = await call.create(adminToken, { name: 'Intruder', permissions: [] }, { tenantId: TENANT_B });
  assert.equal(res.statusCode, 403);
  assert.equal(code(res), 'TENANT_MISMATCH');
  assert.equal(w.b.roles.length, 3);
  void bAdmin;
});

test("a custom role created in one company is not visible in another", async () => {
  const { w, call, adminToken } = company();
  await call.create(adminToken, { name: 'Support Lead', permissions: [] });
  const bToken = tokenOf(w.b.addUser('Admin'), 'Admin');
  const { res } = await call.list(bToken, { tenantId: TENANT_B });
  assert.deepEqual(res.body.data.roles.map((r) => r.name), ['Admin', 'Manager', 'Viewer']);
});

test('every role query is filtered by the tenant of the request', async () => {
  const { w, call, adminToken, editorRole } = company();
  const spare = w.a.addRole({ name: 'Spare', permissions: [] });
  await call.create(adminToken, { name: 'Fresh', permissions: [] });
  await call.update(adminToken, editorRole._id, { description: 'x' });
  await call.remove(adminToken, spare._id);

  const all = [...w.a.queries.findOne, ...w.a.queries.countDocuments, ...w.a.queries.exists, ...w.a.queries.deleteOne]
    .filter((q) => !('nameKey' in q && Object.keys(q).length === 1)); // (the auth lookups carry the tenant too)
  assert.ok(all.length >= 6);
  for (const query of all) assert.equal(query.tenantId, TENANT_A, `not scoped: ${JSON.stringify(query)}`);
  for (const query of w.b.queries.findOne) assert.fail(`tenant B was queried: ${JSON.stringify(query)}`);
});

test('a role created here can be assigned straight away, within the assigner\'s own permissions', async () => {
  const { w, call, adminToken } = company();
  const created = await call.create(adminToken, { name: 'Reader', permissions: ['users:read'] });
  const viewer = w.a.addUser('Viewer');
  const { res } = await call.assign(adminToken, viewer._id, created.res.body.data.role.id);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.data.user.role, 'Reader');
});

test('unexpected failures go to the error handler, not to the client', async () => {
  const boom = new Error('connection reset');
  const broken = createRoleController({ getModels: async () => ({ User: {}, Role: { countDocuments: async () => { throw boom; } } }) });
  const admin = { id: 'u1', tenantId: TENANT_A, permissions: [...ALL_PERMISSION_KEYS] };
  const setUser = (req, res, next) => { req.user = admin; next(); };
  const { res, nextArg } = await run([setUser, validateCreateRole, broken.createRole], { body: { name: 'Fine', permissions: [] } });
  assert.equal(res.statusCode, null);
  assert.equal(nextArg, boom);
});

// =====================================================================
// list roles
// =====================================================================
test('an Admin can list tenant roles in name order without internal database fields', async () => {
  const { w, call, adminToken } = company();

  w.a.addRole({
    name: 'Support',
    description: 'Support team',
    permissions: ['users:read'],
  });

  w.a.addRole({
    name: 'Auditor',
    description: 'Read-only review',
    permissions: ['dashboard:view'],
  });

  const { res } = await call.list(adminToken);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.success, true);

  assert.deepEqual(
    res.body.data.roles.map((role) => role.name),
    [
      'Admin',
      'Auditor',
      'Manager',
      'Role Editor',
      'Support',
      'Viewer',
    ]
  );

  for (const role of res.body.data.roles) {
    assert.deepEqual(
      Object.keys(role).sort(),
      [
        'description',
        'id',
        'isDefault',
        'isSystem',
        'name',
        'permissions',
      ]
    );

    assert.equal(Object.hasOwn(role, 'nameKey'), false);
  }

  // Tenant B must remain unaffected.
  assert.equal(w.b.roles.length, 3);
});
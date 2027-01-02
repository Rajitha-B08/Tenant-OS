import './helpers/setup-env.js';
import test from 'node:test';
import assert from 'node:assert/strict';

import authRouter from '../src/routes/auth.routes.js';
import { roleRouter, permissionRouter, userRoleRouter } from '../src/routes/role.routes.js';
import employeeRouter from '../src/routes/employee.routes.js';

const routeOf = (router, method, path) => {
  const layer = router.stack.find((l) => l.route && l.route.path === path && l.route.methods[method]);
  assert.ok(layer, `missing route ${method.toUpperCase()} ${path}`);
  return layer.route;
};
const handlerNames = (route) => route.stack.map((l) => l.name);

function runGuard(route, user) {
  const guard = route.stack[1].handle; // authenticate, THEN the permission check
  const res = { statusCode: null, body: null, status(c) { this.statusCode = c; return this; }, json(p) { this.body = p; return this; } };
  let passed = false;
  guard({ user }, res, () => { passed = true; });
  return { passed, res };
}
const userWith = (...permissions) => ({ id: 'u1', tenantId: 'tn_aaaaaaaaaaaaaaaaaaaaaaaa', permissions });

console.warn = () => {};

test('auth routes apply rate limiting before their existing handlers', () => {
  const register = routeOf(authRouter, 'post', '/register');
  assert.equal(register.stack.length, 4);
  assert.deepEqual(
    handlerNames(register).slice(-3),
    ['requireSelfRegistration', 'validateRegister', 'register']
  );

  const login = routeOf(authRouter, 'post', '/login');
  assert.equal(login.stack.length, 3);
  assert.deepEqual(
    handlerNames(login).slice(-2),
    ['validateLogin', 'login']
  );

  const me = routeOf(authRouter, 'get', '/me');
  assert.deepEqual(handlerNames(me), ['authenticate', 'me']);
});

test('GET /roles authenticates first and needs roles:read', () => {
  const route = routeOf(roleRouter, 'get', '/');
  assert.deepEqual(handlerNames(route), ['authenticate', 'permissionGuard', 'listRoles']);
  assert.equal(runGuard(route, userWith('roles:read')).passed, true);
  assert.equal(runGuard(route, userWith('roles:assign')).res.statusCode, 403);
});

test('PUT /users/:id/role authenticates, checks roles:assign, then validates', () => {
  const route = routeOf(userRoleRouter, 'put', '/:id/role');
  assert.deepEqual(handlerNames(route), ['authenticate', 'permissionGuard', 'validateAssignRole', 'assignUserRole']);
  assert.equal(runGuard(route, userWith('roles:assign')).passed, true);
  assert.equal(runGuard(route, userWith('roles:read')).res.statusCode, 403);
});

test('POST /roles, PUT /roles/:id and DELETE /roles/:id each demand their own permission', () => {
  const create = routeOf(roleRouter, 'post', '/');
  assert.deepEqual(handlerNames(create), ['authenticate', 'permissionGuard', 'validateCreateRole', 'createRole']);
  assert.equal(runGuard(create, userWith('roles:create')).passed, true);
  assert.equal(runGuard(create, userWith('roles:update', 'roles:delete', 'roles:read')).res.statusCode, 403);

  const update = routeOf(roleRouter, 'put', '/:id');
  assert.deepEqual(handlerNames(update), ['authenticate', 'permissionGuard', 'validateUpdateRole', 'updateRole']);
  assert.equal(runGuard(update, userWith('roles:update')).passed, true);
  assert.equal(runGuard(update, userWith('roles:create', 'roles:delete')).res.statusCode, 403);

  const remove = routeOf(roleRouter, 'delete', '/:id');
  assert.deepEqual(handlerNames(remove), ['authenticate', 'permissionGuard', 'validateRoleIdParam', 'deleteRole']);
  assert.equal(runGuard(remove, userWith('roles:delete')).passed, true);
  assert.equal(runGuard(remove, userWith('roles:create', 'roles:update')).res.statusCode, 403);
});

test('GET /permissions needs roles:read', () => {
  const route = routeOf(permissionRouter, 'get', '/');
  assert.deepEqual(handlerNames(route), ['authenticate', 'permissionGuard', 'listPermissions']);
  assert.equal(runGuard(route, userWith('roles:read')).passed, true);
  assert.equal(runGuard(route, userWith('users:read')).res.statusCode, 403);
});

test('the employee routes keep their guards: list needs users:read and invitations need users:invite', () => {
  const list = routeOf(employeeRouter, 'get', '/');
  assert.deepEqual(handlerNames(list), ['authenticate', 'permissionGuard', 'listEmployees']);
  assert.equal(runGuard(list, userWith('users:read')).passed, true);
  assert.equal(runGuard(list, userWith('users:invite')).res.statusCode, 403);

  const create = routeOf(employeeRouter, 'post', '/invitations');
  assert.deepEqual(handlerNames(create), ['authenticate', 'permissionGuard', 'createInvitation']);
  assert.equal(runGuard(create, userWith('users:invite')).passed, true);
  assert.equal(runGuard(create, userWith('users:read')).res.statusCode, 403);
});

test('the bootstrap route is guarded by the platform key, and only the right key gets through', () => {
  const route = routeOf(authRouter, 'post', '/bootstrap-admin');
  assert.equal(route.stack.length, 4);
  assert.deepEqual(handlerNames(route).slice(-3),['requirePlatformKey', 'validateRegister', 'bootstrapAdmin']);

  const guard = route.stack[1].handle;
  const attempt = (key) => {
    let outcome = 'not called';
    const req = { get: (name) => (name.toLowerCase() === 'x-platform-key' ? key : undefined) };
    guard(req, {}, (arg) => { outcome = arg; });
    return outcome;
  };

  assert.equal(attempt(undefined).code, 'UNAUTHORIZED');
  assert.equal(attempt('wrong-key').code, 'UNAUTHORIZED');
  assert.equal(attempt('Bearer something').code, 'UNAUTHORIZED');
  assert.equal(attempt(process.env.PLATFORM_ADMIN_KEY), undefined, 'the right key must pass');
});

test('every auth or role route needs a login or the platform key, except register and login', () => {
  const open = [];
  for (const router of [authRouter, roleRouter, permissionRouter, userRoleRouter]) {
    for (const layer of router.stack.filter((l) => l.route)) {
      const guarded = layer.route.stack.some((l) => l.name === 'authenticate' || l.name === 'requirePlatformKey');
      if (!guarded) open.push(layer.route.path);
    }
  }
  assert.deepEqual(open.sort(), ['/login', '/register']);
});
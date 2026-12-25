import './helpers/setup-env.js';
import test from 'node:test';
import assert from 'node:assert/strict';

import authRouter from '../src/routes/auth.routes.js';
import { roleRouter, userRoleRouter } from '../src/routes/role.routes.js';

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

test('auth routes: register, login and me, with the right handlers in the right order', () => {
  assert.deepEqual(handlerNames(routeOf(authRouter, 'post', '/register')), ['requireSelfRegistration', 'validateRegister', 'register']);
  assert.deepEqual(handlerNames(routeOf(authRouter, 'post', '/login')), ['validateLogin', 'login']);
  assert.deepEqual(handlerNames(routeOf(authRouter, 'get', '/me')), ['authenticate', 'me']);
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

test('no auth or role route is left without authentication, except register and login', () => {
  const open = [];
  for (const router of [authRouter, roleRouter, userRoleRouter]) {
    for (const layer of router.stack.filter((l) => l.route)) {
      if (!layer.route.stack.some((l) => l.name === 'authenticate')) open.push(layer.route.path);
    }
  }
  assert.deepEqual(open.sort(), ['/login', '/register']);
});
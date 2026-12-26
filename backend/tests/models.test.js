import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';

import { userSchema } from '../src/models/User.js';
import { roleSchema } from '../src/models/Role.js';

// No database here: stop Mongoose from trying to create indexes or collections.
for (const schema of [userSchema, roleSchema]) {
  schema.set('autoIndex', false);
  schema.set('autoCreate', false);
}
const User = mongoose.model('SchemaTestUser', userSchema);
const Role = mongoose.model('SchemaTestRole', roleSchema);

const TENANT_ID = `tn_${'a1'.repeat(12)}`; // "tn_" + 24 hex characters
const ROLE_ID = new mongoose.Types.ObjectId();
const BAD_TENANT_IDS = [
  'abc',
  '665f1b0a9b1e8a0012a4c001', // an ObjectId-style id is NOT a tenant id
  `TN_${'a1'.repeat(12)}`,
  'tn_short',
  `tn_${'g'.repeat(24)}`,
  '',
];

const validUser = (overrides = {}) =>
  new User({
    name: 'John Doe',
    email: ' John@Example.com ',
    password: '$2b$12$examplehashexamplehashexamplehashexamplehashexample',
    tenantId: TENANT_ID,
    roleId: ROLE_ID,
    ...overrides,
  });

const failsOn = (field) => (err) => err.name === 'ValidationError' && field in err.errors;

// ---------- User ----------
test('a valid user passes and the email is normalised', async () => {
  const user = validUser();
  await user.validate();
  assert.equal(user.email, 'john@example.com');
  assert.equal(user.isActive, true);
});

test('a user needs a name, an email, a password hash and a role', async () => {
  for (const field of ['name', 'email', 'password', 'roleId']) {
    await assert.rejects(validUser({ [field]: undefined }).validate(), failsOn(field));
  }
});

test('user tenantId must be a registry id ("tn_" + 24 hex characters)', async () => {
  await validUser().validate();
  for (const bad of BAD_TENANT_IDS) {
    await assert.rejects(validUser({ tenantId: bad }).validate(), failsOn('tenantId'));
  }
});

test('user tenantId cannot be changed after creation', () => {
  assert.equal(userSchema.path('tenantId').options.immutable, true);
});

test('the password hash is hidden from queries and from JSON', () => {
  assert.equal(userSchema.path('password').options.select, false);
  const json = validUser().toJSON();
  assert.equal('password' in json, false);
  assert.equal('_id' in json, false);
  assert.ok(json.id);
});

test('email is unique per tenant (compound unique index)', () => {
  const index = userSchema.indexes().find(([fields]) => fields.tenantId === 1 && fields.email === 1);
  assert.ok(index, 'compound index {tenantId, email} is missing');
  assert.equal(index[1].unique, true);
});

// ---------- Role ----------
const validRole = (overrides = {}) =>
  new Role({ tenantId: TENANT_ID, name: '  Manager ', permissions: ['users:read', 'users:read'], ...overrides });

test('a valid role is normalised: name key set, duplicate permissions removed', async () => {
  const role = validRole();
  await role.validate();
  assert.equal(role.name, 'Manager');
  assert.equal(role.nameKey, 'manager');
  assert.deepEqual([...role.permissions], ['users:read']);
});

test('a role cannot hold permissions that are not in the catalogue', async () => {
  await assert.rejects(validRole({ permissions: ['users:fly'] }).validate(), failsOn('permissions'));
});

test('role tenantId must be a registry id', async () => {
  for (const bad of BAD_TENANT_IDS) {
    await assert.rejects(validRole({ tenantId: bad }).validate(), failsOn('tenantId'));
  }
});

test('a role name must be at least 2 characters', async () => {
  await assert.rejects(validRole({ name: 'X' }).validate(), failsOn('name'));
});

test('role names are unique per tenant and only one default role is allowed', () => {
  const indexes = roleSchema.indexes();
  const byName = indexes.find(([fields]) => fields.tenantId === 1 && fields.nameKey === 1);
  assert.ok(byName && byName[1].unique === true, 'unique {tenantId, nameKey} index is missing');

  const onlyOneDefault = indexes.find(([, options]) => options.name === 'one_default_role_per_tenant');
  assert.ok(onlyOneDefault, 'default-role index is missing');
  assert.equal(onlyOneDefault[1].unique, true);
  assert.deepEqual(onlyOneDefault[1].partialFilterExpression, { isDefault: true });
});

test('role JSON exposes id and hides the internal name key', async () => {
  const role = validRole();
  await role.validate();
  const json = role.toJSON();
  assert.ok(json.id);
  assert.equal('_id' in json, false);
  assert.equal('nameKey' in json, false);
});
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';

import { getTenantModels } from '../src/utils/tenantModels.js';
import { resetTenantConnectionManager } from '../src/services/tenantConnection.service.js';
import { userSchema } from '../src/models/User.js';
import { roleSchema } from '../src/models/Role.js';

import { attendanceSchema } from '../src/models/Attendance.js';
import { progressItemSchema } from '../src/models/ProgressItem.js';
import { invitationSchema } from '../src/models/Invitation.js';

const hex = (ch) => ch.repeat(24);
const tenantOf = (ch, extra = {}) => ({
  tenantId: `tn_${hex(ch)}`,
  databaseName: `tenant_${hex(ch)}`,
  status: 'active',
  ...extra,
});
const TENANT_A = tenantOf('a');
const TENANT_B = tenantOf('b');

// A stand-in for a Mongoose connection: records which models are built on it.
function fakeConnection(databaseName, { initFailures = 0 } = {}) {
  let failuresLeft = initFailures;
  const connection = {
    databaseName,
    models: {},
    modelCalls: [],
    initCalls: 0,
    model(name, schema) {
      connection.modelCalls.push({ name, schema });
      const model = {
        modelName: name,
        schema,
        init: async () => {
          connection.initCalls += 1;
          if (failuresLeft > 0) {
            failuresLeft -= 1;
            throw new Error('index build failed');
          }
        },
      };
      connection.models[name] = model;
      return model;
    },
  };
  return connection;
}

// A connector that hands out one fake connection per database name.
function fakeConnector(options = {}) {
  const connections = new Map();
  const connector = (databaseName) => {
    connector.calls.push(databaseName);
    if (!connections.has(databaseName)) connections.set(databaseName, fakeConnection(databaseName, options));
    return connections.get(databaseName);
  };
  connector.calls = [];
  connector.connections = connections;
  return connector;
}

beforeEach(() => resetTenantConnectionManager());

test('builds all tenant models from the real schemas on the tenant connection', async () => {
  const connector = fakeConnector();

  const {
    User,
    Role,
    Attendance,
    ProgressItem,
    Invitation,
  } = await getTenantModels(TENANT_A, { connector });

  const connection = connector.connections.get(TENANT_A.databaseName);

  assert.equal(Invitation.schema, invitationSchema);

  assert.equal(User.schema, userSchema);
  assert.equal(Role.schema, roleSchema);
  assert.equal(Attendance.schema, attendanceSchema);
  assert.equal(ProgressItem.schema, progressItemSchema);

  assert.deepEqual(
    connection.modelCalls.map((c) => c.name),
    [
      'User',
      'Role',
      'Attendance',
      'ProgressItem',
      'Invitation',
    ]
  );
});

test('models are built and indexed once per connection, even for repeated and concurrent requests', async () => {
  const connector = fakeConnector();
  const [first, second] = await Promise.all([
    getTenantModels(TENANT_A, { connector }),
    getTenantModels(TENANT_A, { connector }),
  ]);
  const third = await getTenantModels(TENANT_A, { connector });

  const connection = connector.connections.get(TENANT_A.databaseName);
  assert.equal(first.User, second.User);
  assert.equal(first.User, third.User);
  assert.equal(connection.modelCalls.length, 5);
  assert.equal(connection.initCalls, 5);
  assert.equal(connector.calls.length, 1); // one connection opened
});

test('each tenant gets its own models on its own database', async () => {
  const connector = fakeConnector();
  const a = await getTenantModels(TENANT_A, { connector });
  const b = await getTenantModels(TENANT_B, { connector });

  assert.notEqual(a.User, b.User);
  assert.notEqual(a.Role, b.Role);
  assert.deepEqual(connector.calls, [TENANT_A.databaseName, TENANT_B.databaseName]);
  assert.notEqual(connector.connections.get(TENANT_A.databaseName), connector.connections.get(TENANT_B.databaseName));
});

test('a failed index build is reported, not remembered, and retried next time', async () => {
  const connector = fakeConnector({ initFailures: 1 });

  await assert.rejects(getTenantModels(TENANT_A, { connector }), /index build failed/);
  const models = await getTenantModels(TENANT_A, { connector });
  assert.ok(
    models.User &&
    models.Role &&
    models.Attendance &&
    models.ProgressItem &&
    models.Invitation
  );
});

test('a suspended tenant is refused before any database is opened', async () => {
  const connector = fakeConnector();
  await assert.rejects(
    getTenantModels(tenantOf('c', { status: 'suspended' }), { connector }),
    (err) => err.code === 'TENANT_SUSPENDED' && err.statusCode === 403
  );
  assert.equal(connector.calls.length, 0);
});

test('a tenant that is still provisioning is refused', async () => {
  const connector = fakeConnector();
  await assert.rejects(
    getTenantModels(tenantOf('d', { status: 'provisioning' }), { connector }),
    (err) => err.code === 'TENANT_NOT_READY'
  );
  assert.equal(connector.calls.length, 0);
});

test('a missing or malformed tenant is refused, never answered from a default database', async () => {
  const connector = fakeConnector();
  const bad = [undefined, null, {}, tenantOf('a', { tenantId: 'abc' }), tenantOf('a', { databaseName: 'master' })];
  for (const tenant of bad) {
    await assert.rejects(getTenantModels(tenant, { connector }), (err) => err.statusCode === 400);
  }
  assert.equal(connector.calls.length, 0);
});
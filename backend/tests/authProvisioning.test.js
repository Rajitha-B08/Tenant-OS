import './helpers/setup-env.js';
import test from 'node:test';
import assert from 'node:assert/strict';

import { createAuthProvisioningStep } from '../src/services/authProvisioning.service.js';
import { DEFAULT_ROLES } from '../src/config/defaultRoles.js';

const hex = (ch) => ch.repeat(24);
const tenantOf = (ch, extra = {}) => ({ tenantId: `tn_${hex(ch)}`, databaseName: `tenant_${hex(ch)}`, status: 'provisioning', ...extra });
const matches = (doc, query) => Object.entries(query).every(([k, v]) => String(doc[k]) === String(v));

// One fake tenant database. Every open() gives a NEW connection object over the same
// data, like the real step, which opens a fresh connection each time it runs.

function fakeDatabase({ failWrites = false } = {}) {
  const roles = [];
  const events = [];
  let nextId = 0;

  const User = {
    init: async () => { events.push('User.init'); },
  };

  const Role = {
    init: async () => { events.push('Role.init'); },
    findOneAndUpdate: async (filter, update) => {
      if (failWrites) throw new Error('write failed');

      events.push('seed');

      let role = roles.find((r) => matches(r, filter));

      if (!role) {
        role = { _id: ++nextId, ...filter };
        roles.push(role);
      }

      return Object.assign(role, update.$set);
    },
  };

  const Attendance = {
    init: async () => { events.push('Attendance.init'); },
  };

  const ProgressItem = {
    init: async () => { events.push('ProgressItem.init'); },
  };

  const Invitation = {
    init: async () => { events.push('Invitation.init'); },
  };

  const models = { User, Role, Attendance, ProgressItem, Invitation };

  const open = () => ({
    models,
    model(name) {
      return models[name];
    },
  });

  return { roles, events, open };
}

test('it is a provisioning step: a name and an async run(tenant)', () => {
  const step = createAuthProvisioningStep({ openDatabase: () => { throw new Error('not used'); } });
  assert.equal(step.name, 'prepare-auth-data');
  assert.equal(typeof step.run, 'function');
});

test('it creates Admin, Manager and Viewer for the tenant', async () => {
  const db = fakeDatabase();
  const tenant = tenantOf('a');
  await createAuthProvisioningStep({ openDatabase: db.open }).run(tenant);

  assert.deepEqual(db.roles.map((r) => r.name).sort(), ['Admin', 'Manager', 'Viewer']);
  assert.ok(db.roles.every((r) => r.tenantId === tenant.tenantId && r.isSystem === true));
  assert.equal(db.roles.filter((r) => r.isDefault).length, 1);
  assert.equal(db.roles.find((r) => r.isDefault).name, 'Viewer');
  for (const def of DEFAULT_ROLES) {
    assert.deepEqual(db.roles.find((r) => r.name === def.name).permissions, def.permissions);
  }
});

test('the indexes are built before any role is written', async () => {
  const db = fakeDatabase();
  await createAuthProvisioningStep({ openDatabase: db.open }).run(tenantOf('a'));

  const firstSeed = db.events.indexOf('seed');
  for (const model of ['User', 'Role', 'Attendance', 'ProgressItem' , 'Invitation']) {
    const initIndex = db.events.indexOf(`${model}.init`);

    assert.ok(initIndex >= 0, `${model} indexes should be initialized`);
    assert.ok(initIndex < firstSeed, `${model} indexes must initialize before roles are seeded`);
  }
});

test('running it again is safe and brings the roles back to their definition', async () => {
  const db = fakeDatabase();
  const step = createAuthProvisioningStep({ openDatabase: db.open });
  const tenant = tenantOf('a');
  await step.run(tenant);

  db.roles.find((r) => r.name === 'Manager').permissions = ['dashboard:view']; // drifted
  await step.run(tenant);

  assert.equal(db.roles.length, 3);
  assert.deepEqual(
    db.roles.find((r) => r.name === 'Manager').permissions,
    DEFAULT_ROLES.find((r) => r.name === 'Manager').permissions
  );
});

test('each tenant is prepared in its own database only', async () => {
  const dbA = fakeDatabase();
  const dbB = fakeDatabase();
  const tenantA = tenantOf('a');
  const tenantB = tenantOf('b');
  await createAuthProvisioningStep({ openDatabase: (t) => (t.tenantId === tenantA.tenantId ? dbA : dbB).open() }).run(tenantA);

  assert.equal(dbA.roles.length, 3);
  assert.equal(dbB.roles.length, 0);
});

test('an invalid tenant is refused before any database is opened', async () => {
  let opened = 0;
  const step = createAuthProvisioningStep({ openDatabase: () => { opened += 1; return fakeDatabase().open(); } });
  const bad = [
    null,
    undefined,
    {},
    tenantOf('a', { databaseName: 'master' }),
    tenantOf('a', { databaseName: 'tenant_short' }),
    tenantOf('a', { tenantId: 'abc' }),
    tenantOf('a', { tenantId: '665f1b0a9b1e8a0012a4c001' }),
  ];
  for (const tenant of bad) {
    await assert.rejects(step.run(tenant), /invalid tenant/);
  }
  assert.equal(opened, 0);
});

test('a database failure is passed on, so the platform can record it and allow a retry', async () => {
  const db = fakeDatabase({ failWrites: true });
  await assert.rejects(createAuthProvisioningStep({ openDatabase: db.open }).run(tenantOf('a')), /write failed/);
});
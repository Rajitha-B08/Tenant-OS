import './helpers/setup-env.js';
import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';

import { isSelfRegistrationAllowed, requireSelfRegistration } from '../src/middleware/registrationPolicy.middleware.js';

afterEach(() => { delete process.env.ALLOW_SELF_REGISTRATION; });

test('by default registration is open in development and closed in production', () => {
  delete process.env.ALLOW_SELF_REGISTRATION;

  assert.equal(isSelfRegistrationAllowed(false), true);
  assert.equal(isSelfRegistrationAllowed(true), false);
});

test('an explicit setting wins over the default, in any letter case', () => {
  process.env.ALLOW_SELF_REGISTRATION = 'TRUE';
  assert.equal(isSelfRegistrationAllowed(true), true);
  process.env.ALLOW_SELF_REGISTRATION = ' false ';
  assert.equal(isSelfRegistrationAllowed(false), false);
});

test('an unrecognised value is ignored and the default applies', () => {
  process.env.ALLOW_SELF_REGISTRATION = 'yes';
  assert.equal(isSelfRegistrationAllowed(true), false);
  assert.equal(isSelfRegistrationAllowed(false), true);
});

test('the middleware lets requests through when registration is open', () => {
  process.env.ALLOW_SELF_REGISTRATION = 'true';
  let passed = false;
  requireSelfRegistration({}, {}, () => { passed = true; });
  assert.equal(passed, true);
});

test('the middleware answers 403 REGISTRATION_DISABLED when registration is closed', () => {
  process.env.ALLOW_SELF_REGISTRATION = 'false';
  const res = {
    statusCode: null,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; },
  };
  let passed = false;
  requireSelfRegistration({}, res, () => { passed = true; });
  assert.equal(passed, false);
  assert.equal(res.statusCode, 403);
  assert.equal(res.body.error.code, 'REGISTRATION_DISABLED');
});
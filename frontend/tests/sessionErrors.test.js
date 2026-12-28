import test from 'node:test';
import assert from 'node:assert/strict';

import { sessionEndReason, sessionMessage, SESSION_MESSAGES } from '../src/services/sessionErrors.js';

const error = (code) => ({ code });

test('answers that mean "your login is over" give a reason', () => {
  assert.equal(sessionEndReason(error('TOKEN_EXPIRED'), true), 'expired');
  assert.equal(sessionEndReason(error('INVALID_TOKEN'), true), 'invalid');
  assert.equal(sessionEndReason(error('AUTH_REQUIRED'), true), 'invalid');
  assert.equal(sessionEndReason(error('TENANT_MISMATCH'), true), 'other-company');
  assert.equal(sessionEndReason(error('ACCOUNT_INACTIVE'), true), 'deactivated');
  assert.equal(sessionEndReason(error('NO_ROLE'), true), 'no-role');
});

test('a request without a token never ends a session (a wrong password is just a wrong password)', () => {
  for (const code of ['TOKEN_EXPIRED', 'INVALID_TOKEN', 'ACCOUNT_INACTIVE', 'NO_ROLE', 'TENANT_MISMATCH']) {
    assert.equal(sessionEndReason(error(code), false), null);
  }
});

test('other errors do not end a session', () => {
  for (const code of ['FORBIDDEN', 'INVALID_CREDENTIALS', 'VALIDATION_ERROR', 'NETWORK_ERROR', 'TENANT_SUSPENDED', 'UNKNOWN_ERROR', undefined]) {
    assert.equal(sessionEndReason(error(code), true), null, `code ${code}`);
  }
  assert.equal(sessionEndReason(null, true), null);
  assert.equal(sessionEndReason(undefined, true), null);
});

test('every reason has a message for the login page, and unknown reasons have none', () => {
  for (const reason of ['expired', 'invalid', 'other-company', 'deactivated', 'no-role']) {
    assert.ok(sessionMessage(reason), `missing message for ${reason}`);
  }
  assert.equal(Object.keys(SESSION_MESSAGES).length, 5);
  assert.equal(sessionMessage(null), null);
  assert.equal(sessionMessage('made-up'), null);
});
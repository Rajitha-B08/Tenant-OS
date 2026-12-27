import test from 'node:test';
import assert from 'node:assert/strict';

import { toFormError } from '../src/utils/authErrors.js';

const apiError = (code, extra = {}) => Object.assign(new Error('server message'), { code, ...extra });

test('a taken email becomes an error on the email field', () => {
  const error = toFormError(apiError('EMAIL_ALREADY_EXISTS'));
  assert.match(error.fieldErrors.email, /already exists/);
  assert.deepEqual(Object.keys(error.fieldErrors), ['email']);
});

test('server validation details become field errors with friendly wording', () => {
  const error = toFormError(apiError('VALIDATION_ERROR', {
    details: [
      { field: 'email', issue: 'invalid_format' },
      { field: 'name', issue: 'required' },
      { field: 'password', issue: 'must be at least 8 characters' },
    ],
  }));
  assert.match(error.fieldErrors.email, /valid email/);
  assert.equal(error.fieldErrors.name, 'This field is required.');
  assert.equal(error.fieldErrors.password, 'must be at least 8 characters');
});

test('validation errors without details keep the server message and have no field errors', () => {
  const error = toFormError(apiError('VALIDATION_ERROR'));
  assert.equal(error.message, 'server message');
  assert.equal(error.fieldErrors, undefined);
});

test('wrong credentials never say which part was wrong', () => {
  const error = toFormError(apiError('INVALID_CREDENTIALS'));
  assert.equal(error.message, 'Email or password is incorrect.');
  assert.equal(error.fieldErrors, undefined);
});

test('account problems get clear messages', () => {
  assert.match(toFormError(apiError('ACCOUNT_INACTIVE')).message, /deactivated/);
  assert.match(toFormError(apiError('NO_ROLE')).message, /no role/);
  assert.match(toFormError(apiError('FORBIDDEN')).message, /permission/);
});

test('other errors keep their own message (tenant, network and registration-disabled messages are already worded)', () => {
  for (const code of ['REGISTRATION_DISABLED', 'TENANT_SUSPENDED', 'NETWORK_ERROR', 'UNKNOWN_ERROR']) {
    const error = toFormError(apiError(code));
    assert.equal(error.message, 'server message');
    assert.equal(error.fieldErrors, undefined);
  }
});

test('something that is not an error still produces a usable message', () => {
  assert.equal(toFormError(undefined).message, 'Something went wrong. Try again.');
  assert.equal(toFormError(null).message, 'Something went wrong. Try again.');
});
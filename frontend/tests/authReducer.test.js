import test from 'node:test';
import assert from 'node:assert/strict';

import { authReducer, initialAuthState } from '../src/context/authReducer.js';

const USER = { id: 'u1', name: 'Vic', role: 'Viewer', permissions: ['dashboard:view'] };

test('with no saved token the app starts signed out', () => {
  assert.deepEqual(initialAuthState(null), { token: null, user: null, status: 'unauthenticated', signOutReason: null });
  assert.equal(initialAuthState('').status, 'unauthenticated');
});

test('with a saved token the app starts by checking it', () => {
  const state = initialAuthState('abc');
  assert.equal(state.status, 'loading');
  assert.equal(state.token, 'abc');
  assert.equal(state.user, null);
});

test('a saved token that checks out signs the person in', () => {
  const state = authReducer(initialAuthState('abc'), { type: 'SESSION_LOADED', user: USER });
  assert.equal(state.status, 'authenticated');
  assert.equal(state.user, USER);
  assert.equal(state.token, 'abc');
});

test('an unreachable server leaves the person signed out but keeps the token for a later try', () => {
  const state = authReducer(initialAuthState('abc'), { type: 'SESSION_UNAVAILABLE' });
  assert.equal(state.status, 'unauthenticated');
  assert.equal(state.user, null);
  assert.equal(state.token, 'abc');
});

test('signing in stores the token and user and clears any old notice', () => {
  const ended = authReducer(initialAuthState('old'), { type: 'SIGNED_OUT', reason: 'expired' });
  const state = authReducer(ended, { type: 'SIGNED_IN', token: 'new', user: USER });
  assert.deepEqual(state, { token: 'new', user: USER, status: 'authenticated', signOutReason: null });
});

test('signing out removes everything and remembers why', () => {
  const signedIn = authReducer(initialAuthState(null), { type: 'SIGNED_IN', token: 't', user: USER });
  assert.deepEqual(authReducer(signedIn, { type: 'SIGNED_OUT', reason: 'expired' }), {
    token: null, user: null, status: 'unauthenticated', signOutReason: 'expired',
  });
  assert.equal(authReducer(signedIn, { type: 'SIGNED_OUT' }).signOutReason, null);
});

test('a failed sign-in attempt clears the old notice, and only that', () => {
  const ended = authReducer(initialAuthState(null), { type: 'SIGNED_OUT', reason: 'expired' });
  const cleared = authReducer(ended, { type: 'REASON_CLEARED' });
  assert.equal(cleared.signOutReason, null);
  assert.equal(cleared.status, 'unauthenticated');

  const same = authReducer(cleared, { type: 'REASON_CLEARED' });
  assert.equal(same, cleared, 'nothing to clear: the same state object is returned');
});

test('unknown actions change nothing', () => {
  const state = initialAuthState('abc');
  assert.equal(authReducer(state, { type: 'SOMETHING_ELSE' }), state);
});
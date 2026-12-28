import test from 'node:test';
import assert from 'node:assert/strict';

import { createRequest, ApiError } from '../src/services/createRequest.js';

// A fake client: records what it was asked and answers (or fails) as told.
function fakeClient(outcome) {
  const calls = [];
  return {
    calls,
    request: async (config) => {
      calls.push(config);
      if (outcome instanceof Error || outcome?.response || outcome?.request) throw outcome;
      return outcome;
    },
  };
}

const ok = (data) => ({ status: 200, data: { success: true, data, requestId: 'req_1' } });
const serverError = (status, code, message, details) => ({
  response: { status, data: { success: false, error: { code, message, details }, requestId: 'req_1' } },
});

test('requestData returns the data part of the platform response', async () => {
  const { requestData } = createRequest(fakeClient(ok({ user: { id: '1' } })));
  assert.deepEqual(await requestData('/auth/me'), { user: { id: '1' } });
});

test('request returns the whole response, including the request id', async () => {
  const { request } = createRequest(fakeClient(ok({ a: 1 })));
  const envelope = await request('/x');
  assert.equal(envelope.requestId, 'req_1');
  assert.deepEqual(envelope.data, { a: 1 });
});

test('the path, method and body are passed on', async () => {
  const client = fakeClient(ok({}));
  await createRequest(client).request('/auth/login', { method: 'POST', body: { email: 'a@b.co' } });
  assert.equal(client.calls[0].url, '/auth/login');
  assert.equal(client.calls[0].method, 'POST');
  assert.deepEqual(client.calls[0].data, { email: 'a@b.co' });
});

test('a GET without a body sends no body', async () => {
  const client = fakeClient(ok({}));
  await createRequest(client).request('/auth/me');
  assert.equal(client.calls[0].method, 'GET');
  assert.equal('data' in client.calls[0], false);
});

test('the login token is sent as a bearer header, and only when there is one', async () => {
  const withToken = fakeClient(ok({}));
  await createRequest(withToken).request('/auth/me', { token: 'abc.def.ghi' });
  assert.deepEqual(withToken.calls[0].headers, { Authorization: 'Bearer abc.def.ghi' });

  const without = fakeClient(ok({}));
  await createRequest(without).request('/auth/login', { method: 'POST', body: {} });
  assert.equal('headers' in without.calls[0], false);
});

test('a server error becomes an ApiError with its status, code, message and details', async () => {
  const details = [{ field: 'email', issue: 'invalid_format' }];
  const { request } = createRequest(fakeClient(serverError(400, 'VALIDATION_ERROR', 'Invalid registration data', details)));

  await assert.rejects(request('/auth/register'), (err) => {
    assert.ok(err instanceof ApiError);
    assert.equal(err.status, 400);
    assert.equal(err.code, 'VALIDATION_ERROR');
    assert.equal(err.message, 'Invalid registration data');
    assert.deepEqual(err.details, details);
    assert.equal(err.retryable, false);
    return true;
  });
});

test('tenant problems get the friendly wording, whatever the server said', async () => {
  const { request } = createRequest(fakeClient(serverError(403, 'TENANT_SUSPENDED', 'raw server text')));
  await assert.rejects(request('/auth/login'), (err) => {
    assert.equal(err.code, 'TENANT_SUSPENDED');
    assert.match(err.message, /suspended/i);
    assert.doesNotMatch(err.message, /raw server text/);
    return true;
  });
});

test('server failures (5xx) are marked as worth retrying', async () => {
  const { request } = createRequest(fakeClient(serverError(500, 'INTERNAL_SERVER_ERROR', 'Something went wrong')));
  await assert.rejects(request('/x'), (err) => err.status === 500 && err.retryable === true);
});

test('an unreachable server becomes NETWORK_ERROR with status 0', async () => {
  const { request } = createRequest(fakeClient({ request: {} })); // sent, no answer
  await assert.rejects(request('/x'), (err) => {
    assert.ok(err instanceof ApiError);
    assert.equal(err.code, 'NETWORK_ERROR');
    assert.equal(err.status, 0);
    assert.equal(err.retryable, true);
    return true;
  });
});

test('anything else becomes UNKNOWN_ERROR with a safe message', async () => {
  const { request } = createRequest(fakeClient(new TypeError('x is not a function')));
  await assert.rejects(request('/x'), (err) => {
    assert.equal(err.code, 'UNKNOWN_ERROR');
    assert.doesNotMatch(err.message, /not a function/);
    return true;
  });
});

test('a cancelled request is passed through, not turned into an error message', async () => {
  const cancelled = Object.assign(new Error('canceled'), { code: 'ERR_CANCELED', name: 'CanceledError' });
  const { request } = createRequest(fakeClient(cancelled));
  await assert.rejects(request('/x'), (err) => err === cancelled);
});

test('an answer that is not the platform response is rejected', async () => {
  for (const bad of [{ status: 200, data: '<html>proxy page</html>' }, { status: 200, data: {} }, { status: 200, data: { success: false } }, { status: 200 }]) {
    const { request } = createRequest(fakeClient(bad));
    await assert.rejects(request('/x'), (err) => err instanceof ApiError && err.code === 'BAD_RESPONSE');
  }
});

// ---------- ending a login ----------
const withHandler = (outcome) => {
  const client = fakeClient(outcome);
  const api = createRequest(client);
  const heard = [];
  api.setUnauthorizedHandler((reason, error) => heard.push({ reason, code: error.code }));
  return { api, heard };
};

test('an expired or foreign token on a request that carried one tells the handler why', async () => {
  for (const [status, code, reason] of [
    [401, 'TOKEN_EXPIRED', 'expired'],
    [401, 'INVALID_TOKEN', 'invalid'],
    [403, 'TENANT_MISMATCH', 'other-company'],
    [403, 'ACCOUNT_INACTIVE', 'deactivated'],
  ]) {
    const { api, heard } = withHandler(serverError(status, code, 'x'));
    await assert.rejects(api.request('/auth/me', { token: 't' }), (err) => err.code === code);
    assert.deepEqual(heard, [{ reason, code }]);
  }
});

test('the same answers to a request WITHOUT a token do not end anything', async () => {
  const { api, heard } = withHandler(serverError(403, 'ACCOUNT_INACTIVE', 'x'));
  await assert.rejects(api.request('/auth/login', { method: 'POST', body: {} }));
  assert.deepEqual(heard, []);
});

test('ordinary failures do not end a login', async () => {
  for (const [status, code] of [[403, 'FORBIDDEN'], [401, 'INVALID_CREDENTIALS'], [400, 'VALIDATION_ERROR'], [500, 'INTERNAL_SERVER_ERROR']]) {
    const { api, heard } = withHandler(serverError(status, code, 'x'));
    await assert.rejects(api.request('/x', { token: 't' }));
    assert.deepEqual(heard, [], code);
  }
});

test('a handler that crashes never hides the real error', async () => {
  const api = createRequest(fakeClient(serverError(401, 'TOKEN_EXPIRED', 'x')));
  api.setUnauthorizedHandler(() => { throw new Error('handler bug'); });
  await assert.rejects(api.request('/x', { token: 't' }), (err) => err instanceof ApiError && err.code === 'TOKEN_EXPIRED');
});

test('the handler can be removed', async () => {
  const { api, heard } = withHandler(serverError(401, 'TOKEN_EXPIRED', 'x'));
  api.setUnauthorizedHandler(null);
  await assert.rejects(api.request('/x', { token: 't' }));
  assert.deepEqual(heard, []);
});
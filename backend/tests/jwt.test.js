import './helpers/setup-env.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';

import { generateToken, verifyToken, ALGORITHM, ISSUER } from '../src/utils/jwt.js';

const SECRET = process.env.JWT_SECRET;
const USER = { _id: '665f1c2e9b1e8a0012a4c111', tenantId: `tn_${'a1'.repeat(12)}` };

test('a token carries identity only: sub, tenantId, role, issuer and an expiry', () => {
  const claims = jwt.decode(generateToken(USER, 'Viewer'));
  assert.equal(claims.sub, USER._id);
  assert.equal(claims.tenantId, USER.tenantId);
  assert.equal(claims.role, 'Viewer');
  assert.equal(claims.iss, ISSUER);
  assert.ok(claims.exp > claims.iat, 'token must expire');
  assert.deepEqual(Object.keys(claims).sort(), ['exp', 'iat', 'iss', 'role', 'sub', 'tenantId']);
});

test('a token is signed with the pinned algorithm', () => {
  const [header] = generateToken(USER, 'Viewer').split('.');
  assert.equal(JSON.parse(Buffer.from(header, 'base64url')).alg, ALGORITHM);
});

test('a fresh token verifies', () => {
  const payload = verifyToken(generateToken(USER, 'Viewer'));
  assert.equal(payload.sub, USER._id);
});

test('a token signed with another secret is rejected', () => {
  const forged = jwt.sign({ tenantId: USER.tenantId }, 'another-secret'.padEnd(48, 'y'), {
    algorithm: ALGORITHM, issuer: ISSUER, subject: USER._id, expiresIn: '1h',
  });
  assert.throws(() => verifyToken(forged), (err) => err.name === 'JsonWebTokenError');
});

test('an expired token is rejected as expired', () => {
  const expired = jwt.sign({ tenantId: USER.tenantId }, SECRET, {
    algorithm: ALGORITHM, issuer: ISSUER, subject: USER._id, expiresIn: -10,
  });
  assert.throws(() => verifyToken(expired), (err) => err.name === 'TokenExpiredError');
});

test('a token signed with a different HMAC algorithm is rejected, even with the right secret', () => {
  const other = jwt.sign({ tenantId: USER.tenantId }, SECRET, {
    algorithm: 'HS512', issuer: ISSUER, subject: USER._id, expiresIn: '1h',
  });
  assert.throws(() => verifyToken(other), (err) => err.name === 'JsonWebTokenError');
});

test('a token from another issuer is rejected', () => {
  const foreign = jwt.sign({ tenantId: USER.tenantId }, SECRET, {
    algorithm: ALGORITHM, issuer: 'someone-else', subject: USER._id, expiresIn: '1h',
  });
  assert.throws(() => verifyToken(foreign), (err) => err.name === 'JsonWebTokenError');
});

test('a token with algorithm "none" is rejected', () => {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const unsigned = `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ sub: USER._id, tenantId: USER.tenantId, iss: ISSUER })}.`;
  assert.throws(() => verifyToken(unsigned), (err) => err.name === 'JsonWebTokenError');
});

test('garbage is rejected', () => {
  for (const junk of ['', 'abc', 'a.b.c', 'Bearer x']) {
    assert.throws(() => verifyToken(junk), (err) => err.name === 'JsonWebTokenError');
  }
});
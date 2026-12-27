import { sendError } from '../utils/apiResponse.js';
import { MAX_PASSWORD_BYTES } from '../utils/password.js';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const OBJECT_ID = /^[a-f\d]{24}$/i;

export function validateCreateUser(req, res, next) {
  const body = req.body || {};
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = body.password;
  const roleId = body.roleId;
  const details = [];

  if (name.length < 2 || name.length > 100) {
    details.push({ field: 'name', issue: 'must be 2-100 characters' });
  }
  if (email.length > 254 || !EMAIL_REGEX.test(email)) {
    details.push({ field: 'email', issue: 'must be a valid email address' });
  }
  if (typeof password !== 'string' || password.length < 8) {
    details.push({ field: 'password', issue: 'must be at least 8 characters' });
  } else if (Buffer.byteLength(password, 'utf8') > MAX_PASSWORD_BYTES) {
    details.push({ field: 'password', issue: `must not exceed ${MAX_PASSWORD_BYTES} bytes` });
  }
  if (typeof roleId !== 'string' || !OBJECT_ID.test(roleId)) {
    details.push({ field: 'roleId', issue: 'must be a valid role ID' });
  }

  if (details.length) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid employee details', details);
  }

  // Whitelist accepted fields. The client cannot choose tenantId, status or permissions.
  req.body = { name, email, password, roleId };
  return next();
}

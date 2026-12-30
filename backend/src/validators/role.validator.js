import { sendError } from '../utils/apiResponse.js';
import { isValidPermission } from '../config/permissions.js';

const OBJECT_ID = /^[a-f\d]{24}$/i;
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;
const NAME_MIN = 2;
const NAME_MAX = 50;
const DESCRIPTION_MAX = 200;
const MAX_UNKNOWN_SHOWN = 10;

function checkName(value, details) {
  const name = typeof value === 'string' ? value.trim() : '';
  if (!name) {
    details.push({ field: 'name', issue: 'required' });
  } else if (name.length < NAME_MIN || name.length > NAME_MAX) {
    details.push({ field: 'name', issue: `must be ${NAME_MIN}-${NAME_MAX} characters` });
  } else if (CONTROL_CHARACTERS.test(name)) {
    details.push({ field: 'name', issue: 'contains characters that are not allowed' });
  }
  return name;
}

function checkDescription(value, details) {
  if (typeof value !== 'string') {
    details.push({ field: 'description', issue: 'must be text' });
    return '';
  }
  const description = value.trim();
  if (description.length > DESCRIPTION_MAX) {
    details.push({ field: 'description', issue: `must be at most ${DESCRIPTION_MAX} characters` });
  } else if (CONTROL_CHARACTERS.test(description)) {
    details.push({ field: 'description', issue: 'contains characters that are not allowed' });
  }
  return description;
}

// Returns the permission keys without duplicates. Unknown keys are reported.
function checkPermissions(value, details) {
  if (!Array.isArray(value) || value.some((key) => typeof key !== 'string')) {
    details.push({ field: 'permissions', issue: 'must be a list of permission keys' });
    return [];
  }
  const unknown = [...new Set(value.filter((key) => !isValidPermission(key)))];
  if (unknown.length > 0) {
    details.push({
      field: 'permissions',
      issue: `unknown permission: ${unknown.slice(0, MAX_UNKNOWN_SHOWN).join(', ')}`,
    });
  }
  return [...new Set(value)];
}

const reject = (res, details, message) => sendError(res, 400, 'VALIDATION_ERROR', message, details);

export function validateAssignRole(req, res, next) {
  const details = [];
  if (!OBJECT_ID.test(String(req.params.id || ''))) {
    details.push({ field: 'id', issue: 'invalid_format' });
  }
  const roleId = req.body && req.body.roleId;
  if (typeof roleId !== 'string' || !OBJECT_ID.test(roleId)) {
    details.push({ field: 'roleId', issue: roleId ? 'invalid_format' : 'required' });
  }
  if (details.length > 0) return reject(res, details, 'Invalid role assignment data');
  req.body = { roleId }; // whitelist
  return next();
}

// POST /roles: name and permissions are required, description is optional.
export function validateCreateRole(req, res, next) {
  const body = req.body || {};
  const details = [];

  const name = checkName(body.name, details);
  const permissions = checkPermissions(body.permissions, details);
  const description = body.description === undefined ? '' : checkDescription(body.description, details);

  if (details.length > 0) return reject(res, details, 'Invalid role data');
  req.body = { name, description, permissions }; // whitelist: isSystem, tenantId and the like are dropped
  return next();
}

// PUT /roles/:id: send any of name, description and permissions; at least one.
export function validateUpdateRole(req, res, next) {
  const body = req.body || {};
  const details = [];

  if (!OBJECT_ID.test(String(req.params.id || ''))) {
    details.push({ field: 'id', issue: 'invalid_format' });
  }

  const changes = {};
  if (body.name !== undefined) changes.name = checkName(body.name, details);
  if (body.description !== undefined) changes.description = checkDescription(body.description, details);
  if (body.permissions !== undefined) changes.permissions = checkPermissions(body.permissions, details);

  if (Object.keys(changes).length === 0 && details.length === 0) {
    details.push({ field: 'body', issue: 'send at least one of name, description or permissions' });
  }

  if (details.length > 0) return reject(res, details, 'Invalid role data');
  req.body = changes;
  return next();
}

export function validateRoleIdParam(req, res, next) {
  if (!OBJECT_ID.test(String(req.params.id || ''))) {
    return reject(res, [{ field: 'id', issue: 'invalid_format' }], 'Invalid role id');
  }
  return next();
}
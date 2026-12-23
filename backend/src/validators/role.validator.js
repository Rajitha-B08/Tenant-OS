import { sendError } from '../utils/apiResponse.js';

const OBJECT_ID = /^[a-f\d]{24}$/i;

export function validateAssignRole(req, res, next) {
  const details = [];

  if (!OBJECT_ID.test(String(req.params.id || ''))) {
    details.push({ field: 'id', issue: 'invalid_format' });
  }

  const roleId = req.body && req.body.roleId;

  if (typeof roleId !== 'string' || !OBJECT_ID.test(roleId)) {
    details.push({
      field: 'roleId',
      issue: roleId ? 'invalid_format' : 'required'
    });
  }

  if (details.length > 0) {
    return sendError(
      res,
      400,
      'VALIDATION_ERROR',
      'Invalid role assignment data',
      details
    );
  }

  req.body = { roleId };

  return next();
}
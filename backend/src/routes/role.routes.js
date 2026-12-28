import express from 'express';
import { authenticate } from '../middleware/auth.middleware.js';
import { requirePermission } from '../middleware/permission.middleware.js';
import { validateAssignRole } from '../validators/role.validator.js';
import { validateCreateUser } from '../validators/users.validator.js';
import { listRoles, assignUserRole } from '../controllers/role.controller.js';
import { createUser, listUsers } from '../controllers/users.controller.js';
import { sendError } from '../utils/apiResponse.js';

function requireTenantAdmin(req, res, next) {
  if (req.user?.role !== 'Admin') {
    return sendError(res, 403, 'ADMIN_REQUIRED', 'Only a company Admin can create employee accounts');
  }
  return next();
}

export const roleRouter = express.Router();
roleRouter.get('/', authenticate, requirePermission('roles:read'), listRoles);

export const userRoleRouter = express.Router();
userRoleRouter.get('/', authenticate, requirePermission('users:read'), listUsers);
userRoleRouter.post('/', authenticate, requirePermission('users:invite'), requireTenantAdmin, validateCreateUser, createUser);
userRoleRouter.put(
  '/:id/role',
  authenticate,
  requirePermission('roles:assign'),
  validateAssignRole,
  assignUserRole
);

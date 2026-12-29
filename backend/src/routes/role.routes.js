import express from 'express';
import { authenticate } from '../middleware/auth.middleware.js';
import { requirePermission } from '../middleware/permission.middleware.js';
import {
  validateAssignRole,
  validateCreateRole,
  validateUpdateRole,
  validateRoleIdParam,
} from '../validators/role.validator.js';
import { validateCreateUser } from '../validators/users.validator.js';
import {
  listRoles,
  listPermissions,
  createRole,
  updateRole,
  deleteRole,
  assignUserRole,
} from '../controllers/role.controller.js';
import { createUser, listUsers } from '../controllers/users.controller.js';
import { sendError } from '../utils/apiResponse.js';

function requireTenantAdmin(req, res, next) {
  if (req.user?.role !== 'Admin') {
    return sendError(res, 403, 'ADMIN_REQUIRED', 'Only a company Admin can create employee accounts');
  }
  return next();
}

// Mounted at /api/v1/roles
export const roleRouter = express.Router();
roleRouter.get('/', authenticate, requirePermission('roles:read'), listRoles);
roleRouter.post('/', authenticate, requirePermission('roles:create'), validateCreateRole, createRole);
roleRouter.put('/:id', authenticate, requirePermission('roles:update'), validateUpdateRole, updateRole);
roleRouter.delete('/:id', authenticate, requirePermission('roles:delete'), validateRoleIdParam, deleteRole);

// Mounted at /api/v1/permissions
export const permissionRouter = express.Router();
permissionRouter.get('/', authenticate, requirePermission('roles:read'), listPermissions);

// Mounted at /api/v1/users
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
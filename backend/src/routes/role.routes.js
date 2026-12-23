import express from 'express';
import { authenticate } from '../middleware/auth.middleware.js';
import { requirePermission } from '../middleware/permission.middleware.js';
import { validateAssignRole } from '../validators/role.validator.js';
import { listRoles, assignUserRole } from '../controllers/role.controller.js';

export const roleRouter = express.Router();
roleRouter.get('/', authenticate, requirePermission('roles:read'), listRoles);

export const userRoleRouter = express.Router();
userRoleRouter.put(
  '/:id/role',
  authenticate,
  requirePermission('roles:assign'),
  validateAssignRole,
  assignUserRole
);
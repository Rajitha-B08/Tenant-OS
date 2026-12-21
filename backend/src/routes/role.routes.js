const express = require('express');
const { authenticate } = require('../middleware/auth.middleware');
const { requirePermission } = require('../middleware/permission.middleware');
const { validateAssignRole } = require('../validators/role.validator');
const { listRoles, assignUserRole } = require('../controllers/role.controller');

const roleRouter = express.Router();
roleRouter.get('/', authenticate, requirePermission('roles:read'), listRoles);

const userRoleRouter = express.Router();
userRoleRouter.put(
  '/:id/role',
  authenticate,
  requirePermission('roles:assign'),
  validateAssignRole,
  assignUserRole
);

module.exports = { roleRouter, userRoleRouter };
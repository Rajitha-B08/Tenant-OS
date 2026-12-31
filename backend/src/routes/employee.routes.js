import express from 'express';

import { authenticate } from '../middleware/auth.middleware.js';

import {
  requirePermission,
} from '../middleware/permission.middleware.js';

import {
  listEmployees,
} from '../controllers/employee.controller.js';

import {
  createInvitation,
} from '../controllers/invitation.controller.js';

const router = express.Router();

// GET /api/v1/users
router.get(
  '/',
  authenticate,
  requirePermission('users:read'),
  listEmployees
);

// POST /api/v1/users/invitations
router.post(
  '/invitations',
  authenticate,
  requirePermission('users:invite'),
  createInvitation
);

export default router;
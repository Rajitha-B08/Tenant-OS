
import express from 'express';
import { validateRegister, validateLogin } from '../validators/auth.validator.js';
import { register, login, me, bootstrapAdmin } from '../controllers/auth.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { requireSelfRegistration } from '../middleware/registrationPolicy.middleware.js';
import { requirePlatformKey } from '../middleware/platformAuth.middleware.js';

import {
  loginLimiter,
  registrationLimiter,
  bootstrapAdminLimiter,
} from '../middleware/authRateLimit.middleware.js';

const router = express.Router();

router.post(
  '/register',
  registrationLimiter,
  requireSelfRegistration,
  validateRegister,
  register
);

router.post(
  '/login',
  loginLimiter,
  validateLogin,
  login
);

router.get('/me', authenticate, me);

// Creates the tenant's first Admin. Protected by the platform key.
router.post(
  '/bootstrap-admin',
  bootstrapAdminLimiter,
  requirePlatformKey,
  validateRegister,
  bootstrapAdmin
);

export default router;
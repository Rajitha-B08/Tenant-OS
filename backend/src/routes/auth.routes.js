import express from 'express';
import { validateRegister, validateLogin } from '../validators/auth.validator.js';
import { register, login, me, bootstrapAdmin } from '../controllers/auth.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { requireSelfRegistration } from '../middleware/registrationPolicy.middleware.js';
import { requirePlatformKey } from '../middleware/platformAuth.middleware.js';

const router = express.Router();

router.post('/register', requireSelfRegistration, validateRegister, register);
router.post('/login', validateLogin, login);
router.get('/me', authenticate, me);

// Creates a tenant's first Admin. Guarded by the platform key (X-Platform-Key), not by a user login.
router.post('/bootstrap-admin', requirePlatformKey, validateRegister, bootstrapAdmin);

export default router;
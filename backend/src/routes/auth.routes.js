import express from 'express';
import { validateRegister, validateLogin } from '../validators/auth.validator.js';
import { register, login, me } from '../controllers/auth.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { requireSelfRegistration } from '../middleware/registrationPolicy.middleware.js';

const router = express.Router();

router.post('/register', requireSelfRegistration, validateRegister, register);
router.post('/login', validateLogin, login);
router.get('/me', authenticate, me);

export default router;

/*
 * Mounted at /api/auth.
 */
const express = require('express');
const { validateRegister , validateLogin} = require('../validators/auth.validator');
const { register , login, me} = require('../controllers/auth.controller');
const { authenticate } = require('../middleware/auth.middleware');

const router = express.Router();

router.post('/register', validateRegister, register);
router.post('/login', validateLogin, login);
router.get('/me', authenticate, me);

module.exports = router;
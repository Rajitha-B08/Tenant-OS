/*
 * Mounted at /api/auth.
 */
const express = require('express');
const { validateRegister } = require('../validators/auth.validator');
const { register } = require('../controllers/auth.controller');

const router = express.Router();

router.post('/register', validateRegister, register);

module.exports = router;
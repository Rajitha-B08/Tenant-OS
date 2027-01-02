import { rateLimit } from 'express-rate-limit';
import { sendError } from '../utils/apiResponse.js';

const createLimiter = ({ windowMs, limit, message, skipSuccessfulRequests = false }) =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    skipSuccessfulRequests,
    handler: (req, res) =>
      sendError(res, 429, 'RATE_LIMIT_EXCEEDED', message),
  });

// Allow 10 failed login attempts in 15 minutes.
export const loginLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  message: 'Too many login attempts. Please try again after 15 minutes.',
});

// Allow 5 registration attempts per hour.
export const registrationLimiter = createLimiter({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  message: 'Too many registration attempts. Please try again later.',
});

// Allow 5 Admin bootstrap attempts in 15 minutes.
export const bootstrapAdminLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  message: 'Too many Admin creation attempts. Please try again later.',
});
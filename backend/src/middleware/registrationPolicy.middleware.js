import { config } from '../config/env.js';
import { sendError } from '../utils/apiResponse.js';

export function isSelfRegistrationAllowed(isProduction = config.isProduction) {
  const setting = String(process.env.ALLOW_SELF_REGISTRATION || '').trim().toLowerCase();
  if (setting === 'true') return true;
  if (setting === 'false') return false;
  return !isProduction;
}

export function requireSelfRegistration(req, res, next) {
  if (!isSelfRegistrationAllowed()) {
    return sendError(
      res,
      403,
      'REGISTRATION_DISABLED',
      'Self-registration is turned off. Ask a company administrator to invite you.'
    );
  }
  return next();
}
const REASONS = {
  TOKEN_EXPIRED: 'expired',
  INVALID_TOKEN: 'invalid',
  AUTH_REQUIRED: 'invalid',
  TENANT_MISMATCH: 'other-company',
  ACCOUNT_INACTIVE: 'deactivated',
  NO_ROLE: 'no-role',
};

export const SESSION_MESSAGES = {
  expired: 'Your session has expired. Please log in again.',
  invalid: 'Your session is no longer valid. Please log in again.',
  'other-company': 'That session belongs to a different company. Please log in again.',
  deactivated: 'This account has been deactivated. Contact your company administrator.',
  'no-role': 'Your account has no role yet. Contact your company administrator.',
};

/** The reason a session ended, or null when this error does not end it. */
export function sessionEndReason(error, hadToken) {
  if (!hadToken || !error) return null;
  return REASONS[error.code] ?? null;
}

export const sessionMessage = (reason) => SESSION_MESSAGES[reason] ?? null;
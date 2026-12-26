export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_BYTES = 72; // bcrypt ignores anything beyond 72 bytes

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const byteLength = (value) => new TextEncoder().encode(value).length;

export function validateName(value = '') {
  const name = value.trim();
  if (!name) return 'Enter your full name.';
  if (name.length < 2) return 'Your name must be at least 2 characters.';
  if (name.length > 100) return 'Your name must be 100 characters or fewer.';
  return '';
}

export function validateEmail(value = '') {
  const email = value.trim();
  if (!email) return 'Enter your email address.';
  if (email.length > 254 || !EMAIL_REGEX.test(email)) {
    return 'Enter a valid email address, like name@company.com.';
  }
  return '';
}

// Registration: enforce the full password rules.
export function validateNewPassword(value = '') {
  if (!value) return 'Create a password.';
  if (value.length < PASSWORD_MIN_LENGTH) {
    return `Use at least ${PASSWORD_MIN_LENGTH} characters.`;
  }
  if (byteLength(value) > PASSWORD_MAX_BYTES) {
    return 'That password is too long. Use 72 bytes or fewer.';
  }
  return '';
}

// Login: only check that something was entered. Never hint at password rules here.
export function validateLoginPassword(value = '') {
  return value ? '' : 'Enter your password.';
}

export function validateConfirmPassword(value = '', allValues = {}) {
  if (!value) return 'Re-enter your password.';
  if (value !== allValues.password) return "Passwords don't match.";
  return '';
}

export const loginValidators = {
  email: validateEmail,
  password: validateLoginPassword,
};

export const registerValidators = {
  name: validateName,
  email: validateEmail,
  password: validateNewPassword,
  confirmPassword: validateConfirmPassword,
};
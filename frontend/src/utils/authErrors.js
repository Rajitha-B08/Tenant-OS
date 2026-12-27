const FIELD_ISSUES = {
  'email.invalid_format': 'Enter a valid email address, like name@company.com.',
  required: 'This field is required.',
};

export function toFormError(err) {
  const formError = new Error(err?.message || 'Something went wrong. Try again.');

  switch (err?.code) {
    case 'EMAIL_ALREADY_EXISTS':
      formError.fieldErrors = {
        email: 'An account with this email already exists. Log in instead.',
      };
      break;

    case 'VALIDATION_ERROR':
      if (Array.isArray(err.details) && err.details.length > 0) {
        formError.fieldErrors = {};
        err.details.forEach(({ field, issue }) => {
          formError.fieldErrors[field] =
            FIELD_ISSUES[`${field}.${issue}`] || FIELD_ISSUES[issue] || issue;
        });
      }
      break;

    case 'INVALID_CREDENTIALS':
      formError.message = 'Email or password is incorrect.';
      break;

    case 'ACCOUNT_INACTIVE':
      formError.message = 'This account has been deactivated. Contact your company administrator.';
      break;

    case 'NO_ROLE':
      formError.message = 'Your account has no role yet. Contact your company administrator.';
      break;

    case 'FORBIDDEN':
      formError.message = "You don't have permission to do that.";
      break;

    default:
      break; // REGISTRATION_DISABLED, tenant and network errors already carry a good message
  }
  return formError;
}
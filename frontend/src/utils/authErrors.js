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
      formError.message =
        'This account has been deactivated. Contact your company administrator.';
      break;

    case 'TENANT_NOT_RESOLVED':
      formError.message =
        "We couldn't identify your company. Check the web address you're using.";
      break;

    case 'FORBIDDEN':
      formError.message = 
        "You don't have permission to do that.";
      break;

    default:
      break; // network errors and unexpected failures keep their own message
  }
  return formError;
}
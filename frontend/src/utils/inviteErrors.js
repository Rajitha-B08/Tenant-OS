const FORM_FIELDS = ["email", "roleId"];

const FRIENDLY_MESSAGES = {
  FORBIDDEN: "You do not have permission to invite employees.",
  TOO_MANY_REQUESTS: "Too many invitations in a short time. Please wait a moment and try again.",
  ROLE_NOT_FOUND:
    "That role no longer exists. Close this form and open it again to pick another role.",
};

// Turns an invitation API error into field errors and one message for the form
export function getInviteErrors(error) {
  const fieldErrors = {};

  if (error?.code === "VALIDATION_ERROR" && Array.isArray(error.details)) {
    error.details.forEach((detail) => {
      const text = detail?.message || detail?.issue;

      if (FORM_FIELDS.includes(detail?.field) && text) {
        fieldErrors[detail.field] = text;
      }
    });
  }

  if (Object.keys(fieldErrors).length > 0) {
    return { fieldErrors, message: "" };
  }

  return {
    fieldErrors,
    message: FRIENDLY_MESSAGES[error?.code] || error?.message || "Could not send the invitation.",
  };
}
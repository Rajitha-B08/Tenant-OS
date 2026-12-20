const FRIENDLY_MESSAGES = {
  TENANT_NOT_FOUND: "This workspace does not exist. Check the name and try again.",
  TENANT_SUSPENDED: "This workspace has been suspended. Please contact your administrator.",
  TENANT_NOT_READY: "This workspace is still being set up. Please try again in a few minutes.",
  INVALID_TENANT: "This is not a valid workspace name.",
  TENANT_REQUIRED: "No workspace was selected.",
  ORIGIN_NOT_ALLOWED: "This address is not allowed to use the server.",
  NETWORK_ERROR: "Cannot reach the server. Check your connection and try again.",
};

const FALLBACK_MESSAGE = "Something went wrong. Please try again.";

// Turns any axios error into one simple shape the UI can show
export function getApiError(error) {
  // The server answered with an error
  if (error?.response) {
    const { status, data } = error.response;
    const code = data?.error?.code || "REQUEST_ERROR";
    const message = FRIENDLY_MESSAGES[code] || data?.error?.message || FALLBACK_MESSAGE;

    return { status, code, message, retryable: status >= 500 };
  }

  // The request was sent but nothing came back (server down, no internet)
  if (error?.request) {
    return {
      status: null,
      code: "NETWORK_ERROR",
      message: FRIENDLY_MESSAGES.NETWORK_ERROR,
      retryable: true,
    };
  }

  return { status: null, code: "UNKNOWN_ERROR", message: FALLBACK_MESSAGE, retryable: false };
}
/*
 * One consistent error shape for the whole auth module
 * (see "Error handling requirements" in docs/authentication-requirements.md).
 */
function sendError(res, status, code, message, details) {
  const error = { code, message };
  if (details && details.length) error.details = details;
  return res.status(status).json({ success: false, error });
}

module.exports = { sendError };

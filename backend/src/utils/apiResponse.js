export function sendError(res, status, code, message, details) {
  const error = { code, message };
  if (details && details.length) error.details = details;
  return res.status(status).json({
    success: false,
    error,
    requestId: (res.req && res.req.id) || null,
  });
}
const requestIdOf = (res) => (res.req && res.req.id) || null;

export function sendSuccess(res, status, data) {
  return res.status(status).json({ success: true, data, requestId: requestIdOf(res) });
}

export function sendError(res, status, code, message, details) {
  const error = { code, message };
  if (details && details.length) error.details = details;
  return res.status(status).json({ success: false, error, requestId: requestIdOf(res) });
}
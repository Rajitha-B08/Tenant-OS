const DEFAULT_CODES = {
  400: "BAD_REQUEST",
  401: "UNAUTHORIZED",
  403: "FORBIDDEN",
  404: "NOT_FOUND",
  409: "CONFLICT",
  413: "PAYLOAD_TOO_LARGE",
  429: "TOO_MANY_REQUESTS",
};

// Must be registered last and must keep all four arguments
const errorHandler = (err, req, res, next) => {
  if (res.headersSent) {
    return next(err);
  }

  let statusCode = Number(err.statusCode || err.status) || 500;
  if (statusCode < 400 || statusCode > 599) {
    statusCode = 500;
  }

  let code;
  let message;

  if (err.message === "Origin not allowed by CORS") {
    statusCode = 403;
    code = "ORIGIN_NOT_ALLOWED";
    message = "Origin not allowed";
  } else if (err.type === "entity.parse.failed") {
    statusCode = 400;
    code = "INVALID_JSON";
    message = "Request body contains invalid JSON.";
  } else if (err.type === "entity.too.large") {
    statusCode = 413;
    code = "PAYLOAD_TOO_LARGE";
    message = "Request body is too large.";
  } else if (statusCode >= 500) {
    // Never show internal error details to the client
    statusCode = 500;
    code = "INTERNAL_SERVER_ERROR";
    message = "Something went wrong. Please try again later.";
  } else {
    code =
      typeof err.code === "string" && /^[A-Z_]+$/.test(err.code)
        ? err.code
        : DEFAULT_CODES[statusCode] || "REQUEST_ERROR";
    message = err.message || "Request could not be processed.";
  }

  // Full details are logged on the server only
  if (statusCode === 500 && process.env.NODE_ENV !== "test") {
    console.error(
      JSON.stringify({
        level: "error",
        requestId: req.id || null,
        method: req.method,
        path: req.path,
        message: err.message,
        stack: err.stack,
      })
    );
  }

  res.status(statusCode).json({
    success: false,
    error: { code, message },
    requestId: req.id || null,
  });
};

export default errorHandler;

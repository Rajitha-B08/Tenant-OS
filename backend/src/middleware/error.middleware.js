
const errorHandler = (err, req, res, next) => {
  console.error("Application Error:", err.message);

  if (res.headersSent) {
    return next(err);
  }

  let statusCode = err.statusCode || 500;
  let message = err.message || "Internal server error";

  if (message === "Origin not allowed by CORS") {
    statusCode = 403;
    message = "Origin not allowed";
  }

  res.status(statusCode).json({
    success: false,
    message,
    ...(process.env.NODE_ENV !== "production" && {
      stack: err.stack,
    }),
  });
};

export default errorHandler;


import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";

import requestId from "./middleware/requestId.js";
import notFound from "./middleware/notFound.middleware.js";
import errorHandler from "./middleware/error.middleware.js";
import healthRoutes from "./routes/health.routes.js";
import tenantRoutes from "./routes/tenant.routes.js";

const app = express();

// Give every request an ID first, so every log and error can use it
app.use(requestId);

// Allowed frontend origins
const allowedOrigins = process.env.CORS_ORIGIN
  ? process.env.CORS_ORIGIN.split(",").map(origin => origin.trim())
  : ["http://localhost:5173"];

// CORS configuration
app.use(
  cors({
    origin: (origin, callback) => {

      // Allow requests without an Origin header (curl, server-to-server)
      if (!origin) {
        return callback(null, true);
      }

      // Allow explicitly configured origins
      if (allowedOrigins.includes(origin)) {
        return callback(null, true);
      }

      // Allow localhost and tenant subdomains
      const isLocalhostOrigin =
        /^http:\/\/([a-z0-9-]+\.)*localhost:5173$/i.test(origin);

      if (isLocalhostOrigin) {
        return callback(null, true);
      }

      return callback(new Error("Origin not allowed by CORS"));
    },
    credentials: true,
  })
);

// Security middleware
app.use(helmet());

// Request logging (includes the request ID)
if (process.env.NODE_ENV !== "test") {
  morgan.token("id", (req) => req.id);
  app.use(morgan(":id :method :url :status :response-time ms"));
}

// Body parsing
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true, limit: "1mb" }));

// Root route
app.get("/", (req, res) => {
  res.status(200).json({
    success: true,
    message: "Welcome to TenantOS Backend API",
  });
});

// Health and readiness routes (/health, /ready, and /api/v1/health)
app.use(healthRoutes);
app.use("/api/v1", healthRoutes);
app.use("/api/v1/tenants", tenantRoutes);

// 404 handler, then the error handler. These must stay last.
app.use(notFound);
app.use(errorHandler);

export default app;

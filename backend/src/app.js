import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";

import requestId from "./middleware/requestId.js";
import notFound from "./middleware/notFound.middleware.js";
import errorHandler from "./middleware/error.middleware.js";
import healthRoutes from "./routes/health.routes.js";
import tenantRoutes from "./routes/tenant.routes.js";

import resolveTenant from "./middleware/tenantResolver.js";
import authRoutes from "./routes/auth.routes.js";
import { roleRouter, userRoleRouter } from "./routes/role.routes.js";
import employeeRoutes from "./routes/employee.routes.js";
import attendanceRoutes from "./routes/attendance.routes.js";
import progressRoutes from "./routes/progress.routes.js";

const app = express();

// Give every request an ID first, so every log and error can use it
app.use(requestId);

// Allowed frontend origins
const allowedOrigins = process.env.CORS_ORIGIN
  ? process.env.CORS_ORIGIN.split(",").map(origin => origin.trim())
  : ["http://localhost:5173"];

// CORS configuration. It runs before the tenant middleware, so browser
// preflight (OPTIONS) requests, which carry no X-Tenant header, are answered here.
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

      // Allow localhost and tenant subdomains, for example http://acme.localhost:5173
      const isLocalhostOrigin =
        /^http:\/\/([a-z0-9-]+\.)*localhost:5173$/i.test(origin);

      if (isLocalhostOrigin) {
        return callback(null, true);
      }

      return callback(new Error("Origin not allowed by CORS"));
    },
    credentials: true,
    methods: ["GET", "HEAD", "PUT", "PATCH", "POST", "DELETE"],
    allowedHeaders: ["Content-Type", "Authorization", "X-Tenant"],
    exposedHeaders: ["X-Request-Id"],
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

// Public routes: they never need X-Tenant
app.use(healthRoutes);
app.use("/api/v1", healthRoutes);

// Tenant routes (the platform route inside needs a platform key, not X-Tenant)
app.use("/api/v1/tenants", tenantRoutes);

// Role and user-role APIs: all shared middleware has run before tenant resolution.
app.use("/api/v1/roles", resolveTenant, roleRouter);
app.use("/api/v1/users", resolveTenant, employeeRoutes);
app.use("/api/v1/users", resolveTenant, userRoleRouter);
app.use("/api/v1/attendance", resolveTenant, attendanceRoutes);
app.use("/api/v1/progress", resolveTenant, progressRoutes);

// Authentication: the tenant is resolved first, then login/register/me run inside it
app.use("/api/v1/auth", resolveTenant, authRoutes);

// 404 handler, then the error handler. These must stay last.
app.use(notFound);
app.use(errorHandler);

export default app;

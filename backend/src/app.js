
import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";

const app = express();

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

// Request logging
if (process.env.NODE_ENV !== "test") {
  app.use(morgan("dev"));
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

// Health check route
app.get("/api/v1/health", (req, res) => {
  res.status(200).json({
    success: true,
    message: "TenantOS backend is running successfully",
    data: {
      service: "tenantos-backend",
      environment: process.env.NODE_ENV || "development",
      timestamp: new Date().toISOString(),
    },
  });
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: `Route not found: ${req.originalUrl}`,
  });
});

// Error handler
app.use((err, req, res, next) => {
  console.error("Application error:", err.message);

  const isCorsError = err.message === "Origin not allowed by CORS";

  res.status(isCorsError ? 403 : 500).json({
    success: false,
    message: isCorsError
      ? "Origin not allowed"
      : "Internal server error",
  });
});

// IMPORTANT: Export the Express application
export default app;


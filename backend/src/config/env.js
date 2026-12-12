import "dotenv/config";

const allowedEnvironments = [
  "development",
  "production",
  "test"
];

const NODE_ENV = process.env.NODE_ENV || "development";

if (!allowedEnvironments.includes(NODE_ENV)) {
  throw new Error(
    `Invalid NODE_ENV: ${NODE_ENV}`
  );
}

const PORT = Number(process.env.PORT || 5050);

if (
  !Number.isInteger(PORT) ||
  PORT < 1 ||
  PORT > 65535
) {
  throw new Error("Invalid PORT configuration");
}

const CORS_ORIGIN =
  process.env.CORS_ORIGIN || "http://localhost:3000";

export const config = Object.freeze({
  nodeEnv: NODE_ENV,
  port: PORT,
  corsOrigin: CORS_ORIGIN,
  isProduction: NODE_ENV === "production",
  isDevelopment: NODE_ENV === "development",
  isTest: NODE_ENV === "test"
});

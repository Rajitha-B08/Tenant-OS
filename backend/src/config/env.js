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

// Master registry database. Required in production, local default elsewhere.
const MASTER_MONGODB_URI =
  process.env.MASTER_MONGODB_URI ||
  (NODE_ENV === "production"
    ? ""
    : "mongodb://127.0.0.1:27017/tenantos_master");

if (!MASTER_MONGODB_URI) {
  throw new Error("MASTER_MONGODB_URI is required in production");
}

// The URI is not printed in the error because it can contain a password
if (!/^mongodb(\+srv)?:\/\//.test(MASTER_MONGODB_URI)) {
  throw new Error(
    "MASTER_MONGODB_URI must start with mongodb:// or mongodb+srv://"
  );
}

// Key for platform-level actions such as creating tenants.
// Empty means those endpoints stay switched off. The key itself is never printed.
const PLATFORM_ADMIN_KEY = process.env.PLATFORM_ADMIN_KEY || "";

if (PLATFORM_ADMIN_KEY && PLATFORM_ADMIN_KEY.length < 32) {
  throw new Error("PLATFORM_ADMIN_KEY must be at least 32 characters long");
}

// Secret used to sign login tokens. There is no default value on purpose:
// it is required in production, and must be long enough wherever it is set.
const JWT_SECRET = process.env.JWT_SECRET || "";

if (NODE_ENV === "production" && !JWT_SECRET) {
  throw new Error("JWT_SECRET is required in production");
}

if (JWT_SECRET && JWT_SECRET.length < 32) {
  throw new Error("JWT_SECRET must be at least 32 characters long");
}

// How long a login token stays valid, for example 15m, 1h or 7d
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || "15m";

if (!/^\d+[smhd]$/.test(JWT_EXPIRES_IN)) {
  throw new Error("JWT_EXPIRES_IN must look like 15m, 1h or 7d");
}

export const config = Object.freeze({
  nodeEnv: NODE_ENV,
  port: PORT,
  corsOrigin: CORS_ORIGIN,
  masterMongoUri: MASTER_MONGODB_URI,
  platformAdminKey: PLATFORM_ADMIN_KEY,
  jwtSecret: JWT_SECRET,
  jwtExpiresIn: JWT_EXPIRES_IN,
  isProduction: NODE_ENV === "production",
  isDevelopment: NODE_ENV === "development",
  isTest: NODE_ENV === "test"
});

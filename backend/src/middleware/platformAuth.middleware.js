import { createHash, timingSafeEqual } from "node:crypto";
import { config } from "../config/env.js";

const sha256 = (value) => createHash("sha256").update(value).digest();

const httpError = (statusCode, code, message) =>
  Object.assign(new Error(message), { statusCode, code, expose: true });

// Protects platform-level routes (such as creating tenants) with a secret key.
// This is a temporary guard until role-based access control is added.
// If no key is configured the routes stay switched off.
export const requirePlatformKey = (req, res, next) => {
  const expected = config.platformAdminKey;

  if (!expected) {
    return next(
      httpError(
        503,
        "PLATFORM_AUTH_NOT_CONFIGURED",
        "Platform administration is not configured."
      )
    );
  }

  const provided = req.get("x-platform-key");

  if (typeof provided !== "string" || provided.length === 0) {
    return next(httpError(401, "UNAUTHORIZED", "Platform key is required."));
  }

  // Comparing hashes keeps the comparison time constant
  if (!timingSafeEqual(sha256(provided), sha256(expected))) {
    return next(httpError(401, "UNAUTHORIZED", "Invalid platform key."));
  }

  next();
};

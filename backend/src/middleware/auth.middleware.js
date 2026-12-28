import { verifyJwt, JwtError } from "../utils/jwt.js";

const extractBearerToken = (authorizationHeader) => {
  if (typeof authorizationHeader !== "string") {
    return null;
  }
  const match = authorizationHeader.match(/^Bearer\s+(\S+)$/i);
  return match ? match[1] : null;
};

/**
 * Verifies a Bearer JWT and attaches a frozen req.auth context.
 * Enforces tenant binding against req.tenant.tenantId when present.
 */
export const requireAuth = (options = {}) => (req, res, next) => {
  const authHeader = req.get?.("authorization") ?? req.headers?.authorization;
  const token = extractBearerToken(authHeader);

  if (!token) {
    return res.status(401).json({
      success: false,
      error: {
        code: "AUTH_REQUIRED",
        message: "Authorization Bearer token is required.",
      },
      requestId: req.id || null,
    });
  }

  let claims;
  try {
    claims = verifyJwt(token, options);
  } catch (err) {
    const statusCode = err instanceof JwtError ? err.statusCode : 401;
    const code = err instanceof JwtError ? err.code : "INVALID_TOKEN";
    const message =
      err instanceof JwtError ? err.message : "Authentication failed.";

    return res.status(statusCode).json({
      success: false,
      error: { code, message },
      requestId: req.id || null,
    });
  }

  const resolvedTenantId = req.tenant?.tenantId;
  if (resolvedTenantId && claims.tid !== resolvedTenantId) {
    return res.status(403).json({
      success: false,
      error: {
        code: "TENANT_MISMATCH",
        message: "Token tenant does not match the active workspace.",
      },
      requestId: req.id || null,
    });
  }

  req.auth = Object.freeze({
    userId: claims.sub,
    tenantId: claims.tid,
    roles: Array.isArray(claims.roles) ? Object.freeze([...claims.roles]) : Object.freeze([]),
    issuedAt: claims.iat,
    expiresAt: claims.exp,
  });

  return next();
};

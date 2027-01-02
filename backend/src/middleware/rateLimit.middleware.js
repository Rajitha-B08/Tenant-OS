/**
 * Dependency-free fixed-window rate limiter for Express middleware chains.
 * Keys by tenant + client IP by default so one noisy tenant cannot starve others.
 */
export const createRateLimiter = ({
  windowMs = 60_000,
  maxRequests = 60,
  keyPrefix = "rl",
  keyGenerator,
  code = "RATE_LIMIT_EXCEEDED",
  message = "Too many requests. Please try again later.",
} = {}) => {
  if (!Number.isFinite(windowMs) || windowMs <= 0) {
    throw new Error("windowMs must be a positive number.");
  }
  if (!Number.isFinite(maxRequests) || maxRequests <= 0) {
    throw new Error("maxRequests must be a positive number.");
  }

  const buckets = new Map();

  const defaultKey = (req) => {
    const tenantId = req.tenant?.tenantId || "global";
    const ip =
      req.ip ||
      req.socket?.remoteAddress ||
      req.headers?.["x-forwarded-for"] ||
      "unknown";
    return `${keyPrefix}:${tenantId}:${ip}`;
  };

  const resolveKey = typeof keyGenerator === "function" ? keyGenerator : defaultKey;

  const middleware = (req, res, next) => {
    const now = Date.now();
    const key = String(resolveKey(req));

    let entry = buckets.get(key);
    if (!entry || now >= entry.resetAt) {
      entry = { count: 0, resetAt: now + windowMs };
      buckets.set(key, entry);
    }

    entry.count += 1;
    const remaining = Math.max(0, maxRequests - entry.count);
    const retryAfterSeconds = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));

    res.setHeader("X-RateLimit-Limit", String(maxRequests));
    res.setHeader("X-RateLimit-Remaining", String(remaining));
    res.setHeader("X-RateLimit-Reset", String(Math.ceil(entry.resetAt / 1000)));

    if (entry.count > maxRequests) {
      res.setHeader("Retry-After", String(retryAfterSeconds));
      return res.status(429).json({
        success: false,
        error: {
          code,
          message,
        },
        requestId: req.id || null,
      });
    }

    return next();
  };

  middleware.reset = () => {
    buckets.clear();
  };

  return middleware;
};

export const tenantApiRateLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 120,
  keyPrefix: "tenant-api",
});

export const invitationRateLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 20,
  keyPrefix: "tenant-invite",
  code: "TOO_MANY_REQUESTS",
  message: "Invitation rate limit reached. Please try again later.",
});

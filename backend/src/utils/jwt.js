import { createHmac, timingSafeEqual } from "node:crypto";
import { config } from "../config/env.js";

export class JwtError extends Error {
  constructor(statusCode, code, message) {
    super(message);
    this.name = "JwtError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

const base64UrlEncode = (input) =>
  Buffer.from(input)
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");

const base64UrlDecode = (part) => {
  if (typeof part !== "string" || part.length === 0) {
    throw new JwtError(401, "INVALID_TOKEN", "Malformed JWT.");
  }
  const normalized = part.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized.padEnd(
    normalized.length + ((4 - (normalized.length % 4)) % 4),
    "="
  );
  return Buffer.from(padded, "base64").toString("utf8");
};

const getSigningSecret = (overrideSecret) => {
  const secret = overrideSecret ?? config.jwtSecret;
  if (typeof secret !== "string" || secret.length < 32) {
    throw new JwtError(
      500,
      "JWT_CONFIG_ERROR",
      "JWT signing secret is not configured."
    );
  }
  return secret;
};

export const signJwt = (
  payload,
  {
    secret,
    expiresInSeconds = 900,
    issuer = process.env.JWT_ISSUER || "tenantos-api",
    audience = process.env.JWT_AUDIENCE || "tenantos-client",
  } = {}
) => {
  const key = getSigningSecret(secret);
  const now = Math.floor(Date.now() / 1000);

  const header = { alg: "HS256", typ: "JWT" };
  const claims = {
    ...payload,
    iss: issuer,
    aud: audience,
    iat: now,
    exp: now + expiresInSeconds,
  };

  const encodedHeader = base64UrlEncode(JSON.stringify(header));
  const encodedPayload = base64UrlEncode(JSON.stringify(claims));
  const signingInput = `${encodedHeader}.${encodedPayload}`;
  const signature = createHmac("sha256", key)
    .update(signingInput)
    .digest("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");

  return `${signingInput}.${signature}`;
};

export const verifyJwt = (
  token,
  {
    secret,
    issuer = process.env.JWT_ISSUER || "tenantos-api",
    audience = process.env.JWT_AUDIENCE || "tenantos-client",
    nowSeconds = Math.floor(Date.now() / 1000),
  } = {}
) => {
  if (typeof token !== "string" || token.length === 0) {
    throw new JwtError(401, "AUTH_REQUIRED", "Bearer token is required.");
  }

  const parts = token.split(".");
  if (parts.length !== 3) {
    throw new JwtError(401, "INVALID_TOKEN", "Malformed JWT.");
  }

  const [encodedHeader, encodedPayload, encodedSig] = parts;

  let header;
  let claims;
  try {
    header = JSON.parse(base64UrlDecode(encodedHeader));
    claims = JSON.parse(base64UrlDecode(encodedPayload));
  } catch {
    throw new JwtError(401, "INVALID_TOKEN", "Unable to decode JWT.");
  }

  if (!header || header.alg !== "HS256" || header.typ !== "JWT") {
    throw new JwtError(401, "UNSUPPORTED_TOKEN_ALG", "Unsupported JWT algorithm.");
  }

  const key = getSigningSecret(secret);
  const signingInput = `${encodedHeader}.${encodedPayload}`;
  const expectedSig = createHmac("sha256", key)
    .update(signingInput)
    .digest("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");

  const actualBuf = Buffer.from(encodedSig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (
    actualBuf.length !== expectedBuf.length ||
    !timingSafeEqual(actualBuf, expectedBuf)
  ) {
    throw new JwtError(401, "INVALID_TOKEN_SIGNATURE", "Invalid JWT signature.");
  }

  if (typeof claims.exp !== "number" || nowSeconds >= claims.exp) {
    throw new JwtError(401, "TOKEN_EXPIRED", "JWT has expired.");
  }

  if (typeof claims.nbf === "number" && nowSeconds < claims.nbf) {
    throw new JwtError(401, "TOKEN_NOT_ACTIVE", "JWT is not yet active.");
  }

  if (issuer && claims.iss !== issuer) {
    throw new JwtError(401, "INVALID_TOKEN_ISSUER", "Invalid JWT issuer.");
  }

  if (audience && claims.aud !== audience) {
    throw new JwtError(401, "INVALID_TOKEN_AUDIENCE", "Invalid JWT audience.");
  }

  if (typeof claims.sub !== "string" || claims.sub.trim().length === 0) {
    throw new JwtError(401, "INVALID_TOKEN_CLAIMS", "JWT missing sub claim.");
  }

  if (typeof claims.tid !== "string" || !claims.tid.startsWith("tn_")) {
    throw new JwtError(401, "INVALID_TOKEN_CLAIMS", "JWT missing tenant claim.");
  }

  return Object.freeze(claims);
};

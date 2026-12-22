// Rules for a tenant's branding (colour and logo). The Mongoose model, the
// request validator and the public response all use this one file, so the
// rules cannot drift apart.

// #RRGGBB, six hexadecimal digits
export const BRANDING_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;

export const LOGO_URL_MAX_LENGTH = 2048;

const IPV4_LITERAL = /^\d{1,3}(?:\.\d{1,3}){3}$/;

// Hosts that only exist inside a private network or on the visitor's own machine
const PRIVATE_HOST_SUFFIXES = [".local", ".localhost", ".internal", ".lan", ".home.arpa"];

// Checks a logo address and returns it in its normalised form, or null if it
// is not acceptable. The logo is loaded by every visitor's browser, so only
// public https addresses are allowed.
export const parseLogoUrl = (value) => {
  if (typeof value !== "string") return null;

  const text = value.trim();

  if (text.length === 0 || text.length > LOGO_URL_MAX_LENGTH) return null;

  // No spaces, tabs, line breaks or other control characters anywhere
  if (/[\u0000-\u0020\u007f-\u009f]/.test(text)) return null;

  let url;

  try {
    url = new URL(text);
  } catch {
    return null;
  }

  // Blocks javascript:, data:, file:, ftp: and plain http:
  if (url.protocol !== "https:") return null;

  // https://user:password@host/ is never a logo
  if (url.username || url.password) return null;

  const host = url.hostname;

  if (!host.includes(".")) return null; // "localhost" and other single-name hosts
  if (host.startsWith("[")) return null; // IPv6 address
  if (IPV4_LITERAL.test(host)) return null; // IPv4 address
  if (PRIVATE_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix))) return null;

  const normalised = url.href;

  return normalised.length <= LOGO_URL_MAX_LENGTH ? normalised : null;
};

// The branding object that is safe to send to the frontend, or null.
// Stored data is checked again on the way out, so a bad value that got into
// the database some other way is never passed on to browsers.
export const toPublicBranding = (branding) => {
  if (!branding || typeof branding.primaryColor !== "string") return null;
  if (!BRANDING_COLOR_PATTERN.test(branding.primaryColor)) return null;

  return Object.freeze({
    primaryColor: branding.primaryColor.toLowerCase(),
    logoUrl: parseLogoUrl(branding.logoUrl) ?? null,
  });
};

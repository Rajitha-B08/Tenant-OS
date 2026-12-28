export const DEFAULT_BRANDING = {
  primaryColor: "#2563eb",
};

const HEX_COLOR_PATTERN = /^#[0-9a-f]{6}$/i;

function hexToRgb(hex) {
  const value = hex.slice(1);
  return [0, 2, 4].map((start) => parseInt(value.slice(start, start + 2), 16));
}

function rgbToHex(channels) {
  return `#${channels.map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
}

// Mixes the colour with black to make it darker (amount is between 0 and 1)
function darken(hex, amount) {
  return rgbToHex(hexToRgb(hex).map((channel) => Math.round(channel * (1 - amount))));
}

// Picks white or dark text, whichever is easier to read on top of the colour
function readableTextColor(hex) {
  const [r, g, b] = hexToRgb(hex);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.6 ? "#111827" : "#ffffff";
}

// Only https links are accepted (http is allowed for localhost during development)
function normalizeLogoUrl(value) {
  if (typeof value !== "string") return null;

  try {
    const url = new URL(value.trim());
    const isSecure = url.protocol === "https:";
    const isLocalDev =
      url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname);

    return isSecure || isLocalDev ? url.href : null;
  } catch {
    return null;
  }
}

// Only a valid #RRGGBB colour is accepted, anything else falls back to the default
export function normalizeBranding(branding) {
  const color = typeof branding?.primaryColor === "string" ? branding.primaryColor.trim() : "";
  const primaryColor = HEX_COLOR_PATTERN.test(color)
    ? color.toLowerCase()
    : DEFAULT_BRANDING.primaryColor;

  return {
    primaryColor,
    primaryHover: darken(primaryColor, 0.15),
    primaryDark: darken(primaryColor, 0.32),
    primarySoft: `${primaryColor}18`,
    primarySurface: `${primaryColor}0d`,
    onPrimary: readableTextColor(primaryColor),
    logoUrl: normalizeLogoUrl(branding?.logoUrl),
  };
}
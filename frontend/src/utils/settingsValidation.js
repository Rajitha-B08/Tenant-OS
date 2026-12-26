const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

export function validateCompanyName(value = '') {
  const name = value.trim();
  if (!name) return 'Enter your company name.';
  if (name.length < 2) return 'The company name must be at least 2 characters.';
  if (name.length > 100) return 'The company name must be 100 characters or fewer.';
  return '';
}

// Optional: an empty value means "no logo".
export function validateLogoUrl(value = '') {
  const url = value.trim();
  if (!url) return '';
  if (url.length > 2048) return 'That web address is too long.';
  try {
    if (new URL(url).protocol !== 'https:') return 'The logo address must start with https://';
  } catch {
    return 'Enter a valid web address, like https://example.com/logo.png';
  }
  return '';
}

export function validatePrimaryColor(value = '') {
  const color = value.trim();
  if (!color) return 'Enter a brand colour.';
  if (!HEX_COLOR.test(color)) return 'Use a hex colour with 6 digits, like #1F5F8B.';
  return '';
}

export const settingsValidators = {
  name: validateCompanyName,
  logoUrl: validateLogoUrl,
  primaryColor: validatePrimaryColor,
};

export const isValidHexColor = (value = '') => HEX_COLOR.test(value.trim());
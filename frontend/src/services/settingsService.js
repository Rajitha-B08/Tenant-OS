import { request } from './apiClient';

const SETTINGS_PATH = '/tenant/settings';

// Server response -> the shape the UI uses.
function normalize(response) {
  const raw = response?.settings ?? response ?? {};
  return {
    name: raw.name ?? raw.companyName ?? '',
    logoUrl: raw.logoUrl ?? raw.branding?.logoUrl ?? '',
    primaryColor: raw.primaryColor ?? raw.branding?.primaryColor ?? '',
  };
}

// UI values -> what the server expects.
function toPayload({ name, logoUrl, primaryColor }) {
  return {
    name: name.trim(),
    logoUrl: logoUrl.trim(),
    primaryColor: primaryColor.trim(),
  };
}

export const settingsService = {
  async get(token) {
    return normalize(await request(SETTINGS_PATH, { token }));
  },

  async update(token, values) {
    return normalize(await request(SETTINGS_PATH, { method: 'PUT', token, body: toPayload(values) }));
  },
};
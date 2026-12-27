import { requestData } from './apiClient.js';
import { toSettings, toBrandingPayload } from './settingsMapping.js';

export const settingsService = {
  async get(token) {
    return toSettings(await requestData('/tenants/current', { token }));
  },

  async update(token, values) {
    await requestData('/tenants/current/branding', {
      method: 'PUT',
      token,
      body: toBrandingPayload(values),
    });
    return this.get(token); // read it back, so the screen shows exactly what was saved
  },
};
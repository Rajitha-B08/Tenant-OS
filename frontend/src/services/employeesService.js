import { requestData } from './apiClient.js';

export const employeesService = {
  // params: { status, page, limit } are all optional
  list(token, { status, page, limit } = {}) {
    const params = new URLSearchParams();
    if (status) params.set('status', status);
    if (page) params.set('page', String(page));
    if (limit) params.set('limit', String(limit));

    const query = params.toString();
    return requestData(query ? `/users?${query}` : '/users', { token });
  },

  create(details, token) {
    return requestData('/users', {
      method: 'POST',
      body: details,
      token,
    });
  },

  invite(details, token) {
    return requestData('/users/invitations', {
      method: 'POST',
      body: details,
      token,
    });
  },

  listRoles(token) {
    return requestData('/roles', { token });
  },
};
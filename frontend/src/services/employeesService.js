import { requestData } from './apiClient.js';

export const employeesService = {
  list(token) {
    return requestData('/users', { token });
  },
  create(details, token) {
    return requestData('/users', { method: 'POST', body: details, token });
  },
  listRoles(token) {
    return requestData('/roles', { token });
  },
};

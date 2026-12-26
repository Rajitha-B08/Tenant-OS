import { requestData } from './apiClient.js';

export const authService = {
  // POST /auth/register -> { user }
  register({ name, email, password }) {
    return requestData('/auth/register', { method: 'POST', body: { name, email, password } });
  },

  // POST /auth/login -> { token, user }
  login({ email, password }) {
    return requestData('/auth/login', { method: 'POST', body: { email, password } });
  },

  // GET /auth/me -> { user }  (user includes role and permissions)
  getMe(token) {
    return requestData('/auth/me', { token });
  },
};
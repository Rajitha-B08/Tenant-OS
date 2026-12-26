import { request } from './apiClient';

export const authService = {
  // POST /api/auth/register -> { message, user }
  register({ name, email, password }) {
    return request('/auth/register', { method: 'POST', body: { name, email, password } });
  },

  // POST /api/auth/login -> { message, token, user }
  login({ email, password }) {
    return request('/auth/login', { method: 'POST', body: { email, password } });
  },

  // GET /api/auth/me -> { user }
  getMe(token) {
    return request('/auth/me', { token });
  },
};
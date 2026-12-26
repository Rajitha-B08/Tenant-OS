import { getSubdomain } from '../utils/getSubdomain';

const BASE_URL = import.meta.env.VITE_API_URL || '/api';

export class ApiError extends Error {
  constructor(message, { status = 0, code = 'UNKNOWN', details } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

// Tells the backend which tenant the request is for. The tenant comes from the subdomain,
// for example acme.localhost -> "acme".
function tenantHeaders() {
  const tenant = getSubdomain(window.location.hostname);
  return tenant ? { 'X-Tenant': tenant } : {};
}

export async function request(path, { method = 'GET', body, token } = {}) {
  const headers = { 'Content-Type': 'application/json', ...tenantHeaders() };
  if (token) headers.Authorization = `Bearer ${token}`;

  let response;
  try {
    response = await fetch(`${BASE_URL}${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError('Cannot reach the server. Check your connection and try again.', {
      code: 'NETWORK_ERROR',
    });
  }

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    const error = data?.error;
    throw new ApiError(error?.message || 'Something went wrong. Try again.', {
      status: response.status,
      code: error?.code,
      details: error?.details,
    });
  }
  return data;
}
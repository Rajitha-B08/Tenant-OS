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

/**
 * TEMPORARY tenant identification for local development.
 * Mirrors backend/src/middleware/devTenant.js. Replace with the subdomain-based
 * tenant context once the frontend detection and backend resolution are merged.
 */
function tenantHeaders() {
  const devTenantId = import.meta.env.VITE_DEV_TENANT_ID;
  return devTenantId ? { 'x-tenant-id': devTenantId } : {};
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
import { getApiError } from '../utils/apiError.js';
import { sessionEndReason } from './sessionErrors.js';

export class ApiError extends Error {
  constructor(message, { status = 0, code = 'UNKNOWN_ERROR', details, retryable = false } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status; // HTTP status, or 0 when the server could not be reached
    this.code = code; // the server's error code, e.g. INVALID_CREDENTIALS
    this.details = details; // field-level problems for VALIDATION_ERROR
    this.retryable = retryable;
  }
}

// A request that was cancelled on purpose (for example when a page closes) is not an error to show.
const isCancel = (error) =>
  error?.code === 'ERR_CANCELED' || error?.name === 'CanceledError' || error?.name === 'AbortError';

export function createRequest(client) {
  let unauthorizedHandler = null;

  /** Registers the function to call when a login ends. Pass null to remove it. */
  function setUnauthorizedHandler(handler) {
    unauthorizedHandler = typeof handler === 'function' ? handler : null;
  }

  /** Resolves with the platform response `{ success, data, requestId }`. */
  async function request(path, { method = 'GET', body, token, signal } = {}) {
    const config = { url: path, method, signal };
    if (body !== undefined) config.data = body;
    if (token) config.headers = { Authorization: `Bearer ${token}` };

    let response;
    try {
      response = await client.request(config);
    } catch (error) {
      if (isCancel(error)) throw error;
      const parsed = getApiError(error);
      const apiError = new ApiError(parsed.message, {
        status: parsed.status ?? 0,
        code: parsed.code,
        details: error?.response?.data?.error?.details,
        retryable: parsed.retryable,
      });

      const reason = sessionEndReason(apiError, Boolean(token));
      if (reason && unauthorizedHandler) {
        try {
          unauthorizedHandler(reason, apiError);
        } catch {
          /* a failing handler must never hide the real error */
        }
      }
      throw apiError;
    }

    const envelope = response?.data;
    if (!envelope || envelope.success !== true) {
      throw new ApiError('The server sent an unexpected answer. Please try again.', {
        status: response?.status ?? 0,
        code: 'BAD_RESPONSE',
      });
    }
    return envelope;
  }

  /** Same, but resolves with just the `data` part. */
  async function requestData(path, options) {
    return (await request(path, options)).data;
  }

  return { request, requestData, setUnauthorizedHandler };
}
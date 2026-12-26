import axiosClient from '../api/axiosClient.js';
import { createRequest } from './createRequest.js';

export { ApiError } from './createRequest.js';
export const { request, requestData, setUnauthorizedHandler } = createRequest(axiosClient);
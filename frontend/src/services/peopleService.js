import { requestData } from './apiClient.js';
export const peopleService = {
  employees: () => requestData('/users'),
  attendance: (date) => requestData(`/attendance${date ? `?date=${encodeURIComponent(date)}` : ''}`),
  checkIn: () => requestData('/attendance/check-in', { method: 'POST' }),
  checkOut: () => requestData('/attendance/check-out', { method: 'POST' }),
  saveAttendance: (body) => requestData('/attendance', { method: 'PUT', body }),
  progress: () => requestData('/progress'),
  createProgress: (body) => requestData('/progress', { method: 'POST', body }),
  updateProgress: (id, body) => requestData(`/progress/${id}`, { method: 'PATCH', body }),
};

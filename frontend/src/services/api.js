import axios from 'axios';

let memoryAuthToken = null;

export function setMemoryAuthToken(token) {
  memoryAuthToken = token || null;
}

export function getMemoryAuthToken() {
  return memoryAuthToken;
}

const backendBase = (import.meta.env.VITE_BACKEND_URL || '').replace(/\/$/, '');

const api = axios.create({
  baseURL: backendBase ? `${backendBase}/api` : '/api',
  withCredentials: true,
  headers: {
    'X-Requested-With': 'XMLHttpRequest',
  },
});

api.interceptors.request.use((config) => {
  if (memoryAuthToken && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${memoryAuthToken}`;
  }
  return config;
});

export default api;

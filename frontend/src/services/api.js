import axios from 'axios';

let memoryAuthToken = null;

export function setMemoryAuthToken(token) {
  memoryAuthToken = token || null;
}

export function getMemoryAuthToken() {
  return memoryAuthToken;
}

const api = axios.create({
  baseURL: '/api',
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

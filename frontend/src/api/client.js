import axios from 'axios';
import { getToken, clearAuth } from '../utils/authStorage';
import { getApiBaseUrl } from '../config/api';
import {
  enqueueOfflineRequest,
  flushOfflineQueue,
  isNetworkError,
  isSalesCartMutation,
} from '../utils/offlineQueue';

const api = axios.create({
  baseURL: getApiBaseUrl(),
});

api.interceptors.request.use((config) => {
  const token = getToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (r) => r,
  async (err) => {
    const config = err.config;
    if (config && isNetworkError(err) && isSalesCartMutation(config) && !config.__offlineQueued) {
      enqueueOfflineRequest(config);
      return Promise.reject(Object.assign(new Error('Hors ligne — opération mise en file'), { offlineQueued: true }));
    }
    if (err.response?.status === 401) {
      clearAuth();
      if (!window.location.pathname.includes('/login')) {
        window.location.replace('/login');
      }
    }
    return Promise.reject(err);
  }
);

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    flushOfflineQueue(api).catch(() => {});
  });
}

// Évite les appels en double : deux écrans qui demandent la même donnée au même
// moment (ex. liste des points de vente) partagent une seule requête.
const inflightGets = new Map();
const rawGet = api.get.bind(api);
api.get = (url, config = {}) => {
  if (config.signal || (config.responseType && config.responseType !== 'json')) return rawGet(url, config);
  const key = `${url}|${JSON.stringify(config.params || {})}`;
  const pending = inflightGets.get(key);
  if (pending) return pending;
  const req = rawGet(url, config).finally(() => inflightGets.delete(key));
  inflightGets.set(key, req);
  return req;
};

export default api;

import axios, { AxiosRequestConfig, InternalAxiosRequestConfig } from 'axios';
import { storage } from './storage';

const api = axios.create({
  baseURL: process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3000/api',
  timeout: 10000,
});

api.interceptors.request.use(async (config: InternalAxiosRequestConfig) => {
  const token = await storage.getItem('auth_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config as AxiosRequestConfig & { _retry?: boolean };

    if (error.response?.status === 401 && !originalRequest._retry) {
      originalRequest._retry = true;

      try {
        const refreshToken = await storage.getItem('refresh_token');
        if (!refreshToken) {
          await storage.deleteItem('auth_token');
          return Promise.reject(error);
        }

        const { data } = await axios.post(
          `${process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3000/api'}/auth/refresh`,
          { refresh_token: refreshToken },
        );

        await storage.setItem('auth_token', data.access_token);
        if (data.refresh_token) {
          await storage.setItem('refresh_token', data.refresh_token);
        }

        if (originalRequest.headers) {
          originalRequest.headers['Authorization'] = `Bearer ${data.access_token}`;
        }

        return api(originalRequest);
      } catch {
        await storage.deleteItem('auth_token');
        await storage.deleteItem('refresh_token');
        return Promise.reject(error);
      }
    }

    return Promise.reject(error);
  },
);

export default api;

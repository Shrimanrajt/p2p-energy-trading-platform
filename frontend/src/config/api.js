import axios from "axios";

const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:3001";
const WS_URL = import.meta.env.VITE_WS_URL || "ws://localhost:3001";

const api = axios.create({
  baseURL: API_BASE,
  timeout: 10000,
  headers: { "Content-Type": "application/json" },
});

api.interceptors.request.use((config) => {
  const stored = localStorage.getItem("energy-trading-store");
  if (stored) {
    try {
      const state = JSON.parse(stored);
      if (state?.state?.token) {
        config.headers.Authorization = `Bearer ${state.state.token}`;
      }
    } catch (e) {}
  }
  return config;
});

api.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 401) {
      // Only reload on protected routes, not on auth routes
      if (!err.config.url?.startsWith("/auth/")) {
        localStorage.removeItem("energy-trading-store");
        window.location.reload();
      }
    }
    return Promise.reject(err);
  }
);

export { API_BASE, WS_URL };
export default api;

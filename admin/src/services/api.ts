import axios from 'axios';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL ?? 'http://localhost:3000/api',
  timeout: 15000,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('admin_token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (res) => res,
  (error) => {
    if (error.response?.status === 401) {
      localStorage.removeItem('admin_token');
      window.location.href = '/login';
    }
    return Promise.reject(error);
  },
);

// ─── Typed helpers ────────────────────────────────────────────────────────────

export interface DashboardStats {
  total_members: number;
  verified_members: number;
  total_cash_captured: number;
  active_tontines: number;
  recruiting_tontines: number;
  completed_tontines: number;
  transactions_today: number;
  transactions_week: number;
}

export interface RecentTransaction {
  id: string;
  user_name: string;
  type: string;
  amount: number;
  direction: 'credit' | 'debit';
  status: string;
  created_at: string;
}

export interface Alert {
  id: string;
  type: 'late_payment' | 'blocked_tontine' | 'low_balance';
  message: string;
  severity: 'warning' | 'error';
  created_at: string;
}

export interface UserGrowthPoint {
  date: string;
  total: number;
  verified: number;
}

export interface CashFlowPoint {
  date: string;
  deposits: number;
  withdrawals: number;
}

export interface TontineStatusBreakdown {
  status: string;
  count: number;
}

export interface FunnelStep {
  name: string;
  value: number;
}

export const adminApi = {
  getDashboardStats: () => api.get<DashboardStats>('/admin/dashboard'),
  getRecentTransactions: (limit = 10) =>
    api.get<{ transactions: RecentTransaction[] }>(`/admin/transactions?limit=${limit}`),
  getAlerts: () => api.get<{ alerts: Alert[] }>('/admin/alerts'),
  getUserGrowth: (days = 30) =>
    api.get<{ data: UserGrowthPoint[] }>(`/admin/analytics/user-growth?days=${days}`),
  getCashFlow: (days = 14) =>
    api.get<{ data: CashFlowPoint[] }>(`/admin/analytics/cash-flow?days=${days}`),
  getTontineBreakdown: () =>
    api.get<{ data: TontineStatusBreakdown[] }>('/admin/analytics/tontine-breakdown'),
  getConversionFunnel: () =>
    api.get<{ data: FunnelStep[] }>('/admin/analytics/conversion-funnel'),
};

export default api;

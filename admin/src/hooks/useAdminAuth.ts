import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import api from '../services/api';

interface AdminUser {
  id: string;
  full_name: string;
  phone: string;
  role: 'admin' | 'bank_agent';
}

interface AdminAuthState {
  token: string | null;
  admin: AdminUser | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  error: string | null;
  login: (phone: string, password: string) => Promise<void>;
  logout: () => void;
  clearError: () => void;
}

export const useAdminAuth = create<AdminAuthState>()(
  persist<AdminAuthState>(
    (set) => ({
      token: null,
      admin: null,
      isAuthenticated: false,
      isLoading: false,
      error: null,

      login: async (phone: string, password: string) => {
        set({ isLoading: true, error: null });
        try {
          const { data } = await api.post<{ token: string; user: AdminUser }>(
            '/auth/admin/login',
            { phone, password },
          );
          if (data.user.role !== 'admin' && data.user.role !== 'bank_agent') {
            throw new Error('Accès réservé aux administrateurs');
          }
          localStorage.setItem('admin_token', data.token);
          set({ token: data.token, admin: data.user, isAuthenticated: true, isLoading: false });
        } catch (err: unknown) {
          const axiosErr = err as { response?: { data?: { error?: string } } };
          const message =
            axiosErr?.response?.data?.error ??
            (err instanceof Error ? err.message : 'Identifiants incorrects');
          set({ error: message, isLoading: false, isAuthenticated: false });
        }
      },

      logout: () => {
        localStorage.removeItem('admin_token');
        set({ token: null, admin: null, isAuthenticated: false });
      },

      clearError: () => set({ error: null }),
    }),
    {
      name: 'admin-auth',
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({ ...state, token: state.token, admin: state.admin, isAuthenticated: state.isAuthenticated }),
    },
  ),
);

export function useIsAuthenticated(): boolean {
  return useAdminAuth((s) => s.isAuthenticated);
}

export function useAdminUser(): AdminUser | null {
  return useAdminAuth((s) => s.admin);
}

// Axios interceptor sync — called from main.tsx after store hydrates
export function syncTokenToAxios() {
  const { token } = useAdminAuth.getState();
  if (token) localStorage.setItem('admin_token', token);
}

import { create } from 'zustand';
import { storage } from '../services/storage';

interface User {
  id: string;
  phone: string;
  full_name: string | null;
  cin: string | null;
  ehouwiya_verified: boolean;
  role: 'member' | 'admin' | 'bank_agent';
  reliability_score: number;
  total_cycles_completed: number;
  total_cycles_defaulted: number;
  profile_picture_url: string | null;
  is_active: boolean;
}

interface AuthState {
  user: User | null;
  token: string | null;
  isLoading: boolean;
  hydrated: boolean;
  login: (token: string, refreshToken: string | undefined, user: User) => Promise<void>;
  logout: () => Promise<void>;
  setUser: (user: User) => void;
  updateUser: (partial: Partial<User>) => void;
  setToken: (token: string | null) => void;
  setHydrated: (hydrated: boolean) => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  token: null,
  isLoading: false,
  hydrated: false,

  login: async (token, refreshToken, user) => {
    await storage.setItem('auth_token', token);
    if (refreshToken) {
      await storage.setItem('refresh_token', refreshToken);
    }
    set({ token, user, isLoading: false, hydrated: true });
  },

  logout: async () => {
    await storage.deleteItem('auth_token');
    await storage.deleteItem('refresh_token');
    set({ token: null, user: null });
  },

  setUser: (user) => set({ user, hydrated: true }),

  updateUser: (partial) =>
    set((state) => ({
      user: state.user ? { ...state.user, ...partial } : null,
    })),

  setToken: (token) => set({ token }),
  setHydrated: (hydrated) => set({ hydrated }),
}));

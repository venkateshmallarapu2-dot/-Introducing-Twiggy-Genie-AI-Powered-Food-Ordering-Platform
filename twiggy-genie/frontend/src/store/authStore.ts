import { create } from 'zustand';
import { User } from '../types';
import { authApi } from '../lib/api';

interface AuthState {
  token: string | null;
  user: User | null;
  setAuth: (token: string, user: User) => void;
  setUser: (user: User) => void;
  logout: () => void;
  hydrate: () => void;
  refreshUser: () => Promise<void>;
}

export const useAuthStore = create<AuthState>((set) => ({
  token: null,
  user: null,
  setAuth: (token, user) => {
    localStorage.setItem('tg_token', token);
    set({ token, user });
  },
  setUser: (user) => set({ user }),
  logout: () => {
    localStorage.removeItem('tg_token');
    set({ token: null, user: null });
  },
  hydrate: () => {
    if (typeof window === 'undefined') return;
    const token = localStorage.getItem('tg_token');
    if (token) set({ token });
  },
  refreshUser: async () => {
    const token = typeof window !== 'undefined' ? localStorage.getItem('tg_token') : null;
    if (!token) return;
    try {
      const user = await authApi.getProfile();
      set({ user });
    } catch { /* invalid token — leave as-is; guard routes handle it */ }
  },
}));

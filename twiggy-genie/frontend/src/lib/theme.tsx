'use client';
/**
 * ThemeProvider
 * - Reads saved preference from localStorage key 'tg_theme' (light | dark | system)
 * - Applies 'dark' class on <html> immediately (no FOUC)
 * - Provides useTheme() hook to all children
 * - Instant switch — adds theme-switching class for 300ms transition window
 */
import { createContext, useContext, useEffect, useState } from 'react';

export type ThemeMode = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';

interface ThemeCtx {
  mode: ThemeMode;
  resolved: ResolvedTheme;
  setMode: (m: ThemeMode) => void;
}

const Ctx = createContext<ThemeCtx>({ mode: 'system', resolved: 'light', setMode: () => {} });

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [mode, setModeState] = useState<ThemeMode>('system');
  const [resolved, setResolved] = useState<ResolvedTheme>('light');

  // Read saved pref once on mount
  useEffect(() => {
    const saved = (localStorage.getItem('tg_theme') as ThemeMode | null) ?? 'system';
    setModeState(saved);
  }, []);

  // Whenever mode changes — resolve and apply
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const r: ResolvedTheme =
        mode === 'dark' ? 'dark' :
        mode === 'light' ? 'light' :
        mq.matches ? 'dark' : 'light';

      setResolved(r);

      // Add transition class for smooth switch
      const html = document.documentElement;
      html.classList.add('theme-switching');
      setTimeout(() => html.classList.remove('theme-switching'), 350);

      if (r === 'dark') html.classList.add('dark');
      else html.classList.remove('dark');
    };

    apply();
    if (mode === 'system') mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [mode]);

  const setMode = (m: ThemeMode) => {
    localStorage.setItem('tg_theme', m);
    setModeState(m);
  };

  return <Ctx.Provider value={{ mode, resolved, setMode }}>{children}</Ctx.Provider>;
}

export const useTheme = () => useContext(Ctx);

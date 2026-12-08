import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

export type CustomerTheme = 'light' | 'dark';

export const CUSTOMER_THEME_STORAGE_KEY = 'thehomez_customer_theme';

export interface ThemeContextValue {
  theme: CustomerTheme;
  setTheme: (theme: CustomerTheme) => void;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

function getInitialTheme(): CustomerTheme {
  if (typeof window === 'undefined') return 'light';

  try {
    const stored = window.localStorage?.getItem(CUSTOMER_THEME_STORAGE_KEY);
    if (stored === 'light' || stored === 'dark') {
      return stored;
    }
  } catch {
    // Ignore storage access errors
  }

  try {
    if (typeof window.matchMedia === 'function') {
      return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
  } catch {
    // Ignore matchMedia errors in restricted environments
  }

  return 'light';
}

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [theme, setThemeState] = useState<CustomerTheme>(getInitialTheme);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-theme', theme);
      document.documentElement.style.colorScheme = theme;
    }
  }, [theme]);

  const setTheme = useCallback((next: CustomerTheme) => {
    setThemeState(next);
    try {
      window.localStorage?.setItem(CUSTOMER_THEME_STORAGE_KEY, next);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => {
      const next: CustomerTheme = prev === 'light' ? 'dark' : 'light';
      try {
        window.localStorage?.setItem(CUSTOMER_THEME_STORAGE_KEY, next);
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  const value = useMemo(
    () => ({
      theme,
      setTheme,
      toggleTheme,
    }),
    [theme, setTheme, toggleTheme],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
};

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return ctx;
}

export function useOptionalTheme(): ThemeContextValue | null {
  return useContext(ThemeContext) ?? null;
}

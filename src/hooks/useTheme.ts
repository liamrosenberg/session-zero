import { useCallback, useEffect, useState } from 'react';

export type FolioTheme = 'light' | 'dark';

export const FOLIO_THEME_STORAGE_KEY = 'folio-theme';

function readInitialTheme(): FolioTheme {
  if (typeof document !== 'undefined') {
    const attr = document.documentElement.dataset.theme;
    if (attr === 'dark' || attr === 'light') {
      return attr;
    }
  }
  try {
    const stored = window.localStorage.getItem(FOLIO_THEME_STORAGE_KEY);
    if (stored === 'dark' || stored === 'light') {
      return stored;
    }
  } catch {
    // Ignore storage errors (private browsing / restricted iframes)
  }
  return 'light';
}

export function useTheme() {
  const [theme, setThemeState] = useState<FolioTheme>(readInitialTheme);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      window.localStorage.setItem(FOLIO_THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage errors
    }
  }, [theme]);

  const setTheme = useCallback((next: FolioTheme) => {
    setThemeState(next);
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  return { theme, setTheme, toggleTheme };
}

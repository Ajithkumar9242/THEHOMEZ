import React from 'react';
import { FiMoon, FiSun } from 'react-icons/fi';
import { useOptionalTheme } from '../../context/ThemeContext.js';

export const ThemeToggle: React.FC = () => {
  const themeCtx = useOptionalTheme();
  if (!themeCtx) return null;

  const isDark = themeCtx.theme === 'dark';

  return (
    <button
      type="button"
      className="thz-theme-toggle"
      onClick={themeCtx.toggleTheme}
      aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
      aria-pressed={isDark}
      title={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
    >
      {isDark ? <FiSun size={18} aria-hidden="true" /> : <FiMoon size={18} aria-hidden="true" />}
    </button>
  );
};

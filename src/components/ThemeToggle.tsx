import { Moon, Sun } from 'lucide-react';
import { useEffect, useState } from 'react';

type Theme = 'light' | 'dark';

export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>(() =>
    document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light'
  );

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  function toggleTheme() {
    const nextTheme = theme === 'dark' ? 'light' : 'dark';
    setTheme(nextTheme);
    localStorage.setItem('scopeverdict_theme', nextTheme);
  }

  return (
    <button
      type="button"
      onClick={toggleTheme}
      className="studio-theme-toggle inline-flex items-center gap-2 rounded-full px-3 py-2 text-xs font-mono font-semibold whitespace-nowrap"
      aria-label={`Switch to ${theme === 'dark' ? 'red and ivory light' : 'red and black dark'} theme`}
    >
      {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
      <span>{theme === 'dark' ? 'Red · Black' : 'Red · Ivory'}</span>
    </button>
  );
}

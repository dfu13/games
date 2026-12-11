export type Theme = 'light' | 'dark';

const THEME_STORAGE_KEY = 'games-theme';

export function getSavedTheme(): Theme {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') {
      return saved;
    }
  } catch {
    // Ignore storage errors in restricted browsing modes
  }
  return 'light';
}

export function applyTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Ignore storage errors
  }

  const iconMoon = document.getElementById('iconMoon');
  const iconSun = document.getElementById('iconSun');
  if (iconMoon) iconMoon.toggleAttribute('hidden', theme === 'dark');
  if (iconSun) iconSun.toggleAttribute('hidden', theme === 'light');
}

export function initThemeToggle(buttonId = 'btnTheme'): Theme {
  let current = getSavedTheme();
  applyTheme(current);

  const btn = document.getElementById(buttonId);
  if (btn) {
    btn.addEventListener('click', () => {
      current = current === 'light' ? 'dark' : 'light';
      applyTheme(current);
    });
  }
  return current;
}

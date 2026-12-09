const THEME_KEY = 'visiontech-ui-theme';

function readSavedTheme() {
  try {
    const saved = window.localStorage.getItem(THEME_KEY);
    return saved === 'dark' || saved === 'light' ? saved : 'light';
  } catch {
    return 'light';
  }
}

export function initializeThemeToggle(root = document) {
  const button = root.querySelector('[data-theme-toggle]');
  if (!button) return;

  const applyTheme = (theme, persist = true) => {
    const isDark = theme === 'dark';
    document.documentElement.dataset.theme = isDark ? 'dark' : 'light';
    button.setAttribute('aria-pressed', String(isDark));
    button.setAttribute('aria-label', isDark ? 'Switch to light theme' : 'Switch to dark theme');
    button.title = isDark ? 'Switch to light theme' : 'Switch to dark theme';
    button.querySelector('[data-theme-icon]').textContent = isDark ? '☼' : '☾';
    const themeColor = document.querySelector('meta[name="theme-color"]');
    if (themeColor) themeColor.content = isDark ? '#0c1728' : '#155EEF';

    if (persist) {
      try {
        window.localStorage.setItem(THEME_KEY, theme);
      } catch {
        // Theme remains usable for this page view when storage is unavailable.
      }
    }
  };

  applyTheme(readSavedTheme(), false);
  button.addEventListener('click', () => {
    applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
  });
}

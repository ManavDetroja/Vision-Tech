// Apply the saved appearance before stylesheets paint to avoid a light/dark flash.
(function applySavedThemeEarly() {
  try {
    const saved = window.localStorage.getItem('visiontech-ui-theme');
    document.documentElement.dataset.theme = saved === 'dark' ? 'dark' : 'light';
  } catch {
    document.documentElement.dataset.theme = 'light';
  }
})();

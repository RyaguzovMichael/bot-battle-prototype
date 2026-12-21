export type UiTheme = 'analog' | 'classic';

const UI_THEME_STORAGE_KEY = 'polygon_ui_theme';

let currentTheme: UiTheme = 'classic';
const listeners = new Set<(theme: UiTheme) => void>();

function readStoredTheme(): UiTheme {
  try {
    const raw = window.localStorage.getItem(UI_THEME_STORAGE_KEY);
    if (raw === 'classic' || raw === 'analog') {
      return raw;
    }
  } catch {
    // Ignore storage errors (private browsing / Node test env)
  }
  return 'classic';
}

function saveStoredTheme(theme: UiTheme): void {
  try {
    window.localStorage.setItem(UI_THEME_STORAGE_KEY, theme);
  } catch {
    // Ignore storage errors
  }
}

function syncThemeDom(theme: UiTheme): void {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.uiTheme = theme;
  const btns = document.querySelectorAll<HTMLButtonElement>('[data-set-ui-theme]');
  for (const btn of btns) {
    const active = btn.dataset.setUiTheme === theme;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  }
}

export function getUiTheme(): UiTheme {
  return currentTheme;
}

export function setUiTheme(theme: UiTheme): void {
  if (theme === currentTheme && typeof document !== 'undefined' && document.documentElement.dataset.uiTheme === theme) {
    return;
  }
  currentTheme = theme;
  saveStoredTheme(theme);
  syncThemeDom(theme);
  for (const cb of listeners) {
    cb(theme);
  }
}

export function onUiThemeChange(cb: (theme: UiTheme) => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export function initUiTheme(): UiTheme {
  currentTheme = readStoredTheme();
  syncThemeDom(currentTheme);

  if (typeof document !== 'undefined') {
    const btns = document.querySelectorAll<HTMLButtonElement>('[data-set-ui-theme]');
    for (const btn of btns) {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const next = btn.dataset.setUiTheme;
        if (next === 'analog' || next === 'classic') {
          setUiTheme(next);
        }
      });
    }
  }

  return currentTheme;
}

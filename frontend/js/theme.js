import { api } from './api.js';

const THEME_STORAGE_KEY = 'tripmate_theme';

export function getActiveTheme() {
  return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
}

export function applyTheme(theme) {
  const normalized = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.classList.toggle('dark', normalized === 'dark');
  document.documentElement.setAttribute('data-theme', normalized);
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, normalized);
  } catch {
    // ignore storage errors
  }

  // Sync every theme toggle button's icon & aria state across header, sidebar, profile
  document.querySelectorAll('[data-action="toggle-theme"]').forEach((btn) => {
    btn.setAttribute('aria-pressed', String(normalized === 'dark'));
    btn.setAttribute('title', normalized === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode');
    const iconName = normalized === 'dark' ? 'sun' : 'moon';
    const labelEl = btn.querySelector('.theme-toggle-label');
    if (labelEl) {
      labelEl.textContent = normalized === 'dark' ? 'Light Mode' : 'Dark Mode';
    }
    const iconEl = btn.querySelector('svg, i');
    if (iconEl) {
      const replacement = document.createElement('i');
      replacement.setAttribute('data-lucide', iconName);
      iconEl.replaceWith(replacement);
    }
  });

  if (window.lucide) window.lucide.createIcons();
  return normalized;
}

export function initThemeFromCache() {
  let saved = 'light';
  try {
    saved = window.localStorage.getItem(THEME_STORAGE_KEY) || 'light';
  } catch {
    saved = 'light';
  }
  return applyTheme(saved);
}

export async function toggleTheme(ctx) {
  const next = getActiveTheme() === 'dark' ? 'light' : 'dark';
  applyTheme(next);

  // Re-render charts so legend/grid/border colors adapt immediately
  if (typeof ctx.onThemeChanged === 'function') {
    ctx.onThemeChanged(next);
  }

  // Persist to MongoDB profile when user is authenticated
  if (ctx.state?.user) {
    try {
      const res = await api.updateProfile({ themePreference: next });
      if (res?.user) {
        ctx.state.user = res.user;
      }
    } catch {
      // UI theme still applied cleanly
    }
  }
}

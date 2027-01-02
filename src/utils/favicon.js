// The browser tab icon follows the app's own light / dark theme rather than the system's:
// favicon.svg is the ink with white (light) icon, favicon-dark.svg the white one with ink (dark).
// public/theme-init.js picks the right one before the page is drawn.

const LIGHT = 'favicon.svg';
const DARK = 'favicon-dark.svg';

export const setThemeFavicon = (dark) => {
  if (typeof document === 'undefined') return;
  const link = document.querySelector('link[rel="icon"][type="image/svg+xml"]');
  if (!link) return;
  const href = link.getAttribute('href') || '';
  const next = dark ? href.replace(LIGHT, DARK) : href.replace(DARK, LIGHT);
  if (next === href) return;
  // A fresh <link> makes the browser redraw the tab icon at once (some ignore an href change)
  const fresh = link.cloneNode();
  fresh.setAttribute('href', next);
  link.replaceWith(fresh);
};

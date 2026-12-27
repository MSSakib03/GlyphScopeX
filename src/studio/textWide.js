let g = null;
/** How wide a few words are on the screen, for the small box behind them. `font`: as CSS writes it. */
export const textWide = (text, font = '500 11px "IBM Plex Sans", system-ui, sans-serif') => {
  if (g === null) { try { g = typeof document === 'undefined' ? false : document.createElement('canvas').getContext('2d') || false; } catch { g = false; } }
  if (!g) return text.length * 5.6; const own = typeof document !== 'undefined' && document.body ? getComputedStyle(document.body).fontFamily : ''; g.font = own ? font.replace(/px .*$/, `px ${own}`) : font; return Math.ceil(g.measureText(text).width);
};

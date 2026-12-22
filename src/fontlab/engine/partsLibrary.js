// A library of saved shapes (FontLab Elements panel, FontForge's "Copy to library" habit):
// contours kept under a name in this browser, ready to drop into any glyph of any font.

const KEY = 'gsx.lab.parts';
const MAX = 200;

const storage = () => { try { return globalThis.localStorage || null; } catch { return null; } };

export const listParts = (store = storage()) => {
  try { const v = JSON.parse(store?.getItem(KEY) || '[]'); return Array.isArray(v) ? v.filter(x => x && x.name && Array.isArray(x.contours)) : []; } catch { return []; }
};

const write = (list, store) => { try { store?.setItem(KEY, JSON.stringify(list.slice(0, MAX))); } catch { /* full or blocked: keep what is there */ } return list; };

/** Save contours under a name (a same-named part is replaced), newest first. Points are kept relative to their own bottom-left corner. */
export const saveCurrentPart = (name, contours, upm, store = storage()) => {
  const clean = String(name || '').trim();
  if (!clean || !contours?.length) return listParts(store);
  let x0 = Infinity; let y0 = Infinity;
  contours.forEach(c => c.forEach(p => { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); }));
  const part = { name: clean, upm, saved: Date.now(), contours: contours.map(c => c.map(p => ({ x: Math.round(p.x - x0), y: Math.round(p.y - y0), on: p.on !== false, ...(p.cubic ? { cubic: true } : {}) }))) };
  return write([part, ...listParts(store).filter(p => p.name !== clean)], store);
};

export const removePart = (name, store = storage()) => write(listParts(store).filter(p => p.name !== name), store);

/** The part's contours sized for a font of `upm` units and moved by (dx, dy). */
export const placePart = (part, upm, dx = 0, dy = 0) => {
  const k = upm / (part.upm || upm);
  return part.contours.map(c => c.map(p => ({ x: Math.round(p.x * k + dx), y: Math.round(p.y * k + dy), on: p.on, ...(p.cubic ? { cubic: true } : {}) })));
};

/** A small SVG path of the part for its button. */
export const partPreviewPath = (part) => part.contours.map(c => {
  const on = c.filter(p => p.on);
  if (!on.length) return '';
  return `M${on.map(p => `${p.x} ${-p.y}`).join('L')}Z`;
}).join('');

// A library of saved shapes (FontLab Elements panel, FontForge's "Copy to library" habit):
// contours kept under a name in this browser, ready to drop into any glyph of any font.

const KEY = 'gsx.lab.parts';
const MAX = 200;

const storage = () => { try { return globalThis.localStorage || null; } catch { return null; } };

export const listParts = (store = storage()) => {
  try { const v = JSON.parse(store?.getItem(KEY) || '[]'); return Array.isArray(v) ? v.filter(x => x && x.name && Array.isArray(x.contours)) : []; } catch { return []; }
};

/** Store the list. @returns what is stored now: the list as it was when the storage is full or blocked */
const write = (list, store) => { try { if (!store) return []; store.setItem(KEY, JSON.stringify(list)); return list; } catch { return listParts(store); } };

export const partsFull = (list) => list.length >= MAX;
/** A name no part has yet: "dot", then "dot 2". */
export const freePartName = (name, list) => { const used = new Set(list.map(p => p.name)); let n = name; for (let k = 2; used.has(n); k++) n = `${name} ${k}`; return n; };

/** Save contours under a name (a same-named part is replaced), newest first. Points are kept relative to their own bottom-left corner. A full library takes no more: the list comes back as it was. */
export const saveCurrentPart = (name, contours, upm, store = storage()) => {
  const clean = String(name || '').trim();
  if (!clean || !contours?.length) return listParts(store);
  let x0 = Infinity; let y0 = Infinity;
  contours.forEach(c => c.forEach(p => { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); }));
  const part = { name: clean, upm, saved: Date.now(), contours: contours.map(c => c.map(p => ({ x: Math.round(p.x - x0), y: Math.round(p.y - y0), on: p.on !== false, ...(p.cubic ? { cubic: true } : {}) }))) };
  const list = listParts(store); const others = list.filter(p => p.name !== clean);
  return partsFull(others) ? list : write([part, ...others], store);
};
/** Put a part that was removed back where it was. */
export const restorePart = (part, at, store = storage()) => { const list = listParts(store); if (list.some(p => p.name === part.name)) return list; return write([...list.slice(0, at), part, ...list.slice(at)], store); };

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

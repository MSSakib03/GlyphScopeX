// Chinese characters from parts. Most are two or three simpler ones in a fixed arrangement
// (明 = 日 beside 月), which Unicode writes with the ideographic description characters ⿰⿱⿴…
// Each part is a component scaled into its box, so redrawing 日 redraws every character it is in.

import { addGlyph, replaceGlyphs } from './edits';
import { hasInk } from './project';

/** The arrangements: how many parts, and their boxes ([x0, y0, x1, y1] of the em box) for a share k of the first part. */
export const LAYOUTS = [
  { id: '⿰', label: 'Side by side', share: 0.42, boxes: k => [[0, 0, k, 1], [k, 0, 1, 1]] },
  { id: '⿱', label: 'One above the other', share: 0.42, boxes: k => [[0, 1 - k, 1, 1], [0, 0, 1, 1 - k]] },
  { id: '⿲', label: 'Three across', share: 0.33, boxes: k => [[0, 0, k, 1], [k, 0, 1 - k, 1], [1 - k, 0, 1, 1]] },
  { id: '⿳', label: 'Three down', share: 0.33, boxes: k => [[0, 1 - k, 1, 1], [0, k, 1, 1 - k], [0, 0, 1, k]] },
  { id: '⿴', label: 'All round', share: 0.2, boxes: k => [[0, 0, 1, 1], [k, k, 1 - k, 1 - k]] },
  { id: '⿵', label: 'Round, open below', share: 0.2, boxes: k => [[0, 0, 1, 1], [k, 0.04, 1 - k, 0.68]] },
  { id: '⿸', label: 'From the upper left', share: 0.28, boxes: k => [[0, 0, 1, 1], [k, 0, 1, 1 - k]] },
  { id: '⿺', label: 'From the lower left', share: 0.28, boxes: k => [[0, 0, 1, 1], [k, k, 1, 1]] },
  { id: '⿹', label: 'From the upper right', share: 0.28, boxes: k => [[0, 0, 1, 1], [0, 0, 1 - k, 1 - k]] },
];

/** Read 明=⿰日月 (or ⿰日月): { char, layout, parts } or null. */
export const parseIds = (text) => {
  const m = /^(?:(.)\s*=\s*)?([⿰-⿻])\s*(.+)$/u.exec((text || '').trim()); const lay = m && LAYOUTS.find(l => l.id === m[2]); if (!lay) return null;
  const parts = [...m[3].replace(/\s/g, '')]; return parts.length === lay.boxes(lay.share).length ? { char: m[1] || null, layout: lay.id, parts } : null;
};

/**
 * Put a character together from parts of the font.
 * @returns {{ project, gid }|{ project, error }}
 */
export const composeCharacter = (p, char, layout, parts, { share } = {}) => {
  const lay = LAYOUTS.find(l => l.id === layout); const by = new Map(); p.glyphs.forEach((g, i) => { if (!g.removed) g.unicodes.forEach(cp => { if (!by.has(cp)) by.set(cp, i); }); });
  const ids = parts.map(c => by.get(c.codePointAt(0))); const lacks = parts.filter((_, i) => ids[i] === undefined || !hasInk(p, p.glyphs[ids[i]]));
  if (!lay || lacks.length) return { project: p, error: lacks.length ? `Draw these first: ${lacks.join(' ')}` : 'No such arrangement' };
  const cp = char.codePointAt(0); if (parts.includes(char)) return { project: p, error: 'A character can’t be built from itself.' };
  let q = p; let gid = by.get(cp); const u = p.upm; if (gid === undefined) { q = addGlyph(q, { unicodes: [cp], advance: u }); gid = q.glyphs.length - 1; }
  const k = share ?? lay.share;
  const components = lay.boxes(k).map(([x0, y0, x1, y1], i) => { const a = ((x1 - x0) * u) / (p.glyphs[ids[i]].advance || u); const d = y1 - y0; return { glyph: ids[i], a: +a.toFixed(4), b: 0, c: 0, d: +d.toFixed(4), dx: Math.round(x0 * u), dy: Math.round((y0 - 0.12) * u + 0.12 * u * d) }; });
  return { project: replaceGlyphs(q, new Map([[gid, { ...q.glyphs[gid], contours: [], components, advance: u, edited: true }]])), gid };
};

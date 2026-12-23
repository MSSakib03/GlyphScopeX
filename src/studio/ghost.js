// The pale letter behind an empty glyph (FontLab 9's placeholders): the character in a system font,
// sized so its headline or capital height meets the font's own line. It stays while the letter is
// drawn over it (meta.guide keeps where it stood).

import { setMeta, sourceOf } from '../fontlab/engine/source';
import { setSpacing } from '../fontlab/engine/edits';

export const GHOST_FONT = '"Noto Sans Bengali", "Noto Sans Devanagari", "Nirmala UI", "Bangla Sangam MN", "Segoe UI", system-ui, sans-serif';
const HEADLINE = [[/[\u0980-\u09FF]/, 'ক'], [/[\u0900-\u097F]/, 'न'], [/[\u0A00-\u0A7F]/, 'ਨ']];

const heights = new Map();
/** Height of a letter above the baseline in the system font, as a part of the font size. */
const heightOf = (ch) => {
  if (!heights.has(ch)) {
    let v = 0.7;
    try { const c = document.createElement('canvas').getContext('2d'); c.font = `1000px ${GHOST_FONT}`; v = c.measureText(ch).actualBoundingBoxAscent / 1000 || 0.7; } catch { /* no canvas */ }
    heights.set(ch, v);
  }
  return heights.get(ch);
};

/** Font size, in font units, that sets the ghost of `text` to the project's proportions. */
export const ghostSize = (p, text) => {
  const headline = sourceOf(p).settings?.headline;
  const ref = headline && HEADLINE.find(([re]) => re.test(text))?.[1];
  const size = ref ? headline / heightOf(ref) : (p.os2.sCapHeight || p.upm * 0.7) / heightOf('H');
  return Math.max(p.upm * 0.4, Math.min(p.upm * 1.6, size));
};

const boxes = new Map();
/** The ghost's width and reach in font units: { advance, xMin, xMax, yMin, yMax } from its origin. */
export const ghostBox = (p, text) => {
  if (!text?.trim()) return null;
  if (!boxes.has(text)) {
    let m = null;
    try { const c = document.createElement('canvas').getContext('2d'); c.font = `1000px ${GHOST_FONT}`; const q = c.measureText(text); m = [q.width, -q.actualBoundingBoxLeft, q.actualBoundingBoxRight, -q.actualBoundingBoxDescent, q.actualBoundingBoxAscent].map(v => v / 1000); } catch { /* no canvas */ }
    boxes.set(text, m && m.every(Number.isFinite) && m[0] > 0 ? m : null);
  }
  const m = boxes.get(text);
  if (!m) return null;
  const k = ghostSize(p, text); const [advance, xMin, xMax, yMin, yMax] = m.map(v => Math.round(v * k));
  return { advance, xMin, xMax, yMin, yMax };
};

/** Whether a glyph still has the width every new glyph starts with: then it takes the ghost's. */
export const hasStartWidth = (p, g) => !g.meta?.widthSet && [0.5, 0.55].some(k => g.advance === Math.round(p.upm * k));

/** A width given by hand. An empty glyph may be given the very width new glyphs have: that is noted, so drawing keeps it. */
export const setOwnWidth = (p, gid, advance) => {
  const q = setSpacing(p, gid, { advance }); const g = q.glyphs[gid];
  return !g.contours?.length && !g.components?.length && hasStartWidth(q, g) ? setMeta(q, [gid], { widthSet: true }) : q;
};

/** The width a glyph shows: an empty one that was never spaced has its pale letter's width. */
export const shownAdvance = (p, g) => {
  if (!g || g.contours?.length || g.components?.length || !hasStartWidth(p, g)) return g?.advance ?? 0;
  const ch = g.unicodes?.[0] !== undefined ? String.fromCodePoint(g.unicodes[0]) : g.meta?.conjunct?.text || '';
  return (/^\p{M}/u.test(ch) ? null : ghostBox(p, ch)?.advance) ?? g.advance;
};

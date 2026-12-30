// What the Kerning page draws and lists of three glyphs that follow each other (contextKern.js keeps their rooms).

import { fontPlacement, readFontAnchors } from '../fontlab/engine/anchors';
import { kernAcross, kernInFor } from '../fontlab/engine/contextKern';
import { sourceOf } from '../fontlab/engine/source';
import { glyphsRtl } from './kernPairs';

const found = new WeakMap(); // GPOS bytes → the places in it
const placesOf = (raw) => { if (!raw?.GPOS) return []; if (!found.has(raw.GPOS)) { let l = []; try { l = readFontAnchors(raw.GPOS); } catch { /* a damaged table */ } found.set(raw.GPOS, l); } return found.get(raw.GPOS); };
/** How far a mark is moved from the letter's own place to sit on it, or null when nothing says. */
export const markMoved = (p, base, mark) => {
  const [b, m] = [p.glyphs[base].name, p.glyphs[mark].name]; const c = (p.anchors || []).findLast(x => x.kind !== 'mark' && x.marks?.[m] && x.bases?.[b]);
  const at = c ? { base: c.bases[b], mark: c.marks[m] } : fontPlacement(placesOf(p.raw).filter(s => s.kind !== 'mark'), base, mark);
  return at ? [at.base[0] - at.mark[0], at.base[1] - at.mark[1]] : null;
};

/**
 * Three glyphs laid out with their kerning.
 * @param {[number, number, number]} gids  in reading order
 * @param {[number, number]|null} held  the room before and after while it is dragged
 * @returns {{ items: { gid, x, y }[], gaps: { at: 0|1, value: number, pair: number, x: number }[], width: number, rtl: boolean, mark: boolean, value: [number, number], key: string|null }}
 *   gaps: where a room is set (one alone when the glyph between is a mark: the letters meet); `value` on top of `pair`; x: where it is drawn
 */
export const layoutThree = (p, gids, held = null) => {
  const names = gids.map(i => p.glyphs[i].name); const { mark, pairs, value: kept, key } = kernAcross(p, ...names); const value = held || (mark ? [kept[0] + kept[1], 0] : kept); const rtl = glyphsRtl(p, gids); const w = gids.map(i => p.glyphs[i].advance);
  const room = [pairs[0] + value[0], pairs[1] + value[1]]; const gap = (at, x) => ({ at, value: value[at], pair: pairs[at], x: x - room[at] / 2 });
  if (mark) {
    const first = rtl ? w[2] + room[0] : 0; const last = rtl ? 0 : w[0] + room[0]; const by = markMoved(p, gids[0], gids[1]); const on = by ? [first + by[0], by[1]] : [rtl ? first : last, 0];
    return { items: [{ gid: gids[0], x: first, y: 0 }, { gid: gids[1], x: on[0], y: on[1] }, { gid: gids[2], x: last, y: 0 }], gaps: [gap(0, rtl ? first : last)], width: w[0] + w[2] + room[0], rtl, mark, value, key };
  }
  const x = rtl ? [w[2] + room[1] + w[1] + room[0], w[2] + room[1], 0] : [0, w[0] + room[0], w[0] + room[0] + w[1] + room[1]];
  return { items: gids.map((gid, i) => ({ gid, x: x[i], y: 0 })), gaps: [gap(0, rtl ? x[0] : x[1]), gap(1, rtl ? x[1] : x[2])], width: w[0] + w[1] + w[2] + room[0] + room[1], rtl, mark, value, key };
};

/** The list: each room with its names and values, by name. */
export const threeRows = (p) => Object.entries(sourceOf(p).kernIn || {}).map(([key, value]) => { const [left, between, right] = key.split('|'); return { key, left, between, right, value }; }).sort((a, b) => (a.key < b.key ? -1 : 1));

/** Three glyphs a row stands for: of a class the first letters that take their room from this row, else the first there are. Null when a side has none. */
export const threeOf = (p, row, idOf) => {
  const groups = sourceOf(p).groups || {}; const sides = [row.left, row.between, row.right].map(n => (n.startsWith('@') ? groups[n] || [] : [n]).filter(x => idOf.has(x)).slice(0, 12)); if (sides.some(s => !s.length)) return null;
  for (const l of sides[0]) for (const m of sides[1]) for (const r of sides[2]) if (kernInFor(p, l, m, r).key === row.key) return [l, m, r].map(n => idOf.get(n));
  return sides.map(s => idOf.get(s[0]));
};

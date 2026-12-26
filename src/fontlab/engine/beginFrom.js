// A letter begun from one that is drawn (C10, C11, X4): h, m, u and r from n; b, d, p and q from o and a stem; V and A from each
// other; and in every script a letter of a group ("Shapes like ব") from the letter the group is named after, its strokes with
// it. What comes out is a beginning: it is marked as made for the person until they change it, and nothing that is drawn is touched.
//
// Heights come from the font (x-height, ascender, descender), thicknesses from the letter itself, so a beginning is as heavy as
// its neighbours. Cutting needs the shape tools (pathops); without them those beginnings are left out.

import { resolveContours } from './project';
import { exactBounds } from './outline';
import { inkSpans } from './stems';
import { setOutline, setSpacing } from './edits';
import { setMeta } from './source';
import { shapeMark } from './counts';
import { hasDrawing } from './drawn';
import { combine, pathOpsReady } from './pathops';

const r = Math.round;
const shift = (cs, dx, dy = 0) => cs.map(c => c.map(q => ({ ...q, x: q.x + dx, y: q.y + dy })));
const turned = (cs, cx, cy) => cs.map(c => c.map(q => ({ ...q, x: r(2 * cx - q.x), y: r(2 * cy - q.y) })));
const rect = (x0, y0, x1, y1) => [[x0, y0], [x0, y1], [x1, y1], [x1, y0]].map(([x, y]) => ({ x: r(x), y: r(y), on: true }));
/** The first and last upright strokes of a letter at a height, as [from, to]. */
const stemsAt = (cs, y) => { const s = inkSpans(cs, 'x', y); return s.length ? { first: s[0], last: s[s.length - 1] } : null; };

const cut = (cs, mask, op) => { if (!pathOpsReady()) return null; const got = combine(cs, mask, op); return got.length ? got : null; };

const MAKE = {
  // from n
  h: ['n', 'n with a taller stem', (n, h) => { const s = stemsAt(n, h.x * 0.4); return s && { cs: [...n, rect(s.first[0], h.x * 0.4, s.first[1], h.asc)] }; }],
  m: ['n', 'n and its arch again', (n, h) => { const s = stemsAt(n, h.x * 0.3); if (!s || s.first === s.last) return null; const by = s.last[0] - s.first[0]; return { cs: [...n, ...shift(n, by)], wider: by }; }],
  u: ['n', 'n turned round', (n, h) => { const b = exactBounds(n); return { cs: turned(n, (b.xMin + b.xMax) / 2, h.x / 2) }; }],
  r: ['n', 'n without its second stem', (n, h) => { const b = exactBounds(n); const s = stemsAt(n, h.x * 0.3); if (!s) return null; const to = b.xMin + (b.xMax - b.xMin) * 0.66; const cs = cut(n, [rect(b.xMin - 50, b.yMin - 50, s.first[1] + 2, b.yMax + 50), rect(s.first[1], h.x * 0.62, to, b.yMax + 50)], 'intersect'); return cs && { cs, narrower: b.xMax - Math.max(...cs.flat().map(q => q.x)) }; }],
  // from o and a stem
  b: ['o', 'the bowl of o on a stem', (o, h) => ({ ...bowl(o, h, 'left', 0, h.asc) })], d: ['o', 'the bowl of o before a stem', (o, h) => ({ ...bowl(o, h, 'right', 0, h.asc) })],
  p: ['o', 'the bowl of o on a stem that goes down', (o, h) => ({ ...bowl(o, h, 'left', h.desc, h.x) })], q: ['o', 'the bowl of o before a stem that goes down', (o, h) => ({ ...bowl(o, h, 'right', h.desc, h.x) })],
  // from each other
  n: ['u', 'u turned round', (u, h) => { const b = exactBounds(u); return { cs: turned(u, (b.xMin + b.xMax) / 2, h.x / 2) }; }],
  // capitals
  A: ['V', 'V turned round: add the bar', (v, h) => { const b = exactBounds(v); return { cs: turned(v, (b.xMin + b.xMax) / 2, h.cap / 2) }; }], V: ['A', 'A turned round: take the bar out', (a, h) => { const b = exactBounds(a); return { cs: turned(a, (b.xMin + b.xMax) / 2, h.cap / 2) }; }],
  I: ['H', 'the first stem of H', (H, h) => { const b = exactBounds(H); const s = stemsAt(H, h.cap * 0.25); const cs = s && cut(H, [rect(b.xMin - 50, b.yMin - 50, s.first[1] + 1, b.yMax + 50)], 'intersect'); return cs && { cs, narrower: b.xMax - s.first[1] }; }],
  L: ['E', 'E without its upper arms', (E, h) => { const b = exactBounds(E); const s = stemsAt(E, h.cap * 0.25); const cs = s && cut(E, [rect(s.first[1], h.cap * 0.3, b.xMax + 50, b.yMax + 50)], 'difference'); return cs && { cs }; }],
  F: ['E', 'E without its foot', (E, h) => { const b = exactBounds(E); const s = stemsAt(E, h.cap * 0.25); const cs = s && cut(E, [rect(s.first[1], b.yMin - 50, b.xMax + 50, h.cap * 0.3)], 'difference'); return cs && { cs }; }],
  Q: ['O', 'O: add the tail', O => ({ cs: O })], C: ['O', 'O opened at the right', (O, h) => { const b = exactBounds(O); const cs = cut(O, [rect((b.xMin + b.xMax) / 2 + (b.xMax - b.xMin) * 0.12, h.cap * 0.33, b.xMax + 50, h.cap * 0.67)], 'difference'); return cs && { cs }; }], G: ['C', 'C: add the bar', C => ({ cs: C })],
  R: ['P', 'P: add the leg', P => ({ cs: P })], B: ['P', 'P: add the lower bowl', P => ({ cs: P })], W: ['V', 'two V side by side', (v) => { const b = exactBounds(v); const by = (b.xMax - b.xMin) * 0.8; return { cs: [...v, ...shift(v, by)], wider: by }; }], 9: ['6', '6 turned round', (s, h) => { const b = exactBounds(s); return { cs: turned(s, (b.xMin + b.xMax) / 2, h.cap / 2) }; }], 6: ['9', '9 turned round', (s, h) => { const b = exactBounds(s); return { cs: turned(s, (b.xMin + b.xMax) / 2, h.cap / 2) }; }],
  c: ['o', 'o opened at the right', (o, h) => { const b = exactBounds(o); const cs = cut(o, [rect((b.xMin + b.xMax) / 2 + (b.xMax - b.xMin) * 0.12, h.x * 0.33, b.xMax + 50, h.x * 0.67)], 'difference'); return cs && { cs }; }], e: ['c', 'c: add the bar', c => ({ cs: c })],
};
/** o with a stem at one side, from `bottom` to `top`, as thick as the o is there. */
const bowl = (o, h, side, bottom, top) => {
  const b = exactBounds(o); const s = stemsAt(o, (b.yMin + b.yMax) / 2); if (!s) return { cs: null }; const w = side === 'left' ? s.first[1] - s.first[0] : s.last[1] - s.last[0]; const inn = w * 0.35;
  const cs = side === 'left' ? [rect(b.xMin - w + inn, bottom, b.xMin + inn, top), ...o] : [...o, rect(b.xMax - inn, bottom, b.xMax + w - inn, top)]; return { cs: shift(cs, side === 'left' ? w - inn : 0).map(c => c.map(q => ({ ...q, x: r(q.x) }))), wider: w - inn, straight: side };
};

const heights = (p) => { const x = p.os2.sxHeight || r(p.upm * 0.5); const cap = p.os2.sCapHeight || r(p.upm * 0.7); return { x, cap, asc: Math.max(cap, r(x * 1.45)), desc: -r(x * 0.42) }; };
/**
 * What an undrawn letter could begin from.
 * @param {string} ch  @param {{ parent?: string|null }} o  parent: the letter its group is named after (drawingOrder.js `parentOf`)
 * @returns {{ from: string, gid: number, how: string, contours: object[][], advance: number, live: object[]|null }|null}
 */
export const beginningOf = (p, ch, { parent = null } = {}) => {
  const at = (c) => p.glyphs.findIndex(g => !g.removed && g.unicodes.includes(c.codePointAt(0))); const drawn = (c) => { const i = at(c); return i > 0 && hasDrawing(p, p.glyphs[i]) ? i : -1; };
  const own = MAKE[ch]; const rows = own ? [own] : [];
  for (const [from, how, make] of rows) {
    const gid = drawn(from); if (gid < 0) continue; const cs = resolveContours(p, gid).map(c => c.map(q => ({ ...q }))); let got = null; try { got = make(cs, heights(p)); } catch { got = null; } if (!got?.cs?.length) continue;
    const plain = got.cs === cs; const g = p.glyphs[gid];
    return { from, gid, how, contours: got.cs.map(c => c.map(q => ({ ...q, x: r(q.x), y: r(q.y) }))), advance: Math.max(1, r(g.advance + (got.wider || 0) - (got.narrower || 0))), live: plain && g.meta?.live && !g.components?.length ? g.meta.live : null };
  }
  const gid = parent && parent !== ch ? drawn(parent) : -1; if (gid < 0) return null; const g = p.glyphs[gid];
  return { from: parent, gid, how: `the strokes of ${parent}, to change into ${ch}`, contours: resolveContours(p, gid).map(c => c.map(q => ({ ...q }))), advance: g.advance, live: !g.components?.length && g.meta?.live?.length ? g.meta.live : null };
};
/** Put a beginning into its glyph. A glyph with a drawing is left as it is. */
export const beginLetter = (p, ch, o) => { const gid = p.glyphs.findIndex(g => !g.removed && g.unicodes.includes(ch.codePointAt(0))); if (gid < 1 || hasDrawing(p, p.glyphs[gid])) return { project: p, gid }; const b = beginningOf(p, ch, o); if (!b) return { project: p, gid }; const q = setSpacing(setOutline(p, gid, { contours: b.contours, components: [] }), gid, { advance: b.advance }); return { project: setMeta(q, [gid], { begun: shapeMark(q.glyphs[gid].contours), ...(b.live && { live: b.live }) }), gid }; };

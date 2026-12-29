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
import { drawnInMasters } from './generators';
import { leanOf } from './anchors';
import { toolUnderDesigns } from './designs';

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
  R: ['P', 'P: add the leg', P => ({ cs: P })], B: ['P', 'P: add the lower bowl', P => ({ cs: P })], W: ['V', 'two V side by side', (v) => { const b = exactBounds(v); const by = (b.xMax - b.xMin) * 0.8; return { cs: [...v, ...shift(v, by)], wider: by }; }], 9: ['6', '6 turned round', (s) => { const b = exactBounds(s); return { cs: turned(s, (b.xMin + b.xMax) / 2, (b.yMin + b.yMax) / 2) }; }], 6: ['9', '9 turned round', (s) => { const b = exactBounds(s); return { cs: turned(s, (b.xMin + b.xMax) / 2, (b.yMin + b.yMax) / 2) }; }], // (figures need not be as high as the capitals: they turn about their own middle)
  c: ['o', 'o opened at the right', (o, h) => { const b = exactBounds(o); const cs = cut(o, [rect((b.xMin + b.xMax) / 2 + (b.xMax - b.xMin) * 0.12, h.x * 0.33, b.xMax + 50, h.x * 0.67)], 'difference'); return cs && { cs }; }], e: ['c', 'c: add the bar', c => ({ cs: c })],
};
/** o with a stem at one side, from `bottom` to `top`, as thick as the o is there. */
const bowl = (o, h, side, bottom, top) => {
  const b = exactBounds(o); const s = stemsAt(o, (b.yMin + b.yMax) / 2); if (!s) return { cs: null }; const w = side === 'left' ? s.first[1] - s.first[0] : s.last[1] - s.last[0]; const inn = w * 0.35;
  const cs = side === 'left' ? [rect(b.xMin - w + inn, bottom, b.xMin + inn, top), ...o] : [...o, rect(b.xMax - inn, bottom, b.xMax + w - inn, top)]; return { cs: shift(cs, side === 'left' ? w - inn : 0).map(c => c.map(q => ({ ...q, x: r(q.x) }))), wider: w - inn, straight: side };
};

// Ethiopic: seven forms of every sign, the first with the vowel ä. Most rows change alike: an arm at the middle of the right leg for u,
// at its foot for i, a ring at the foot for e, and a left leg cut short for a. For o most signs on legs have
// all but the left one cut short. The sixth, and the seventh of the other rows, differ from row to row: they begin as the first
// form, to be changed by hand.
const rightLeg = (cs, share) => { const b = exactBounds(cs); const h = b.yMax - b.yMin; const l = inkSpans(cs, 'x', b.yMin + h * share); const s = l[l.length - 1]; const w = l.length ? Math.min(...l.map(q => q[1] - q[0])) : 0; return s && { b, h, x: s[1], w: Math.max(20, Math.min(w, h * 0.22)), first: l[0], many: l.length > 1 }; };
const circle = (x, y, rad, back) => { const k = rad * 0.5523; const at = [[x - rad, y], [x, y + rad], [x + rad, y], [x, y - rad]]; const tan = [[0, k], [k, 0], [0, -k], [-k, 0]]; const l = at.flatMap(([a, b], i) => { const n = at[(i + 1) % 4]; return [{ x: a, y: b, on: true }, { x: a + tan[i][0], y: b + tan[i][1], on: false, cubic: true }, { x: n[0] - tan[(i + 1) % 4][0], y: n[1] - tan[(i + 1) % 4][1], on: false, cubic: true }]; }); return back ? [l[0], ...l.slice(1).reverse()] : l; };
const ORDERS = [null,
  ['with an arm at the middle of the right leg', (cs) => { const g = rightLeg(cs, 0.45); const y = g.b.yMin + g.h * 0.45; return { cs: [...cs, rect(g.x - g.w * 0.4, y - g.w * 0.4, g.x + g.w * 1.5, y + g.w * 0.4)], wider: g.w * 1.5 }; }],
  ['with an arm at the foot of the right leg', (cs) => { const g = rightLeg(cs, 0.08); return { cs: [...cs, rect(g.x - g.w * 0.4, g.b.yMin, g.x + g.w * 1.5, g.b.yMin + g.w * 0.8)], wider: g.w * 1.5 }; }],
  ['with the left leg cut short', (cs) => { const g = rightLeg(cs, 0.15); if (!g.many) return null; const got = cut(cs, [rect(g.b.xMin - 50, g.b.yMin - 50, g.first[1] + 1, g.b.yMin + g.h * 0.3)], 'difference'); return got && { cs: got }; }],
  ['with a ring at the foot of the right leg', (cs) => { const g = rightLeg(cs, 0.08); const rad = g.w * 1.15; const x = g.x + rad * 0.8; const y = g.b.yMin + rad; return { cs: [...cs, circle(x, y, rad), circle(x, y, rad * 0.45, true)], wider: rad * 1.8 }; }],
  null,
  ['with all but the left leg cut short', (cs) => { const g = rightLeg(cs, 0.15); if (!g.many) return null; const got = cut(cs, [rect(g.first[1] + 1, g.b.yMin - 50, g.b.xMax + 50, g.b.yMin + g.h * 0.3)], 'difference'); return got && { cs: got }; }],
];
const LEGS = new Set('ሐሰሸበቨአከኸዘዠደጀጠጰጸ'); // (rows whose seventh form is made that way)
const orderOf = (ch) => { const cp = ch.codePointAt(0); if (cp < 0x1200 || cp > 0x1357 || [...ch].length !== 1) return null; const o = (cp - 0x1200) % 8; if (o < 1 || o > 6) return null; const from = String.fromCodePoint(cp - o); const way = o === 6 && !LEGS.has(from) ? null : ORDERS[o]; return { from, how: `${from} ${way?.[0] || ''}`, make: way?.[1] || (() => null) }; };
// (an old font does not say its heights: they are read from x and H then)
const topOf = (p, ch) => { const i = p.glyphs.findIndex(g => !g.removed && g.unicodes.includes(ch.codePointAt(0))); const b = i < 0 ? null : exactBounds(resolveContours(p, i)); return b ? r(b.yMax) : 0; };
const heights = (p) => { const x = p.os2.sxHeight || topOf(p, 'x') || r(p.upm * 0.5); const cap = p.os2.sCapHeight || topOf(p, 'H') || r(p.upm * 0.7); return { x, cap, asc: Math.max(cap, r(x * 1.45)), desc: -r(x * 0.42) }; };
/**
 * What an undrawn letter could begin from.
 * @param {string} ch  @param {{ parent?: string|null }} o  parent: the letter its group is named after (drawingOrder.js `parentOf`)
 * @returns {{ from: string, gid: number, how: string, contours: object[][], advance: number, live: object[]|null }|null}
 */
export const beginningOf = (p, ch, { parent = null } = {}) => {
  const at = (c) => p.glyphs.findIndex(g => !g.removed && g.unicodes.includes(c.codePointAt(0))); const drawn = (c) => { const i = at(c); return i > 0 && hasDrawing(p, p.glyphs[i]) ? i : -1; };
  // (stems and cuts are upright: in an italic a letter is stood up for them, and leans again afterwards)
  const tan = leanOf(p); const lean = (cs, k) => (k ? cs.map(c => c.map(q => ({ ...q, x: q.x + k * q.y }))) : cs);
  const own = MAKE[ch]; const rows = own ? [own] : [];
  for (const [from, how, make] of rows) {
    const gid = drawn(from); if (gid < 0) continue; const cs = lean(resolveContours(p, gid).map(c => c.map(q => ({ ...q }))), -tan); let got = null; try { got = make(cs, heights(p)); } catch { got = null; } if (!got?.cs?.length) continue;
    const plain = got.cs === cs; const g = p.glyphs[gid];
    return { from, gid, how, contours: lean(got.cs, tan).map(c => c.map(q => ({ ...q, x: r(q.x), y: r(q.y) }))), advance: Math.max(1, r(g.advance + (got.wider || 0) - (got.narrower || 0))), live: plain && g.meta?.live && !g.components?.length ? g.meta.live : null };
  }
  const order = orderOf(ch); if (order) { const gid = drawn(order.from); if (gid > 0) { const g = p.glyphs[gid]; const cs = lean(resolveContours(p, gid).map(c => c.map(q => ({ ...q }))), -tan); let got = null; try { got = order.make(cs); } catch { got = null; } const kept = got?.cs?.length ? got : { cs }; return { from: order.from, gid, how: got?.cs?.length ? order.how : `the strokes of ${order.from}, to change into ${ch}`, contours: lean(kept.cs, tan).map(c => c.map(q => ({ ...q, x: r(q.x), y: r(q.y) }))), advance: r(g.advance + (kept.wider || 0)), live: null }; } }
  const gid = parent && parent !== ch ? drawn(parent) : -1; if (gid < 0) return null; const g = p.glyphs[gid];
  return { from: parent, gid, how: `the strokes of ${parent}, to change into ${ch}`, contours: resolveContours(p, gid).map(c => c.map(q => ({ ...q }))), advance: g.advance, live: !g.components?.length && g.meta?.live?.length ? g.meta.live : null };
};
/** Put a beginning into its glyph, in every master from the letter there. A glyph with a drawing is left as it is. */
export const beginLetter = (p, ch, o) => toolUnderDesigns(p, d => letterBegun(d, ch, o));
const letterBegun = (p, ch, o) => { const gid = p.glyphs.findIndex(g => !g.removed && g.unicodes.includes(ch.codePointAt(0))); if (gid < 1 || hasDrawing(p, p.glyphs[gid])) return { project: p, gid }; const b = beginningOf(p, ch, o); if (!b) return { project: p, gid }; let q = setSpacing(setOutline(p, gid, { contours: b.contours, components: [] }), gid, { advance: b.advance });
  q = drawnInMasters(p)(q, gid, b.gid, (mp) => { const there = mp.glyphs[gid].contours.length ? null : beginningOf(mp, ch, o); return there?.gid === b.gid ? there : null; }); return { project: setMeta(q, [gid], { begun: shapeMark(q.glyphs[gid].contours), ...(b.live && { live: b.live }) }), gid }; };

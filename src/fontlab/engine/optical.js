// What the eye sees and numbers hide: round letters that look too short, level strokes that look
// too heavy, joins that clog, and letters darker or lighter than their neighbours.

import { setOutline } from './edits';
import { resolveContours } from './project';
import { exactBounds } from './outline';
import { inkSpans, thicknessMap } from './stems';
import { scriptOf, SCRIPT_BY_ID } from './scripts';
import { headlineBand, headlineIn } from './headline';
import { smooth, warp } from './warps';

const r = Math.round;
const median = (l) => { const s = l.slice().sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : 0; };
export const OPTICAL_KINDS = [
  { id: 'overshoot', name: 'Round letters look short', about: 'A curve has to pass the line a little, or it looks smaller than a flat letter beside it.', fix: 'Let them pass the line' },
  { id: 'level', name: 'Level strokes look heavy', about: 'A level stroke as thick as the upright ones looks thicker.' },
  { id: 'clog', name: 'Clogged joins', about: 'Where strokes meet, the ink fills up at small sizes. Thin the strokes into the join, or cut into the corner.' },
  { id: 'stress', name: 'Weight on the wrong side', about: 'The other letters are thick on one slant and thin on the other, as a pen held at one angle makes them. In this one it is the other way round: it may have been mirrored, or drawn with the pen turned.' },
  { id: 'dark', name: 'Darker or lighter than the rest', about: 'How much of its room a letter fills with ink, against letters of its own kind.' },
];

/** How an outline ends at its top or bottom: 'flat' (a level edge), 'round' (a curve), or 'point'. */
export const endKind = (contours, which, tol) => {
  const b = exactBounds(contours); if (!b) return null; const y = which === 'top' ? b.yMax : b.yMin; const dir = which === 'top' ? -1 : 1;
  const wide = (d) => { const s = inkSpans(contours, 'x', y + dir * d); return s.reduce((m, q) => Math.max(m, q[1] - q[0]), 0); };
  const a = wide(Math.max(0.6, tol * 0.12)); const c = wide(tol); if (!c) return null;
  if (a > c * 0.64) return 'flat'; // (B, D, P and R have a level edge that goes over into a bowl: 0.69 to 0.95 of the width in good fonts; a round letter has 0.4, or 0.6 with a square bowl)
  // a curve widens quickly at first and then slowly; a point evenly
  return c > tol * 5 && wide(tol * 0.25) > c * 0.4 ? 'round' : 'point'; // the round end of one stroke is not a bowl
};
/** Letters of upright and level strokes (a slanting one says nothing here). */
const UPRIGHT = new Set('BDEFGHIJLOPQRTUabcdefghijlmnopqrtuΒΓΔΕΗΘΙΟΠΡΤБВГЕНОПРСТЦЧШЩЪЫЬЭЮЯбвгенопрстцчшщъыьэюя');
const kindOfLetter = (cp) => { const s = String.fromCodePoint(cp); const id = scriptOf(cp); return /\p{Lu}/u.test(s) ? `${id}:capital` : /\p{Ll}/u.test(s) ? `${id}:small` : /\p{Nd}/u.test(s) ? 'figure' : /\p{Lo}/u.test(s) ? `${id}:letter` : null; };
const areaOf = (contours, b, steps = 28) => { let a = 0; const h = (b.yMax - b.yMin) / steps; for (let k = 0; k < steps; k++) inkSpans(contours, 'x', b.yMin + h * (k + 0.5), 10).forEach(([x, z]) => { a += (z - x) * h; }); return a; };

/** How much thicker the strokes that run down to the right are than those that run up to the right (as a logarithm), or null when a letter has too little of either. */
const slantOf = (cs, upm) => {
  const { rays } = thicknessMap(cs, Math.max(10, upm / 60)); const down = []; const up = []; const most = upm * 0.3;
  rays.forEach((q) => { if (q.w > most) return; const a = Math.abs(q.nx); const b = Math.abs(q.ny); if (a < 0.25 || b < 0.25) return; (q.nx * q.ny > 0 ? down : up).push(q.w); }); // (an edge that looks up to the right belongs to a stroke that runs down to the right)
  return down.length < 5 || up.length < 5 || down.length + up.length < rays.length * 0.3 ? null : Math.log(median(down) / median(up));
};

/**
 * Look over the letters drawn.
 * `parts`: 'shape' compares letters with each other, 'strokes' looks at each on its own (slower).
 * @returns {{ rows: { kind, gid, which?, by, note }[], looked: number }} by: units, or percent for 'dark'
 */
export const opticalCheck = (p, { only = null, parts = ['shape', 'strokes'] } = {}) => {
  const rows = []; const upm = p.upm; const band = headlineBand(p); const letters = [];
  p.glyphs.forEach((g, gid) => {
    if (g.removed || (only && !only.has(gid))) return; const cp = g.unicodes.find(c => kindOfLetter(c)); if (cp === undefined) return;
    const cs = resolveContours(p, gid); const b = exactBounds(cs); if (!b) return; letters.push({ gid, g, cs, b, cp, kind: kindOfLetter(cp), lined: !!(band && headlineIn(cs, band)) });
  });
  const groups = new Map(); letters.forEach(x => (groups.get(x.kind) || groups.set(x.kind, []).get(x.kind)).push(x));
  groups.forEach((list, kind) => {
    if (list.length < 3 || !parts.includes('shape')) return;
    // overshoot: flat ends tell where the line is, curves must pass it
    const cased = /capital|small|figure/.test(kind);
    if (cased) ['top', 'bottom'].forEach((which) => {
      const v = (x) => (which === 'top' ? x.b.yMax : x.b.yMin); const sign = which === 'top' ? 1 : -1; const ends = list.map(x => ({ x, end: endKind(x.cs, which, upm * 0.02) }));
      const flats = ends.filter(q => q.end === 'flat').map(q => r(v(q.x))); if (flats.length < 2) return;
      const lines = [...new Set(flats)].filter(y => flats.filter(z => Math.abs(z - y) <= 3).length >= 2);
      ends.filter(q => q.end === 'round').forEach(({ x }) => { const line = lines.filter(y => Math.abs(y - v(x)) < upm * 0.025).sort((a, c) => Math.abs(a - v(x)) - Math.abs(c - v(x)))[0]; if (line === undefined) return; const over = (v(x) - line) * sign; if (over < upm * 0.005) rows.push({ kind: 'overshoot', gid: x.gid, which, line, by: r(upm * 0.012 - over), note: which }); });
    });
    // darkness: ink in the room between the sides, as tall as the letters of this kind usually are
    const tall = median(list.map(x => x.b.yMax - x.b.yMin)); const dark = list.map(x => ({ x, d: areaOf(x.cs, x.b) / (Math.max(1, x.g.advance) * Math.max(tall, (x.b.yMax - x.b.yMin) * 0.8)) }));
    const usual = median(dark.map(q => q.d)); const off = median(dark.map(q => Math.abs(q.d - usual))) || 0.01;
    if (list.length >= 6) dark.forEach(({ x, d }) => { const by = (d / usual - 1) * 100; if (Math.abs(by) > 22 && Math.abs(d - usual) > off * 3) rows.push({ kind: 'dark', gid: x.gid, by: r(by), note: by > 0 ? 'darker' : 'lighter' }); });
  });
  if (parts.includes('shape')) { // where the weight lies: the thickness of what runs down to the right beside what runs up to the right
    const by = letters.filter(x => String.fromCodePoint(x.cp).normalize('NFD').length === 1).map(x => ({ x, s: slantOf(x.cs, upm) })).filter(q => q.s !== null); const usual = median(by.map(q => q.s)); const same = by.filter(q => Math.sign(q.s) === Math.sign(usual) && Math.abs(q.s) > 0.1).length;
    if (Math.abs(usual) > 0.12 && by.length >= 5 && same >= by.length * 0.6) by.forEach(({ x, s }) => { if (Math.sign(s) !== Math.sign(usual) && Math.abs(s) > 0.12) rows.push({ kind: 'stress', gid: x.gid, by: r((Math.exp(Math.abs(s)) - 1) * 100), note: usual > 0 ? 'thick where the others are thin' : 'thin where the others are thick' }); });
  }
  if (parts.includes('strokes')) letters.forEach(({ gid, cs, b, cp, lined }) => {
    const w = b.xMax - b.xMin; const h = b.yMax - b.yMin; if (w < upm * 0.12 || h < upm * 0.2) return;
    const near = (axis) => { const out = []; for (let k = 1; k < 16; k++) { const at = axis === 'x' ? b.yMin + (h * k) / 16 : b.xMin + (w * k) / 16; inkSpans(cs, axis, at, 12).forEach(([a, z]) => { if (z - a < (axis === 'x' ? w : h) * 0.42) out.push(z - a); }); } return out; };
    const up = near('x'); const across = near('y'); const thin = (l) => { const s = l.slice().sort((a, c) => a - c); return s[Math.floor(s.length * 0.35)]; };
    if (!lined && UPRIGHT.has(String.fromCodePoint(cp).normalize('NFD')[0]) && up.length > 5 && across.length > 5) { const U = thin(up); const A = thin(across); if (A > U * 1.02 && A - U > 1) rows.push({ kind: 'level', gid, by: r(A - U * 0.92), note: '' }); }
    const map = thicknessMap(cs, Math.max(8, upm / 90)); if (map.rays.length > 20) {
      const usual = median(map.rays.map(q => q.w)); const thick = map.rays.filter(q => q.w > usual * 1.9 && q.w < usual * 3); const share = thick.length / map.rays.length;
      if (share > 0.05 && share < 0.3) { const s = thick.reduce((m, q) => (q.w > m.w ? q : m)); rows.push({ kind: 'clog', gid, by: r(s.w - usual), at: [r(s.x + (s.nx * s.w) / 2), r(s.y + (s.ny * s.w) / 2)], note: '' }); }
    }
  });
  return { rows, looked: letters.length };
};
/**
 * The grey of the text: how much of its room (its width, as tall as the letters of its kind usually are) each letter fills
 * with ink, in groups of a kind (small letters, capitals, the letters of a script without case), and against the grey of
 * the largest group.
 * @returns {{ kind: string, script: string, usual: number, by: number, items: { gid, d: number, by: number }[] }[]}
 *   usual: the middle letter's share of ink (0 to 1); by: percent darker (+) or lighter (−), of a group against the largest, of a letter against its group
 */
export const greyOf = (p) => {
  const groups = new Map();
  p.glyphs.forEach((g, gid) => {
    if (g.removed || !(g.advance > 0)) return; const cp = g.unicodes.find(c => kindOfLetter(c)); if (cp === undefined) return;
    const cs = resolveContours(p, gid); const b = exactBounds(cs); if (!b) return; const kind = kindOfLetter(cp);
    (groups.get(kind) || groups.set(kind, []).get(kind)).push({ gid, cp, area: areaOf(cs, b), tall: b.yMax - b.yMin, wide: g.advance });
  });
  const out = [...groups].filter(([, l]) => l.length >= 2).map(([kind, l]) => {
    const tall = median(l.map(x => x.tall)); const items = l.map(x => ({ gid: x.gid, d: x.area / (x.wide * Math.max(tall, x.tall * 0.8)) })); const usual = median(items.map(x => x.d));
    return { kind, script: kind === 'figure' ? '' : scriptOf(l[0].cp), usual, by: 0, items: items.map(x => ({ ...x, by: r((x.d / usual - 1) * 100) })) };
  }).sort((a, b) => b.items.length - a.items.length);
  return out.map(g => ({ ...g, by: r((g.usual / out[0].usual - 1) * 100) }));
};
/** Let round letters pass the line: only the outer part of the curve moves. */
export const fixOvershoot = (p, rows) => {
  let q = p; let fixed = 0;
  rows.filter(x => x.kind === 'overshoot').forEach((x) => {
    const g = q.glyphs[x.gid]; if (!g.contours.length) return; const b = exactBounds(g.contours); const h = b.yMax - b.yMin; const up = x.which === 'top'; const by = up ? x.by : -x.by;
    q = setOutline(q, x.gid, { contours: warp(g.contours, (_, y) => [0, by * smooth(((up ? y - b.yMin : b.yMax - y) / h - 0.45) / 0.55)]) }); fixed++;
  });
  return { project: q, fixed };
};
export const scriptLabel = (cp) => SCRIPT_BY_ID[scriptOf(cp)]?.name || '';

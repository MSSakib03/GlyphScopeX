// Hangul syllables from jamo. A syllable (U+AC00–U+D7A3) is an initial consonant (L, 19), a
// vowel (V, 21) and an optional final consonant (T, 27): 11,172 in all, made by arithmetic
// (Unicode §3.12). Fonts draw the 67 jamo and build the syllables from them: the initial sits left
// of a vertical vowel (ㅏ), above a horizontal one (ㅗ), in the corner of a mixed one (ㅘ), and a
// final pushes both up. Each syllable here is made of components, so redrawing a jamo redraws
// every syllable it is in; a designer then adjusts the ones that need it.

import { replaceGlyphs } from './edits';

export const S_BASE = 0xAC00;
export const L_COUNT = 19; export const V_COUNT = 21; export const T_COUNT = 28; // T 0 = no final
export const S_COUNT = L_COUNT * V_COUNT * T_COUNT; // 11,172

/** Conjoining jamo of each position, and the compatibility jamo (ㄱ ㅏ…) that stand in for them. */
const L_CONJ = (i) => 0x1100 + i;
const V_CONJ = (i) => 0x1161 + i;
const T_CONJ = (i) => 0x11A7 + i; // i ≥ 1
const L_COMPAT = [0x3131, 0x3132, 0x3134, 0x3137, 0x3138, 0x3139, 0x3141, 0x3142, 0x3143, 0x3145, 0x3146, 0x3147, 0x3148, 0x3149, 0x314A, 0x314B, 0x314C, 0x314D, 0x314E];
const V_COMPAT = (i) => 0x314F + i;
const T_COMPAT = [null, 0x3131, 0x3132, 0x3133, 0x3134, 0x3135, 0x3136, 0x3137, 0x3139, 0x313A, 0x313B, 0x313C, 0x313D, 0x313E, 0x313F, 0x3140, 0x3141, 0x3142, 0x3144, 0x3145, 0x3146, 0x3147, 0x3148, 0x314A, 0x314B, 0x314C, 0x314D, 0x314E];

// vowel shapes: vertical (ㅏ ㅐ ㅑ ㅒ ㅓ ㅔ ㅕ ㅖ ㅣ), horizontal (ㅗ ㅛ ㅜ ㅠ ㅡ), mixed (the rest)
const VERTICAL = new Set([0, 1, 2, 3, 4, 5, 6, 7, 20]);
const HORIZONTAL = new Set([8, 12, 13, 17, 18]);
export const vowelShape = (v) => (VERTICAL.has(v) ? 'vertical' : HORIZONTAL.has(v) ? 'horizontal' : 'mixed');

/** The parts of a syllable: { l, v, t } indices (t 0 = none), or null if cp isn't one. */
export const decomposeSyllable = (cp) => {
  const s = cp - S_BASE;
  if (s < 0 || s >= S_COUNT) return null;
  return { l: Math.floor(s / (V_COUNT * T_COUNT)), v: Math.floor((s % (V_COUNT * T_COUNT)) / T_COUNT), t: s % T_COUNT };
};
export const composeSyllable = (l, v, t = 0) => S_BASE + (l * V_COUNT + v) * T_COUNT + t;

/**
 * Where each part goes, as boxes in em units (x 0–1, y −0.12–0.88, the ideographic em box).
 * @returns {{ l: number[], v: number[], t?: number[] }} each box [x0, y0, x1, y1]
 */
export const syllableLayout = (v, hasFinal) => {
  const shape = vowelShape(v);
  const lay = shape === 'vertical'
    ? { l: [0.04, -0.06, 0.6, 0.84], v: [0.5, -0.1, 0.98, 0.86] }
    : shape === 'horizontal'
      ? { l: [0.1, 0.34, 0.9, 0.86], v: [0.02, -0.1, 0.98, 0.42] }
      : { l: [0.04, 0.34, 0.62, 0.86], v: [0.02, -0.1, 0.98, 0.86] };
  if (!hasFinal) return lay;
  // a final consonant takes the bottom third; the rest is squeezed into the top
  const squeeze = ([x0, y0, x1, y1]) => [x0, 0.26 + (y0 + 0.12) * 0.62, x1, 0.26 + (y1 + 0.12) * 0.62];
  return { l: squeeze(lay.l), v: squeeze(lay.v), t: [0.14, -0.1, 0.86, 0.26] };
};

/**
 * The glyph to use for each jamo: the conjoining one (U+1100…) if the font has it, else the
 * compatibility one (U+3131…).
 */
const jamoFinder = (p) => {
  const byCp = new Map();
  p.glyphs.forEach((g, i) => { if (!g.removed && (g.contours?.length || g.components?.length)) g.unicodes.forEach(cp => { if (!byCp.has(cp)) byCp.set(cp, i); }); });
  const get = (a, b) => (byCp.has(a) ? byCp.get(a) : b !== null && byCp.has(b) ? byCp.get(b) : undefined);
  return {
    l: (i) => get(L_CONJ(i), L_COMPAT[i]),
    v: (i) => get(V_CONJ(i), V_COMPAT(i)),
    t: (i) => (i ? get(T_CONJ(i), T_COMPAT[i]) : null),
  };
};

/** Which jamo the font still needs to draw before it can build syllables: { l, v, t } of missing characters. */
export const missingJamo = (p) => {
  const f = jamoFinder(p);
  return {
    l: L_COMPAT.filter((_, i) => f.l(i) === undefined),
    v: Array.from({ length: V_COUNT }, (_, i) => V_COMPAT(i)).filter((_, i) => f.v(i) === undefined),
    t: T_COMPAT.filter((cp, i) => i && f.t(i) === undefined),
  };
};

/**
 * Builds syllables from the font's jamo, as components. Syllables the font has and has drawn by
 * hand, or whose parts were moved by hand, are left alone unless `redo` is set; missing ones are
 * added when `add` is set.
 * @param {object} p the project
 * @param {{ cps?: number[], add?: boolean, redo?: boolean }} opts cps defaults to every syllable
 * @returns {{ project, built: number, added: number, skipped: number, drawn: number }} drawn: those of `skipped` left alone because they are the person's own
 */
export const buildHangul = (p, { cps = null, add = true, redo = false } = {}) => {
  const f = jamoFinder(p);
  const u = p.upm;
  const list = cps || Array.from({ length: S_COUNT }, (_, i) => S_BASE + i);
  const byCp = new Map();
  p.glyphs.forEach((g, i) => { if (!g.removed) g.unicodes.forEach(cp => { if (!byCp.has(cp)) byCp.set(cp, i); }); });
  const place = (gid, [x0, y0, x1, y1]) => {
    const adv = p.glyphs[gid].advance || u;
    const a = ((x1 - x0) * u) / adv; const d = y1 - y0;
    return { glyph: gid, a: +a.toFixed(4), b: 0, c: 0, d: +d.toFixed(4), dx: Math.round(x0 * u), dy: Math.round(y0 * u + 0.12 * u * d) };
  };
  const changes = new Map(); const fresh = [];
  let skipped = 0; let drawn = 0;
  // the places depend only on the syllable, so parts that stand elsewhere were moved (or added) by hand
  const moved = (g, want) => g.components.length !== want.length || g.components.some((c, i) => c.b || c.c || Math.abs(c.dx - want[i].dx) > 1.5 || Math.abs(c.dy - want[i].dy) > 1.5 || Math.abs(c.d - want[i].d) > 0.002);
  list.forEach((cp) => {
    const parts = decomposeSyllable(cp);
    if (!parts) return;
    const l = f.l(parts.l); const v = f.v(parts.v); const t = f.t(parts.t);
    if (l === undefined || v === undefined || t === undefined) { skipped++; return; }
    const lay = syllableLayout(parts.v, !!parts.t);
    const components = [place(l, lay.l), place(v, lay.v), ...(parts.t ? [place(t, lay.t)] : [])];
    const gid = byCp.get(cp);
    if (gid !== undefined) {
      const g = p.glyphs[gid];
      const own = g.contours?.length || (g.components?.length && (!g.meta?.hangul || moved(g, components)));
      if (own && !redo) { skipped++; drawn++; return; }
      changes.set(gid, { ...g, contours: [], components, advance: u, instructions: null, vars: null, edited: true, meta: { ...(g.meta || {}), hangul: true } });
    } else if (add) {
      fresh.push({ name: `uni${cp.toString(16).toUpperCase()}`, unicodes: [cp], advance: u, components, meta: { hangul: true } });
    } else skipped++;
  });
  // new syllables have no glyph yet, so their code points are free: append them in one go; one that was deleted comes back in its own place
  const taken = new Set(); const gone = new Map(); const more = [];
  p.glyphs.forEach((g, i) => { if (g.removed) gone.set(g.name, i); else taken.add(g.name); });
  fresh.forEach((g) => {
    const made = { ...g, contours: [], overlap: false, instructions: null, vars: null, edited: true, lsbDelta: 0 };
    if (taken.has(g.name)) { let k = 1; while (taken.has(`${g.name}.${k}`)) k++; made.name = `${g.name}.${k}`; }
    taken.add(made.name);
    if (gone.has(made.name)) changes.set(gone.get(made.name), made); else more.push(made);
  });
  let q = changes.size ? replaceGlyphs(p, changes) : p;
  if (more.length) q = { ...q, glyphs: [...q.glyphs, ...more] };
  return { project: q, built: changes.size + more.length, added: fresh.length, skipped, drawn };
};

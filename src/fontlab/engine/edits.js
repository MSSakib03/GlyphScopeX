// Changes to a project. Every function returns a new project (the old one is left as it was,
// so it can serve as an undo step); glyphs that don't change keep their objects.

import { makeMatrix, multiply, transformContours, structureKey, boundsOfContours, applyPoint, isIdentity } from './outline';
import { expandGlyphVariations, encodeGlyphVariations } from './gvar';
import { resolveContours, glyphBounds, inkBounds, uniName } from './project';
import { setName } from './tables/name';

const replaceGlyphs = (p, changes) => {
  const glyphs = p.glyphs.slice();
  changes.forEach((g, i) => { glyphs[i] = g; });
  return { ...p, glyphs };
};

/** Default point coordinates and contour ends, as the gvar data of a glyph expects them. */
const varFrame = (g) => {
  if (g.components?.length) return { coords: g.components.map(c => ({ x: c.dx, y: c.dy })), ends: [] };
  const coords = g.contours.flat().map(pt => ({ x: pt.x, y: pt.y }));
  let e = -1;
  const ends = g.contours.map(c => (e += c.length));
  return { coords, ends };
};

/**
 * Variation data for a glyph after its outline changed.
 * - same point structure, `matrix` given: deltas follow the matrix's linear part
 * - same point structure, no matrix: deltas stay (every master moves the same way)
 * - different structure: the glyph no longer varies (null)
 */
const nextVars = (p, before, after, matrix = null, advanceScale = 1) => {
  if (!before.vars || !p.gvarInfo) return null;
  if (structureKey(before) !== structureKey(after)) return null;
  if (!matrix || (isIdentity([matrix[0], matrix[1], matrix[2], matrix[3], 0, 0]) && advanceScale === 1)) return before.vars;
  const { coords, ends } = varFrame(before);
  const total = coords.length + 4;
  const tuples = expandGlyphVariations(before.vars, p.gvarInfo.axisCount, p.gvarInfo.shared, total, coords, ends);
  const [a, b, c, d] = matrix;
  const out = tuples.map(t => {
    const x = t.x.slice(); const y = t.y.slice();
    for (let i = 0; i < coords.length; i++) { x[i] = a * t.x[i] + c * t.y[i]; y[i] = b * t.x[i] + d * t.y[i]; }
    // phantom points: horizontal advance follows only when the advance itself was scaled
    for (let i = coords.length; i < total; i++) { x[i] = t.x[i] * advanceScale; y[i] = t.y[i]; }
    // flipped outlines reverse contour direction; the point order changed with them
    return { ...t, x, y };
  });
  if (a * d - b * c < 0 && !before.components?.length) {
    // reverseContour keeps point 0 and reverses the rest: reorder deltas the same way
    let start = 0;
    const re = (arr) => { const o = arr.slice(); start = 0; before.contours.forEach(cn => { const seg = arr.slice(start + 1, start + cn.length).reverse(); seg.forEach((v, k) => { o[start + 1 + k] = v; }); start += cn.length; }); return o; };
    out.forEach(t => { t.x = re(t.x); t.y = re(t.y); });
  }
  return encodeGlyphVariations(out);
};

/** Replace a glyph's outline (contours or components). */
export const setOutline = (p, gid, { contours, components }, { matrix = null } = {}) => {
  const g = p.glyphs[gid];
  const next = { ...g, contours: contours ?? g.contours, components: components ?? g.components, edited: true, instructions: null };
  next.vars = nextVars(p, g, next, matrix);
  return replaceGlyphs(p, new Map([[gid, next]]));
};

/**
 * Move, scale, rotate or flip glyphs. `spec(bounds, glyph)` returns makeMatrix options, so the
 * origin can depend on each glyph (e.g. its own centre).
 * @param {{ keepSidebearings?: boolean, scaleAdvance?: boolean }} opts
 */
export const transformGlyphs = (p, gids, spec, { scaleAdvance = false, keepSidebearings = false } = {}) => {
  const changes = new Map();
  const cache = new Map();
  gids.forEach(gid => {
    const g = p.glyphs[gid];
    if (!g || (!g.contours.length && !g.components?.length)) return;
    const b = glyphBounds(p, gid, cache);
    const opts = typeof spec === 'function' ? spec(b, g) : spec;
    let m = makeMatrix(opts);
    let widthChange = null;
    if (keepSidebearings && b) {
      const nb = boundsOfContours(transformContours(resolveContours(p, gid, 0, cache), m));
      if (nb) {
        m = multiply([1, 0, 0, 1, b.xMin - nb.xMin, 0], m);
        widthChange = (nb.xMax - nb.xMin) - (b.xMax - b.xMin);
      }
    }
    let next;
    if (g.components?.length) {
      next = { ...g, components: g.components.map(c => {
        const [dx, dy] = applyPoint(m, c.dx, c.dy);
        // compose the component's own matrix with the linear part of m
        return { ...c, dx: Math.round(dx), dy: Math.round(dy), a: m[0] * c.a + m[2] * c.b, b: m[1] * c.a + m[3] * c.b, c: m[0] * c.c + m[2] * c.d, d: m[1] * c.c + m[3] * c.d };
      }) };
    } else next = { ...g, contours: transformContours(g.contours, m).map(c => c.map(pt => ({ ...pt, x: Math.round(pt.x), y: Math.round(pt.y) }))) };
    const sx = Math.hypot(m[0], m[1]);
    let advance = g.advance;
    if (widthChange !== null) advance = Math.max(0, Math.round(g.advance + widthChange));
    else if (scaleAdvance) advance = Math.round(g.advance * sx);
    next = { ...next, advance, edited: true, instructions: null };
    next.vars = nextVars(p, g, next, m, scaleAdvance ? sx : 1);
    changes.set(gid, next);
  });
  return replaceGlyphs(p, changes);
};

/** Set advance widths, or side bearings (moving the outline). */
export const setSpacing = (p, gid, { advance, lsb, rsb }) => {
  const g = p.glyphs[gid];
  const b = glyphBounds(p, gid);
  let next = { ...g };
  if (b && lsb !== undefined && Math.round(lsb) !== Math.round(b.xMin)) {
    const dx = Math.round(lsb - b.xMin);
    next = transformGlyphs(p, [gid], { dx }).glyphs[gid];
    next.advance = g.advance + dx;
  }
  if (advance !== undefined) next.advance = Math.max(0, Math.round(advance));
  if (b && rsb !== undefined) {
    const xMin = lsb !== undefined ? lsb : b.xMin;
    next.advance = Math.max(0, Math.round(xMin + (b.xMax - b.xMin) + rsb));
  }
  next.edited = true;
  return replaceGlyphs(p, new Map([[gid, next]]));
};

export const setGlyphProps = (p, gid, patch) => replaceGlyphs(p, new Map([[gid, { ...p.glyphs[gid], ...patch }]]));

/** Give code points to a glyph; they are taken away from any other glyph. */
export const setUnicodes = (p, gid, unicodes) => {
  const set = new Set(unicodes);
  const changes = new Map();
  p.glyphs.forEach((g, i) => {
    if (i === gid) return;
    if (g.unicodes.some(c => set.has(c))) changes.set(i, { ...g, unicodes: g.unicodes.filter(c => !set.has(c)) });
  });
  changes.set(gid, { ...p.glyphs[gid], unicodes: [...set].sort((a, b) => a - b) });
  return replaceGlyphs(p, changes);
};

/** Add a glyph at the end. */
export const addGlyph = (p, { name, unicodes = [], advance = Math.round(p.upm / 2), contours = [], components = [] } = {}) => {
  const taken = new Set(p.glyphs.map(g => g.name));
  let base = name || (unicodes.length ? uniName(unicodes[0]) : `glyph${p.glyphs.length}`);
  let n = base; let k = 1;
  while (taken.has(n)) n = `${base}.${k++}`;
  const g = { name: n, unicodes: [], advance, contours, components, overlap: false, instructions: null, vars: null, edited: true, lsbDelta: 0 };
  const q = { ...p, glyphs: [...p.glyphs, g] };
  return unicodes.length ? setUnicodes(q, q.glyphs.length - 1, unicodes) : q;
};

/** Remove glyphs: their code points and outlines go; the slot stays until export compacts the font. */
export const clearGlyphs = (p, gids) => {
  const changes = new Map();
  gids.forEach(gid => { if (gid > 0) changes.set(gid, { ...p.glyphs[gid], unicodes: [], contours: [], components: [], vars: null, instructions: null, edited: true, removed: true }); });
  return replaceGlyphs(p, changes);
};

/** Turn components into plain contours. */
export const decompose = (p, gid) => {
  const g = p.glyphs[gid];
  if (!g.components?.length) return p;
  const contours = resolveContours(p, gid).map(c => c.map(pt => ({ ...pt, x: Math.round(pt.x), y: Math.round(pt.y) })));
  const next = { ...g, contours, components: [], edited: true, instructions: null, vars: null };
  return replaceGlyphs(p, new Map([[gid, next]]));
};

export const setNames = (p, entries) => {
  let names = p.names;
  Object.entries(entries).forEach(([id, value]) => { names = setName(names, Number(id), value); });
  return { ...p, names };
};

export const setVerticalMetrics = (p, m) => ({
  ...p,
  hhea: { ...p.hhea, ...pick(m, ['ascender', 'descender', 'lineGap']) },
  os2: { ...p.os2, ...pick(m, ['sTypoAscender', 'sTypoDescender', 'sTypoLineGap', 'usWinAscent', 'usWinDescent', 'sxHeight', 'sCapHeight', 'fsSelection']) },
  dirtyCaches: true,
});

export const setOS2 = (p, patch) => ({ ...p, os2: { ...p.os2, ...patch } });
export const setHead = (p, patch) => ({ ...p, head: { ...p.head, ...patch } });
export const setPost = (p, patch) => ({ ...p, post: { ...p.post, ...patch } });

const pick = (o, keys) => Object.fromEntries(keys.filter(k => o[k] !== undefined).map(k => [k, o[k]]));

/**
 * Move glyphs inside [bottom, top]: a glyph that fits is moved up or down; one taller than the
 * space is shrunk (about its own centre, side spacing kept) and then placed at the bottom.
 */
export const fitInside = (p, gids, top, bottom) => {
  let q = p;
  gids.forEach(gid => {
    const b = inkBounds(q, gid);
    if (!b || (b.yMax <= top && b.yMin >= bottom)) return;
    const h = b.yMax - b.yMin; const room = top - bottom;
    if (h <= room) {
      const dy = b.yMax > top ? top - b.yMax : bottom - b.yMin;
      q = transformGlyphs(q, [gid], { dy: Math.round(dy) });
    } else {
      const s = room / h;
      q = transformGlyphs(q, [gid], { sx: s, sy: s, ox: (b.xMin + b.xMax) / 2, oy: b.yMin, dy: Math.round(bottom - b.yMin) }, { keepSidebearings: true });
    }
  });
  return q;
};

/** Put each glyph's bottom (or top) at a height. */
export const alignGlyphs = (p, gids, edge, value) => {
  let q = p;
  gids.forEach(gid => {
    const b = inkBounds(q, gid);
    if (!b) return;
    const dy = Math.round(value - (edge === 'top' ? b.yMax : edge === 'middle' ? (b.yMin + b.yMax) / 2 : b.yMin));
    if (dy) q = transformGlyphs(q, [gid], { dy });
  });
  return q;
};

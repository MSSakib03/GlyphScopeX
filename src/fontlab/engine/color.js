// Colour fonts (COLR version 0 with CPAL): a colour glyph is a stack of layers, each one an
// ordinary glyph filled with a colour from the font's palettes. Emoji, icons, display and
// chromatic type, and multi-colour lettering in any script work this way in every browser and in
// Windows, macOS, iOS and Android.
//
// In the project: the palettes are in the source (`design.palettes`: palettes of '#RRGGBBAA'
// colours, all the same length), a glyph's layers in `glyph.meta.colorLayers`
// ([{ glyph: name, color: index }], the first layer at the back; color -1 is the text colour).
// The glyph's own outline stays what apps without colour show.

import { sourceOf, setSource, setMeta, metaOf } from './source';
import { addGlyph } from './edits';
import { Reader } from './binary';
import { exactBounds } from './outline';
import { resolveContours } from './project';
import { gradientColr } from './colorGradients';

export const FOREGROUND = -1;
const DEFAULT_PALETTE = ['#E63946FF', '#F4A261FF', '#2A9D8FFF', '#264653FF', '#8E44ADFF', '#F1C40FFF'];

const hex2 = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0').toUpperCase();
/** '#RGB', '#RRGGBB' or '#RRGGBBAA' → '#RRGGBBAA' (null when it isn't a colour). */
export const normColor = (c) => {
  let s = String(c || '').trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(s)) s = s.split('').map(x => x + x).join('');
  if (/^[0-9a-f]{6}$/i.test(s)) s += 'FF';
  return /^[0-9a-f]{8}$/i.test(s) ? `#${s.toUpperCase()}` : null;
};
/** CSS for a '#RRGGBBAA' colour. */
export const cssColor = (c) => {
  const s = normColor(c) || '#000000FF';
  const a = parseInt(s.slice(7, 9), 16) / 255;
  return a >= 1 ? s.slice(0, 7) : `rgba(${parseInt(s.slice(1, 3), 16)},${parseInt(s.slice(3, 5), 16)},${parseInt(s.slice(5, 7), 16)},${+a.toFixed(3)})`;
};

export const palettesOf = (p) => sourceOf(p).palettes || [];
export const colorLayersOf = (p, gid) => metaOf(p.glyphs[gid]).colorLayers || [];
/** Does the project have colour glyphs of its own (that it will write as COLR/CPAL)? */
export const hasColorGlyphs = (p) => p.glyphs.some(g => !g.removed && g.meta?.colorLayers?.length);
/** Colour of the font as it came: a COLR table the project keeps as it is (version 1, say). */
export const keptColorTable = (p) => {
  const b = p.raw?.COLR;
  return b && b.length >= 2 ? (b[0] << 8) | b[1] : null;
};

/** Set every palette at once (each is padded or cut to the first one's length). */
export const setPalettes = (p, palettes) => {
  const clean = (palettes || []).map(pl => pl.map(c => normColor(c) || '#000000FF'));
  const n = clean[0]?.length || 0;
  return setSource(p, { palettes: clean.map(pl => Array.from({ length: n }, (_, i) => pl[i] || pl[pl.length - 1] || '#000000FF')) });
};

/** The palettes, made when there are none (a starting palette of six colours). */
export const ensurePalette = (p) => (palettesOf(p).length ? p : setPalettes(p, [DEFAULT_PALETTE]));

/** Add a colour to every palette; returns { project, index }. */
export const addPaletteColor = (p, color) => {
  const pals = palettesOf(ensurePalette(p));
  const c = normColor(color) || '#000000FF';
  return { project: setPalettes(p, pals.map(pl => [...pl, c])), index: pals[0].length };
};

export const setColorLayers = (p, gid, layers) => setMeta(p, [gid], { colorLayers: layers?.length ? layers.map(l => ({ glyph: l.glyph, color: Number.isInteger(l.color) ? l.color : FOREGROUND, ...(l.paint !== undefined ? { paint: l.paint } : {}) })) : undefined });

/**
 * Add a layer to a glyph: a new glyph (named after it: A.layer1, A.layer2…) with a copy of an
 * outline (the glyph's own by default) or nothing, filled with palette colour `color`.
 * @returns {{ project, gid: number, name: string }}
 */
export const addColorLayer = (p, gid, { contours, color = 0, advance } = {}) => {
  let q = ensurePalette(p);
  const g = q.glyphs[gid];
  const layers = colorLayersOf(q, gid);
  const taken = new Set(q.glyphs.map(x => x.name));
  let k = layers.length + 1; let name = `${g.name}.layer${k}`;
  while (taken.has(name)) name = `${g.name}.layer${++k}`;
  const src = contours ?? resolveContours(q, gid);
  q = addGlyph(q, { name, advance: advance ?? g.advance, contours: src.map(c => c.map(pt => ({ ...pt }))) });
  const nid = q.glyphs.length - 1;
  q = setMeta(q, [nid], { tags: ['colour layer'] });
  q = setColorLayers(q, gid, [...layers, { glyph: name, color }]);
  return { project: q, gid: nid, name };
};

// contours grouped into shapes: each outer contour with the holes inside it
const shapesOf = (contours) => {
  const area = (c) => { let a = 0; for (let i = 0; i < c.length; i++) { const p0 = c[i]; const p1 = c[(i + 1) % c.length]; a += p0.x * p1.y - p1.x * p0.y; } return a / 2; };
  const box = (c) => c.reduce((b, pt) => ({ x0: Math.min(b.x0, pt.x), y0: Math.min(b.y0, pt.y), x1: Math.max(b.x1, pt.x), y1: Math.max(b.y1, pt.y) }), { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
  const outerSign = Math.sign(contours.reduce((best, c) => (Math.abs(area(c)) > Math.abs(best) ? area(c) : best), 0)) || -1;
  const outers = contours.filter(c => Math.sign(area(c)) === outerSign);
  const groups = outers.map(c => ({ outer: c, box: box(c), holes: [] }));
  contours.filter(c => Math.sign(area(c)) !== outerSign).forEach((h) => {
    const b = box(h);
    const host = groups.filter(gr => gr.box.x0 <= b.x0 && gr.box.y0 <= b.y0 && gr.box.x1 >= b.x1 && gr.box.y1 >= b.y1)
      .sort((a, c) => (a.box.x1 - a.box.x0) * (a.box.y1 - a.box.y0) - (c.box.x1 - c.box.x0) * (c.box.y1 - c.box.y0))[0];
    if (host) host.holes.push(h); else groups.push({ outer: h, box: b, holes: [] });
  });
  return groups.map(gr => [gr.outer, ...gr.holes]);
};

/**
 * Make a glyph a colour glyph from its own drawing: every separate shape (an outer contour with
 * its holes) becomes a layer in the next palette colour. A glyph of one shape gets one layer.
 * @returns {{ project, layers: number }}
 */
export const splitIntoColorLayers = (p, gid) => {
  let q = ensurePalette(p);
  const g = q.glyphs[gid];
  if (!g.contours.length) return { project: p, layers: 0 };
  const n = palettesOf(q)[0].length;
  const shapes = shapesOf(g.contours);
  q = setColorLayers(q, gid, []);
  shapes.forEach((cs, i) => { q = addColorLayer(q, gid, { contours: cs, color: i % n }).project; });
  return { project: q, layers: shapes.length };
};

/**
 * A shadow behind a glyph: a layer at the back with the glyph's outline moved by (dx, dy), in a
 * colour of the palette (added when the palette has no such colour yet).
 */
export const addShadowLayer = (p, gid, { dx = 40, dy = -40, color = '#00000059' } = {}) => {
  let q = ensurePalette(p);
  const want = normColor(color);
  let idx = palettesOf(q)[0].indexOf(want);
  if (idx < 0) { const r = addPaletteColor(q, want); q = r.project; idx = r.index; }
  let layers = colorLayersOf(q, gid);
  // a glyph that was not in colour keeps its own look on top, in the text colour
  if (!layers.length) { q = addColorLayer(q, gid, { color: FOREGROUND }).project; layers = colorLayersOf(q, gid); }
  const moved = resolveContours(q, gid).map(c => c.map(pt => ({ ...pt, x: Math.round(pt.x + dx), y: Math.round(pt.y + dy) })));
  const r = addColorLayer(q, gid, { contours: moved, color: idx });
  // the new layer goes to the back
  const all = colorLayersOf(r.project, gid);
  return { project: setColorLayers(r.project, gid, [all[all.length - 1], ...all.slice(0, -1)]), gid: r.gid };
};

/** Move a layer up (towards the front, +1) or down (-1). */
export const moveColorLayer = (p, gid, index, by) => {
  const layers = colorLayersOf(p, gid).slice();
  const j = index + by;
  if (j < 0 || j >= layers.length) return p;
  [layers[index], layers[j]] = [layers[j], layers[index]];
  return setColorLayers(p, gid, layers);
};

// ---------------------------------------------------------------------------
// Tables
// ---------------------------------------------------------------------------

/**
 * A gradient for a layer: { type: 'linear' | 'radial', to: palette index, angle } (from the layer's own
 * colour to `to`), null: plain. With `at`, the layer's number, it is kept on that layer; older
 * projects keep it in `meta.paints` by the layer's glyph name.
 */
export const setLayerPaint = (p, gid, layer, paint, at = null) => { if (at !== null) return setColorLayers(p, gid, colorLayersOf(p, gid).map((l, i) => (i === at ? { ...l, paint: paint || null } : l))); const all = { ...(metaOf(p.glyphs[gid]).paints || {}) }; if (paint) all[layer] = paint; else delete all[layer]; return setMeta(p, [gid], { paints: Object.keys(all).length ? all : undefined }); };
const paintOf = (g, l) => (l.paint !== undefined ? l.paint : g.meta?.paints?.[l.glyph]) || null;
/** Where a gradient runs over a drawing: { x0, y0, x1, y1 } or, for a round one, { cx, cy, r }. */
export const paintLine = (contours, paint) => {
  const b = exactBounds(contours) || { xMin: 0, yMin: 0, xMax: 1, yMax: 1 }; const cx = (b.xMin + b.xMax) / 2; const cy = (b.yMin + b.yMax) / 2; const w = b.xMax - b.xMin; const h = b.yMax - b.yMin;
  if (paint.type === 'radial') return { cx, cy, r: Math.max(1, Math.hypot(w, h) / 2) };
  const a = ((paint.angle ?? 90) * Math.PI) / 180; const L = (Math.abs(Math.cos(a)) * w + Math.abs(Math.sin(a)) * h) / 2 || 1;
  return { x0: cx - Math.cos(a) * L, y0: cy - Math.sin(a) * L, x1: cx + Math.cos(a) * L, y1: cy + Math.sin(a) * L };
};

/** COLR (version 1 when a layer has a gradient, with version 0 for older apps inside) and CPAL from the project, or null when it has no colour glyphs. */
export const writeColorTables = (p, { flat = false } = {}) => {
  if (!hasColorGlyphs(p)) return null;
  const ids = new Map(); p.glyphs.forEach((g, i) => { if (!g.removed && !ids.has(g.name)) ids.set(g.name, i); });
  const pals = palettesOf(ensurePalette(p));
  const nColors = pals[0].length;
  const bases = [];
  p.glyphs.forEach((g, gid) => {
    if (g.removed) return;
    const layers = (g.meta?.colorLayers || []).filter(l => ids.has(l.glyph)).map(l => [ids.get(l.glyph), l.color >= 0 && l.color < nColors ? l.color : 0xFFFF]);
    if (layers.length) bases.push({ gid, layers });
  });
  if (!bases.length) return null;
  const nLayers = bases.reduce((s, b) => s + b.layers.length, 0);
  const colr = new Uint8Array(14 + bases.length * 6 + nLayers * 4);
  const cv = new DataView(colr.buffer);
  cv.setUint16(0, 0); cv.setUint16(2, bases.length); cv.setUint32(4, 14); cv.setUint32(8, 14 + bases.length * 6); cv.setUint16(12, nLayers);
  let first = 0;
  bases.forEach((b, i) => {
    cv.setUint16(14 + i * 6, b.gid); cv.setUint16(16 + i * 6, first); cv.setUint16(18 + i * 6, b.layers.length);
    b.layers.forEach(([lg, ci], j) => { const at = 14 + bases.length * 6 + (first + j) * 4; cv.setUint16(at, lg); cv.setUint16(at + 2, ci); });
    first += b.layers.length;
  });
  const head = 12 + pals.length * 2;
  const cpal = new Uint8Array(head + pals.length * nColors * 4);
  const pv = new DataView(cpal.buffer);
  pv.setUint16(0, 0); pv.setUint16(2, nColors); pv.setUint16(4, pals.length); pv.setUint16(6, pals.length * nColors); pv.setUint32(8, head);
  pals.forEach((pl, i) => {
    pv.setUint16(12 + i * 2, i * nColors);
    pl.forEach((c, j) => {
      const s = normColor(c) || '#000000FF'; const at = head + (i * nColors + j) * 4;
      cpal[at] = parseInt(s.slice(5, 7), 16); cpal[at + 1] = parseInt(s.slice(3, 5), 16); cpal[at + 2] = parseInt(s.slice(1, 3), 16); cpal[at + 3] = parseInt(s.slice(7, 9), 16);
    });
  });
  const ok = (i) => (i >= 0 && i < nColors ? i : 0xFFFF);
  const rich = flat ? [] : p.glyphs.flatMap((g, gid) => {
    if (g.removed) return [];
    const layers = (g.meta?.colorLayers || []).filter(l => ids.has(l.glyph));
    if (!layers.some(l => paintOf(g, l))) return [];
    return [{ gid, layers: layers.map((l) => { const lg = ids.get(l.glyph); const paint = paintOf(g, l); return { gid: lg, color: ok(l.color), ...(paint ? { paint: { ...paint, to: ok(paint.to), line: paintLine(resolveContours(p, lg), paint) } } : {}) }; }) }];
  });
  return { COLR: rich.length ? gradientColr(colr, rich) : colr, CPAL: cpal };
};

/** A font's CPAL palettes as '#RRGGBBAA' lists. */
export const readCpal = (bytes) => {
  const r = new Reader(bytes);
  r.u16(); const nEntries = r.u16(); const nPalettes = r.u16(); r.u16(); const recOff = r.u32();
  const starts = Array.from({ length: nPalettes }, () => r.u16());
  return starts.map(s => Array.from({ length: nEntries }, (_, j) => {
    const at = recOff + (s + j) * 4;
    return `#${hex2(bytes[at + 2])}${hex2(bytes[at + 1])}${hex2(bytes[at])}${hex2(bytes[at + 3])}`;
  }));
};

/** A COLR version 0 table's layers: Map base glyph id → [[layer glyph id, palette index]] (null for other versions). */
export const readColrV0 = (bytes) => {
  const r = new Reader(bytes);
  if (r.u16() !== 0) return null;
  const nBase = r.u16(); const baseOff = r.u32(); const layerOff = r.u32(); r.u16();
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out = new Map();
  for (let i = 0; i < nBase; i++) {
    const at = baseOff + i * 6;
    const gid = v.getUint16(at); const first = v.getUint16(at + 2); const n = v.getUint16(at + 4);
    const layers = [];
    for (let j = 0; j < n; j++) { const la = layerOff + (first + j) * 4; layers.push([v.getUint16(la), v.getUint16(la + 2)]); }
    out.set(gid, layers);
  }
  return out;
};

/**
 * Make an opened font's COLR v0 / CPAL editable: palettes into the source, layers onto the glyphs,
 * and the tables themselves dropped (they are written again from the project). A COLR of another
 * version stays as it came.
 */
export const adoptColorTables = (p) => {
  const colr = p.raw?.COLR; const cpal = p.raw?.CPAL;
  if (!colr || !cpal) return p;
  let layers; let palettes;
  try { layers = readColrV0(colr); palettes = readCpal(cpal); } catch { return p; }
  if (!layers || !palettes.length) return p;
  const nColors = palettes[0].length;
  const glyphs = p.glyphs.slice();
  layers.forEach((list, gid) => {
    const g = glyphs[gid];
    if (!g) return;
    const colorLayers = list.filter(([lg]) => glyphs[lg]).map(([lg, ci]) => ({ glyph: glyphs[lg].name, color: ci < nColors ? ci : FOREGROUND }));
    if (colorLayers.length) glyphs[gid] = { ...g, meta: { ...(g.meta || {}), colorLayers } };
  });
  const raw = { ...p.raw }; delete raw.COLR; delete raw.CPAL;
  return setSource({ ...p, glyphs, raw }, { palettes });
};

/** Layers to draw for a glyph: [{ gid, fill }] with CSS colours (fg is the text colour), or null. */
export const colorDrawing = (p, gid, { palette = 0, fg = 'currentColor', ids = null } = {}) => {
  const layers = p.glyphs[gid]?.meta?.colorLayers;
  if (!layers?.length) return null;
  const pals = palettesOf(p);
  const pal = pals[palette] || pals[0] || [];
  const out = [];
  layers.forEach((l) => {
    const lg = ids ? ids.get(l.glyph) ?? -1 : p.glyphs.findIndex(x => x.name === l.glyph);
    const css = (i) => (i >= 0 && pal[i] ? cssColor(pal[i]) : fg); const paint = paintOf(p.glyphs[gid], l);
    if (lg >= 0) out.push({ gid: lg, fill: css(l.color), ...(paint ? { paint: { ...paint, from: css(l.color), toCss: css(paint.to), line: paintLine(resolveContours(p, lg), paint) } } : {}) });
  });
  return out.length ? out : null;
};

/** Take a colour out of every palette; layers in it go to the text colour, later colours move down one. */
export const removePaletteColor = (p, index) => {
  const pals = palettesOf(p);
  if (!pals.length || pals[0].length <= 1) return p;
  let q = setPalettes(p, pals.map(pl => pl.filter((_, i) => i !== index)));
  const moved = (i) => (i === index ? FOREGROUND : i > index ? i - 1 : i);
  const glyphs = q.glyphs.map((g) => {
    const ls = g.meta?.colorLayers; const paints = g.meta?.paints; const ends = Object.entries(paints || {});
    if (!ls?.some(l => l.color >= index || l.paint?.to >= index) && !ends.some(([, x]) => x.to >= index)) return g;
    return { ...g, meta: { ...g.meta, ...(ls && { colorLayers: ls.map(l => ({ ...l, color: moved(l.color), ...(l.paint && { paint: { ...l.paint, to: moved(l.paint.to) } }) })) }), ...(paints && { paints: Object.fromEntries(ends.map(([n, x]) => [n, { ...x, to: moved(x.to) }])) }) } };
  });
  q = { ...q, glyphs };
  return q;
};

/** Run a colour change on many glyphs (drawn ones without layers yet); returns { project, count }. */
export const colorMany = (p, gids, make) => {
  let q = p; let count = 0;
  gids.forEach((gid) => {
    const g = q.glyphs[gid];
    if (!g || g.removed || gid === 0 || !g.contours.length || g.meta?.colorLayers?.length) return;
    if (q.glyphs.some(x => x.meta?.colorLayers?.some(l => l.glyph === g.name))) return; // a layer itself
    q = make(q, gid).project; count++;
  });
  return { project: q, count };
};

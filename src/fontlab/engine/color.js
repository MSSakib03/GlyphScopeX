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
import { Reader, Writer } from './binary';
import { exactBounds } from './outline';
import { resolveContours } from './project';
import { gradientColr } from './colorGradients';
import { shapeKey } from './variants';
import { mastersOf, masterDrawnOut, sameShape, setMasterGlyph } from './masters';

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
  const n = clean[0]?.length || 0; const { paletteInfo: info, palettes: old = [] } = sourceOf(p);
  // what a palette is for and is called goes with it
  let after = 0; // of palettes taken out, the ones left keep their order
  const from = info && clean.map((pl, i) => { if (clean.length >= old.length) return i < old.length ? i : -1; const at = old.findIndex((o, k) => k >= after && o.join() === pl.join()); if (at >= 0) after = at + 1; return at; });
  return setSource(p, { ...(info && { paletteInfo: { ...info, types: from.map(i => info.types?.[i] || 0), labels: from.map(i => info.labels?.[i] ?? 0xFFFF) } }), palettes: clean.map(pl => Array.from({ length: n }, (_, i) => pl[i] || pl[pl.length - 1] || '#000000FF')) });
};

/** The palettes, made when there are none (a starting palette of six colours). */
export const ensurePalette = (p) => (palettesOf(p).length ? p : setPalettes(p, [DEFAULT_PALETTE]));

/** Add a colour to every palette; returns { project, index }. */
export const addPaletteColor = (p, color) => {
  const pals = palettesOf(ensurePalette(p));
  const c = normColor(color) || '#000000FF';
  return { project: setPalettes(p, pals.map(pl => [...pl, c])), index: pals[0].length };
};

export const setColorLayers = (p, gid, layers) => setMeta(p, [gid], { colorLayers: layers?.length ? layers.map(l => ({ glyph: l.glyph, color: Number.isInteger(l.color) ? l.color : FOREGROUND, ...(l.paint !== undefined ? { paint: l.paint } : {}), ...(l.made ? { made: l.made } : {}) })) : undefined });

const layerName = (p, base, k = 1) => { const taken = new Set(p.glyphs.map(x => x.name)); while (taken.has(`${base}.layer${k}`)) k++; return `${base}.layer${k}`; };
/** A layer's outline, from the glyph's drawing and the shapes in it. */
const madeFrom = (contours, made, shapes) => (made.shape === undefined ? wholeUnits(contours, made.dx, made.dy) : wholeUnits((shapes[made.shape] || []).map(i => contours[i])));
/** The layer `id` of glyph `gid` in each other master that draws the glyph its own way. `follows(name, contours)`: whether what the layer has there already may be made again. */
const layerInMasters = (p, id, gid, made, shapes, follows = () => false) => mastersOf(p).masters.reduce((q, { name }) => {
  const own = masterDrawnOut(p, gid, name); const had = metaOf(p.glyphs[id]).masters?.[name];
  if (!own || (had && !follows(name, had.contours)) || (made.shape !== undefined && !sameShape(own.contours, resolveContours(p, gid)))) return q;
  return setMasterGlyph(q, id, name, { contours: madeFrom(own.contours, made, shapes), advance: own.advance });
}, p);

/**
 * Layers made for a glyph are its own: one that another glyph shows too (the letter this is a copy
 * of) is copied, so that drawing the one leaves the other as it is.
 */
export const withOwnLayers = (p, gid) => {
  const g = p.glyphs[gid]; const layers = g?.meta?.colorLayers; if (!layers?.length) return p;
  const others = new Set(p.glyphs.flatMap((x, i) => (i === gid || x.removed ? [] : (x.meta?.colorLayers || []).map(l => l.glyph))));
  if (!layers.some(l => others.has(l.glyph))) return p;
  let q = p; const names = new Map();
  const all = layers.map((l) => {
    const lg = others.has(l.glyph) && p.glyphs.find(x => !x.removed && x.name === l.glyph); if (!lg || !(l.made || lg.meta?.tags?.includes('colour layer'))) return l;
    if (!names.has(l.glyph)) {
      const name = layerName(q, g.name); names.set(l.glyph, name); q = addGlyph(q, { name, advance: lg.advance, contours: lg.contours, components: lg.components });
      q = setMeta(q, [q.glyphs.length - 1], { tags: ['colour layer'], ...(lg.meta?.masters && { masters: lg.meta.masters }) });
    }
    const paint = l.paint !== undefined ? l.paint : g.meta.paints?.[l.glyph]; return { ...l, glyph: names.get(l.glyph), ...(paint !== undefined && { paint }) };
  });
  return names.size ? setColorLayers(q, gid, all) : p;
};

/**
 * Add a layer to a glyph: a new glyph (named after it: A.layer1, A.layer2…) with a copy of an
 * outline (the glyph's own by default) or nothing, filled with palette colour `color`.
 * `made` tells how the outline comes from the glyph's ({ dx, dy } the whole moved, { shape } one of its
 * shapes), so that the layer can follow the glyph (see followColours).
 * @returns {{ project, gid: number, name: string }}
 */
export const addColorLayer = (p, gid, { contours, color = 0, advance, made = contours ? null : { dx: 0, dy: 0 } } = {}) => {
  let q = ensurePalette(p);
  const g = q.glyphs[gid];
  const layers = colorLayersOf(q, gid);
  const name = layerName(q, g.name, layers.length + 1);
  const src = contours ?? resolveContours(q, gid);
  q = addGlyph(q, { name, advance: advance ?? g.advance, contours: src.map(c => c.map(pt => ({ ...pt }))) });
  const nid = q.glyphs.length - 1;
  q = setMeta(q, [nid], { tags: ['colour layer'] });
  q = setColorLayers(q, gid, [...layers, { glyph: name, color, ...(made && { made: { ...made, key: shapeKey(src) } }) }]);
  if (made && mastersOf(q).masters.length) q = layerInMasters(q, nid, gid, made, made.shape === undefined ? [] : shapesOf(wholeUnits(resolveContours(q, gid))));
  return { project: q, gid: nid, name };
};

// contours grouped into shapes: the numbers of each outer contour and of the holes inside it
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
  return groups.map(gr => [gr.outer, ...gr.holes].map(c => contours.indexOf(c)));
};
/**
 * Which shape each of the shapes `was` (contours per shape) is among those there `now`: its number, or -1 when it is
 * gone. By its outline; as many shapes as before are the same ones in the same order; else the one most like it, or nearest.
 */
const matchShapes = (was, now) => {
  const at = was.map(() => -1); const free = new Set(now.keys()); const live = [...was.keys()].filter(i => was[i]?.length); const left = () => live.filter(i => at[i] < 0);
  const take = (i, n) => { at[i] = n; free.delete(n); };
  const alike = (key) => { const keys = now.map(key); left().forEach((i) => { const k = key(was[i]); const n = [...free].find(x => keys[x] === k); if (n !== undefined) take(i, n); }); };
  const all = (list) => list.map(shapeKey).sort().join();
  if (live.length === now.length) {
    if (all(live.map(i => was[i])) !== all(now) && live.every((i, k) => sameShape(was[i], now[k]))) { live.forEach(take); return at; }
    alike(shapeKey); const rest = [...free]; left().forEach((i, k) => take(i, rest[k])); return at;
  }
  const boxes = new Map(); const box = (cs) => boxes.get(cs) || boxes.set(cs, exactBounds(cs)).get(cs);
  alike(shapeKey); const own = (cs) => shapeKey(wholeUnits(cs, -box(cs).xMin, -box(cs).yMin)); // (wherever it stands)
  const over = (a, b, lo, hi) => Math.max(0, Math.min(a[hi], b[hi]) - Math.max(a[lo], b[lo])); const mid = (b) => [(b.xMin + b.xMax) / 2, (b.yMin + b.yMax) / 2];
  left().flatMap(i => [...free].map((n) => { const [a, b] = [box(was[i]), box(now[n])]; const [[x, y], [u, v]] = [mid(a), mid(b)]; return { i, n, same: own(was[i]) === own(now[n]), shared: over(a, b, 'xMin', 'xMax') * over(a, b, 'yMin', 'yMax'), far: Math.hypot(x - u, y - v) }; }))
    .sort((a, b) => b.same - a.same || b.shared - a.shared || a.far - b.far).forEach(({ i, n }) => { if (at[i] < 0 && free.has(n)) take(i, n); });
  return at;
};

const wholeUnits = (contours, dx = 0, dy = 0) => contours.map(c => c.map(pt => ({ ...pt, x: Math.round(pt.x + dx), y: Math.round(pt.y + dy) })));

/**
 * Make a glyph a colour glyph from its own drawing: every separate shape (an outer contour with
 * its holes) becomes a layer in the next palette colour. A glyph of one shape gets one layer.
 * @returns {{ project, layers: number }}
 */
export const splitIntoColorLayers = (p, gid) => {
  let q = ensurePalette(p);
  const contours = wholeUnits(resolveContours(q, gid)); // a letter built from parts too
  if (!contours.length) return { project: p, layers: 0 };
  const n = palettesOf(q)[0].length;
  const shapes = shapesOf(contours);
  q = setColorLayers(q, gid, []);
  shapes.forEach((cs, i) => { q = addColorLayer(q, gid, { contours: cs.map(c => contours[c]), color: i % n, made: { shape: i } }).project; });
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
  const r = addColorLayer(q, gid, { contours: wholeUnits(resolveContours(q, gid), dx, dy), color: idx, made: { dx, dy } });
  // the new layer goes to the back
  const all = colorLayersOf(r.project, gid);
  return { project: setColorLayers(r.project, gid, [all[all.length - 1], ...all.slice(0, -1)]), gid: r.gid };
};

/**
 * Layers made from a glyph's drawing (its shapes, itself, a shadow) are made again when the glyph
 * changes, in every master. A layer that was drawn on by hand since stays as it is, and so does what another
 * glyph shows: this one gets layers of its own first. A layer goes with its shape, whatever number that has now.
 */
export const followColours = (prev, next) => {
  if (!prev || prev.glyphs === next.glyphs) return next;
  const moved = new Map(); // glyph id → whether its drawing or a part's is another
  const changed = (i, depth = 0) => {
    if (moved.has(i)) return moved.get(i);
    const a = prev.glyphs[i]; const b = next.glyphs[i];
    const yes = !!a && !!b && (a.contours !== b.contours || a.components !== b.components || a.advance !== b.advance || a.meta?.masters !== b.meta?.masters || (depth < 8 && !!b.components?.some(c => changed(c.glyph, depth + 1))));
    moved.set(i, yes); return yes;
  };
  let q = next; const ids = new Map(); let known = 0; const idOf = (name) => { for (; known < q.glyphs.length; known++) ids.set(q.glyphs[known].name, known); return ids.get(name); };
  let shared = null; const isShared = (name) => {
    if (!shared) { shared = new Set(); const seen = new Set(); next.glyphs.forEach((x) => { if (!x.removed) new Set((x.meta?.colorLayers || []).map(l => l.glyph)).forEach(n => (seen.has(n) ? shared : seen).add(n)); }); }
    return shared.has(name);
  };
  next.glyphs.forEach((g, gid) => {
    if (g.removed || !g.meta?.colorLayers?.some(l => l.made) || !changed(gid)) return;
    const drawing = resolveContours(next, gid); if (!drawing.length) return;
    if (g.meta.colorLayers.some(l => isShared(l.glyph))) q = withOwnLayers(q, gid);
    const layers = q.glyphs[gid].meta.colorLayers;
    const made = layers.map((l) => { const lg = l.made && q.glyphs[idOf(l.glyph)]; return lg && !lg.removed && shapeKey(lg.contours) === l.made.key ? lg : null; });
    // where each shape went
    const byShape = layers.flatMap((l, k) => (l.made?.shape === undefined ? [] : [k])); const shapes = byShape.length ? shapesOf(wholeUnits(drawing)) : [];
    const old = resolveContours(prev, gid); const oldShapes = byShape.length ? shapesOf(wholeUnits(old)) : []; const is = new Map(); let fresh = [];
    if (byShape.length) {
      const was = oldShapes.map(cs => wholeUnits(cs.map(i => old[i])));
      if (!was.length) byShape.forEach((k) => { if (made[k] && layers[k].made.shape >= 0) was[layers[k].made.shape] = made[k].contours; });
      const at = matchShapes(Array.from(was), shapes.map(cs => wholeUnits(cs.map(i => drawing[i])))); byShape.forEach(k => is.set(k, at[layers[k].made.shape] ?? -1));
      // a shape drawn since takes a layer whose shape was taken out before, else gets one of its own
      const known = new Set(at); fresh = [...shapes.keys()].filter(i => !known.has(i)); byShape.forEach((k) => { if (fresh.length && is.get(k) < 0 && made[k] && !made[k].contours.length) is.set(k, fresh.shift()); });
    }
    const all = layers.slice();
    layers.forEach((l, k) => {
      if (!l.made) return;
      const how = is.has(k) ? { ...l.made, shape: is.get(k) } : l.made; if (!made[k]) { all[k] = { ...l, made: how }; return; }
      const id = idOf(l.glyph); const contours = madeFrom(drawing, how, shapes); const key = shapeKey(contours); all[k] = { ...l, made: { ...how, key } };
      if (key !== l.made.key || made[k].advance !== g.advance) { const glyphs = q.glyphs.slice(); glyphs[id] = { ...made[k], contours, advance: g.advance, instructions: null, vars: null, edited: true }; q = { ...q, glyphs }; }
      q = layerInMasters(q, id, gid, how, shapes, (name, cs) => { const there = masterDrawnOut(prev, gid, name); return !!there && shapeKey(madeFrom(there.contours, l.made, oldShapes)) === shapeKey(cs); });
    });
    if (all.some((l, k) => l.made && (l.made.key !== layers[k].made.key || l.made.shape !== layers[k].made.shape))) q = setColorLayers(q, gid, all);
    const n = palettesOf(q)[0]?.length || 1;
    fresh.forEach((i, k) => { q = addColorLayer(q, gid, { contours: madeFrom(drawing, { shape: i }, shapes), color: (byShape.length + k) % n, made: { shape: i } }).project; });
  });
  return q;
};

/** The glyphs of a master that becomes a font of its own: colour layers that are what their glyph gives there go on following it. `p`: the project with the masters. */
export const layersAlone = (p, glyphs) => {
  const at = new Map(p.glyphs.flatMap((g, i) => (g.removed ? [] : [[g.name, i]]))); if (!p.glyphs.some(g => g.meta?.colorLayers?.some(l => l.made))) return glyphs; const mp = { ...p, glyphs };
  return glyphs.map((g, gid) => {
    if (g.removed || !g.meta?.colorLayers?.some(l => l.made)) return g; const main = resolveContours(p, gid); const drawing = resolveContours(mp, gid); const byShape = sameShape(main, drawing) ? shapesOf(wholeUnits(main)) : null;
    return { ...g, meta: { ...g.meta, colorLayers: g.meta.colorLayers.map((l) => {
      const lg = l.made && glyphs[at.get(l.glyph)]; if (!lg || (l.made.shape !== undefined && !byShape)) return l; const key = shapeKey(lg.contours);
      return key === shapeKey(madeFrom(drawing, l.made, byShape || [])) ? { ...l, made: { ...l.made, key, ...(byShape && l.made.shape !== undefined && { shape: shapesOf(wholeUnits(drawing)).findIndex(cs => cs.join() === byShape[l.made.shape]?.join()) }) } } : l;
    }) } };
  });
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
  // what each palette is for (dark or light ground) and the names of palettes and colours need version 1
  const { types = [], labels = [], entries = [] } = sourceOf(p).paletteInfo || {}; const lists = [[types.some(Boolean), pals.map((_, i) => types[i] || 0), 4], [labels.some(x => x !== 0xFFFF), pals.map((_, i) => labels[i] ?? 0xFFFF), 2], [entries.some(x => x !== 0xFFFF), pals[0].map((_, i) => entries[i] ?? 0xFFFF), 2]];
  const rich1 = lists.some(([has]) => has);
  const head = 12 + pals.length * 2 + (rich1 ? 12 : 0);
  let cpal = new Uint8Array(head + pals.length * nColors * 4);
  const pv = new DataView(cpal.buffer);
  pv.setUint16(0, rich1 ? 1 : 0); pv.setUint16(2, nColors); pv.setUint16(4, pals.length); pv.setUint16(6, pals.length * nColors); pv.setUint32(8, head);
  pals.forEach((pl, i) => {
    pv.setUint16(12 + i * 2, i * nColors);
    pl.forEach((c, j) => {
      const s = normColor(c) || '#000000FF'; const at = head + (i * nColors + j) * 4;
      cpal[at] = parseInt(s.slice(5, 7), 16); cpal[at + 1] = parseInt(s.slice(3, 5), 16); cpal[at + 2] = parseInt(s.slice(1, 3), 16); cpal[at + 3] = parseInt(s.slice(7, 9), 16);
    });
  });
  if (rich1) {
    const w = new Writer(cpal.length + 64); w.bytes(cpal);
    lists.forEach(([has, list, size], k) => { if (!has) return; w.pad(4); w.setU32(12 + pals.length * 2 + k * 4, w.pos); list.forEach(x => (size === 4 ? w.u32(x) : w.u16(x))); });
    cpal = w.toBytes();
  }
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

/** What a version 1 CPAL says of its palettes: { types, labels, entries } (labels are name IDs, 0xFFFF: none), or null. */
export const readPaletteInfo = (bytes) => {
  const r = new Reader(bytes); if (!r.u16()) return null;
  const colours = r.u16(); const n = r.u16(); const at = [0, 4, 8].map(o => r.u32At(12 + n * 2 + o));
  const list = (from, count, size) => (from ? Array.from({ length: count }, (_, i) => (size === 4 ? r.u32At(from + i * 4) : r.u16At(from + i * 2))) : []);
  const info = { types: list(at[0], n, 4), labels: list(at[1], n, 2), entries: list(at[2], colours, 2) };
  return Object.values(info).some(l => l.length) ? info : null;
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
  let info = null; try { info = readPaletteInfo(cpal); } catch { /* damaged: without it */ }
  return setSource({ ...p, glyphs, raw }, { palettes, ...(info && { paletteInfo: info }) });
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
  let q = setPalettes(p, pals.map(pl => pl.filter((_, i) => i !== index))); const info = sourceOf(q).paletteInfo;
  if (info?.entries?.length) q = setSource(q, { paletteInfo: { ...info, entries: info.entries.filter((_, i) => i !== index) } });
  const moved = (i) => (i === index ? FOREGROUND : i > index ? i - 1 : i);
  const glyphs = q.glyphs.map((g) => {
    const ls = g.meta?.colorLayers; const paints = g.meta?.paints; const ends = Object.entries(paints || {});
    if (!ls?.some(l => l.color >= index || l.paint?.to >= index) && !ends.some(([, x]) => x.to >= index)) return g;
    return { ...g, meta: { ...g.meta, ...(ls && { colorLayers: ls.map(l => ({ ...l, color: moved(l.color), ...(l.paint && { paint: { ...l.paint, to: moved(l.paint.to) } }) })) }), ...(paints && { paints: Object.fromEntries(ends.map(([n, x]) => [n, { ...x, to: moved(x.to) }])) }) } };
  });
  q = { ...q, glyphs };
  return q;
};

/** Run a colour change on many glyphs (drawn ones without layers yet, built from parts or not); returns { project, count, left }: left is how many are in colour already or a layer. */
export const colorMany = (p, gids, make) => {
  let q = p; let count = 0; let left = 0; const layers = new Set(p.glyphs.flatMap(g => (g.meta?.colorLayers || []).map(l => l.glyph)));
  gids.forEach((gid) => {
    const g = q.glyphs[gid];
    if (!g || g.removed || gid === 0 || !resolveContours(q, gid).length) return;
    if (g.meta?.colorLayers?.length || layers.has(g.name)) { left++; return; }
    q = make(q, gid).project; count++;
  });
  return { project: q, count, left };
};

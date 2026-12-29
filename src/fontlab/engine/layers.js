// Layers of a glyph: what it is drawn in, piece by piece, and what lies behind it.
//
// The outline that is compiled, spaced, checked and kept for every master stays `glyph.contours`, one flat
// list. An INK layer is a named run of that list, so a layer adds only where its run ends. `glyph.meta.layers`
// holds the records, bottom first:
//
//   { id, kind: 'ink', name, n, hide?, hid?: [number in the run], fix?: [number in the run], lock?, out?: false, mode?: 'cut' | 'keep', tint?, strokes? }
//   { id, kind: 'sketch', name, contours?: packed, open?: [index], live?: recipes, opacity?, tint?, hide?, lock? }
//   { id, kind: 'picture', name, src | pic, x, y, w, h, opacity?, hide?, lock? }
//   { id, kind: 'guides', hide?, lock? }
//
// `hid` are the shapes of the layer that are hidden one by one. Like a hidden layer they are only out of sight: they
// stay in the font. `fix` are the shapes that are locked one by one: seen, and taken hold of by nothing. Both are followed
// wherever the contours go (commit, followLayersIn).
//
// A sketch keeps contours of its own (packed as in the saved outline, open lines allowed, see `open`) and is
// never part of the font. A glyph without `meta.layers` is one ink layer, as it always was.
//
// Two older fields stay what they were, so a build that does not know layers still opens the file: the FIRST
// sketch's contours are `meta.background` and the FIRST picture's record is `meta.image`; their layer records
// hold only what those cannot say (id, name, look). Nothing is kept twice. This file is the only writer of both.
//
// Masters: `meta.masters[name].contours` has the same contours in the same order, so the runs hold for every
// master. Whatever here changes the number or the order of contours does the same in each master that fits
// (as many contours as the main one); a new contour is copied into the others.
//
// Every function takes plain values and gives new ones; a glyph that does not change is given back itself.

import { metaOf, cleanMeta, packContour, openContour, mendLayers } from './source';
import { structureKey } from './outline';
import { formOf, newId, livePieces } from './live';
import { decompose, replaceGlyphs } from './edits';
import { mastersOf, sameShape } from './masters';

export const LAYER_NAMES = { ink: 'Drawing', sketch: 'Sketch', picture: 'Photo', guides: 'Guides' };
export const SKETCH_OPACITY = 0.4;
export const PICTURE_OPACITY = 0.5;
const LETTER = { ink: 'i', sketch: 's', picture: 'p', guides: 'g' };
const MODES = ['add', 'cut', 'keep'];
const FIELDS = {
  ink: ['name', 'hide', 'lock', 'out', 'mode', 'tint', 'strokes'],
  sketch: ['name', 'hide', 'lock', 'opacity', 'tint'],
  picture: ['name', 'hide', 'lock', 'opacity', 'x', 'y', 'w', 'h', 'src', 'pic'],
  guides: ['hide', 'lock'],
};

const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const range = (a, b) => Array.from({ length: Math.max(0, b - a) }, (_, i) => a + i);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const less = (o, keys) => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));
const copyOf = (c) => c.map(p => ({ ...p }));
const samePoints = (a, b) => a === b || (a.length === b.length && a.every((p, i) => { const q = b[i]; return p.x === q.x && p.y === q.y && !p.on === !q.on && !p.cubic === !q.cubic && !p.smooth === !q.smooth; }));
const sameList = (a, b) => a === b || (a.length === b.length && a.every((c, i) => samePoints(c, b[i])));
const freshIn = (ids, kind) => { if (kind === 'guides' && !ids.has('g')) return 'g'; let k = 1; while (ids.has(`${LETTER[kind]}${k}`)) k++; return `${LETTER[kind]}${k}`; };

// ---------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------

const views = new WeakMap(); // a glyph → its layers
const opened = new WeakMap(); // a sketch's packed contours → the contours
const packedOf = new WeakMap(); // and back, so that what did not change is saved as the same value
const openAll = (packed) => { let cs = opened.get(packed); if (!cs) { cs = packed.map(openContour); opened.set(packed, cs); packedOf.set(cs, packed); } return cs; };
const packAll = (cs) => { let a = packedOf.get(cs); if (!a) { a = cs.map(packContour); packedOf.set(cs, a); opened.set(a, cs); } return a; };

const sketchView = (l, contours) => ({
  id: l.id, kind: 'sketch', name: l.name || LAYER_NAMES.sketch, contours,
  open: Array.isArray(l.open) ? l.open.filter(i => Number.isInteger(i) && i >= 0 && i < contours.length) : [], live: Array.isArray(l.live) ? l.live : [],
  opacity: Number.isFinite(l.opacity) ? clamp(l.opacity, 0, 1) : SKETCH_OPACITY, tint: l.tint || null, hide: !!l.hide, lock: !!l.lock,
});
const pictureView = (l, data, hide, lock) => ({
  ...less(data, ['id', 'kind', 'name', 'hide', 'lock', 'hidden', 'locked']),
  id: l.id, kind: 'picture', name: l.name || LAYER_NAMES.picture, opacity: Number.isFinite(data.opacity) ? clamp(data.opacity, 0, 1) : PICTURE_OPACITY, hide: !!hide, lock: !!lock,
});
const numbersIn = (list, n) => (Array.isArray(list) ? [...new Set(list)].filter(k => Number.isInteger(k) && k >= 0 && k < n).sort((a, b) => a - b) : []);
const inkView = (l, n) => ({ hid: numbersIn(l.hid, n), fix: numbersIn(l.fix, n), id: l.id, kind: 'ink', name: l.name || LAYER_NAMES.ink, n, hide: !!l.hide, lock: !!l.lock, out: l.out !== false, mode: MODES.includes(l.mode) ? l.mode : 'add', tint: l.tint || null, strokes: !!l.strokes, ...(l.fx && typeof l.fx === 'object' && { fx: l.fx }) });

/**
 * The layers of a glyph, bottom first: always a full list, made up for a glyph that has none of its own
 * (Photo and Sketch when it has a picture or a background, Guides, Drawing). Every field is there:
 *   ink      { id, kind, name, n, start, end, hide, hid: numbers in the run of shapes that are hidden, lock, out, mode: 'add' | 'cut' | 'keep', tint, strokes }
 *   sketch   { id, kind, name, contours, open: indices of lines that are not closed, live, opacity, tint, hide, lock }
 *   picture  { id, kind, name, src | pic, x, y, w, h, opacity, hide, lock }
 *   guides   { id, kind, name, hide, lock }
 * The list and what is in it must not be changed (it is kept for the glyph).
 */
export const layersOf = (g) => {
  if (!g) return [];
  const kept = views.get(g); if (kept) return kept;
  const m = metaOf(g); const count = g.contours?.length || 0;
  const recs = mendLayers(m.layers, count) || [];
  const image = isObject(m.image) ? m.image : null; const background = Array.isArray(m.background) ? m.background : null;
  const ids = new Set(recs.map(l => l.id)); const fresh = (kind) => { const id = freshIn(ids, kind); ids.add(id); return id; };
  let holdsImage = false; let holdsBackground = false; const out = [];
  recs.forEach((l) => {
    if (l.kind === 'ink') out.push(inkView(l, l.n));
    else if (l.kind === 'guides') out.push({ id: l.id, kind: 'guides', name: LAYER_NAMES.guides, hide: !!l.hide, lock: !!l.lock });
    else if (l.kind === 'sketch') { const first = !l.contours && !holdsBackground; if (first) holdsBackground = true; out.push(sketchView(l, first ? background || [] : l.contours ? openAll(l.contours) : [])); }
    else if (typeof l.src === 'string' || typeof l.pic === 'string') out.push(pictureView(l, l, l.hide, l.lock));
    else if (image && !holdsImage) { holdsImage = true; out.push(pictureView(l, image, image.hidden, image.locked)); }
  });
  // what an older build, or a path that does not know layers, put there
  if (image && !holdsImage) out.unshift(pictureView({ id: fresh('picture') }, image, image.hidden, image.locked));
  if (background && !holdsBackground) { let at = 0; while (out[at]?.kind === 'picture') at++; out.splice(at, 0, sketchView({ id: fresh('sketch') }, background)); }
  if (!out.some(l => l.kind === 'ink')) out.push(inkView({ id: fresh('ink') }, count));
  if (!out.some(l => l.kind === 'guides')) out.splice(out.findIndex(l => l.kind === 'ink'), 0, { id: fresh('guides'), kind: 'guides', name: LAYER_NAMES.guides, hide: false, lock: false });
  let at = 0; out.forEach((l) => { if (l.kind === 'ink') { l.start = at; at += l.n; l.end = at; } Object.freeze(l); });
  views.set(g, Object.freeze(out));
  return out;
};

const layerOf = (g, id) => layersOf(g).find(l => l.id === id) || null;
/** Where an ink layer's contours are in `glyph.contours`: { start, end } (end not included). Null for any other layer. */
export const activeRun = (g, id) => { const l = layerOf(g, id); return l?.kind === 'ink' ? { start: l.start, end: l.end } : null; };
/**
 * The contours drawn in a layer: an ink layer's run, a sketch's own. `master`: the run as another master draws it
 * (all of that master's contours when it has another number of them: there the glyph is one layer).
 */
export const inkOf = (g, id, { master = null } = {}) => {
  const l = layerOf(g, id);
  if (l?.kind !== 'ink') return l?.kind === 'sketch' ? l.contours : [];
  const own = master ? metaOf(g).masters?.[master] : null;
  if (!own || !Array.isArray(own.contours)) return g.contours.slice(l.start, l.end);
  return own.contours.length === g.contours.length ? own.contours.slice(l.start, l.end) : own.contours;
};
/** The ink layer a contour of `glyph.contours` belongs to. */
export const layerAt = (g, ci) => layersOf(g).find(l => l.kind === 'ink' && ci >= l.start && ci < l.end) || null;
/** Whether a layer can be drawn in and changed: shown, not locked, ink or sketch. */
export const canDrawOn = (l) => !!l && !l.hide && !l.lock && (l.kind === 'ink' || l.kind === 'sketch');
const inSight = (l) => (l.hid.length ? range(l.start, l.end).filter(i => !l.hid.includes(i - l.start)) : range(l.start, l.end));
const inReach = (l) => (l.fix.length ? inSight(l).filter(i => !l.fix.includes(i - l.start)) : inSight(l));
/** The contours (numbers in `glyph.contours`) of ink layers that are shown, without the shapes hidden one by one. */
export const shownContours = (g) => layersOf(g).flatMap(l => (l.kind === 'ink' && !l.hide ? inSight(l) : []));
/** The contours the pointer may take hold of: those of ink layers that are shown and not locked, without the shapes hidden or locked one by one. */
export const pickable = (g) => layersOf(g).flatMap(l => (l.kind === 'ink' && !l.hide && !l.lock ? inReach(l) : []));
/** The layers of `after` that `before` did not have: what an edit just made. */
export const newLayers = (before, after) => { const had = new Set(layersOf(before).map(l => l.id)); return layersOf(after).filter(l => !had.has(l.id)).map(l => l.id); };

// ---------------------------------------------------------------------------
// Writing: one place puts the records, the background and the picture
// ---------------------------------------------------------------------------

const sameFields = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].every(k => (a[k] ?? false) === (b[k] ?? false));
const recordsOf = (layers, m) => {
  let background; let image; let sketches = 0; let pictures = 0;
  const recs = layers.map((l) => {
    const flags = { ...(l.hide && { hide: true }), ...(l.lock && { lock: true }) };
    if (l.kind === 'ink') return { id: l.id, kind: 'ink', name: l.name, n: l.n, ...flags, ...(l.hid?.length && { hid: l.hid }), ...(l.fix?.length && { fix: l.fix }), ...(l.out === false && { out: false }), ...(l.mode === 'cut' || l.mode === 'keep' ? { mode: l.mode } : {}), ...(l.tint && { tint: l.tint }), ...(l.strokes && { strokes: true }), ...(l.fx && { fx: l.fx }) };
    if (l.kind === 'guides') return { id: l.id, kind: 'guides', ...flags };
    if (l.kind === 'sketch') {
      const first = !sketches++; if (first && l.contours.length) background = l.contours;
      return { id: l.id, kind: 'sketch', name: l.name, ...(!first && { contours: packAll(l.contours) }), ...(l.open?.length && { open: l.open }), ...(l.live?.length && { live: l.live }), ...(l.opacity !== SKETCH_OPACITY && { opacity: l.opacity }), ...(l.tint && { tint: l.tint }), ...flags };
    }
    const data = less(l, ['id', 'kind', 'name', 'hide', 'lock']);
    if (pictures++) { if (data.opacity === PICTURE_OPACITY) delete data.opacity; return { id: l.id, kind: 'picture', name: l.name, ...data, ...flags }; }
    // (the opacity it has when none is said is written only where it was written before)
    const was = isObject(m.image) ? m.image : null; const made = { ...data, ...(l.hide && { hidden: true }), ...(l.lock && { locked: true }) };
    const short = made.opacity === PICTURE_OPACITY ? less(made, ['opacity']) : made;
    image = was && (sameFields(was, made) || sameFields(was, short)) ? was : short;
    return { id: l.id, kind: 'picture', name: l.name };
  });
  return { recs, background, image };
};
/** The records of a glyph that was never given layers: these are not written. */
const plainRecords = (image, background, n) => [
  ...(image ? [{ id: 'p1', kind: 'picture', name: LAYER_NAMES.picture }] : []), ...(background ? [{ id: 's1', kind: 'sketch', name: LAYER_NAMES.sketch }] : []),
  { id: 'g', kind: 'guides' }, { id: 'i1', kind: 'ink', name: LAYER_NAMES.ink, n },
];

/** The lists that hold a glyph's contours: the main master's ('') and each other master's that has as many. */
export const listsOf = (g) => {
  const out = { '': g.contours };
  Object.entries(metaOf(g).masters || {}).forEach(([name, m]) => { if (name && isObject(m) && Array.isArray(m.contours) && !m.other && !m.parts && m.contours.length === g.contours.length) out[name] = m.contours; });
  return out;
};
/**
 * New lists from a plan, in every master alike. An entry of the plan is the number of a contour that stays,
 * { dup: number } for a copy of one, or { c, from?, in? } for a new contour `c`: it goes into the list that is
 * being edited (`master`, '' the main one); another list takes `in[name]` when given, keeps its own contour
 * `from` when the new one stands in its place, and else gets a copy of `c`.
 */
const build = (g, plan, master = '') => {
  const lists = listsOf(g); const at = lists[master] ? master : ''; const made = {};
  Object.entries(lists).forEach(([name, list]) => {
    const next = plan.map(e => (typeof e === 'number' ? list[e] : e.dup !== undefined ? copyOf(list[e.dup]) : name === at ? e.c : e.in?.[name] ? e.in[name] : e.from !== undefined ? list[e.from] : copyOf(e.c)));
    made[name] = next.length === list.length && next.every((c, i) => c === list[i]) ? list : next;
  });
  return made;
};

/**
 * The glyph with these layers (as `layersOf` gives them, changed), and with `made` contour lists when the
 * outline changed too. `inPlace`: no contour was added, removed or moved to another place in the list.
 */
const put = (g, layers, { made = null, meta: patch = null, inPlace = false } = {}) => {
  const m = metaOf(g); const contours = made ? made[''] : g.contours;
  const { recs, background, image } = recordsOf(layers, m);
  const plain = JSON.stringify(recs) === JSON.stringify(plainRecords(image, background, contours.length));
  let masters = m.masters;
  if (made) Object.keys(made).forEach((name) => { if (name && made[name] !== m.masters[name].contours) masters = { ...masters, [name]: { ...masters[name], contours: made[name] } }; });
  const next = cleanMeta({ ...m, ...patch, layers: plain ? undefined : m.layers && JSON.stringify(m.layers) === JSON.stringify(recs) ? m.layers : recs, background, image, masters });
  const same = ['layers', 'background', 'image', 'masters', ...Object.keys(patch || {})].every(k => Object.is(next?.[k], m[k]));
  if (same && contours === g.contours) return g;
  const out = { ...g, meta: next || undefined };
  if (!next && !('meta' in g)) delete out.meta;
  if (contours !== g.contours) { out.contours = contours; out.edited = true; out.instructions = null; out.vars = inPlace && g.vars && structureKey(g) === structureKey(out) ? g.vars : null; }
  return out;
};

/** The contours (numbers in `glyph.contours`) that are hidden one by one, whatever their layer. */
export const hiddenShapes = (g) => layersOf(g).flatMap(l => (l.kind === 'ink' ? l.hid.map(k => l.start + k) : []));
/** …and those that are locked one by one. */
export const lockedShapes = (g) => layersOf(g).flatMap(l => (l.kind === 'ink' ? l.fix.map(k => l.start + k) : []));

// A glyph's layers being changed: copies of what `layersOf` gives, an ink layer with its `run` as entries of a plan
const workOf = (g) => layersOf(g).map(l => (l.kind === 'ink' ? { ...l, run: range(l.start, l.end) } : { ...l }));
const find = (work, id) => work.findIndex(l => l.id === id);
const commit = (g, work, { master = '', meta = null } = {}) => {
  // a hidden (or locked) shape stays so wherever it goes, and so does its copy (a layer that comes from elsewhere says itself which are: `marks`)
  [['hid', hiddenShapes(g)], ['fix', lockedShapes(g)]].forEach(([key, those]) => { const out = new Set(those); work.forEach((l) => { if (l.kind === 'ink') l[key] = l.marks ? numbersIn(l.marks[key], l.run.length) : out.size ? l.run.flatMap((e, k) => (out.has(typeof e === 'number' ? e : e.dup ?? e.from) ? [k] : [])) : []; }); });
  const plan = work.flatMap(l => (l.kind === 'ink' ? l.run : []));
  const still = plan.length === g.contours.length && plan.every((e, i) => e === i);
  const inPlace = plan.length === g.contours.length && plan.every((e, i) => e === i || e.from === i);
  return put(g, work.map(l => (l.kind === 'ink' ? { ...less(l, ['run', 'start', 'end']), n: l.run.length } : l)), { made: still ? null : build(g, plan, master), meta, inPlace });
};
/** For layerEffects.js: a glyph's layers to be changed (an ink layer with its `run`: numbers of contours that stay, { c, in } for new ones), and the glyph made from them. */
export const layerWork = workOf; export const putLayers = (g, work, { meta = null } = {}) => commit(g, work, { meta });
/** A change to one glyph of a project: `fn(glyph)` gives the new glyph. */
export const onGlyph = (p, gid, fn) => { const g = p.glyphs[gid]; if (!g) return p; const next = fn(g); return next && next !== g ? replaceGlyphs(p, new Map([[gid, next]])) : p; };

// live recipes go with the contours they made
const piecesIn = (g, start, end) => livePieces(g).filter(x => x.idx.every(i => i >= start && i < end)).map(x => x.item);
const again = (items) => items.map(it => ({ ...it, id: newId(), ...(it.items ? { items: again(it.items) } : {}) }));
const liveWithout = (g, items) => { if (!items.length) return null; const gone = new Set(items.map(it => it.id)); return { live: (metaOf(g).live || []).filter(it => !gone.has(it.id)) }; };
const liveWith = (g, items) => (items.length ? { live: [...(metaOf(g).live || []), ...items] } : null);
const nameFor = (work, kind, name) => {
  const given = String(name ?? '').trim(); if (given) return given;
  const taken = new Set(work.map(l => l.name)); let out = LAYER_NAMES[kind];
  for (let k = 2; taken.has(out); k++) out = `${LAYER_NAMES[kind]} ${k}`;
  return out;
};
const lastOf = (work, kind) => work.map(l => l.kind).lastIndexOf(kind);
/** Where a new layer goes when nobody says: ink on top, a sketch above the sketches, a picture above the pictures, both at the bottom else. */
const placeFor = (work, kind, above = null, at = null) => {
  const i = above === null ? -1 : find(work, above); if (i >= 0) return i + 1;
  if (Number.isInteger(at)) return clamp(at, 0, work.length);
  if (kind === 'ink') return work.length;
  return (kind === 'sketch' && lastOf(work, 'sketch') >= 0 ? lastOf(work, 'sketch') : lastOf(work, 'picture')) + 1;
};

// ---------------------------------------------------------------------------
// Layers: add, remove, set, order, copy
// ---------------------------------------------------------------------------

/**
 * A new layer. `spec`: { kind: 'ink' | 'sketch' | 'picture', id?, name?, … }
 *   ink      contours?, live? (recipes of those contours), mode?, out?, tint?, strokes?
 *   sketch   contours?, open?, live?, opacity?, tint?
 *   picture  src | pic, x, y, w, h, opacity?
 * It goes above the layer `above`, at place `at` of the list, or where its kind belongs. `newLayers` tells its id.
 */
export const addLayer = (g, spec = {}, { above = null, at = null } = {}) => {
  const kind = spec.kind || 'ink'; if (!['ink', 'sketch', 'picture'].includes(kind)) return g;
  if (kind === 'picture' && !((typeof spec.src === 'string' || typeof spec.pic === 'string') && [spec.x, spec.y].every(Number.isFinite) && spec.w > 0 && spec.h > 0)) return g;
  const work = workOf(g); const ids = new Set(work.map(l => l.id));
  const base = { id: typeof spec.id === 'string' && spec.id && !ids.has(spec.id) ? spec.id : freshIn(ids, kind), kind, name: nameFor(work, kind, spec.name), hide: !!spec.hide, lock: !!spec.lock };
  const contours = Array.isArray(spec.contours) ? spec.contours.filter(c => c?.length) : []; const live = Array.isArray(spec.live) ? spec.live : [];
  let l; let meta = null;
  if (kind === 'ink') { l = { ...inkView({ ...spec, ...base }, 0), run: contours.map(c => ({ c })) }; meta = liveWith(g, live); }
  else if (kind === 'sketch') l = sketchView({ ...spec, ...base }, contours);
  else l = pictureView(base, less(spec, ['contours', 'live', 'open']), spec.hide, spec.lock);
  work.splice(placeFor(work, kind, above, at), 0, l);
  return commit(g, work, { meta });
};

/** Take a layer away, with what is drawn in it (in every master). The last ink layer is emptied and stays; the guides stay. */
export const removeLayer = (g, id) => {
  const work = workOf(g); const i = find(work, id); const l = work[i];
  if (!l || l.kind === 'guides') return g;
  const meta = l.kind === 'ink' ? liveWithout(g, piecesIn(g, l.start, l.end)) : null;
  if (l.kind === 'ink' && work.filter(x => x.kind === 'ink').length === 1) l.run = []; else work.splice(i, 1);
  return commit(g, work, { meta });
};

const tidy = (l, k, v) => {
  if (k === 'name') return String(v ?? '').trim() || l.name;
  if (k === 'hide' || k === 'lock' || k === 'strokes') return !!v;
  if (k === 'out') return v !== false;
  if (k === 'mode') return MODES.includes(v) ? v : 'add';
  if (k === 'tint') return v ? String(v) : null;
  if (k === 'opacity') return Number.isFinite(v) ? clamp(v, 0, 1) : l.opacity;
  if (k === 'src' || k === 'pic') return typeof v === 'string' && v ? v : undefined;
  return Number.isFinite(v) ? v : l[k]; // x, y, w, h
};
/**
 * Change what a layer is called and how it is treated: name, hide, lock for all; out (false keeps it out of the
 * font), mode, tint, strokes for ink; opacity, tint for a sketch; opacity, x, y, w, h, src, pic for a picture.
 */
export const setLayer = (g, id, patch) => {
  const work = workOf(g); const l = work[find(work, id)];
  if (!l || !isObject(patch)) return g;
  Object.entries(patch).forEach(([k, v]) => { if (!FIELDS[l.kind].includes(k)) return; const next = tidy(l, k, v); if (next === undefined) delete l[k]; else l[k] = next; });
  if (l.kind === 'picture' && typeof l.src !== 'string' && typeof l.pic !== 'string') return g; // a picture is of something
  return commit(g, work);
};
/** Hide shapes of an ink layer (`which`: their numbers in it; null for all of them) or show them again. Nothing leaves the font. */
export const hideShapes = (g, id, which, hide = true) => {
  const l = layerOf(g, id); if (l?.kind !== 'ink') return g;
  const set = new Set(l.hid); (which || range(0, l.n)).forEach((k) => { if (hide) set.add(k); else set.delete(k); });
  return put(g, layersOf(g).map(x => (x.id === id ? { ...x, hid: numbersIn([...set], l.n) } : x)));
};
/** Lock shapes of an ink layer one by one, or unlock them: they are drawn as before, and nothing takes hold of them. */
export const lockShapes = (g, id, which, lock = true) => {
  const l = layerOf(g, id); if (l?.kind !== 'ink') return g;
  const set = new Set(l.fix); (which || range(0, l.n)).forEach((k) => { if (lock) set.add(k); else set.delete(k); });
  return put(g, layersOf(g).map(x => (x.id === id ? { ...x, fix: numbersIn([...set], l.n) } : x)));
};
/**
 * Some shapes of an ink layer (`which`: their numbers in it) put into the top sketch, or into a new one when there is none
 * that can be drawn on; with `move` they leave the ink. In the outline of the master in view where one is given.
 */
export const chosenToSketch = (g, id, which, { move = false, master = null } = {}) => {
  const l = layerOf(g, id); if (l?.kind !== 'ink' || !which.length) return g;
  const own = inkOf(g, id, { master }); const set = new Set(which); const those = own.filter((_, k) => set.has(k)).map(copyOf); if (!those.length) return g;
  const sketch = layersOf(g).findLast(x => x.kind === 'sketch' && !x.hide && !x.lock);
  const next = sketch ? setContoursOfLayer(g, sketch.id, [...sketch.contours, ...those], { open: sketch.open }) : addLayer(g, { kind: 'sketch', contours: those });
  return move ? setContoursOfLayer(next, id, own.filter((_, k) => !set.has(k)), { master }) : next;
};
export const renameLayer = (g, id, name) => setLayer(g, id, { name });

/** Put a layer at place `to` of the list (0 is the bottom). Ink layers take their contours along, in every master alike. */
export const moveLayer = (g, id, to) => {
  const work = workOf(g); const i = find(work, id);
  if (i < 0 || !Number.isFinite(to)) return g;
  const at = clamp(Math.round(to), 0, work.length - 1); if (at === i) return g;
  const [l] = work.splice(i, 1); work.splice(at, 0, l);
  return commit(g, work);
};

/** A copy of a layer just above it: its contours and live recipes, with ids of their own. */
export const duplicateLayer = (g, id) => {
  const work = workOf(g); const i = find(work, id); const l = work[i];
  if (!l || l.kind === 'guides') return g;
  const copy = { ...l, id: freshIn(new Set(work.map(x => x.id)), l.kind), name: `${l.name} copy` }; let meta = null;
  if (l.kind === 'ink') { copy.run = l.run.map(j => ({ dup: j })); if (l.fx?.live) copy.fx = { ...l.fx, live: again(l.fx.live) }; meta = liveWith(g, again(piecesIn(g, l.start, l.end))); }
  if (l.kind === 'sketch') { copy.contours = l.contours.map(copyOf); copy.live = again(l.live); }
  work.splice(i + 1, 0, copy);
  return commit(g, work, { meta });
};

// ---------------------------------------------------------------------------
// The contours of a layer
// ---------------------------------------------------------------------------

/** A run as it is after an edit, as entries of a plan: which contours stayed, which stand in the place of one, which are new. */
const runAfter = (old, numbers, next) => {
  const used = new Set(); const out = next.map(() => null);
  const take = (same) => next.forEach((c, k) => { if (out[k] !== null) return; const j = old.findIndex((o, i) => !used.has(i) && same(o, c)); if (j >= 0) { used.add(j); out[k] = numbers[j]; } });
  take((o, c) => o === c); take(samePoints);
  // as many as before: what is left was changed where it stood
  if (next.length === old.length) next.forEach((c, k) => { if (out[k] === null && !used.has(k)) { used.add(k); out[k] = { c, from: numbers[k] }; } });
  return out.map((e, k) => e ?? { c: next[k] });
};

/**
 * The one way an edit changes what is drawn in a layer: the layer's contours become `contours`, every other
 * layer keeps its own, and the list is put together again. `master`: the master in view, when it is not the
 * main one; the edit is made there, and a contour that was added or removed is added or removed in every
 * master. (A master that does not fit the main one is one layer: all of its contours are replaced.)
 * A sketch takes `open`, the numbers of its lines that are not closed; without it, lines that were open stay so.
 */
export const setContoursOfLayer = (g, id, contours, { master = null, open = null } = {}) => {
  const work = workOf(g); const l = work[find(work, id)];
  if (!l || !Array.isArray(contours) || l.kind === 'guides' || l.kind === 'picture') return g;
  if (l.kind === 'sketch') {
    if (contours === l.contours && !open) return g;
    const were = new Set(l.open.map(i => l.contours[i]));
    l.open = open ? [...new Set(open)].filter(i => Number.isInteger(i) && i >= 0 && i < contours.length).sort((a, b) => a - b) : contours.flatMap((c, i) => (were.has(c) ? [i] : []));
    l.contours = contours;
    return commit(g, work);
  }
  const lists = listsOf(g); const own = metaOf(g).masters?.[master];
  if (master && own && !lists[master]) return own.parts || own.other || sameList(own.contours, contours) ? g : { ...g, meta: { ...g.meta, masters: { ...g.meta.masters, [master]: { ...own, contours } } } };
  const at = master && lists[master] ? master : '';
  l.run = runAfter(lists[at].slice(l.start, l.end), l.run, contours);
  return commit(g, work, { master: at });
};

/**
 * Copy a layer's contours from one master to another (`to`; the main one when not given). Both must have the
 * glyph's contours in the same number.
 */
export const copyLayerFromMaster = (p, gid, id, master, { to = null } = {}) => {
  const g = p.glyphs[gid]; if (!g) return p;
  const { mainName } = mastersOf(p); const key = (n) => (!n || n === mainName ? '' : n);
  const work = workOf(g); const l = work[find(work, id)]; const lists = listsOf(g); const from = key(master); const dest = key(to);
  if (l?.kind !== 'ink' || from === dest || !lists[from] || !lists[dest]) return p;
  l.run = l.run.map(j => (samePoints(lists[from][j], lists[dest][j]) ? j : { c: copyOf(lists[from][j]), from: j }));
  return onGlyph(p, gid, () => commit(g, work, { master: dest }));
};

// ---------------------------------------------------------------------------
// Layers together: merge, flatten, sketch and ink, what goes into the font
// ---------------------------------------------------------------------------

/** What ink layers make together, bottom first, in one list: added, cut out of what lies below, or kept where both are. */
const fold = (list, layers, { subtract = null, intersect = null } = {}) => layers.reduce((acc, l) => {
  const run = list.slice(l.start, l.end);
  if (l.mode === 'cut') return subtract && acc.length && run.length ? subtract(acc, run) : acc;
  if (l.mode === 'keep') return intersect ? (acc.length && run.length ? intersect(acc, run) : []) : acc;
  return acc.concat(run);
}, []);

/**
 * What `fn(list)` makes of the contours in the main master and in every other one, as entries of a plan. Null
 * when the masters would no longer go together: another number of contours, or other points where they had the same.
 * `match(main, there)` may put a master's result in the main one's order (matchContours).
 */
export const madeIn = (g, fn, match = null) => {
  const lists = listsOf(g); const main = fn(lists['']); const there = {};
  for (const name of Object.keys(lists)) {
    if (!name) continue;
    let made = fn(lists[name]); if (match && made.length === main.length) made = match(main, made) || made;
    if (made.length !== main.length || (sameShape(lists[name], lists['']) && !sameShape(made, main))) return null;
    there[name] = made;
  }
  return main.map((c, k) => ({ c, in: Object.fromEntries(Object.entries(there).map(([name, cs]) => [name, cs[k]])) }));
};

/**
 * What goes into the font: the runs of the ink layers that are not `out: false`, bottom first, a 'cut' layer
 * taken out of what lies below it and a 'keep' layer leaving only what both have. `subtract(a, b)` and
 * `intersect(a, b)` do that on contours (pathops `combine`); without them such a layer is left out.
 * With plain layers only, this is `glyph.contours` itself.
 */
export const exportContours = (g, ops = {}) => {
  const ink = layersOf(g).filter(l => l.kind === 'ink');
  return ink.every(l => l.out && l.mode === 'add') ? g.contours : fold(g.contours, ink.filter(l => l.out), ops);
};

/** Whether a project has a layer that is cut out or kept: then `forExport` needs `subtract` and `intersect` (the shape tools must have loaded). */
export const layersNeedShapes = (p) => p.glyphs.some(g => !g.removed && Array.isArray(g.meta?.layers) && g.meta.layers.some(l => l?.kind === 'ink' && l.out !== false && (l.mode === 'cut' || l.mode === 'keep')));

/**
 * The project as the font is made from it: a glyph with layers that are cut out, kept or left out of the font has
 * the outline of `exportContours` (in each master that fits; `ops.match` puts what was cut there in the main one's order)
 * and no layers. The project itself when there is none.
 */
export const forExport = (p, ops = {}) => {
  let glyphs = null;
  p.glyphs.forEach((g, i) => {
    if (g.removed || !g.meta?.layers?.some?.(l => l?.kind === 'ink' && (l.out === false || l.mode === 'cut' || l.mode === 'keep'))) return;
    const contours = exportContours(g, ops); if (contours === g.contours) return;
    let { masters } = g.meta; const drawn = new Set(g.contours); const remade = contours.flatMap((c, k) => (drawn.has(c) ? [] : [k]));
    Object.entries(listsOf(g)).forEach(([name, list]) => {
      if (!name) return; let there = exportContours({ ...g, contours: list }, ops);
      // what was cut or kept may begin at another point there: put in the main one's order, or the styles between would be twisted
      const fit = ops.match && remade.length && there.length === contours.length ? ops.match(remade.map(k => contours[k]), remade.map(k => there[k])) : null;
      if (fit) { there = there.slice(); remade.forEach((k, j) => { there[k] = fit[j]; }); }
      masters = { ...masters, [name]: { ...masters[name], contours: there } };
    });
    glyphs ||= p.glyphs.slice();
    glyphs[i] = { ...g, contours, vars: null, instructions: null, meta: cleanMeta({ ...g.meta, layers: undefined, masters }) || undefined };
  });
  return glyphs ? { ...p, glyphs } : p;
};

/** Take the closed contours, and the recipes they were made from, out of a sketch that is being changed. */
const takeClosed = (sketch) => {
  const open = new Set(sketch.open); const closed = sketch.contours.flatMap((_, i) => (open.has(i) ? [] : [i]));
  const live = livePieces({ contours: sketch.contours, meta: { live: sketch.live } }).filter(x => x.idx.every(i => !open.has(i))).map(x => x.item); const gone = new Set(live.map(it => it.id));
  const contours = closed.map(i => sketch.contours[i]);
  sketch.contours = sketch.contours.filter((_, i) => open.has(i)); sketch.open = range(0, sketch.contours.length); sketch.live = sketch.live.filter(it => !gone.has(it.id));
  return { contours, live };
};
/** One ink layer with its overlaps removed by `join`, in every master, or as it is when the masters would not fit. */
const joinLayer = (g, id, join, match = null) => {
  const work = workOf(g); const l = work[find(work, id)];
  if (l?.kind !== 'ink' || !l.run.length) return g;
  const made = madeIn(g, list => join(list.slice(l.start, l.end)), match); if (!made) return g;
  l.run = made;
  return commit(g, work);
};

/**
 * Two layers become one, in the lower one's place (an ink layer's when the other is a sketch).
 *   ink + ink        the runs become one. `join(contours)` removes the overlaps; a 'cut' or 'keep' layer is
 *                    worked into the one below with `subtract(a, b)` / `intersect(a, b)`, and stays when there is none
 *   sketch + ink     the sketch's closed contours move into the ink; open lines stay behind in the sketch
 *   sketch + sketch  one sketch
 * With masters that would not fit each other after `join`, the runs are put together as they are.
 */
export const mergeLayers = (g, a, b, { join = null, subtract = null, intersect = null, match = null } = {}) => {
  const work = workOf(g); let lo = find(work, a); let hi = find(work, b);
  if (lo < 0 || hi < 0 || lo === hi) return g;
  if (lo > hi) [lo, hi] = [hi, lo];
  const low = work[lo]; const high = work[hi];
  if (low.kind === 'sketch' && high.kind === 'sketch') {
    low.open = [...low.open, ...high.open.map(i => i + low.contours.length)]; low.contours = [...low.contours, ...high.contours]; low.live = [...low.live, ...high.live];
    work.splice(hi, 1);
    return commit(g, work);
  }
  if (low.kind === 'ink' && high.kind === 'ink') {
    const op = high.mode === 'cut' ? subtract : high.mode === 'keep' ? intersect : join;
    if (high.mode !== 'add' && !op) return g;
    let run = [...low.run, ...high.run]; low.fx = null; // (lasting effects become part of the shapes)
    if (op && run.length) {
      const pair = [{ ...low, mode: 'add' }, high];
      const made = madeIn(g, list => (high.mode === 'add' ? join(fold(list, pair)) : fold(list, pair, { subtract, intersect })), match);
      if (made) run = made; else if (high.mode !== 'add') return g;
    }
    low.run = run; work.splice(hi, 1);
    return commit(g, work);
  }
  const ink = low.kind === 'ink' ? low : high.kind === 'ink' ? high : null; const sketch = low.kind === 'sketch' ? low : high.kind === 'sketch' ? high : null;
  if (!ink || !sketch) return g;
  const moved = takeClosed(sketch); if (!moved.contours.length) return g;
  ink.fx = null; ink.run = [...ink.run, ...moved.contours.map(c => ({ c }))];
  if (!sketch.contours.length) work.splice(find(work, sketch.id), 1);
  const merged = commit(g, work, { meta: liveWith(g, moved.live) });
  return join ? joinLayer(merged, ink.id, join, match) : merged;
};
/**
 * Every ink layer that goes into the font becomes one layer, the lowest one: exactly what `exportContours`
 * gives, then joined when `join` is given. Layers that are left out of the font stay as they are. Nothing
 * changes when a 'cut' or 'keep' layer cannot be worked in (no function for it, or the masters would not fit).
 */
export const flattenLayers = (g, { join = null, subtract = null, intersect = null, match = null } = {}) => {
  const work = workOf(g); const ink = work.filter(l => l.kind === 'ink' && l.out);
  if (ink.length < 2) return g;
  const special = ink.some(l => l.mode !== 'add');
  if (ink.some(l => (l.mode === 'cut' && !subtract) || (l.mode === 'keep' && !intersect))) return g;
  let run = ink.flatMap(l => l.run);
  if (special || join) {
    const made = madeIn(g, (list) => { const cs = fold(list, ink, { subtract, intersect }); return join && cs.length ? join(cs) : cs; }, match);
    if (made) run = made; else if (special) return g;
  }
  const gone = new Set(ink.slice(1).map(l => l.id));
  Object.assign(ink[0], { run, fx: null, mode: 'add', hide: false, lock: false });
  return commit(g, work.filter(l => !gone.has(l.id)));
};

/**
 * An ink layer becomes a sketch: something to look at and draw over, not part of the font. With `copy` the ink
 * stays and the sketch is a copy of it (what "Copy outline to the background" did). `master`: whose drawing
 * the sketch shows (the main one's when not given). The ink goes in every master.
 */
export const sendToSketch = (g, id, { copy = false, master = null } = {}) => {
  const work = workOf(g); const i = find(work, id); const l = work[i];
  if (l?.kind !== 'ink') return g;
  const from = listsOf(g)[master || ''] || g.contours; const pieces = piecesIn(g, l.start, l.end);
  const contours = from.slice(l.start, l.end).map(copyOf); // a sketch's contours are its own
  const sketch = sketchView({ id: freshIn(new Set(work.map(x => x.id)), 'sketch'), name: l.name === LAYER_NAMES.ink ? nameFor(work, 'sketch') : l.name, live: copy ? again(pieces) : pieces }, contours);
  if (copy) { work.splice(placeFor(work, 'sketch'), 0, sketch); return commit(g, work); }
  if (work.filter(x => x.kind === 'ink').length === 1) { l.run = []; work.splice(placeFor(work, 'sketch'), 0, sketch); } else work.splice(i, 1, sketch);
  return commit(g, work, { meta: liveWithout(g, pieces) });
};

/**
 * A sketch becomes ink: its closed contours are a new ink layer in its place (on top with `copy`, which
 * leaves the sketch as it is). Lines that are not closed cannot be ink: they stay in the sketch.
 */
export const useAsInk = (g, id, { copy = false } = {}) => {
  const work = workOf(g); const i = find(work, id); const l = work[i];
  if (l?.kind !== 'sketch') return g;
  const rest = { ...l }; const moved = takeClosed(rest); if (!moved.contours.length) return g;
  const ink = { ...inkView({ id: freshIn(new Set(work.map(x => x.id)), 'ink'), name: l.name === LAYER_NAMES.sketch ? nameFor(work, 'ink') : l.name }, 0), run: moved.contours.map(c => ({ c: copy ? copyOf(c) : c })) };
  if (copy) work.push(ink); else if (rest.contours.length) work.splice(i, 1, rest, ink); else work.splice(i, 1, ink);
  return commit(g, work, { meta: liveWith(g, copy ? again(moved.live) : moved.live) });
};

/**
 * Copy a layer into other glyphs, as a new layer there: contours and live recipes (ink in each master, from the
 * same master here when both have it), a picture by reference. `move` takes it out of this glyph afterwards.
 * A glyph built from parts shows and holds its parts and no drawing: ink is not copied into it.
 */
export const copyLayerTo = (p, gid, id, gids, { move = false } = {}) => {
  const src = p.glyphs[gid]; const l = src && layerOf(src, id);
  if (!l || l.kind === 'guides') return p;
  const lists = listsOf(src); const pieces = l.kind === 'ink' ? piecesIn(src, l.start, l.end) : []; let q = p; let any = false;
  [...new Set(gids)].forEach((to) => {
    const g = q.glyphs[to]; if (to === gid || !g || g.removed || (l.kind === 'ink' && g.components?.length)) return;
    any = true;
    q = onGlyph(q, to, () => {
      const work = workOf(g); const base = { id: freshIn(new Set(work.map(x => x.id)), l.kind), name: l.name };
      if (l.kind === 'ink') {
        const run = range(l.start, l.end).map(j => ({ c: copyOf(lists[''][j]), in: Object.fromEntries(Object.keys(lists).filter(Boolean).map(name => [name, copyOf(lists[name][j])])) }));
        work.push({ ...less(l, ['start', 'end']), marks: { hid: l.hid, fix: l.fix }, ...(l.fx?.live && { fx: { ...l.fx, live: again(l.fx.live) } }), ...base, run });
        return commit(g, work, { meta: liveWith(g, again(pieces)) });
      }
      work.splice(placeFor(work, l.kind), 0, l.kind === 'sketch' ? { ...l, ...base, contours: l.contours.map(copyOf), live: again(l.live) } : { ...l, ...base });
      return commit(g, work);
    });
  });
  return move && any ? onGlyph(q, gid, g => removeLayer(g, id)) : q;
};

// ---------------------------------------------------------------------------
// Changes that come another way: scripts, actions, import, Remove overlap, sort
// ---------------------------------------------------------------------------

const boxOf = (c) => c.reduce((b, p) => [Math.min(b[0], p.x), Math.min(b[1], p.y), Math.max(b[2], p.x), Math.max(b[3], p.y)], [Infinity, Infinity, -Infinity, -Infinity]);
const shared = (a, b) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
/** One ink layer again (the first one, with its name), holding everything. */
const oneLayer = (g, recs) => {
  let first = true;
  const layers = recs.flatMap((l) => { if (l?.kind !== 'ink') return [l]; if (!first) return []; first = false; return [{ id: l.id, kind: 'ink', ...(l.name && { name: l.name }), n: g.contours.length }]; });
  const tmp = { ...g, meta: { ...g.meta, layers } };
  return put(tmp, layersOf(tmp));
};
/** A glyph whose outline was made anew as a whole (another weight of it): its drawing layers are one plain layer, holding all of it. */
export const inOneLayer = (g) => (Array.isArray(g?.meta?.layers) && g.meta.layers.some(l => l?.kind === 'ink') ? oneLayer(g, g.meta.layers) : g);

/**
 * A glyph's layers after its outline was changed by something that does not know them. Contours are found
 * again: the same ones first. With as many contours as before, the rest are the old ones in another order when
 * each has the form and place of one of them, and else were changed where they stood. With more or fewer, the
 * rest are found by form and place, then by form alone. A new one goes to the layer whose contours it replaced
 * (the one it lies on most), else to the top ink layer. The outline is put in the order of the layers again.
 * @returns {{ glyph, reset: boolean }} `reset`: nothing could be found again, and the glyph is one layer now
 */
export const followLayersIn = (was, now) => {
  const res = followRuns(was, now);
  return !was || res.reset || was.meta?.layers !== now?.meta?.layers || was.contours === now.contours ? res : { ...res, glyph: stayMarked(was, now, stayMarked(was, now, res.glyph, 'hid', hiddenShapes), 'fix', lockedShapes) };
};
/** After an edit that does not know layers: the shapes that were hidden (or locked) still are, found by being the same ones, or by their place when each was changed where it stood. */
const stayMarked = (was, now, g, key, listed) => {
  const out = new Set(listed(was)); if (!out.size) return g;
  const at = new Map(was.contours.map((c, i) => [c, i])); const same = now.contours.length === was.contours.length; const there = new Set(now.contours);
  const hidden = new Set(now.contours.filter((c, i) => (at.has(c) ? out.has(at.get(c)) : same && !there.has(was.contours[i]) ? out.has(i) : was.contours.some((o, j) => out.has(j) && samePoints(o, c)))));
  let start = 0; let changed = false;
  const layers = g.meta.layers.map((l) => {
    if (l?.kind !== 'ink') return l;
    const hid = range(0, l.n).filter(k => hidden.has(g.contours[start + k])); start += l.n;
    if (hid.join() === (l[key] || []).join()) return l;
    changed = true; return { ...less(l, [key]), ...(hid.length && { [key]: hid }) };
  });
  return changed ? { ...g, meta: { ...g.meta, layers } } : g;
};
const followRuns = (was, now) => {
  const recs = now?.meta?.layers; const same = { glyph: now, reset: false };
  if (!Array.isArray(recs)) return same;
  const b = now.contours; const ink = recs.filter(l => l?.kind === 'ink');
  if (!ink.length) return same; // the one made-up layer holds whatever there is
  const adds = ink.every(l => Number.isInteger(l.n) && l.n >= 0) && ink.reduce((s, l) => s + l.n, 0) === b.length;
  if (adds && (!was || was.meta?.layers !== recs || was.contours === b)) return same; // nothing drawn changed, or the layers were set with it
  // the runs as they were, when these are still the same layers (their names or looks may be other ones)
  const old = was ? layersOf(was).filter(l => l.kind === 'ink') : [];
  if (old.length !== ink.length || old.some((l, k) => l.id !== ink[k].id)) return { glyph: oneLayer(now, recs), reset: ink.length > 1 };
  const a = was.contours; const to = b.map(() => -1); const taken = new Set(); let found = 0;
  if (ink.length > 1) {
    const layerOfOld = []; old.forEach((l, k) => { for (let j = l.start; j < l.end; j++) layerOfOld[j] = k; });
    const pair = (i, j) => { taken.add(j); to[i] = layerOfOld[j]; found++; };
    const where = new Map(a.map((c, j) => [c, j]));
    b.forEach((c, i) => { const j = where.get(c); if (j !== undefined && !taken.has(j)) pair(i, j); });
    if (found < b.length) {
      const fa = a.map((c, j) => (taken.has(j) || !c.length ? null : formOf(c))); const fb = b.map((c, i) => (to[i] >= 0 || !c.length ? null : formOf(c)));
      const near = (i, exact) => { let best = -1; let d = Infinity; fa.forEach((f, j) => { if (!f || taken.has(j) || f[0] !== fb[i][0]) return; const far = Math.hypot(f[1] - fb[i][1], f[2] - fb[i][2]); if (far < d && (!exact || !far)) { d = far; best = j; } }); if (best >= 0) pair(i, best); };
      if (a.length === b.length) {
        // sorted, or changed where they stood: a shape moved onto the place of one like it must not be taken for that one
        const key = (f) => f.join(); const there = new Map(); fa.forEach((f, j) => { if (f) there.set(key(f), [...(there.get(key(f)) || []), j]); });
        const turn = fb.map((f, i) => (to[i] >= 0 ? -2 : f ? there.get(key(f))?.shift() ?? -1 : -1));
        if (turn.every(j => j !== -1)) turn.forEach((j, i) => { if (j >= 0) pair(i, j); });
        else b.forEach((_, i) => { if (to[i] < 0 && !taken.has(i)) pair(i, i); });
      } else {
        fb.forEach((f, i) => { if (f && to[i] < 0) near(i, true); });
        fb.forEach((f, i) => { if (f && to[i] < 0) near(i, false); });
      }
    }
    if (!found && a.length && b.length) return { glyph: oneLayer(now, recs), reset: true };
    // what is new: where the contours that went were, else on top
    const gone = a.flatMap((c, j) => (taken.has(j) || !c.length ? [] : [[layerOfOld[j], boxOf(c)]])); const from = new Set(gone.map(x => x[0]));
    to.forEach((k, i) => {
      if (k >= 0) return;
      const box = b[i].length ? boxOf(b[i]) : null; let best = from.size === 1 ? [...from][0] : ink.length - 1; let most = 0;
      if (box) gone.forEach(([layer, there]) => { const s = shared(box, there); if (s > most) { most = s; best = layer; } });
      to[i] = best;
    });
  } else to.fill(0);
  const order = ink.flatMap((_, k) => to.flatMap((layer, i) => (layer === k ? [i] : []))); const n = ink.map((_, k) => to.filter(layer => layer === k).length);
  const moved = order.some((i, k) => i !== k);
  let k = 0; let changed = false;
  const layers = recs.map((l) => { if (l?.kind !== 'ink') return l; const count = n[k++]; if (l.n === count) return l; changed = true; return { ...l, n: count }; });
  if (!moved && !changed) return same;
  let { masters } = now.meta;
  if (moved && masters) Object.entries(masters).forEach(([name, m]) => { if (isObject(m) && Array.isArray(m.contours) && m.contours.length === b.length && !m.parts && !m.other) masters = { ...masters, [name]: { ...m, contours: order.map(i => m.contours[i]) } }; });
  return { glyph: { ...now, ...(moved && { contours: order.map(i => b[i]), vars: null, instructions: null }), meta: { ...now.meta, layers: changed ? layers : recs, ...(masters && { masters }) } }, reset: false };
};

/** When outlines changed since `prev`, the layers of those glyphs follow. Goes after every change to the project (followAll). */
export const followLayers = (prev, next) => {
  if (!prev || !next || prev.glyphs === next.glyphs) return next;
  let glyphs = null;
  next.glyphs.forEach((g, i) => {
    if (!g.meta?.layers || g === prev.glyphs[i]) return;
    const { glyph } = followLayersIn(prev.glyphs[i], g);
    if (glyph !== g) { glyphs ||= next.glyphs.slice(); glyphs[i] = glyph; }
  });
  return glyphs ? { ...next, glyphs } : next;
};
/**
 * The glyphs that an edit leaves with one layer where they had several, because nothing of the old outline
 * could be found in the new one. `prev`: the project before, `made`: as the edit gave it, before followAll.
 */
export const layersLost = (prev, made) => {
  if (!prev || !made || prev.glyphs === made.glyphs) return [];
  return made.glyphs.flatMap((g, i) => (g.meta?.layers && g !== prev.glyphs[i] && followLayersIn(prev.glyphs[i], g).reset ? [i] : []));
};

// ---------------------------------------------------------------------------
// History
// ---------------------------------------------------------------------------

const sameRun = (a, la, b, lb) => la.n === lb.n && range(0, la.n).every(k => samePoints(a[la.start + k], b[lb.start + k]));
const differs = (a, la, b, lb) => {
  if (la.kind !== lb.kind) return true;
  if (la.kind === 'ink') {
    if (['name', 'hide', 'lock', 'out', 'mode', 'tint', 'strokes'].some(k => la[k] !== lb[k]) || la.hid.join() !== lb.hid.join() || la.fix.join() !== lb.fix.join() || JSON.stringify(la.fx) !== JSON.stringify(lb.fx) || !sameRun(a.contours, la, b.contours, lb)) return true;
    const [ma, mb] = [listsOf(a), listsOf(b)];
    return Object.keys(ma).some(name => name && mb[name] && !sameRun(ma[name], la, mb[name], lb));
  }
  if (la.kind === 'sketch') return ['name', 'hide', 'lock', 'opacity', 'tint'].some(k => la[k] !== lb[k]) || !sameList(la.contours, lb.contours) || JSON.stringify([la.open, la.live]) !== JSON.stringify([lb.open, lb.live]);
  return !sameFields(la, lb);
};
/** The layers a step of the history changed in a glyph: drawn in, set, added or taken away. With none of those, the ones that changed places. */
export const layersOfStep = (prev, next, gid) => {
  const a = prev?.glyphs?.[gid]; const b = next?.glyphs?.[gid];
  if (a === b) return [];
  const was = layersOf(a); const now = layersOf(b); const before = new Map(was.map(l => [l.id, l])); const after = new Set(now.map(l => l.id));
  const ids = [...now.filter(l => !before.has(l.id) || differs(a, before.get(l.id), b, l)).map(l => l.id), ...was.filter(l => !after.has(l.id)).map(l => l.id)];
  return ids.length ? ids : now.filter((l, i) => was[i]?.id !== l.id).map(l => l.id);
};
/** The one layer a step changed (for the undo label and the history of a layer), or null. */
export const layerOfStep = (prev, next, gid) => { const ids = layersOfStep(prev, next, gid); return ids.length === 1 ? ids[0] : null; };

/**
 * Put one layer back as it was in an older state of the project, as a new edit: what was drawn in it (in every
 * master), its recipes and how it was set. A layer that is gone comes back above the layer it lay on.
 */
export const restoreLayer = (nowProject, olderProject, gid, id) => {
  const g = nowProject?.glyphs?.[gid]; const old = olderProject?.glyphs?.[gid];
  const src = g && old ? layerOf(old, id) : null;
  if (!src) return nowProject;
  const work = workOf(g); const i = find(work, id); let meta = null;
  if (i >= 0 && work[i].kind !== src.kind) return nowProject; // the name is another layer's now
  let back = { ...src }; const parts = src.kind === 'ink' && (old.components?.length || g.components?.length);
  if (parts && !(old.components?.length && work.some((l, k) => k !== i && l.kind === 'ink' && l.run.length))) {
    // the letter was, or is now, built from parts: these are its drawing, so they come or go with the layer, in every master
    const tmp = { ...g, contours: old.contours, components: old.components || [], edited: true, instructions: null, vars: null, meta: cleanMeta({ ...g.meta, layers: undefined, masters: old.meta?.masters, live: old.meta?.live }) };
    return onGlyph(nowProject, gid, () => put(tmp, [...layersOf(g).filter(l => l.kind !== 'ink'), ...layersOf(old).filter(l => l.kind === 'ink')]));
  }
  if (parts) { // (beside other layers that are drawn: as the parts looked)
    const there = listsOf(decompose(olderProject, gid).glyphs[gid]); back = { ...less(src, ['start', 'end']), run: there[''].map((c, j) => ({ c, in: Object.fromEntries(Object.keys(there).map(name => [name, there[name][j]])) })) };
  }
  else if (src.kind === 'ink') {
    const there = listsOf(old); const here = i >= 0 ? work[i] : null;
    back = { ...less(src, ['start', 'end']), marks: { hid: src.hid, fix: src.fix }, run: range(src.start, src.end).map(j => ({ c: old.contours[j], in: Object.fromEntries(Object.keys(there).filter(Boolean).map(name => [name, there[name][j]])) })) };
    // (a contour that is still the same one keeps its place in the plan: a master that is newer than the old state keeps its own)
    if (here) back.run = back.run.map((e) => { const j = range(here.start, here.end).find(n => g.contours[n] === e.c); return j === undefined ? e : { ...e, from: j }; });
    // a recipe as it was takes the place of the one it has become; one that is another layer's by now stays there
    const live = metaOf(g).live || []; const mine = piecesIn(old, src.start, src.end);
    if (!mine.every(it => live.includes(it))) {
      const away = new Set(livePieces(g).filter(x => !here || !x.idx.every(n => n >= here.start && n < here.end)).map(x => x.item.id)); const ids = new Set(mine.map(it => it.id));
      meta = { live: [...live.filter(it => !ids.has(it.id) || away.has(it.id)), ...mine.flatMap(it => (away.has(it.id) ? again([it]) : [it]))] };
    }
  }
  if (i >= 0) work[i] = back;
  else {
    // above the nearest layer below it that is still there
    const order = layersOf(old).map(l => l.id); let at = 0;
    for (let k = order.indexOf(id) - 1; k >= 0; k--) { const j = find(work, order[k]); if (j >= 0) { at = j + 1; break; } }
    work.splice(at, 0, back);
  }
  return onGlyph(nowProject, gid, () => commit(g, work, { meta }));
};

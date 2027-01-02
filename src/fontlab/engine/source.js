// Source data: what a font editor keeps about a font that a font file has no place for.
//
// FontLab and FontForge edit a "source" (guides, kerning groups, metric links, notes, flags,
// background layers…) and build the font from it. Here the project stays the model, and that
// extra data rides along: font-wide parts in `p.design` (`p.source` already names the outline format), per-glyph parts in `glyph.meta`.
// It is saved with the project inside the private GSXr table (version 3) and never goes into a
// downloaded font. What the saved font file itself cannot hold (cubic curves, smooth points, glyph
// names in any script, which glyphs were deleted or changed) goes there too, by glyph number.

import { storePictures } from './pictureStore';
import { exactBounds, shapeKey, structureKey } from './outline';
import { renameInLink, renameInRecipe } from './glyphRefs';
import { renameInLookups } from './codeLookups';

/** A fresh, empty source block. */
export const emptySource = () => ({
  version: 3,
  guides: [],          // font guides: { id, x?, y?, angle?, name, locked, color }
  groups: {},          // OpenType classes and kerning groups: { name: [glyph names] }; kerning groups start with @kern1. / @kern2. (UFO style)
  notes: '',           // shown when the project opens if it starts with "!!!"
  fontlog: '',
  settings: {},        // { curveTension, cornerRadius, inkTrap, snap… }
  lib: {},             // free key/values, kept through UFO
  textHistory: [],     // edit-view texts, newest first
  kerning: {},         // { 'left|right': value }, names or @groups; see kerning.js
});

/** Per-glyph fields, all optional. */
export const META_KEYS = ['built', 'matra', 'hold', 'penMade', 'sliders', 'flag', 'tags', 'note', 'noExport', 'metrics', 'kern', 'recipe', 'background', 'guides', 'locked', 'gdef', 'carets', 'masters', 'selections', 'colorLayers', 'image', 'conjunct', 'guide', 'live', 'curs', 'headed', 'madeAs', 'madeWide', 'paints', 'widthSet', 'hangul', 'vadvance', 'like', 'mirror', 'layers', 'sidesBy', 'designed', 'shapes', 'begun', 'versions', 'asleep', 'cells'];

/** Keep only known, non-empty fields. */
export const cleanMeta = (m) => {
  if (!m || typeof m !== 'object') return null;
  const out = {};
  META_KEYS.forEach((k) => {
    const v = m[k];
    if (v === undefined || v === null || v === '' || v === false) return;
    if (Array.isArray(v) && !v.length) return;
    if (typeof v === 'object' && !Array.isArray(v) && !Object.values(v).some(x => x !== undefined && x !== null && x !== '')) return;
    out[k] = v;
  });
  return Object.keys(out).length ? out : null;
};

export const sourceOf = (p) => p.design || emptySource();
export const metaOf = (g) => g?.meta || {};

const filled = (v) => (v && typeof v === 'object' ? Object.keys(v).length > 0 : !!v);
/** Is there anything worth saving? */
export const hasSourceData = (p) => Object.entries(p.design || {}).some(([k, v]) => k !== 'version' && filled(v)) || p.glyphs.some(g => cleanMeta(g.meta));

/** The JSON stored in GSXr (rules and anchors as before, plus source and glyph meta by name). */
export const encodeSourceData = (p) => {
  const meta = {};
  p.glyphs.forEach((g) => { const m = cleanMeta(g.meta); if (m && !g.removed) meta[g.name] = m; });
  return { design: p.design ? { ...emptySource(), ...p.design, version: 3 } : undefined, meta: Object.keys(meta).length ? meta : undefined };
};

/**
 * A conjunct that was there when a Bold was written with a thicker pen was marked as drawn by hand in it by older versions: no design reached it
 * there, and it did not follow its letters. Where the drawing is still what the pen wrote, no hand did it: the mark comes off, and it keeps the sides
 * it has. (With a design on, those sides are not its own ones: left as it is, until it is opened without one.)
 */
const unmarked = (meta) => {
  const marks = meta.conjunct?.live !== false && meta.conjunct?.masters; if (!marks) return meta; let masters = null;
  Object.keys(marks).forEach((n) => {
    const there = meta.masters?.[n]; if (!marks[n]?.hand || !there?.contours?.length || meta.penMade?.[n] === undefined || meta.penMade[n] !== shapeKey(there.contours)) return;
    const box = exactBounds(there.contours); (masters ||= { ...marks })[n] = { lsb: Math.round(box.xMin), rsb: Math.round(there.advance - box.xMax) };
  });
  return masters ? { ...meta, conjunct: { ...meta.conjunct, masters } } : meta;
};
/** Put stored source data back on a freshly opened project. */
export const applySourceData = (p, data) => {
  if (!data || (!data.design && !data.meta)) return p;
  const meta = data.meta || {};
  const mended = Object.keys(data.design?.settings?.designs || {}).length ? (m) => m : unmarked;
  return {
    ...p,
    design: data.design ? { ...emptySource(), ...data.design } : p.design,
    glyphs: p.glyphs.map((g) => {
      const m = meta[g.name] && mended(meta[g.name]); if (!m) return g;
      if (m.layers === undefined) return { ...g, meta: { ...m } };
      const { layers: kept, ...rest } = m; const layers = mendLayers(kept, g.contours.length);
      const next = { ...rest, ...(layers && { layers }) };
      return Object.keys(next).length ? { ...g, meta: next } : g;
    }),
  };
};

const LAYER_KINDS = new Set(['ink', 'sketch', 'picture', 'guides']);
const wholeContour = (c) => Array.isArray(c) && c.length > 0 && c.length % 3 === 0 && c.every(Number.isFinite);
const less = (o, keys) => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));
/**
 * A glyph's layer records (`meta.layers`, see layers.js) as they can be trusted. What is no layer is left out, a
 * sketch loses only the contours that are damaged, and ink runs that do not add up to the glyph's `count` contours
 * become one layer again. The list itself when nothing was wrong; undefined when nothing is left of it.
 */
export const mendLayers = (list, count) => {
  if (!Array.isArray(list)) return undefined;
  const ids = new Set(); let same = true; let guides = false;
  let out = list.flatMap((l, i) => {
    if (!l || typeof l !== 'object' || Array.isArray(l) || !LAYER_KINDS.has(l.kind) || (l.kind === 'guides' && guides)) { same = false; return []; }
    // a picture with a record of its own must say where it stands; one without is the glyph's `meta.image`
    if (l.kind === 'picture' && ['src', 'pic', 'x', 'y', 'w', 'h'].some(k => l[k] !== undefined) && !((typeof l.src === 'string' || typeof l.pic === 'string') && [l.x, l.y, l.w, l.h].every(Number.isFinite) && l.w > 0 && l.h > 0)) { same = false; return []; }
    if (l.kind === 'guides') guides = true;
    let next = l;
    if (typeof l.id !== 'string' || !l.id || ids.has(l.id)) { let id = typeof l.id === 'string' && l.id ? l.id : `${l.kind[0]}x${i}`; while (ids.has(id)) id += '_'; next = { ...next, id }; }
    ids.add(next.id);
    if (l.kind === 'sketch') {
      // the lines that are whole stay; which of them were open, and what they were made from, is no longer sure
      if (l.contours !== undefined && !(Array.isArray(l.contours) && l.contours.every(wholeContour))) next = { ...less(next, ['open', 'live']), contours: Array.isArray(l.contours) ? l.contours.filter(wholeContour) : [] };
      if (next.live !== undefined && !Array.isArray(next.live)) next = less(next, ['live']);
      if (next.open !== undefined && !(Array.isArray(next.open) && next.open.every(Number.isInteger))) next = less(next, ['open']);
    }
    if (l.kind === 'ink' && l.fx !== undefined && !(l.fx && typeof l.fx === 'object' && ['weight', 'round', 'slant'].every(k => Number.isFinite(l.fx[k])) && (l.fx.off === true || (l.fx.from && Array.isArray(l.fx.from['']) && Object.values(l.fx.from).every(cs => Array.isArray(cs) && cs.every(wholeContour)) && (l.fx.live === undefined || Array.isArray(l.fx.live)))))) next = less(next, ['fx']);
    if (next !== l) same = false;
    return [next];
  });
  const ink = out.filter(l => l.kind === 'ink');
  if (ink.length && !(ink.every(l => Number.isInteger(l.n) && l.n >= 0) && ink.reduce((s, l) => s + l.n, 0) === count)) {
    same = false; const [first] = ink;
    out = out.flatMap(l => (l.kind !== 'ink' ? [l] : l === first ? [{ id: l.id, kind: 'ink', ...(typeof l.name === 'string' && l.name && { name: l.name }), n: count }] : []));
  }
  return !out.length ? undefined : same ? list : out;
};

// A contour as plain numbers: x, y, kind of each point (1 on the curve, 2 cubic, 4 smooth)
export const packContour = (c) => c.flatMap(pt => [pt.x, pt.y, (pt.on ? 1 : 0) | (pt.cubic ? 2 : 0) | (pt.smooth ? 4 : 0)]);
export const openContour = (a) => Array.from({ length: a.length / 3 }, (_, i) => { const k = a[i * 3 + 2]; return { x: a[i * 3], y: a[i * 3 + 1], on: !!(k & 1), ...(k & 2 && { cubic: true }), ...(k & 4 && { smooth: true }) }; });
// (saving comes after every change: what a drawing is written as is kept as long as the drawing is there)
const packed = new WeakMap(); const keys = new WeakMap();
const packedOf = (contours) => { if (!packed.has(contours)) packed.set(contours, needsSource(contours) ? contours.map(packContour) : null); return packed.get(contours); };
const keyOf = (g) => { if (g.components?.length || !g.contours) return structureKey(g); if (!keys.has(g.contours)) keys.set(g.contours, structureKey(g)); return keys.get(g.contours); };
const needsSource = (contours) => contours.some(c => !c.length || c.some(pt => pt.cubic || pt.smooth || !Number.isInteger(pt.x) || !Number.isInteger(pt.y)));

/**
 * What the saved font file cannot say about its glyphs, by glyph number.
 * @param {string[]} names    the names written in the file
 * @param {object[]} written  the outlines written in the file; one is put back only while it still fits
 */
export const encodeGlyphState = (p, names, written) => {
  const state = { n: p.glyphs.length, names: {}, removed: [], had: {}, edited: [], widths: [], outlines: {} };
  p.glyphs.forEach((g, i) => {
    if (g.name !== names[i]) state.names[i] = g.name;
    if (g.removed) { state.removed.push(i); if (g.had) state.had[i] = g.had; }
    if (g.edited) state[g.edited === 'width' ? 'widths' : 'edited'].push(i);
    const k = keyOf(written[i]);
    if (g.components?.length) { if (!written[i].components?.length && !p.gvarInfo) state.outlines[i] = { k, parts: g.components }; }
    else { const c = packedOf(g.contours); if (c) state.outlines[i] = { k, c }; }
  });
  return Object.values(state).some(v => typeof v === 'object' && filled(v)) ? state : null;
};

/** Put it back on a freshly opened project (glyph numbers don't move between saving and opening). */
export const applyGlyphState = (p, state) => {
  if (!state || state.n !== p.glyphs.length) return p;
  const removed = new Set(state.removed); const edited = new Set(state.edited); const widths = new Set(state.widths);
  return {
    ...p,
    glyphs: p.glyphs.map((g, i) => {
      const o = state.outlines?.[i]; const fits = o && o.k === structureKey(g);
      return {
        ...g, name: state.names?.[i] ?? g.name,
        ...(edited.has(i) && { edited: true }), ...(widths.has(i) && { edited: 'width' }), ...(removed.has(i) && { removed: true, ...(state.had?.[i] && { had: state.had[i] }) }),
        ...(fits && (o.parts ? { contours: [], components: o.parts } : { contours: o.c.map(openContour) })),
      };
    }),
  };
};

/** The bytes of the private table: rules, anchors, source data and glyph state together. */
// (each picture once: pictureStore.js)
export const savingData = function* (p, state) {
  const data = { v: 3, ...(p.opened && { opened: true }), rules: p.rules || [], anchors: p.anchors || [], ...(hasSourceData(p) ? storePictures(encodeSourceData(p)) : {}), ...(state ? { state } : {}) }; yield;
  const coder = new TextEncoder(); const made = []; let text = '';
  for (const bit of jsonBits(data, 3)) { text += bit; if (text.length > 1 << 17) { made.push(coder.encode(text)); text = ''; yield; } }
  made.push(coder.encode(text)); const out = new Uint8Array(made.reduce((n, u) => n + u.length, 0)); let at = 0; made.forEach((u) => { out.set(u, at); at += u.length; }); return out;
};
export const encodeSaved = (p, state) => { const gen = savingData(p, state); let r = gen.next(); while (!r.done) r = gen.next(); return r.value; };
/** The text JSON.stringify gives for plain data, a bit at a time: what lies in it is gone through `deep` levels down, and written as a whole below that. */
const jsonBits = function* (v, deep) {
  if (!deep || !v || typeof v !== 'object') { yield JSON.stringify(v) ?? 'null'; return; }
  if (Array.isArray(v)) { yield '['; for (let i = 0; i < v.length; i++) { if (i) yield ','; yield* jsonBits(v[i], deep - 1); } yield ']'; return; }
  let first = true; yield '{'; for (const k of Object.keys(v)) { if (v[k] === undefined || typeof v[k] === 'function') continue; yield `${first ? '' : ','}${JSON.stringify(k)}:`; first = false; yield* jsonBits(v[k], deep - 1); } yield '}';
};

// ---------------------------------------------------------------------------
// Edits
// ---------------------------------------------------------------------------

const withGlyph = (p, gid, g) => { const glyphs = p.glyphs.slice(); glyphs[gid] = g; return { ...p, glyphs }; };

/** Change some meta fields of glyphs (undefined or '' removes a field). `patch`: the fields, or a function that gives those of each glyph (g, gid), null for none. */
export const setMeta = (p, gids, patch) => {
  const glyphs = p.glyphs.slice(); let changed = false;
  gids.forEach((gid) => {
    const g = glyphs[gid];
    if (!g) return;
    const own = typeof patch === 'function' ? patch(g, gid) : patch; if (!own) return;
    const next = cleanMeta({ ...(g.meta || {}), ...own });
    // what is there already is no change: no undo step, and the steps to redo stay. A new object with the same
    // content does count: followConjuncts takes a conjunct's new description for a sign that it was just built
    if (Object.keys(own).every(k => Object.is(next?.[k], g.meta?.[k]))) return;
    changed = true; glyphs[gid] = { ...g, meta: next || undefined };
  });
  return changed ? { ...p, glyphs } : p;
};

export const setSource = (p, patch) => ({ ...p, design: { ...sourceOf(p), ...patch } });

/** Add or replace a font-wide group (class). Kerning groups: `@kern1.A` left side, `@kern2.A` right side. */
export const setGroup = (p, name, members) => {
  const groups = { ...sourceOf(p).groups };
  if (!members?.length) delete groups[name]; else groups[name] = [...new Set(members)];
  return setSource(p, { groups });
};

/** Remember an edit-view text (newest first, no repeats, 30 at most). */
export const pushTextHistory = (p, text) => {
  const t = (text || '').trim();
  if (!t) return p;
  const h = sourceOf(p).textHistory || [];
  if (h[0] === t) return p;
  return setSource(p, { textHistory: [t, ...h.filter(x => x !== t)].slice(0, 30) });
};

// the further marks of a letter put together from parts (families.js): each can have one more after it
const marksAfter = (built) => (built.also ? [built.also.mark, ...marksAfter(built.also)] : []);
const swapAfter = (also, swap) => ({ ...also, mark: swap(also.mark), ...(also.also && { also: swapAfter(also.also, swap) }) });
/** Update names inside source data when a glyph is renamed. */
export const renameInSource = (p, oldName, newName) => {
  if (!oldName || !newName || oldName === newName) return p;
  const swap = (n) => (n === oldName ? newName : n);
  const s = p.design;
  const groups = s ? Object.fromEntries(Object.entries(s.groups || {}).map(([k, v]) => [k, v.map(swap)])) : null;
  const kerning = s?.kerning ? Object.fromEntries(Object.entries(s.kerning).map(([k, v]) => [k.split('|').map(swap).join('|'), v])) : undefined;
  const names = new Set(p.glyphs.flatMap(g => (g.removed ? [] : [g.name]))); names.add(oldName);
  const kernIn = s?.kernIn && Object.fromEntries(Object.entries(s.kernIn).map(([k, v]) => [k.split('|').map(swap).join('|'), v]));
  const lookups = s?.lookups && renameInLookups(s.lookups, oldName, newName);
  const fixLink = (e) => (typeof e === 'string' && e.includes(oldName) ? renameInLink(e, oldName, newName, n => names.has(n)) : e);
  // strokes and shared parts say which letter they use; so do those that rest under a layer's effects, sleep beside an outline or are kept in a version. The same list where it is not named
  const picked = (v) => (v === `glyph:${oldName}` ? `glyph:${newName}` : v);
  const mapped = (list, fn) => { if (!Array.isArray(list)) return list; let same = true; const out = list.map((x) => { const y = x && typeof x === 'object' ? fn(x) : x; if (y !== x) same = false; return y; }); return same ? list : out; };
  const again = (it) => {
    const next = { ...(it.items && { items: relive(it.items) }), ...(it.part && { part: swap(it.part) }), ...(it.slides && { slides: it.slides.some(([n]) => n === oldName) ? it.slides.map(([n, v]) => [swap(n), v]) : it.slides }), ...(it.brush?.motif && { brush: picked(it.brush.motif) === it.brush.motif ? it.brush : { ...it.brush, motif: picked(it.brush.motif) } }), ...(it.ends && { ends: mapped(it.ends, e => (picked(e.end) === e.end ? e : { ...e, end: picked(e.end) })) }) };
    return Object.keys(next).some(k => next[k] !== it[k]) ? { ...it, ...next } : it;
  };
  const relive = (list) => mapped(list, again);
  const inLayers = (list) => mapped(list, (l) => { const now = relive(l.live); const under = relive(l.fx?.live); return now === l.live && under === l.fx?.live ? l : { ...l, ...(now && { live: now }), ...(under && { fx: { ...l.fx, live: under } }) }; });
  // (a design and a headline style keep the layers of the drawing in their note)
  const inNote = (note) => { const layers = inLayers(note?.layers); return layers === note?.layers ? note : { ...note, layers }; };
  const inDrawing = (m) => { const now = { live: relive(m?.live), layers: inLayers(m?.layers), designed: inNote(m?.designed), headed: inNote(m?.headed) }; const other = Object.entries(now).filter(([k, v]) => v !== m?.[k]); return other.length ? { ...m, ...Object.fromEntries(other) } : m; };
  const kept = (list) => mapped(list, (v) => { const meta = inDrawing(v.meta); return meta === v.meta ? v : { ...v, meta }; });
  const glyphs = p.glyphs.map((g) => {
    if (!g.meta) return g;
    const m = inDrawing(g.meta);
    const links = m.metrics && Object.entries(m.metrics).map(([k, v]) => [k, fixLink(v)]); const metrics = links?.some(([k, v]) => v !== m.metrics[k]) ? Object.fromEntries(links) : m.metrics;
    const recipe = typeof m.recipe === 'string' && m.recipe.includes(oldName) ? renameInRecipe(m.recipe, oldName, newName) : m.recipe;
    const colorLayers = m.colorLayers?.some(l => l.glyph === oldName) ? m.colorLayers.map(l => (l.glyph === oldName ? { ...l, glyph: newName } : l)) : m.colorLayers;
    const paints = m.paints?.[oldName] ? Object.fromEntries(Object.entries(m.paints).map(([k, v]) => [swap(k), v])) : m.paints;
    const asleep = relive(m.asleep); const versions = kept(m.versions);
    // (the rules of a conjunct shown with its sign are kept with it: conjunctStyle.js)
    const named = (x) => x.output === oldName || x.input?.some(n => n === oldName); const aside = m.conjunct?.aside?.some(named) ? m.conjunct.aside.map(x => (named(x) ? { ...x, input: x.input.map(swap), output: swap(x.output) } : x)) : m.conjunct?.aside;
    const conjunct = m.conjunct?.parts?.some(x => x.glyph === oldName) || aside !== m.conjunct?.aside ? { ...m.conjunct, parts: m.conjunct.parts.map(x => (x.glyph === oldName ? { ...x, glyph: newName } : x)), ...(aside && { aside }) } : m.conjunct;
    const built = m.built && [m.built.base, m.built.mark, m.built.ref, ...marksAfter(m.built)].includes(oldName) ? { ...m.built, base: swap(m.built.base), ...(m.built.mark ? { mark: swap(m.built.mark) } : {}), ...(m.built.ref ? { ref: swap(m.built.ref) } : {}), ...(m.built.also ? { also: swapAfter(m.built.also, swap) } : {}) } : m.built;
    const like = m.like?.glyph === oldName ? { ...m.like, glyph: newName } : m.like; const sliders = m.sliders?.some(x => x.glyph === oldName) ? m.sliders.map(x => (x.glyph === oldName ? { ...x, glyph: newName } : x)) : m.sliders;
    if (like === m.like && sliders === m.sliders && built === m.built && metrics === m.metrics && recipe === m.recipe && colorLayers === m.colorLayers && conjunct === m.conjunct && m === g.meta && asleep === m.asleep && versions === m.versions && paints === m.paints) return g;
    return { ...g, meta: { ...m, metrics, recipe, ...(colorLayers ? { colorLayers } : {}), ...(conjunct ? { conjunct } : {}), ...(asleep ? { asleep } : {}), ...(versions ? { versions } : {}), ...(built ? { built } : {}), ...(like ? { like } : {}), ...(sliders ? { sliders } : {}), ...(paints ? { paints } : {}) } };
  });
  // the kerning and mark places another master brought go by name too
  const keys = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [swap(k), v]));
  const since = (q) => ({
    ...(q.kerning && { kerning: Object.fromEntries(Object.entries(q.kerning).map(([k, v]) => [k.split('|').map(swap).join('|'), v])) }), ...(q.groups && { groups: Object.fromEntries(Object.entries(q.groups).map(([k, v]) => [k, v.map(swap)])) }),
    ...(q.rules && { rules: q.rules.map(x => ({ ...x, input: x.input.map(swap) })) }), ...(q.curs && { curs: keys(q.curs) }), ...(q.anchors && { anchors: q.anchors.map(c => ({ ...c, marks: keys(c.marks || {}), bases: keys(c.bases || {}), ...(c.ligs && { ligs: keys(c.ligs) }) })) }), ...(q.lookups && { lookups: renameInLookups(q.lookups, oldName, newName) }),
    ...(q.kernIn && { kernIn: Object.fromEntries(Object.entries(q.kernIn).map(([k, v]) => [k.split('|').map(swap).join('|'), v])) }),
  });
  const masters = s?.masters?.some(m => m.layout) ? s.masters.map(m => (m.layout ? { ...m, layout: { ...m.layout, glyphs: m.layout.glyphs.map(swap), ...(m.layout.since && { since: since(m.layout.since) }) } } : m)) : s?.masters;
  // and so do the rulers laid in a letter, the kerning by height and the pairs still to be looked at
  const { rulers, heightKern, kernProposal } = s?.settings || {}; const own = {
    ...(Array.isArray(rulers) && { rulers: rulers.map(r => (r?.of === oldName ? { ...r, of: newName } : r)) }), ...(heightKern?.rows && { heightKern: { ...heightKern, rows: heightKern.rows.map(r => ({ ...r, left: swap(r.left) })) } }),
    ...(Array.isArray(kernProposal?.pairs) && { kernProposal: { ...kernProposal, pairs: kernProposal.pairs.map(([l, r, ...more]) => [swap(l), swap(r), ...more]), ...(Array.isArray(kernProposal.names) && { names: kernProposal.names.map(swap) }) } }),
  };
  return { ...p, glyphs, ...(s ? { design: { ...s, groups, ...(kerning ? { kerning } : {}), ...(masters ? { masters } : {}), ...(lookups ? { lookups } : {}), ...(kernIn ? { kernIn } : {}), ...(Object.keys(own).length && { settings: { ...s.settings, ...own } }) } } : {}) };
};

/** Kerning group of a glyph on one side ('left' = the glyph is on the left of the pair). */
export const kernGroupOf = (p, name, side) => {
  const prefix = side === 'left' ? '@kern1.' : '@kern2.';
  const groups = sourceOf(p).groups || {};
  const hit = Object.keys(groups).find(k => k.startsWith(prefix) && groups[k].includes(name));
  return hit ? hit.slice(prefix.length) : '';
};

/** Put a glyph in a kerning group on one side (taking it out of any other group on that side). '' removes it. */
export const setKernGroup = (p, name, side, group) => {
  const prefix = side === 'left' ? '@kern1.' : '@kern2.';
  const groups = { ...sourceOf(p).groups };
  Object.keys(groups).forEach((k) => {
    if (!k.startsWith(prefix)) return;
    const rest = groups[k].filter(n => n !== name);
    if (rest.length) groups[k] = rest; else delete groups[k];
  });
  const g = (group || '').trim().replace(/^@/, '').replace(/\|/g, '_'); // (a pair is kept as "left|right")
  if (g) groups[prefix + g] = [...(groups[prefix + g] || []), name];
  return setSource(p, { groups });
};

export { withGlyph };

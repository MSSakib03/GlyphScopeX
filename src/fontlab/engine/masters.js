// Several masters in one project (FontLab font masters, FontForge multiple-master): the project's
// own glyphs are the main master; every other master keeps, per glyph, its own outline and width
// in glyph.meta.masters[name] (and, for a glyph built from parts, where each part sits: `parts`). The masters sit on design axes (design.axes, design.masters), can be
// previewed at any point between them, and build a variable font.

import { positionLookups, scaleLookups } from './codeLookups';
import { positionsSince, roomsToHold, withRoomsHeld, withoutPositions } from './contextKern';
import { sourceOf, setSource, metaOf, setMeta } from './source';
import { resolveContours, drawnOut, familyName, styleName, withoutDamaged } from './project';
import { transformContours } from './outline';
import { VariationModel, normalize, supportScalar, buildVariable, AXIS_NAMES } from './variable';
import { foldsBetween, matchContours, sameStarts } from './matchmaker';
import { removeOverlapsIn } from './pathops';
import { forFont, forFontAt } from './layerOps';
import { joiningRules } from './rules';
import { placesThere, readFontAnchors, readLigAnchors } from './anchors';
import { ALL_PAIRS, buildVariableLayout, plainTable, readKerning } from './varLayout';
import { kernAsGpos, mergeLayout, readLayout, rightToLeftPairs, writeGdef } from './layoutMerge';
import { layoutInOrder, marksSeen, marksThere } from './layoutOrder';
import { charClasses, gdefWithSets } from './gdef';
import { readCoverage } from './layout';
import { scriptOf } from './scripts';
import { readFvar } from './variable';
import { variableFamily } from '../builtNames';
import { onDrawings, drawnOf, toolOnDrawings, toolStepsOnDrawings } from './headStyle';
import { designsBrought } from './designs';
import { needsDrawing, showsNothing } from './drawn';
import { inOneGo } from './pieces';
import { isNastaliq, nearName, withNearForms } from './nastaliq';

const r = Math.round;
const kinds = (c) => c.map(p => (p.on ? 'o' : p.cubic ? 'c' : 'q')).join('');
const sig = (cs) => cs.map(kinds).join('/');
const copyContours = (cs) => cs.map(c => c.map(p => ({ ...p })));
/** Whether two outlines have the same contours and points (so they can vary between each other). */
export const sameShape = (a, b) => a === b || (a.length === b.length && a.every((c, i) => { const d = b[i]; if (c.length !== d.length) return false; for (let k = 0; k < c.length; k++) { const p = c[k]; const q = d[k]; if (!p.on !== !q.on || (!p.on && !p.cubic !== !q.cubic)) return false; } return true; }));
const drawn = (g) => g && !g.removed && !g.components?.length && g.contours.length;

/** { axes, masters, mainName, mainLocation } — the main master first in `all`. */
export const mastersOf = (p) => {
  const s = sourceOf(p);
  const axes = s.axes || [];
  const masters = s.masters || [];
  const mainName = s.mainMaster || 'Regular';
  const mainLocation = Object.fromEntries(axes.map(a => [a.tag, a.default]));
  return { axes, masters, mainName, mainLocation, all: [{ name: mainName, location: mainLocation, main: true }, ...masters] };
};
/** Whether masters only got other names since: each in its place, with every drawing the one it was. */
export const onlyRenamed = (prev, next) => {
  const [a, b] = [mastersOf(prev).masters, mastersOf(next).masters]; if (a.length !== b.length || !b.some((m, i) => m.name !== a[i].name) || prev.glyphs.length !== next.glyphs.length || prev.anchors !== next.anchors || prev.rules !== next.rules) return false;
  return next.glyphs.every((g, i) => { const was = prev.glyphs[i]; return was === g || (['name', 'removed', 'unicodes', 'contours', 'components', 'advance'].every(k => was[k] === g[k]) && b.every((m, k) => was.meta?.masters?.[a[k].name] === g.meta?.masters?.[m.name])); });
};
/** What the other master called `name` is called after a change: the same, another name it was given (or that Undo gave back), or null when it is gone. `before`, `after`: the masters' names in order. */
export const nameNow = (before, after, name) => { if (after.includes(name)) return name; const k = before.indexOf(name); return k >= 0 && before.length === after.length && !before.includes(after[k]) ? after[k] : null; };
export const hasMasters = (p) => (sourceOf(p).masters || []).length > 0;

/** A master's outline and width for a glyph (the main master's when the master has none). */
export const masterGlyph = (p, gid, name) => {
  const g = p.glyphs[gid];
  const m = name && metaOf(g).masters?.[name];
  const mid = name && !m && middle(p, gid, name); if (mid) return { ...mid, own: false };
  if (m) return { contours: m.contours, advance: m.advance, own: true, ...(m.parts && { parts: m.parts }) };
  return { contours: g.contours, advance: g.advance, own: false };
};

/** A glyph drawn by hand that is made of parts from now on: its drawings in the other masters go with the one it had, or it would vary no more. There it is made of the parts as they are drawn there. */
export const withoutOwnDrawings = (g) => { if (!g.contours?.length || !g.meta?.masters) return g; const { masters: _, ...meta } = g.meta; return { ...g, meta }; };

/** After a change: where the parts of a glyph stood in another master goes with the parts. One that has a drawing instead would be empty there; now it is the main one, until it is drawn there. */
export const followPlaces = (prev, next) => {
  if (!prev || prev.glyphs === next.glyphs || !hasMasters(next)) return next; let glyphs = null;
  next.glyphs.forEach((g, i) => {
    if (g === prev.glyphs[i] || !g.meta?.masters || !g.contours?.length || g.components?.length) return; const all = Object.entries(g.meta.masters); const left = all.filter(([, m]) => m.contours?.length || !(m.parts || m.other)); if (left.length === all.length) return;
    const { masters: _, ...meta } = g.meta; glyphs ||= next.glyphs.slice(); glyphs[i] = { ...g, meta: left.length ? { ...meta, masters: Object.fromEntries(left) } : Object.keys(meta).length ? meta : undefined };
  });
  return glyphs ? { ...next, glyphs } : next;
};

/** `other`: in that master the glyph is made of other parts, which can't vary. */
export const setMasterGlyph = (p, gid, name, there) => setMeta(p, [gid], g => ownDrawing(g, name, there));
const ownDrawing = (g, name, { contours, advance, parts, other = false }) => {
  const all = { ...(metaOf(g).masters || {}) };
  const at = contours.length ? null : parts || all[name]?.parts;
  all[name] = { contours: copyContours(contours), advance: r(advance ?? g.advance), ...(at && { parts: at.map(c => ({ dx: r(c.dx), dy: r(c.dy) })) }), ...(other && !at && !contours.length && { other: true }) };
  return { masters: all };
};

/** Whether a master's own version of a glyph can vary with the main one: the same points for the same places, or the same parts. */
const fitsMain = (g, own, want = sig(g.contours)) => !own.other && sig(own.contours) === want && (!own.parts || own.parts.length === (g.components?.length || 0)) && !foldsBetween(g.contours, own.contours);
/** How each other master's version of a glyph fits the main one: 'same' (can vary), 'differs' (also where the same points stand for other places, so that the letter would fold up on the way) or 'none'. */
export const glyphMasterStatus = (p, gid) => {
  const g = p.glyphs[gid];
  const want = sig(g.contours);
  return Object.fromEntries(mastersOf(p).masters.map(m => {
    const own = metaOf(g).masters?.[m.name];
    if (!own) return [m.name, 'none'];
    return [m.name, fitsMain(g, own, want) ? 'same' : 'differs'];
  }));
};

/** Axes that hold every location given (a new axis starts at the main master's value). */
const axesFor = (axes, locations) => axes.map(a => {
  const vals = locations.map(l => l[a.tag]).filter(v => Number.isFinite(v));
  return { ...a, min: Math.min(a.min, ...vals), max: Math.max(a.max, ...vals) };
});

const toText = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s); };
const toBytes = (text) => Uint8Array.from(atob(text), c => c.charCodeAt(0));
const kernsOnly = (p) => ({ ...p, rules: (p.rules || []).filter(x => x.kind === 'kern') });
/** A project's kerning, marks and joins as one table: the font's own with the project's in it. (Which glyph is a ligature, with a place for the marks of each letter, is told by its rules.) */
const positionsOf = (p) => inOneGo(positioning(p));
const positioning = function* (p) {
  const { GPOS, GDEF } = yield* joiningRules(p, { GSUB: null, GPOS: p.raw.GPOS || null, GDEF: p.raw.GDEF || null });
  const raw = kernAsGpos({ ...(p.raw.kern && { kern: p.raw.kern }), ...(GPOS && { GPOS }) }, rightToLeftPairs(p.glyphs));
  return { GPOS: raw.GPOS || null, GDEF };
};
/** The same of a master's own font, to be kept with the master: by glyph name, on the em of the main one. (With the marks its lookups look at: `sets`, `attach`, as places in `glyphs`.) */
const layoutFrom = function* (given, upm) {
  const source = withoutDamaged(given); for (const g of source.glyphs) { g.unicodes?.forEach(scriptOf); yield; } // (which script a character is of takes a moment the first time it is asked)
  const own = yield* positioning(source); yield; let GPOS = plainTable(own.GPOS, 'GPOS'); if (GPOS && source.upm !== upm) GPOS = mergeLayout('GPOS', null, GPOS, { glyphOffset: 0, scale: upm / source.upm });
  return { glyphs: source.glyphs.map(g => (g.removed ? '' : g.name)), ...(GPOS && { GPOS: toText(GPOS), ...marksSeen(GPOS, own.GDEF) }) };
};
/** What stands between letters and on them, `k` times as large, after all letters were made so: kerning, the places of marks and joins, those of the font's own tables and of its masters too. Groups of mark places that follow the outlines are left to followMarks. */
export const placesResized = (p, k) => {
  const at = (q) => q && [r(q[0] * k), r(q[1] * k)]; const each = (o, f) => o && Object.fromEntries(Object.entries(o).map(([n, v]) => [n, f(v)])); const table = (b) => mergeLayout('GPOS', null, b, { glyphOffset: 0, scale: k });
  const groups = (list) => list?.map(c => (c.auto ? c : { ...c, marks: each(c.marks, at), bases: each(c.bases, at) })); const rules = (list) => list?.map(x => (x.kind === 'kern' ? { ...x, value: r(x.value * k) } : x)); const curs = (c) => ({ ...c, ...(c.entry && { entry: at(c.entry) }), ...(c.exit && { exit: at(c.exit) }) });
  const src = sourceOf(p); const high = src.settings?.heightKern; const raw = kernAsGpos(p.raw, rightToLeftPairs(p.glyphs)); let q = p;
  if (raw.GPOS) try { q = { ...q, raw: { ...raw, GPOS: table(raw.GPOS) } }; } catch { /* damaged: it stays as it came */ }
  const looks = (list) => list && scaleLookups(list, k); const rooms = (list) => each(list, v => v.map(x => r(x * k))); const masters = src.masters?.map((m) => { const l = m.layout; if (!l) return m; const { since } = l; return { ...m, layout: { ...l, ...(l.GPOS && { GPOS: toText(table(toBytes(l.GPOS))) }), ...(since && { since: { ...since, ...(since.kerning && { kerning: each(since.kerning, v => r(v * k)) }), ...(since.rules && { rules: rules(since.rules) }), ...(since.lookups && { lookups: looks(since.lookups) }), ...(since.kernIn && { kernIn: rooms(since.kernIn) }), ...(since.anchors && { anchors: groups(since.anchors) }), ...(since.curs && { curs: each(since.curs, curs) }) } }) } }; });
  q = setSource(q, { ...(src.kerning && { kerning: each(src.kerning, v => r(v * k)) }), ...(masters && { masters }), ...(src.lookups && { lookups: looks(src.lookups) }), ...(src.kernIn && { kernIn: rooms(src.kernIn) }), ...(high && { settings: { ...src.settings, heightKern: { ...high, step: r(high.step * k), rows: high.rows.map(x => ({ ...x, by: x.by.map(v => r(v * k)) })) } } }) });
  const joined = q.glyphs.some(g => g.meta?.curs); return { ...q, ...(q.anchors && { anchors: groups(q.anchors) }), ...(q.rules && { rules: rules(q.rules) }), ...(joined && { glyphs: q.glyphs.map(g => (g.meta?.curs ? { ...g, meta: { ...g.meta, curs: curs(g.meta.curs) } } : g)) }) };
};
const some = (o) => Object.keys(o || {}).length > 0;
/** The kerning, mark places and joins made in the project so far: what is changed after a master came is meant for that master too (see layoutChanges). */
const madeSoFar = (p) => {
  const { kerning, groups, kernIn } = sourceOf(p); const sides = Object.fromEntries(Object.entries(groups || {}).filter(([n]) => /^@kern[12]\./.test(n)));
  const rules = (p.rules || []).filter(x => x.kind === 'kern'); const curs = Object.fromEntries(p.glyphs.flatMap(g => (!g.removed && g.meta?.curs ? [[g.name, g.meta.curs]] : [])));
  return { ...(some(kerning) && { kerning }), ...(some(sides) && { groups: sides }), ...(rules.length && { rules }), ...(p.anchors?.length && { anchors: p.anchors }), ...(some(curs) && { curs }), ...(positionLookups(p).length && { lookups: positionLookups(p) }), ...(some(kernIn) && { kernIn }) };
};

/**
 * Add a master at `location` ({ wght: 700 }). Its glyphs come from `source` (another project,
 * matched by glyph name and made compatible where they can be), else copies of the main master.
 * `axis` names a new axis: { tag, name, default } (the main master sits at its default). Kerning and
 * mark places come from `source` too, or from the project `layout`; those the project gets later hold for the master as well.
 * @returns {{ project, matched, differs, missing }}
 */
export const addMaster = (p, o) => inOneGo(addingMaster(p, o));
/** The same as a generator, for pieces.js. */
export const addingMaster = (p, o) => toolStepsOnDrawings(p, function* (d) { const source = o.source && drawnOf(o.source); const res = yield* masterAdded(d, source ? { ...o, source } : o); const name = String(o.name || '').trim(); return { ...res, project: source ? designsBrought(res.project, name, source) : designsCopied(res.project, name) }; });
/** A master that began as a copy of the main one shows the same designs, made from the same drawings: the notes go with the copies (see designs.js). */
const designsCopied = (p, name) => {
  if (!p.glyphs.some(g => g.meta?.designed?.base && g.meta.masters?.[name])) return p;
  return { ...p, glyphs: p.glyphs.map((g) => { const d = g.meta?.designed; const m = g.meta?.masters?.[name]; if (!d?.base || !m?.contours.length || d.masters?.[name] || !sameShape(m.contours, g.contours) || m.contours.some((c, i) => c.some((q, k) => q.x !== g.contours[i][k].x || q.y !== g.contours[i][k].y))) return g; const { masters: _, ...own } = d; return { ...g, meta: { ...g.meta, designed: { ...d, masters: { ...d.masters, [name]: { ...own, made: m.advance } } } } }; }) };
};
const masterAdded = function* (p, { name, location, source = null, axis = null, layout = source, adjust = false }) {
  const clean = String(name || '').trim();
  // the main master is called as its font is, unless a master has that name already
  const style = styleName(p); const named = sourceOf(p).masters || [];
  if (!sourceOf(p).mainMaster && style && !named.some(m => m.name === style)) p = setSource(p, { mainMaster: style });
  const info = mastersOf(p);
  if (!clean) throw new Error('Give the master a name.');
  if (info.all.some(m => m.name === clean)) throw new Error(`There is already a master called ${clean}.`);
  let axes = info.axes;
  if (axis && !axes.some(a => a.tag === axis.tag)) axes = [...axes, { tag: axis.tag, name: axis.name || AXIS_NAMES[axis.tag] || axis.tag, min: axis.default, default: axis.default, max: axis.default }];
  const loc = Object.fromEntries(axes.map(a => [a.tag, Number.isFinite(location?.[a.tag]) ? location[a.tag] : a.default]));
  if (axes.every(a => loc[a.tag] === a.default)) throw new Error('Put the master somewhere else on an axis than the main master.');
  if (info.masters.some(m => axes.every(a => (m.location[a.tag] ?? a.default) === loc[a.tag]))) throw new Error('Another master already sits there.');
  axes = axesFor(axes, [loc, ...info.masters.map(m => m.location)]);
  // (one that only adjusts has no drawings of its own to begin with: each glyph there is what the others make of it)
  if (adjust) return { project: setSource(p, { axes, masters: [...info.masters, { name: clean, location: loc, adjust: true }] }), matched: p.glyphs.filter(drawn).length, differs: [], missing: [] };
  const q = setSource(p, { axes, masters: [...info.masters, { name: clean, location: loc, ...(layout && { layout: { ...(yield* layoutFrom(layout, p.upm)), since: madeSoFar(p) } }) }] });
  const byName = source ? new Map(source.glyphs.map((g, i) => [g.name, i]).filter(([, i]) => !source.glyphs[i].removed)) : null;
  let matched = 0; const differs = []; const missing = []; const there = new Map(); // (written in one go: a font can have 60,000 glyphs)
  const upmScale = source ? p.upm / (source.upm || p.upm) : 1;
  const partNames = (x, y) => (y.components || []).map(c => x.glyphs[c.glyph]?.name).join('|');
  const sameParts = (g, own) => partNames(p, g) === partNames(source, own) && own.components.every((c, k) => ['a', 'b', 'c', 'd'].every(f => Math.abs(c[f] - g.components[k][f]) <= 1e-4)); // (a part's place can vary, its size and turn can't)
  const put = (g, gid) => {
    if (g.removed) return;
    if (!drawn(g)) { // a space or a glyph of parts: its width, and where the parts sit
      if (!byName) return;
      const own = source.glyphs[byName.get(g.name)];
      if (!own) { missing.push(g.name); return; }
      if (!g.components?.length) {
        // a letter still to be drawn: one that is drawn there keeps that drawing, one that waits there too will follow the main master
        const contours = transformContours(resolveContours(source, byName.get(g.name)), [upmScale, 0, 0, upmScale, 0, 0]).map(c => c.map(pt => ({ ...pt, x: r(pt.x), y: r(pt.y) })));
        if (contours.length || !(needsDrawing(g, p) || (g.unicodes.length && showsNothing(g, p)))) there.set(gid, { contours, advance: own.advance * upmScale });
        return;
      }
      let parts = null; let other = false;
      if (sameParts(g, own)) parts = own.components.map(c => ({ dx: c.dx * upmScale, dy: c.dy * upmScale })); else { differs.push(g.name); other = true; }
      there.set(gid, { contours: [], advance: own.advance * upmScale, parts, other });
      return;
    }
    let contours = g.contours; let advance = g.advance;
    if (byName) {
      const si = byName.get(g.name);
      if (si === undefined) { missing.push(g.name); return; }
      contours = resolveContours(source, si); advance = source.glyphs[si].advance;
      if (upmScale !== 1) { contours = contours.map(c => c.map(pt => ({ ...pt, x: r(pt.x * upmScale), y: r(pt.y * upmScale) }))); advance = r(advance * upmScale); }
      if (sig(contours) !== sig(g.contours)) { const m = matchContours(g.contours, contours); if (m) contours = m.contours; } else contours = sameStarts(g.contours, contours) || contours;
      if (sig(contours) === sig(g.contours) && !foldsBetween(g.contours, contours)) matched++; else differs.push(g.name);
    } else matched++;
    there.set(gid, { contours, advance });
  };
  for (let gid = 0; gid < p.glyphs.length; gid++) { yield; put(p.glyphs[gid], gid); }
  yield; return { project: setMeta(q, [...there.keys()], (g, gid) => ownDrawing(g, clean, there.get(gid))), matched, differs, missing };
};

export const removeMaster = (p, name) => {
  const info = mastersOf(p);
  const masters = info.masters.filter(m => m.name !== name);
  // each axis ends at the outermost master left; one that no master moves along goes
  const axes = axesFor(info.axes.map(a => ({ ...a, min: a.default, max: a.default })), masters.map(m => m.location)).filter(a => a.min < a.max);
  return setMeta(setSource(p, { masters, axes }), p.glyphs.map((_, gid) => gid), (g) => {
    const own = metaOf(g).masters; const { conjunct, headed, designed } = metaOf(g);
    if (!own?.[name] && !conjunct?.masters?.[name] && !headed?.masters?.[name] && !designed?.masters?.[name]) return null;
    const { masters: _notes, ...note } = designed || {}; const without = (o) => { const rest = { ...o }; delete rest[name]; return Object.keys(rest).length ? rest : undefined; };
    return { ...(own && { masters: without(own) }), ...(conjunct?.masters && { conjunct: { ...conjunct, masters: without(conjunct.masters) } }), ...(headed?.masters && { headed: { ...headed, masters: without(headed.masters) } }), ...(designed?.masters && { designed: { ...note, ...(without(designed.masters) && { masters: without(designed.masters) }) } }) };
  });
};

/** Try to make one glyph's master outline compatible with the main one (reorder, reverse, restart). */
export const matchMasterGlyph = (p, gid, name) => { let ok = false; const project = onDrawings(p, (d) => { const res = matchedThere(d, gid, name); ({ ok } = res); return res.project; }); return { project, ok }; };
const matchedThere = (p, gid, name) => {
  const g = p.glyphs[gid]; const own = metaOf(g).masters?.[name];
  if (!own) return { project: p, ok: false }; const same = sig(own.contours) === sig(g.contours); if (same && !foldsBetween(g.contours, own.contours)) return { project: p, ok: true };
  const contours = same ? sameStarts(g.contours, own.contours) : matchContours(g.contours, own.contours)?.contours;
  if (!contours || sig(contours) !== sig(g.contours) || foldsBetween(g.contours, contours)) return { project: p, ok: false };
  return { project: setMasterGlyph(p, gid, name, { contours, advance: own.advance }), ok: true };
};

/**
 * Carry a change made to one master's outline over to another (FontLab "match edits"): when
 * the points stayed the same and the other master has the same structure, every point moves
 * there by the same amount. Returns the other master's new contours, or null.
 */
export const carryEdit = (before, after, other) => {
  if (!other || sig(before) !== sig(after) || sig(before) !== sig(other)) return null;
  let moved = false;
  const out = other.map((c, ci) => c.map((pt, pi) => {
    const dx = after[ci][pi].x - before[ci][pi].x; const dy = after[ci][pi].y - before[ci][pi].y;
    if (dx || dy) moved = true;
    return { ...pt, x: r(pt.x + dx), y: r(pt.y + dy) };
  }));
  return moved ? out : null;
};

/** The place on an axis that a value stands for: straight from master to master, or along the axis's map ([value, place] pairs from a designspace), whose ends and default stay where they are, as in the font (buildAvar). */
export const placeOn = (a, v) => {
  const bends = (a.map || []).filter(([u, d]) => u > a.min && u < a.max && u !== a.default && d >= a.min && d <= a.max); if (!bends.length) return v;
  const map = [...new Map([a.min, a.default, a.max].map(u => [u, u])), ...bends].sort((x, y) => x[0] - y[0]); const i = map.findIndex(([u]) => u >= v);
  if (i < 0) return v;
  if (map[i][0] === v) return map[i][1];
  if (!i) return v;
  const [u0, p0] = map[i - 1]; const [u1, p1] = map[i];
  return p0 + ((p1 - p0) * (v - u0)) / (u1 - u0);
};
const normalLocation = (axes, location) => Object.fromEntries(axes.map(a => [a.tag, normalize(placeOn(a, location[a.tag] ?? a.default), a)]));

/** The model over the masters, or null with fewer than two. */
const modelOf = (p) => {
  const info = mastersOf(p);
  if (!info.masters.length || !info.axes.length) return null;
  const norm = info.all.map(m => Object.fromEntries(info.axes.map(a => [a.tag, normalize(m.location[a.tag] ?? a.default, a)])));
  return { info, model: new VariationModel(norm, info.axes.map(a => a.tag)) };
};

// An adjustment master (`adjust: true`) holds only what was changed there; every other glyph is, at its place, what the masters
// around it make of it. So it is worked out from the project without that master.
const others = new WeakMap(); // project → master → the project without it
const without = (p, name) => { const m = others.get(p) || others.set(p, new Map()).get(p); if (!m.has(name)) m.set(name, { ...p, design: { ...p.design, masters: (sourceOf(p).masters || []).filter(x => x.name !== name) } }); return m.get(name); };
const adjusting = (p, name) => (sourceOf(p).masters || []).find(m => m.name === name && m.adjust) || null;
/** A glyph at the place of an adjustment master that has no drawing of it: { contours, advance, parts? }, or null. */
const middle = (p, gid, name) => {
  const m = adjusting(p, name); const g = p.glyphs[gid]; if (!m || !g || g.removed) return null; const rest = without(p, name);
  if (g.components?.length) { const mm = modelOf(rest); if (!mm) return null; const v = partValues(rest, g, gid, m.location, mm); return { contours: [], advance: v[v.length - 1], parts: g.components.map((_, i) => ({ dx: v[i * 2], dy: v[i * 2 + 1] })) }; }
  return glyphAt(rest, gid, m.location);
};
/** Where the parts of a glyph stand at a point of the design space, and its width: [dx, dy, dx, dy, …, width]. */
const partValues = (p, g, gid, location, { info, model }) => {
  const values = info.all.map(m => {
    const own = m.main ? null : metaOf(g).masters?.[m.name] || middle(p, gid, m.name);
    const at = own?.parts?.length === g.components.length ? own.parts : g.components;
    return [...at.flatMap(c => [c.dx, c.dy]), own?.advance ?? g.advance];
  });
  const loc = normalLocation(info.axes, location);
  const deltas = model.getDeltas(values);
  return values[0].map((_, i) => r(model.supports.reduce((s, sup, k) => s + supportScalar(loc, sup) * deltas[k][i], 0)));
};
/** A glyph of parts at a point of the design space: every part drawn there, in its place there. */
const placeParts = (p, g, gid, location, mm, depth) => {
  if (depth > 8) return null; const out = partValues(p, g, gid, location, mm);
  const contours = [];
  for (const [i, c] of g.components.entries()) {
    const part = glyphAt(p, c.glyph, location, depth + 1);
    if (!part) return null;
    contours.push(...transformContours(part.contours, [c.a, c.b, c.c, c.d, out[i * 2], out[i * 2 + 1]]));
  }
  return { contours, advance: out[out.length - 1] };
};

/**
 * A glyph at any point of the design space (the variations slider), as the variable font has it. Null when a
 * master's version doesn't fit the main one.
 * @param {Object<string, number>} location   user values per axis
 * @returns {{ contours, advance } | null}
 */
export const interpolateGlyph = (p, gid, location) => glyphAt(forFontAt(p, gid), gid, location);
const glyphAt = (p, gid, location, depth = 0) => {
  const g = p.glyphs[gid];
  const mm = modelOf(p);
  if (!g || g.removed) return null;
  if (!mm) return drawn(g) ? { contours: g.contours, advance: g.advance } : null;
  const { info, model } = mm;
  if (info.masters.some((m) => { const own = metaOf(g).masters?.[m.name]; return own && !fitsMain(g, own); })) return null;
  if (g.components?.length) return placeParts(p, g, gid, location, mm, depth);
  const versions = info.all.map(m => (m.main ? g : metaOf(g).masters?.[m.name] || middle(p, gid, m.name) || g));
  const want = sig(g.contours);
  if (versions.some(v => sig(v.contours) !== want)) return null;
  const values = versions.map(v => [...v.contours.flatMap(c => c.flatMap(pt => [pt.x, pt.y])), v.advance]);
  const deltas = model.getDeltas(values);
  const loc = normalLocation(info.axes, location);
  const out = new Array(values[0].length).fill(0);
  model.supports.forEach((s, k) => { const sc = supportScalar(loc, s); if (sc) deltas[k].forEach((d, i) => { out[i] += d * sc; }); });
  let i = 0;
  const contours = g.contours.map(c => c.map(pt => { const q = { ...pt, x: r(out[i]), y: r(out[i + 1]) }; i += 2; return q; }));
  return { contours, advance: r(out[i]) };
};

/** A glyph as one of the other masters has it. A drawing of its own there wins over the parts of the main master. */
const thereOf = new WeakMap(); // glyph → master → the glyph there: the same one each time it is asked for
const inMaster = (g, name) => {
  const own = metaOf(g).masters?.[name];
  if (!own) return g;
  const had = thereOf.get(g) || thereOf.set(g, new Map()).get(g); if (!had.has(name)) had.set(name, drawnThere(g, own, name)); return had.get(name);
};
const drawnThere = (g, own, name) => {
  const parts = own.contours.length ? [] : own.parts && own.parts.length === g.components?.length ? g.components.map((c, i) => ({ ...c, ...own.parts[i] })) : g.components;
  // (a headline style is the one of that master, with the drawing it was made from there)
  // (and so is a design: the note of the drawing it was made from in that master)
  const { headed, designed } = metaOf(g); const meta = (headed || designed) && { ...g.meta, ...(headed && { headed: headed.masters?.[name] && { style: headed.style, amount: headed.amount, ...(headed.layers && { layers: headed.layers }), ...headed.masters[name] } }), ...(designed && { designed: designed.masters?.[name] && (designed.layers ? { ...designed.masters[name], layers: designed.layers } : designed.masters[name]) }) };
  return { ...g, contours: copyContours(own.contours), advance: own.advance, components: parts, edited: true, instructions: null, ...(meta && { meta }) };
};
/** A glyph drawn out as plain contours in another master, or null when that master has nothing of its own for it or its parts. */
export const masterDrawnOut = (p, gid, name) => {
  const glyphs = []; let own = false;
  const add = (i) => { const g = p.glyphs[i]; if (!g || glyphs[i]) return; own ||= !!metaOf(g).masters?.[name]; glyphs[i] = inMaster(g, name); glyphs[i].components?.forEach(c => add(c.glyph)); };
  add(gid);
  return own ? { contours: drawnOut({ glyphs }, gid).contours, advance: glyphs[gid].advance } : null;
};

const middles = new WeakMap(); // glyphs of a project → adjustment master → the glyphs there
/** The glyphs at the place of an adjustment master: its own drawings, and for the others what the masters around it give. */
const between = (p, name) => {
  const kept = middles.get(p.glyphs) || middles.set(p.glyphs, new Map()).get(p.glyphs); const had = kept.get(name); if (had?.masters === sourceOf(p).masters) return had.glyphs;
  const glyphs = p.glyphs.map((g, i) => { if (metaOf(g).masters?.[name]) return inMaster(g, name); const m = middle(p, i, name); return m ? drawnThere(g, m, name) : g; }); kept.set(name, { masters: sourceOf(p).masters, glyphs }); return glyphs;
};

/** One project per master (the main one first), for building a variable font or a static master. `leans`: how many degrees the letters lean in one on a slant axis (the font's own italic angle is that of the main master). */
export const masterProjects = (p) => {
  const info = mastersOf(p); const { slnt: upright = 0 } = info.mainLocation;
  return info.all.map(m => {
    if (m.main) return p; const slnt = m.location.slnt ?? upright; const leans = slnt === upright ? null : { leans: -slnt }; if (m.adjust) return { ...p, ...leans, glyphs: between(p, m.name) };
    return { ...p, ...leans, glyphs: p.glyphs.map(g => inMaster(g, m.name)) };
  });
};

/**
 * For tools that begin glyphs from others (a joining form as a copy of its letter, a ligature as its letters side by side), in a font
 * with other masters: `tool` is asked on the font as each of them draws it too, so what it makes is as wide there, with its parts
 * where they stand there. @param {(p) => { project }} tool  @returns the tool's answer
 */
export const laidInMasters = (p, tool) => {
  const res = tool(p); const { masters } = mastersOf(p); const isNew = (g, i) => g !== p.glyphs[i] && !g.removed && (g.components?.length > 0 || g.contours.length > 0); if (!masters.length || !res.project.glyphs.some(isNew)) return res;
  const all = masterProjects(p); let { glyphs } = res.project;
  masters.forEach(({ name, adjust }, k) => {
    if (adjust) return; const there = tool(setSource(all[k + 1], { masters: [] })).project;
    glyphs = glyphs.map((g, i) => {
      const own = there.glyphs[i]; if (!isNew(res.project.glyphs[i], i) || !own || own.name !== g.name || metaOf(g).masters?.[name]) return g; const cs = g.components || []; const list = own.components || [];
      if (list.length !== cs.length || list.some((c, n) => c.glyph !== cs[n].glyph)) return g; const contours = !own.contours.length || sameShape(own.contours, g.contours) ? own.contours : matchContours(g.contours, own.contours)?.contours || own.contours;
      if (own.advance === g.advance && list.every((c, n) => c.dx === cs[n].dx && c.dy === cs[n].dy) && JSON.stringify(contours) === JSON.stringify(g.contours)) return g;
      return { ...g, meta: { ...g.meta, masters: { ...g.meta?.masters, [name]: { contours: copyContours(contours), advance: r(own.advance), ...(list.length && { parts: list.map(c => ({ dx: r(c.dx), dy: r(c.dy) })) }) } } } };
    });
  });
  return { ...res, project: { ...res.project, glyphs } };
};

/** The same as the variable font is made from them: a letter that a master makes of other parts fits none of them, so it stays as the main one has it. */
export const fittingProjects = (p) => {
  const { all } = mastersOf(p); const other = (g, m) => { const own = !m.main && metaOf(g).masters?.[m.name]; return !!own && !own.contours.length && (!!own.other || (!!own.parts && own.parts.length !== (g.components?.length || 0))); };
  return masterProjects(p).map((q, k) => (p.glyphs.some(g => other(g, all[k])) ? { ...q, glyphs: q.glyphs.map((g, i) => (other(p.glyphs[i], all[k]) ? { ...g, components: [] } : g)) } : q));
};

const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
/** Every pair a project kerns, its own over the font's: "left right" → value. */
const pairsOf = (p) => readKerning({ glyphs: p.glyphs, raw: positionsOf(kernsOnly({ ...p, anchors: [] })) }, { limit: ALL_PAIRS });
/** The pairs of the project `q` that a master takes over its own (`own`, by name), with 0 where the project has none any more. */
const kernChanges = (q, since, own, has) => {
  const now = pairsOf(q); const out = new Map(); const { kerning, groups } = sourceOf(q); const { kerning: _k, groups: sides, rules } = madeSoFar(q);
  // a master whose font has no kerning at all, and a glyph it lacks, are kerned as in the project
  now.forEach((v, key) => { if (!own.size || !key.split(' ').every(n => has.has(n))) out.set(key, v); });
  if (since && same(since.kerning, some(kerning) ? kerning : null) && same(since.groups, sides) && same(since.rules, rules)) return out;
  const others = Object.fromEntries(Object.entries(groups || {}).filter(([n]) => !/^@kern[12]\./.test(n)));
  const then = pairsOf({ ...setSource(q, { kerning: since?.kerning || {}, groups: { ...others, ...since?.groups } }), rules: since?.rules || [] });
  // (a project saved before this was kept does not tell when a pair was made: there the master's own stays)
  const take = (key) => { const v = now.get(key) || 0; if (v !== (then.get(key) || 0) && (since || !own.has(key))) out.set(key, v); };
  now.forEach((_, key) => take(key)); if (since) then.forEach((_, key) => { if (!now.has(key)) take(key); });
  return out;
};

/** The mark places in a font's own table as groups by glyph name, those that win first. */
const placesIn = (p) => [...readFontAnchors(p.raw.GPOS), ...readLigAnchors(p.raw.GPOS)].sort((a, b) => b.lookup - a.lookup || a.sub - b.sub).flatMap(s => Array.from({ length: s.classCount }, (_, k) => {
  const name = (g) => p.glyphs[g]?.name; const marks = {}; const bases = {}; const ligs = {};
  s.marks.forEach(({ cls, at }, g) => { if (cls === k && name(g)) marks[name(g)] = at; });
  s.bases.forEach((list, g) => {
    const own = s.kind === 'lig' ? list.filter((_a, i) => i % s.classCount === k) : [list[k]]; const last = own.findLast(Boolean); if (!last || !name(g)) return;
    bases[name(g)] = last; if (s.kind === 'lig') ligs[name(g)] = own;
  });
  return { id: `own-${s.lookup}-${s.sub}-${k}`, name: 'Font', kind: s.kind === 'mark' ? 'mark' : 'base', marks, bases, ligs };
})).filter(c => some(c.marks) && some(c.bases));
const sharedMarks = (a, b) => Object.keys(a.marks || {}).filter(n => b.marks?.[n]);
/** The group of a list that `c` is, or was: of the same id, else the one with most of its marks. */
const groupLike = (c, list) => list.find(d => d.id === c.id) || list.filter(d => d.kind === c.kind).map(d => [d, sharedMarks(c, d).length]).filter(x => x[1]).sort((a, b) => b[1] - a[1])[0]?.[0] || null;

/**
 * The mark places of the project `q` that a master takes over its own (`own`: its groups): one that was moved
 * since the master came moves as much there; one made since, and one the master has nothing for, is the project's.
 * @returns {{ groups: object[], dropped: object[] }} groups: each with `hot`, the names in it whose places are not the master's own; dropped: { group: object, role: string, name: string }[] }} dropped: places taken out since
 */
const markChanges = (q, since, own, has) => {
  const groups = []; const main = q.raw.GPOS ? placesIn(q) : [];
  const add = (c, then, gap = () => true, fixed = false) => {
    // its groups for the same marks, the most alike first (a mark can be in another group there)
    const peers = own.filter(d => d.kind === c.kind).map(d => [d, sharedMarks(c, d).length]).filter(x => x[1]).sort((a, b) => b[1] - a[1]).map(x => x[0]); const best = peers[0] || null;
    const state = (role, n) => {
      if (!peers.some(d => d[role][n])) return gap(n) ? 'new' : null;
      if (fixed || !since || (c.auto && !c.own?.[role]?.includes(n))) return null; // places that follow the outlines were not set by anyone
      const was = then?.[role]?.[n]; if (!was) return 'new';
      return same(was, c[role][n]) && (role === 'marks' || !c.ligs?.[n] || !some(then.ligs) || same(c.ligs[n], then.ligs[n])) ? null : 'moved';
    };
    const states = Object.fromEntries(['marks', 'bases'].map(role => [role, new Map(Object.keys(c[role] || {}).map(n => [n, state(role, n)]))]));
    if (![...states.marks.values(), ...states.bases.values()].some(Boolean)) return;
    // in the numbers of the master's own group: its marks may be drawn elsewhere
    const frames = new Map(); states.bases.forEach((_, n) => { const d = peers.find(x => x.bases[n]) || best; (frames.get(d) || frames.set(d, []).get(d)).push(n); });
    [...frames].forEach(([d, names], k) => {
      const key = d && sharedMarks(c, d)[0]; const from = key && (then?.marks?.[key] || c.marks[key]); const shift = key ? [d.marks[key][0] - from[0], d.marks[key][1] - from[1]] : [0, 0];
      const place = (role, n) => {
        const at = c[role][n]; const there = d?.[role][n]; const how = states[role].get(n);
        if (there && !how) return there;
        if (there && how === 'moved') { const was = then[role][n]; return [there[0] + at[0] - was[0], there[1] + at[1] - was[1]]; }
        return [at[0] + shift[0], at[1] + shift[1]];
      };
      const list = (role, all, hot) => Object.fromEntries(all.filter(n => hot === null || !!states[role].get(n) === hot).map(n => [n, place(role, n)]));
      const marks = Object.keys(c.marks || {}); const part = (id, ms, bs) => {
        const ligs = Object.fromEntries(Object.keys(bs).flatMap((n) => { const l = (states.bases.get(n) !== 'new' && d?.ligs?.[n]) || c.ligs?.[n]; return l ? [[n, l]] : []; }));
        const { ligs: _, ...rest } = c; if (some(ms) && some(bs)) groups.push({ ...rest, id, hot: { marks: new Set(marks.filter(n => states.marks.get(n))), bases: new Set(names.filter(n => states.bases.get(n))) }, marks: ms, bases: bs, ...(some(ligs) && { ligs }) });
      };
      part(`${c.id}~${k}`, list('marks', marks, null), list('bases', names, true)); part(`${c.id}~${k}+`, list('marks', marks, true), list('bases', names, false));
    });
  };
  // of the main font's own places only those of glyphs the master's font lacks
  const lacks = (n) => !has.has(n); [...main].reverse().forEach((c) => { if ([...Object.keys(c.marks), ...Object.keys(c.bases)].some(lacks)) add(c, c, lacks, true); });
  const now = q.anchors || []; now.forEach(c => add(c, groupLike(c, since?.anchors || []) || groupLike(c, main)));
  const alive = new Set(q.glyphs.flatMap(g => (g.removed ? [] : [g.name]))); const other = { marks: 'bases', bases: 'marks' };
  const dropped = (since?.anchors || []).flatMap(t => ['marks', 'bases'].flatMap(role => Object.keys(t[role] || {}).filter(n => alive.has(n) && !now.some(c => c.kind === t.kind && c[role]?.[n] && (role === 'marks' ? Object.keys(t[other[role]] || {}).some(x => c.bases?.[x]) : sharedMarks(c, t).length)))
    .flatMap(name => own.filter(d => d.kind === t.kind && d[role][name] && sharedMarks(t, d).length).map(group => ({ group, role, name })))));
  return { groups, dropped };
};

/** Where the letters of a table join: glyph name → { entry, exit }. */
const joinsIn = (GPOS, names) => {
  const out = new Map(); if (!GPOS) return out; const v = new DataView(GPOS.buffer, GPOS.byteOffset, GPOS.byteLength);
  readLayout(GPOS, 'GPOS').lookups.filter(l => l.type === 3).forEach(l => l.subtables.forEach(s => readCoverage(GPOS, s + v.getUint16(s + 2)).forEach((g, i) => {
    if (!names[g] || out.has(names[g])) return; const at = (role, k) => { const off = v.getUint16(s + 6 + i * 4 + k); return off ? { [role]: [v.getInt16(s + off + 2), v.getInt16(s + off + 4)] } : {}; }; out.set(names[g], { ...at('entry', 0), ...at('exit', 2) });
  })));
  return out;
};
const ENDS = ['entry', 'exit']; const sameEnds = (a, b) => ENDS.every(k => same(a?.[k], b?.[k]));
/**
 * Where the letters of the project `q` join in a master: as in its own table (`own`); one that was moved since the master came
 * moves as much there, and one put together from a shape joins where the shape does. @returns {Map<string, { entry, exit }>}
 */
const joinsThere = (q, since, own) => {
  const out = new Map(); const find = (g, depth = 0) => {
    if (out.has(g.name)) return out.get(g.name); const now = g.meta?.curs; const had = own.get(g.name); const was = since?.curs?.[g.name]; let c = now || null;
    if (!now) c = was ? null : had || null; else if (had && (!since || sameEnds(was, now))) c = had;
    else if (had && was) c = Object.fromEntries(ENDS.flatMap(k => (now[k] ? [[k, was[k] && had[k] ? now[k].map((x, i) => had[k][i] + x - was[k][i]) : now[k]]] : [])));
    else if (g.meta.built && g.components?.length && depth < 8) { const [part] = g.components; const shape = q.glyphs[part.glyph]; const at = shape?.meta?.curs && nearName(shape.name) && find(shape, depth + 1); if (at) c = Object.fromEntries(ENDS.flatMap(k => (now[k] ? [[k, at[k] && !now.own?.includes(k) ? [r(at[k][0] + part.dx), r(at[k][1] + part.dy)] : now[k]]] : []))); }
    out.set(g.name, c); return c;
  };
  q.glyphs.forEach((g) => { if (!g.removed) find(g); }); return new Map([...out].filter(([, c]) => c?.entry || c?.exit));
};
/** The same as the numbers of a join: entry and exit, x and y. */
const joinNumbers = (joins) => new Map([...joins].map(([n, c]) => [n, ENDS.flatMap(k => c[k] || [null, null])]));

/**
 * `q` (the project as the master `m` draws it) with that master's own kerning, marks and joins, and what was
 * changed in the project since. For a variable font: `own`, the master's table as it came, with all its pairs and the places and joins that replace its own.
 * `pairless`: without the kerning of pairs, which can take seconds.
 */
const layoutOf = (q, m, hold = [], pairless = false) => {
  const names = m.layout.glyphs; const has = new Set(names.filter(Boolean)); const { since = null } = m.layout; let { glyphs } = q;
  let GPOS = m.layout.GPOS ? toBytes(m.layout.GPOS) : null; const there = { glyphs: names.map(name => ({ name })), raw: { GPOS } };
  const cps = new Map(q.glyphs.filter(g => !g.removed).map(g => [g.name, g.unicodes])); there.glyphs = names.map(n => ({ name: n, unicodes: cps.get(n) || [] }));
  const own = GPOS && !pairless ? readKerning(there, { limit: ALL_PAIRS }) : new Map(); const changed = pairless ? own : kernChanges(q, since, own, has); const places = GPOS ? placesIn(there) : [];
  const { groups, dropped } = markChanges(q, since, places, has); let anchors = groups.map(({ hot: _, ...c }) => c); // eslint-disable-line no-unused-vars
  const { kern, GPOS: main, ...raw } = q.raw; const { GDEF } = positionsOf(q); if (GDEF) raw.GDEF = GDEF; // eslint-disable-line no-unused-vars
  // its table speaks of glyph numbers: where they are not those of the project it is written again with those, without the places taken out since
  // (letters join only within one lookup, so its joins are taken only when they are those of all letters; a Nastaliq has more letters made when it is written)
  const table = joinsIn(GPOS, names); const joins = joinsThere(q, since, table); const joined = [...joins].every(([n, c]) => sameEnds(table.get(n), c)) && q.glyphs.every(g => g.removed || !table.has(g.name) || joins.has(g.name)) && !(joins.size && isNastaliq(q));
  const numbered = names.every((n, i) => (n ? q.glyphs[i]?.name === n : !q.glyphs[i] || q.glyphs[i].removed)); let whole = !!GPOS;
  if (GPOS) {
    const at = new Map(q.glyphs.flatMap((g, i) => (g.removed ? [] : [[g.name, i]])).reverse()); const taken = new Set(); const to = names.map((n) => { const i = n && !taken.has(n) ? at.get(n) : undefined; taken.add(n); return i; });
    const { look, added } = marksThere(raw.GDEF, m.layout, to); const less = readLayout(GPOS, 'GPOS').lookups.some((l) => { const x = look(l); return x.flag !== l.flag || x.markSet !== l.markSet; });
    const gone = new Set(dropped.map(x => `${x.group.id} ${x.role} ${x.name}`)); const drop = gone.size ? (l, s, role, cls, g) => gone.has(`own-${l}-${s}-${cls} ${role} ${names[g]}`) : null;
    try { if (!numbered || drop || !joined) GPOS = layoutInOrder(GPOS, to, { drop, joined, look }); else if (less) GPOS = mergeLayout('GPOS', null, GPOS, { glyphOffset: 0, look }); } catch { whole = false; } // (too large to be written again: it is read by name)
    if (whole && added.length) raw.GDEF = gdefWithSets(q, raw.GDEF || null, added);
  }
  glyphs = glyphs.map((g) => { const c = joined && (whole || !GPOS) ? undefined : joins.get(g.name); return g.removed || sameEnds(g.meta?.curs, c) ? g : { ...g, meta: { ...g.meta, curs: c && { ...g.meta?.curs, ...c } } }; });
  if (!whole && GPOS) {
    const without = (d, role) => Object.fromEntries(Object.entries(d[role]).filter(([n]) => !dropped.some(x => x.group === d && x.role === role && x.name === n)));
    anchors = [...places.map(d => ({ ...d, marks: without(d, 'marks'), bases: without(d, 'bases') })).reverse(), ...anchors]; GPOS = null;
  }
  const pairs = new Map([...own, ...changed]); const kerning = Object.fromEntries([...(GPOS ? changed : pairs)].map(([key, v]) => [key.replace(' ', '|'), v]));
  // positions of code and rooms of three glyphs: what came since, on top of its own table (without that table, all of them)
  const layout = readLayout(there.raw.GPOS, 'GPOS'); const extra = positionsSince(q, since, layout.features.some(f => f.tag === 'kern' && f.lookups.some(i => layout.lookups[i]?.type >= 7)), hold); const ours = positionLookups({ design: extra }).length > 0 || some(extra.kernIn);
  const byName = new Map(q.glyphs.map(g => [g.name, g])); const { sets, attach } = m.layout; const marked = (sets || attach) && writeGdef({ glyphClasses: charClasses(there), markAttach: new Map((attach || []).flatMap((l, c) => l.map(g => [g, c]))), markSets: sets || [] });
  const made = ours && positionsOf({ ...q, glyphs: names.map(n => byName.get(n) || { name: n, unicodes: [], contours: [], advance: 0, removed: true }), raw: { GDEF: marked || null, GPOS: there.raw.GPOS }, anchors: [], rules: [], design: { groups: sourceOf(q).groups, ...extra } });
  const project = { ...setSource(q, { ...(GPOS && extra), kerning, kernOver: true, kernAdds: undefined }), glyphs, anchors, rules: (q.rules || []).filter(x => x.kind !== 'kern'), raw: { ...raw, ...(GPOS && { GPOS }) } };
  return { project, own: { style: m.name, glyphs: there.glyphs, raw: made ? { ...there.raw, GPOS: made.GPOS } : there.raw, marks: made ? marksSeen(made.GPOS, made.GDEF) : { sets, attach }, kerning: pairs, places: groups, joins: joinNumbers(joins) } };
};

const placed = new WeakMap(); // glyphs → master → the groups there
/** The mark places of a project in another master: those that follow the outlines, by the outlines there. */
const anchorsThere = (p, name) => {
  if (!p.anchors?.some(c => c.auto)) return p.anchors;
  const kept = placed.get(p.glyphs) || placed.set(p.glyphs, new Map()).get(p.glyphs); const had = kept.get(name); if (had?.from === p.anchors) return had.anchors;
  const anchors = placesThere(p, masterProjects(p)[mastersOf(p).all.findIndex(m => m.name === name)]); kept.set(name, { from: p.anchors, anchors }); return anchors;
};
/** What was done to the mark places in the view of a master, for the project they are kept in: a place moved there moves as much in every master. */
export const anchorsBack = (p, there, now) => (now || []).map((c) => {
  const at = (there || []).indexOf(c); const main = (p.anchors || []).find(x => x.id === c.id); if (at >= 0) return main || c;
  const seen = (there || []).find(x => x.id === c.id); if (!main || !seen) return c;
  const back = (role) => Object.fromEntries(Object.entries(c[role] || {}).map(([n, to]) => { const from = seen[role]?.[n]; const own = main[role]?.[n]; return [n, !from || !own ? to : from === to ? own : [own[0] + to[0] - from[0], own[1] + to[1] - from[1]]]; }));
  return { ...c, marks: back('marks'), bases: back('bases') };
});

const VARYING = ['fvar', 'gvar', 'avar', 'STAT', 'HVAR', 'VVAR', 'MVAR', 'cvar'];
/** A variable font as its default style alone. */
export const withoutAxes = (p) => {
  if (!p.raw.fvar) return p;
  const raw = Object.fromEntries(Object.entries(p.raw).filter(([t]) => !VARYING.includes(t)).map(([t, b]) => [t, ['GSUB', 'GPOS', 'GDEF'].includes(t) ? plainTable(b, t) : b]));
  return { ...p, raw, gvarInfo: null, glyphs: p.glyphs.map(g => (g.vars ? { ...g, vars: null } : g)) };
};
/**
 * One master on its own. `layout`: with its own kerning, marks and joins too, as a static font to
 * download; the editor shows the project's, which are the ones changed there.
 */
export const masterAsProject = (p, name, { layout = false } = {}) => {
  if (layout && mastersOf(p).masters.some(m => m.name === name)) p = withoutAxes(withoutDamaged(p));
  const { all } = mastersOf(p); const i = all.findIndex(m => m.name === name); const q = i > 0 ? { ...masterProjects(p)[i], anchors: anchorsThere(p, name) } : p;
  return layout && all[i]?.layout ? layoutOf(q, all[i]).project : q;
};

/** Whether a glyph, or a part it is built from, has a drawing or a width of its own in a master. */
const ownIn = (p, gid, name, depth = 0) => { const g = p.glyphs[gid]; return !!metaOf(g).masters?.[name] || (depth < 9 && !!g?.components?.some(c => ownIn(p, c.glyph, name, depth + 1))); };
/**
 * The same change made in every master: each of the others by its own letters, then the main one. A glyph that is not drawn in
 * a master goes by the main one's, so it is changed there only (once, and it goes on following); so are the settings, and what
 * is noted of a letter (each master is changed by what was noted before: which contour is a laid headline).
 * @param {(p, name, fn) => object} edit  changes one master (commands.js `editMaster`)
 */
export const inEveryMaster = (p, fn, edit) => fn((sourceOf(p).masters || []).reduce((q, { name }) => edit(q, name, (x) => { const y = fn(x); return y === x ? x : { ...x, anchors: y.anchors, glyphs: y.glyphs.map((g, i) => (g === x.glyphs[i] || !x.glyphs[i] ? g : ownIn(p, i, name) ? { ...g, meta: x.glyphs[i].meta } : x.glyphs[i])) }; }), p));

/**
 * Join overlaps in a font with other masters: in every master at once. A glyph whose masters fitted
 * each other and would no longer do so is left as it is.
 * @returns {{ project, changed: number[], left: number[] }}
 */
export const joinInMasters = (p, gids) => toolOnDrawings(p, d => joinedInMasters(d, gids));
const joinedInMasters = (p, gids) => {
  const main = removeOverlapsIn(p, gids);
  const there = mastersOf(p).masters.map(({ name }) => ({ name, ...removeOverlapsIn(masterAsProject(p, name), gids.filter(i => p.glyphs[i]?.meta?.masters?.[name])) }));
  const changed = []; const left = []; let out = p;
  gids.filter(i => main.changed.includes(i) || there.some(m => m.changed.includes(i))).forEach((i) => {
    const fits = glyphMasterStatus(p, i); const g = main.project.glyphs[i];
    const made = there.filter(m => fits[m.name] !== 'none').map((m) => { const was = m.project.glyphs[i]; return { name: m.name, advance: was.advance, contours: matchContours(g.contours, was.contours)?.contours || was.contours }; });
    if (made.some(m => fits[m.name] === 'same' && !sameShape(m.contours, g.contours))) { left.push(i); return; }
    const glyphs = out.glyphs.slice(); glyphs[i] = g; out = made.reduce((q, m) => setMasterGlyph(q, i, m.name, m), { ...out, glyphs }); changed.push(i);
  });
  return { project: out, changed, left };
};

/** The letters a Nastaliq has before others, put together from its shapes in every master by the drawings there, so that they join and vary as those do. */
const nearInMasters = (p) => {
  const q = withNearForms(p); const made = q.glyphs.slice(p.glyphs.length); if (!made.length) return q;
  return mastersOf(p).masters.reduce((all, { name }) => {
    const there = new Map(withNearForms(masterAsProject(p, name)).glyphs.slice(p.glyphs.length).map(g => [g.name, g]));
    return made.reduce((acc, g, i) => { const own = there.get(g.name); return own?.components.length === g.components.length ? setMasterGlyph(acc, p.glyphs.length + i, name, { contours: [], advance: own.advance, parts: own.components }) : acc; }, all);
  }, q);
};
/** The axes some master moves along: one on which all stand at one place would be a slider that does nothing. */
const movingAxes = (axes) => axes.filter(a => a.min < a.max);
/** What a variable font is made from: the masters as whole projects, and their kerning, marks and joins (`layouts`) where those are not in them. */
const preparing = function* (made, pairless = false) {
  const whole = forFont(withoutAxes(withoutDamaged(made))); const p = nearInMasters(whole); // (what the layers make together, in every master)
  const info = mastersOf(p);
  if (!info.masters.length) throw new Error('Add a second master first.');
  yield; const projects = fittingProjects(p); let layouts = null;
  const spots = info.all.map(m => (m.main ? p.anchors : anchorsThere(p, m.name)));
  if (p !== whole || info.masters.some((m, i) => m.layout || !same(spots[i + 1], p.anchors))) {
    // kerning, marks and joins of every master vary together, so those of the project go into the tables first
    const hold = roomsToHold(p, info.all.map(m => m.layout?.since)); const { GPOS, GDEF } = positionsOf(withRoomsHeld(p, hold)); const { kern, ...rest } = p.raw; // eslint-disable-line no-unused-vars
    projects[0] = { ...setSource(withoutPositions(p), { kerning: {} }), raw: { ...rest, ...(GPOS && { GPOS }), ...(GDEF && { GDEF }) }, anchors: [], rules: (p.rules || []).filter(x => x.kind !== 'kern'), glyphs: p.glyphs.map(g => (g.meta?.curs ? { ...g, meta: { ...g.meta, curs: undefined } } : g)) };
    const joins = p.glyphs.some(g => g.meta?.curs) && ((q) => ({ joins: joinNumbers(joinsThere(q, null, new Map())) }));
    layouts = []; for (const [i, m] of info.all.entries()) { yield; layouts.push(m.layout ? layoutOf({ ...projects[i], anchors: spots[i] }, m, hold, pairless).own : m.main ? projects[0] : { ...projects[0], ...(spots[i] !== p.anchors && { glyphs: projects[i].glyphs, raw: { ...projects[0].raw, ...positionsOf({ ...projects[i], anchors: spots[i] }) } }), ...(joins && joins(projects[i])) }); }
  }
  const spaced = info.all.flatMap((m, i) => (m.adjust ? [] : [i])); // (an adjustment changes drawings: kerning and marks run on between the masters around it)
  return { p, info, projects, layouts, spaced };
};
/** What of the kerning, marks and moves of the masters would not vary in a variable font, as its report says it (`layout.skipped`), without making the outlines or looking at the pairs (those are left out only by the million). A generator, for pieces.js. */
export const layoutLeftOut = function* (made) {
  const { info, layouts, spaced } = yield* preparing(made, true); yield; if (!layouts) return []; const axes = movingAxes(info.axes); const tags = axes.map(a => a.tag);
  return buildVariableLayout(spaced.map(i => layouts[i]), 0, new VariationModel(spaced.map(i => normalLocation(axes, info.all[i].location)), tags), tags, new Set(), { pairless: true }).report.skipped;
};
/**
 * A variable font project from the masters, with a named style at each master and at the
 * places the project names (design.styles, from a designspace). It is called "… Variable" unless `family`
 * says otherwise, and holds no masters: its styles are in its tables, and are changed in the project they come from.
 * @returns {{ project, report }}
 */
export const buildFromMasters = (made, { family = variableFamily(familyName(made)) } = {}) => {
  const { p, info, projects, layouts, spaced } = inOneGo(preparing(made));
  const axes = movingAxes(info.axes).map(a => ({ tag: a.tag, name: a.name, min: a.min, default: a.default, max: a.max }));
  const place = (l) => axes.map(a => l[a.tag] ?? a.default).join(); const styles = sourceOf(p).styles || [];
  // a master is a style by its own name, unless a style elsewhere has it: the master Bold of a font whose Bold lies further in is its Black
  const away = (m) => styles.some(s => s.name === m.name && place(s.location) !== place(m.location)) && styles.find(s => place(s.location) === place(m.location))?.name;
  const instances = info.all.filter(m => !m.adjust).map(m => ({ name: away(m) || m.name, location: m.location })); const taken = new Set(instances.map(i => i.name));
  const named = new Set(instances.map(i => place(i.location)));
  styles.forEach((s) => {
    if (named.has(place(s.location)) || taken.has(s.name) || axes.some(a => (s.location[a.tag] ?? a.default) < a.min || (s.location[a.tag] ?? a.default) > a.max)) return;
    named.add(place(s.location)); instances.push({ name: s.name, location: s.location });
  });
  const avar = Object.fromEntries(movingAxes(info.axes).filter(a => a.map?.length).map(a => [a.tag, a.map]));
  return buildVariable(projects, { axes, locations: info.all.map(m => m.location), defaultIndex: 0, instances, family, avar, layouts, ...(spaced.length < info.all.length && { layoutAt: spaced }) });
};

/**
 * A variable font made here before such fonts were kept without their masters: its masters are what is
 * drawn on, so its styles are made from them again. Its axes, styles and names stay. Any other project stays as it is.
 */
export const stylesFromMasters = (p) => {
  const { axes, masters } = mastersOf(p); if (!p.raw.fvar || !masters.length) return p;
  const own = readFvar(p.raw.fvar).axes; const key = (list) => list.map(a => [a.tag, a.min, a.default, a.max].join()).join(';');
  if (key(own) !== key(movingAxes(axes))) return p; // a variable font that masters were added to
  const { project } = buildFromMasters(p, { family: familyName(p) });
  return { ...project, names: p.names, raw: { ...project.raw, ...Object.fromEntries(['fvar', 'STAT', 'avar'].flatMap(t => (p.raw[t] ? [[t, p.raw[t]]] : []))) } };
};

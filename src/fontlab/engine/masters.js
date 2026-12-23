// Several masters in one project (FontLab font masters, FontForge multiple-master): the project's
// own glyphs are the main master; every other master keeps, per glyph, its own outline and width
// in glyph.meta.masters[name] (and, for a glyph built from parts, where each part sits: `parts`). The masters sit on design axes (design.axes, design.masters), can be
// previewed at any point between them, and build a variable font.

import { sourceOf, setSource, metaOf, setMeta } from './source';
import { resolveContours, drawnOut } from './project';
import { transformContours } from './outline';
import { VariationModel, normalize, supportScalar, buildVariable, AXIS_NAMES } from './variable';
import { matchContours } from './matchmaker';
import { removeOverlapsIn } from './pathops';

const r = Math.round;
const kinds = (c) => c.map(p => (p.on ? 'o' : p.cubic ? 'c' : 'q')).join('');
const sig = (cs) => cs.map(kinds).join('/');
const copyContours = (cs) => cs.map(c => c.map(p => ({ ...p })));
/** Whether two outlines have the same contours and points (so they can vary between each other). */
export const sameShape = (a, b) => sig(a) === sig(b);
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
export const hasMasters = (p) => (sourceOf(p).masters || []).length > 0;

/** A master's outline and width for a glyph (the main master's when the master has none). */
export const masterGlyph = (p, gid, name) => {
  const g = p.glyphs[gid];
  const m = name && metaOf(g).masters?.[name];
  if (m) return { contours: m.contours, advance: m.advance, own: true, ...(m.parts && { parts: m.parts }) };
  return { contours: g.contours, advance: g.advance, own: false };
};

export const setMasterGlyph = (p, gid, name, { contours, advance, parts }) => {
  const g = p.glyphs[gid];
  const all = { ...(metaOf(g).masters || {}) };
  const at = contours.length ? null : parts || all[name]?.parts;
  all[name] = { contours: copyContours(contours), advance: r(advance ?? g.advance), ...(at && { parts: at.map(c => ({ dx: r(c.dx), dy: r(c.dy) })) }) };
  return setMeta(p, [gid], { masters: all });
};

/** How each other master's version of a glyph fits the main one: 'same' (can vary), 'differs' or 'none'. */
export const glyphMasterStatus = (p, gid) => {
  const g = p.glyphs[gid];
  const want = sig(g.contours);
  return Object.fromEntries(mastersOf(p).masters.map(m => {
    const own = metaOf(g).masters?.[m.name];
    if (!own) return [m.name, 'none'];
    return [m.name, sig(own.contours) === want && (!own.parts || own.parts.length === (g.components?.length || 0)) ? 'same' : 'differs'];
  }));
};

/** Axes that hold every location given (a new axis starts at the main master's value). */
const axesFor = (axes, locations) => axes.map(a => {
  const vals = locations.map(l => l[a.tag]).filter(v => Number.isFinite(v));
  return { ...a, min: Math.min(a.min, ...vals), max: Math.max(a.max, ...vals) };
});

/**
 * Add a master at `location` ({ wght: 700 }). Its glyphs come from `source` (another project,
 * matched by glyph name and made compatible where they can be), else copies of the main master.
 * `axis` names a new axis: { tag, name, default } (the main master sits at its default).
 * @returns {{ project, matched, differs, missing }}
 */
export const addMaster = (p, { name, location, source = null, axis = null }) => {
  const clean = String(name || '').trim();
  const info = mastersOf(p);
  if (!clean) throw new Error('Give the master a name.');
  if (info.all.some(m => m.name === clean)) throw new Error(`There is already a master called ${clean}.`);
  let axes = info.axes;
  if (axis && !axes.some(a => a.tag === axis.tag)) axes = [...axes, { tag: axis.tag, name: axis.name || AXIS_NAMES[axis.tag] || axis.tag, min: axis.default, default: axis.default, max: axis.default }];
  const loc = Object.fromEntries(axes.map(a => [a.tag, Number.isFinite(location?.[a.tag]) ? location[a.tag] : a.default]));
  if (axes.every(a => loc[a.tag] === a.default)) throw new Error('Put the master somewhere else on an axis than the main master.');
  if (info.masters.some(m => axes.every(a => (m.location[a.tag] ?? a.default) === loc[a.tag]))) throw new Error('Another master already sits there.');
  axes = axesFor(axes, [loc, ...info.masters.map(m => m.location)]);
  let q = setSource(p, { axes, masters: [...info.masters, { name: clean, location: loc }] });
  const byName = source ? new Map(source.glyphs.map((g, i) => [g.name, i]).filter(([, i]) => !source.glyphs[i].removed)) : null;
  let matched = 0; const differs = []; const missing = [];
  const upmScale = source ? p.upm / (source.upm || p.upm) : 1;
  const partNames = (x, y) => (y.components || []).map(c => x.glyphs[c.glyph]?.name).join('|');
  p.glyphs.forEach((g, gid) => {
    if (g.removed) return;
    if (!drawn(g)) { // a space or a glyph of parts: its width, and where the parts sit
      if (!byName) return;
      const own = source.glyphs[byName.get(g.name)];
      if (!own) { missing.push(g.name); return; }
      let parts = null;
      if (g.components?.length) { if (partNames(p, g) === partNames(source, own)) parts = own.components.map(c => ({ dx: c.dx * upmScale, dy: c.dy * upmScale })); else differs.push(g.name); }
      q = setMasterGlyph(q, gid, clean, { contours: [], advance: own.advance * upmScale, parts });
      return;
    }
    let contours = g.contours; let advance = g.advance;
    if (byName) {
      const si = byName.get(g.name);
      if (si === undefined) { missing.push(g.name); return; }
      contours = resolveContours(source, si); advance = source.glyphs[si].advance;
      if (upmScale !== 1) { contours = contours.map(c => c.map(pt => ({ ...pt, x: r(pt.x * upmScale), y: r(pt.y * upmScale) }))); advance = r(advance * upmScale); }
      if (sig(contours) !== sig(g.contours)) { const m = matchContours(g.contours, contours); if (m) contours = m.contours; }
      if (sig(contours) === sig(g.contours)) matched++; else differs.push(g.name);
    } else matched++;
    q = setMasterGlyph(q, gid, clean, { contours, advance });
  });
  return { project: q, matched, differs, missing };
};

export const removeMaster = (p, name) => {
  const info = mastersOf(p);
  const masters = info.masters.filter(m => m.name !== name);
  // each axis ends at the outermost master left; one that no master moves along goes
  const axes = axesFor(info.axes.map(a => ({ ...a, min: a.default, max: a.default })), masters.map(m => m.location)).filter(a => a.min < a.max);
  let q = setSource(p, { masters, axes });
  p.glyphs.forEach((g, gid) => {
    const own = metaOf(g).masters;
    if (!own?.[name]) return;
    const rest = { ...own }; delete rest[name];
    q = setMeta(q, [gid], { masters: Object.keys(rest).length ? rest : undefined });
  });
  return q;
};

/** Try to make one glyph's master outline compatible with the main one (reorder, reverse, restart). */
export const matchMasterGlyph = (p, gid, name) => {
  const g = p.glyphs[gid]; const own = metaOf(g).masters?.[name];
  if (!own || sig(own.contours) === sig(g.contours)) return { project: p, ok: !!own };
  const m = matchContours(g.contours, own.contours);
  if (!m || sig(m.contours) !== sig(g.contours)) return { project: p, ok: false };
  return { project: setMasterGlyph(p, gid, name, { contours: m.contours, advance: own.advance }), ok: true };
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

/** The place on an axis that a value stands for: straight from master to master, or along the axis's map ([value, place] pairs from a designspace). */
const placeOn = (a, v) => {
  const map = a.map || []; const i = map.findIndex(([u]) => u >= v);
  if (i < 0 || !map.length) return v;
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

/** A glyph of parts at a point of the design space: every part drawn there, in its place there. */
const placeParts = (p, g, location, { info, model }, depth) => {
  if (depth > 8) return null;
  const values = info.all.map(m => {
    const own = m.main ? null : metaOf(g).masters?.[m.name];
    const at = own?.parts?.length === g.components.length ? own.parts : g.components;
    return [...at.flatMap(c => [c.dx, c.dy]), own?.advance ?? g.advance];
  });
  const loc = normalLocation(info.axes, location);
  const deltas = model.getDeltas(values);
  const out = values[0].map((_, i) => r(model.supports.reduce((s, sup, k) => s + supportScalar(loc, sup) * deltas[k][i], 0)));
  const contours = [];
  for (const [i, c] of g.components.entries()) {
    const part = interpolateGlyph(p, c.glyph, location, depth + 1);
    if (!part) return null;
    contours.push(...transformContours(part.contours, [c.a, c.b, c.c, c.d, out[i * 2], out[i * 2 + 1]]));
  }
  return { contours, advance: out[out.length - 1] };
};

/**
 * A glyph at any point of the design space (the variations slider). Null when a master's
 * version doesn't fit the main one.
 * @param {Object<string, number>} location   user values per axis
 * @returns {{ contours, advance } | null}
 */
export const interpolateGlyph = (p, gid, location, depth = 0) => {
  const g = p.glyphs[gid];
  const mm = modelOf(p);
  if (!g || g.removed) return null;
  if (!mm) return drawn(g) ? { contours: g.contours, advance: g.advance } : null;
  const { info, model } = mm;
  if (g.components?.length) return placeParts(p, g, location, mm, depth);
  const versions = info.all.map(m => (m.main ? g : metaOf(g).masters?.[m.name] || g));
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
const inMaster = (g, name) => {
  const own = metaOf(g).masters?.[name];
  if (!own) return g;
  const parts = own.contours.length ? [] : own.parts && own.parts.length === g.components?.length ? g.components.map((c, i) => ({ ...c, ...own.parts[i] })) : g.components;
  return { ...g, contours: copyContours(own.contours), advance: own.advance, components: parts, edited: true, instructions: null };
};
/** A glyph drawn out as plain contours in another master, or null when that master has nothing of its own for it or its parts. */
export const masterDrawnOut = (p, gid, name) => {
  const glyphs = []; let own = false;
  const add = (i) => { const g = p.glyphs[i]; if (!g || glyphs[i]) return; own ||= !!metaOf(g).masters?.[name]; glyphs[i] = inMaster(g, name); glyphs[i].components?.forEach(c => add(c.glyph)); };
  add(gid);
  return own ? { contours: drawnOut({ glyphs }, gid).contours, advance: glyphs[gid].advance } : null;
};

/** One project per master (the main one first), for building a variable font or a static master. */
export const masterProjects = (p) => {
  const info = mastersOf(p);
  return info.all.map(m => {
    if (m.main) return p;
    return { ...p, glyphs: p.glyphs.map(g => inMaster(g, m.name)) };
  });
};

/** A project of one master on its own, to download as a static font. */
export const masterAsProject = (p, name) => masterProjects(p)[mastersOf(p).all.findIndex(m => m.name === name)] || p;

/**
 * Join overlaps in a font with other masters: in every master at once. A glyph whose masters fitted
 * each other and would no longer do so is left as it is.
 * @returns {{ project, changed: number[], left: number[] }}
 */
export const joinInMasters = (p, gids) => {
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

/**
 * A variable font project from the masters, with a named style at each master and at the
 * places the project names (design.styles, from a designspace).
 * @returns {{ project, report }}
 */
export const buildFromMasters = (p, { family } = {}) => {
  const info = mastersOf(p);
  if (!info.masters.length) throw new Error('Add a second master first.');
  const projects = masterProjects(p);
  const axes = info.axes.map(a => ({ tag: a.tag, name: a.name, min: a.min, default: a.default, max: a.max }));
  const instances = info.all.map(m => ({ name: m.name, location: m.location }));
  const place = (l) => axes.map(a => l[a.tag] ?? a.default).join(); const named = new Set(instances.map(i => place(i.location)));
  (sourceOf(p).styles || []).forEach((s) => {
    if (named.has(place(s.location)) || axes.some(a => (s.location[a.tag] ?? a.default) < a.min || (s.location[a.tag] ?? a.default) > a.max)) return;
    named.add(place(s.location)); instances.push({ name: s.name, location: s.location });
  });
  const avar = Object.fromEntries(info.axes.filter(a => a.map?.length).map(a => [a.tag, a.map]));
  return buildVariable(projects, { axes, locations: info.all.map(m => m.location), defaultIndex: 0, instances, family, avar });
};

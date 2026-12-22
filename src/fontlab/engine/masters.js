// Several masters in one project (FontLab font masters, FontForge multiple-master): the project's
// own glyphs are the main master; every other master keeps, per glyph, its own outline and width
// in glyph.meta.masters[name]. The masters sit on design axes (design.axes, design.masters), can be
// previewed at any point between them, and build a variable font.

import { sourceOf, setSource, metaOf, setMeta } from './source';
import { resolveContours } from './project';
import { VariationModel, normalize, supportScalar, buildVariable, AXIS_NAMES } from './variable';
import { matchContours } from './matchmaker';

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
  if (m) return { contours: m.contours, advance: m.advance, own: true };
  return { contours: g.contours, advance: g.advance, own: false };
};

export const setMasterGlyph = (p, gid, name, { contours, advance }) => {
  const g = p.glyphs[gid];
  const all = { ...(metaOf(g).masters || {}) };
  all[name] = { contours: copyContours(contours), advance: r(advance ?? g.advance) };
  return setMeta(p, [gid], { masters: all });
};

/** How each other master's version of a glyph fits the main one: 'same' (can vary), 'differs' or 'none'. */
export const glyphMasterStatus = (p, gid) => {
  const g = p.glyphs[gid];
  const want = sig(g.contours);
  return Object.fromEntries(mastersOf(p).masters.map(m => {
    const own = metaOf(g).masters?.[m.name];
    if (!own) return [m.name, 'none'];
    return [m.name, sig(own.contours) === want ? 'same' : 'differs'];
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
  p.glyphs.forEach((g, gid) => {
    if (!drawn(g)) return;
    let contours = g.contours; let advance = g.advance;
    if (byName) {
      const si = byName.get(g.name);
      if (si === undefined) { missing.push(g.name); return; }
      contours = resolveContours(source, si); advance = source.glyphs[si].advance;
      const scale = p.upm / (source.upm || p.upm);
      if (scale !== 1) { contours = contours.map(c => c.map(pt => ({ ...pt, x: r(pt.x * scale), y: r(pt.y * scale) }))); advance = r(advance * scale); }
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
  let q = setSource(p, { masters, axes: masters.length ? info.axes : [] });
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

/** The model over the masters, or null with fewer than two. */
const modelOf = (p) => {
  const info = mastersOf(p);
  if (!info.masters.length || !info.axes.length) return null;
  const norm = info.all.map(m => Object.fromEntries(info.axes.map(a => [a.tag, normalize(m.location[a.tag] ?? a.default, a)])));
  return { info, model: new VariationModel(norm, info.axes.map(a => a.tag)) };
};

/**
 * A glyph at any point of the design space (the variations slider). Null when a master's
 * version doesn't fit the main one.
 * @param {Object<string, number>} location   user values per axis
 * @returns {{ contours, advance } | null}
 */
export const interpolateGlyph = (p, gid, location) => {
  const g = p.glyphs[gid];
  const mm = modelOf(p);
  if (!mm || !drawn(g)) return drawn(g) ? { contours: g.contours, advance: g.advance } : null;
  const { info, model } = mm;
  const versions = info.all.map(m => (m.main ? g : metaOf(g).masters?.[m.name] || g));
  const want = sig(g.contours);
  if (versions.some(v => sig(v.contours) !== want)) return null;
  const values = versions.map(v => [...v.contours.flatMap(c => c.flatMap(pt => [pt.x, pt.y])), v.advance]);
  const deltas = model.getDeltas(values);
  const loc = Object.fromEntries(info.axes.map(a => [a.tag, normalize(location[a.tag] ?? a.default, a)]));
  const out = new Array(values[0].length).fill(0);
  model.supports.forEach((s, k) => { const sc = supportScalar(loc, s); if (sc) deltas[k].forEach((d, i) => { out[i] += d * sc; }); });
  let i = 0;
  const contours = g.contours.map(c => c.map(pt => { const q = { ...pt, x: r(out[i]), y: r(out[i + 1]) }; i += 2; return q; }));
  return { contours, advance: r(out[i]) };
};

/** One project per master (the main one first), for building a variable font or a static master. */
export const masterProjects = (p) => {
  const info = mastersOf(p);
  return info.all.map(m => {
    if (m.main) return p;
    const glyphs = p.glyphs.map((g) => {
      const own = metaOf(g).masters?.[m.name];
      return own ? { ...g, contours: copyContours(own.contours), advance: own.advance, edited: true, instructions: null } : g;
    });
    return { ...p, glyphs };
  });
};

/** A project of one master on its own, to download as a static font. */
export const masterAsProject = (p, name) => masterProjects(p)[mastersOf(p).all.findIndex(m => m.name === name)] || p;

/**
 * A variable font project from the masters, with a named style at each master.
 * @returns {{ project, report }}
 */
export const buildFromMasters = (p, { family } = {}) => {
  const info = mastersOf(p);
  if (!info.masters.length) throw new Error('Add a second master first.');
  const projects = masterProjects(p);
  const axes = info.axes.map(a => ({ tag: a.tag, name: a.name, min: a.min, default: a.default, max: a.max }));
  const instances = info.all.map(m => ({ name: m.name, location: m.location }));
  return buildVariable(projects, { axes, locations: info.all.map(m => m.location), defaultIndex: 0, instances, family });
};

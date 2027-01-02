// Changes to a project. Every function returns a new project (the old one is left as it was,
// so it can serve as an undo step); glyphs that don't change keep their objects.

import { renameInSource } from './source';
import { isFlat } from './svgImport';
import { makeMatrix, multiply, transformContours, structureKey, boundsOfContours, exactBounds, isIdentity, correctDirections } from './outline';
import { expandGlyphVariations, encodeGlyphVariations, settledVariations } from './gvar';
import { resolveContours, drawnOut, inkBounds, uniName } from './project';
import { mastersOf, masterDrawnOut, setMasterGlyph, sameShape } from './masters';
import { madeFrom } from './joining';
import { withOwnLayers } from './color';
import { getName, setName, familyNames, uniqueName } from './tables/name';

export const replaceGlyphs = (p, changes) => {
  const glyphs = p.glyphs.slice();
  changes.forEach((g, i) => {
    const was = glyphs[i]; const moved = g?.vars && was?.vars === g.vars && p.gvarInfo && was.contours !== g.contours && !g.components?.length && structureKey(was) === structureKey(g); // (a variable font: what its other styles do with each point stays)
    const vars = moved ? settledVariations(g.vars, p.gvarInfo, was.contours, g.contours) : g?.vars; glyphs[i] = vars === g?.vars ? g : { ...g, vars };
  });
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

/** The mark of a glyph whose width or place changed: an empty one that came so in an opened font goes on being meant empty (needsDrawing). */
export const editedWidth = (g) => (g.edited !== true && !g.contours?.length && !g.components?.length ? 'width' : true);

/** Replace a glyph's outline (contours or components). */
export const setOutline = (p, gid, { contours, components }, { matrix = null } = {}) => {
  const g = p.glyphs[gid];
  const next = { ...g, contours: contours ?? g.contours, components: components ?? g.components, edited: true, instructions: null };
  next.vars = nextVars(p, g, next, matrix);
  return replaceGlyphs(p, new Map([[gid, next]]));
};

/**
 * Move, scale, rotate or flip glyphs. `spec(bounds, glyph)` returns makeMatrix options, so the
 * origin can depend on each glyph (e.g. its own centre). A letter built from parts that are changed
 * at the same time ends up where its own change puts it, not changed twice.
 * @param {{ keepSidebearings?: boolean, scaleAdvance?: boolean }} opts
 */
export const transformGlyphs = (p, gids, spec, { scaleAdvance = false, keepSidebearings = false } = {}) => {
  const changes = new Map();
  const cache = new Map();
  const plans = new Map();
  gids.forEach(gid => {
    const g = p.glyphs[gid];
    if (!g || (!g.contours.length && !g.components?.length)) return;
    const b = inkBounds(p, gid, cache); // side bearings go by the ink, not by the handles
    const opts = typeof spec === 'function' ? spec(b, g) : spec;
    let m = makeMatrix(opts);
    let widthChange = null;
    if (keepSidebearings && b) {
      const nb = exactBounds(transformContours(resolveContours(p, gid, 0, cache), m));
      if (nb) {
        m = multiply([1, 0, 0, 1, b.xMin - nb.xMin, 0], m);
        widthChange = (nb.xMax - nb.xMin) - (b.xMax - b.xMin);
      }
    }
    plans.set(gid, { m, widthChange });
  });
  const tidy = (v) => +v.toFixed(9);
  plans.forEach(({ m, widthChange }, gid) => {
    const g = p.glyphs[gid];
    let next;
    if (g.components?.length) {
      next = { ...g, components: g.components.map(c => {
        const done = plans.get(c.glyph)?.m; const back = done && inverse(done);
        const own = [c.a, c.b, c.c, c.d, c.dx, c.dy];
        const t = multiply(m, back ? multiply(own, back) : own);
        return { ...c, dx: Math.round(t[4]), dy: Math.round(t[5]), a: tidy(t[0]), b: tidy(t[1]), c: tidy(t[2]), d: tidy(t[3]) };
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

const inverse = ([a, b, c, d, e, f]) => { const k = a * d - b * c; return Math.abs(k) < 1e-9 ? null : [d / k, -b / k, -c / k, a / k, (c * f - d * e) / k, (b * e - a * f) / k]; };

/**
 * Letters built on a letter whose sides changed: their accents go along with its outline, and their
 * width follows. One as wide as the letter stays as wide; another keeps the white after it.
 * `still`: the other masters in which the letter has places of its own, so nothing moved there.
 */
const carryParts = (p, gid, dx, before, after, changes, still, depth = 0) => {
  p.glyphs.forEach((g, i) => {
    const first = g.components?.[0];
    if (!first || first.glyph !== gid || first.match || changes.has(i) || g.removed || depth > 8) return;
    const d = Math.round(dx * first.a);
    const advance = !g.advance ? 0 : g.advance === before ? after : d && first.a > 0 ? Math.max(0, g.advance + d) : g.advance;
    if (!d && advance === g.advance) return;
    // a part made from the same letter has moved with it
    const moves = g.components.map((c, k) => (d && k && !c.match && !madeFrom(p, c.glyph, gid) ? d : 0));
    const own = { ...(g.meta?.masters || {}) }; const stays = new Set(); const note = g.meta?.designed?.parts ? g.meta.designed : null; let known = null;
    mastersOf(p).masters.forEach(({ name }) => {
      const m = own[name]; const parts = m?.parts?.length === moves.length ? m.parts : null;
      if (m?.contours.length) stays.add(name);
      else if (still.has(name)) { own[name] = { contours: [], advance: m?.advance ?? g.advance, parts: parts || g.components.map(c => ({ dx: c.dx, dy: c.dy })) }; stays.add(name); if (!m && note && !note.masters?.[name]) known = { ...known, [name]: { parts: note.parts, wide: note.wide } }; /* (designs moved its parts there as far) */ }
      else if (parts) own[name] = { ...m, parts: parts.map((c, k) => ({ ...c, dx: c.dx + moves[k] })) };
    });
    changes.set(i, { ...g, advance, edited: true, ...(d && { components: g.components.map((c, k) => (moves[k] ? { ...c, dx: c.dx + d } : c)), instructions: null }), ...(Object.keys(own).length && { meta: { ...g.meta, masters: own, ...(known && { designed: { ...note, masters: { ...note.masters, ...known } } }) } }) });
    carryParts(p, i, d, g.advance, advance, changes, stays, depth + 1);
  });
};

/** The glyphs built on `gid` as they are once it was moved by `dx` and is `after` wide, not `before`: number → glyph. */
export const builtOnMoved = (p, gid, dx, before, after) => { const changes = new Map([[gid, null]]); carryParts(p, gid, dx, before, after, changes, new Set()); changes.delete(gid); return changes; };

/** The records of a glyph's layers with the photos and sketches among them moved to the side (the first of each is `meta.image` and `meta.background`: layers.js). */
const underMoved = (layers, dx) => {
  const moved = (l) => (l?.kind === 'picture' && Number.isFinite(l.x) ? { ...l, x: l.x + dx } : l?.kind === 'sketch' && l.contours?.length ? { ...l, contours: l.contours.map(c => c.map((v, i) => (i % 3 ? v : v + dx))) } : l);
  const out = layers.map(moved); return out.some((l, i) => l !== layers[i]) ? out : layers;
};

/** Set advance widths, or side bearings (moving the outline). */
export const setSpacing = (p, gid, { advance, lsb, rsb }) => {
  const g = p.glyphs[gid];
  const b = inkBounds(p, gid);
  let next = { ...g };
  let dx = 0;
  if (b && lsb !== undefined && Math.round(lsb) !== Math.round(b.xMin)) {
    dx = Math.round(lsb) - Math.round(b.xMin);
    next = transformGlyphs(p, [gid], { dx }).glyphs[gid];
    next.advance = Math.max(0, g.advance + dx);
    // what the letter is drawn over moves with it
    const { guide, image, background, layers } = next.meta || {};
    if (guide || image || background || layers) next.meta = { ...next.meta, ...(guide && { guide: { ...guide, x: guide.x + dx } }), ...(image && Number.isFinite(image.x) && { image: { ...image, x: image.x + dx } }), ...(Array.isArray(background) && { background: background.map(c => c.map(q => ({ ...q, x: q.x + dx }))) }), ...(layers && { layers: underMoved(layers, dx) }) };
  }
  if (advance !== undefined) next.advance = Math.max(0, Math.round(advance));
  if (b && rsb !== undefined) {
    // a curve can end between two units: rounded so that the bearing reads as it was typed
    next.advance = Math.max(0, Math.round(rsb) + Math.ceil(b.xMax + dx - 0.5));
  }
  if (!dx && next.advance === g.advance) return p; // as it stands already
  next.edited = editedWidth(g);
  const changes = new Map([[gid, next]]);
  const still = new Set(Object.entries(g.meta?.masters || {}).filter(([, m]) => m.contours.length || m.parts).map(([name]) => name));
  carryParts(p, gid, dx, g.advance, next.advance, changes, still);
  return replaceGlyphs(p, changes);
};

export const setGlyphProps = (p, gid, patch) => replaceGlyphs(p, new Map([[gid, { ...p.glyphs[gid], ...patch }]]));

const namesIn = new WeakMap();
/** The names in use in a list of glyphs, and the place of each deleted one. Kept with the list: a tool that adds hundreds of glyphs asks at each. */
const namesOf = (glyphs) => {
  if (!namesIn.has(glyphs)) { const live = new Set(); const gone = new Map(); glyphs.forEach((g, i) => { if (!g.removed) live.add(g.name); else if (!gone.has(g.name)) gone.set(g.name, i); }); namesIn.set(glyphs, { live, gone }); }
  return namesIn.get(glyphs);
};
/** The glyphs, with a deleted one of this name called something else. */
const withoutName = (glyphs, name) => {
  const old = namesOf(glyphs).gone.get(name) ?? -1;
  if (old < 0) return glyphs;
  const every = new Set(glyphs.map(g => g.name)); let free = `${name}.old`;
  for (let i = 2; every.has(free); i++) free = `${name}.old${i}`;
  const all = glyphs.slice(); all[old] = { ...all[old], name: free };
  return all;
};

/** Rename a glyph; the project's own rules and mark positions follow the new name. */
export const renameGlyph = (p, gid, name) => {
  const old = p.glyphs[gid]?.name;
  if (!old || !name || old === name) return p;
  if (p.glyphs.some((g, i) => i !== gid && !g.removed && g.name === name)) return p; // rules and kerning go by name: two alike would share them
  const q = setGlyphProps({ ...p, glyphs: withoutName(p.glyphs, name) }, gid, { name });
  const swap = (n) => (n === old ? name : n);
  const keys = (o) => Object.fromEntries(Object.entries(o || {}).map(([k, v]) => [swap(k), v]));
  return renameInSource({
    ...q,
    rules: (q.rules || []).map((r) => {
      const deep = (v) => (Array.isArray(v) ? v.map(deep) : swap(v));
      const next = { ...r, input: deep(r.input) };
      ['output', 'outputs', 'alternates', 'backtrack', 'lookahead', 'sets', 'pairs', 'sign', 'of'].forEach((k) => { if (r[k] !== undefined) next[k] = deep(r[k]); });
      if (r.cases) next.cases = r.cases.map(c => ({ to: swap(c.to), near: c.near.map(swap) }));
      return next;
    }),
    anchors: (q.anchors || []).map(c => ({ ...c, marks: keys(c.marks), bases: keys(c.bases), ...(c.ligs && { ligs: keys(c.ligs) }), ...(c.own && { own: Object.fromEntries(Object.entries(c.own).map(([role, list]) => [role, list.map(swap)])) }), ...(c.stem && { stem: Object.fromEntries(Object.entries(c.stem).map(([role, at]) => [role, keys(at)])) }) })),
  }, old, name);
};

const FORM_NAME = /^(?:[a-z]+\.)?(?:isol|init|medi|fina|half|below|reph|post|pre|kinzi|right|tall|short|var1)$/;
/**
 * Rename a letter with its forms: uni0628.init of uni0628 is known by its name in many places (joining, conjunct forms,
 * Nastaliq, "still a copy"). Those a script asks for, and those a rule of the project puts there. One whose new name is taken stays.
 */
export const renameLetter = (p, gid, name) => {
  const old = p.glyphs[gid]?.name; const q = renameGlyph(p, gid, name); if (q === p) return p;
  // (forms in turn, at the start or end of a word, or as wide as their letter stand in lists of their own)
  const ruled = new Set((p.rules || []).flatMap(r => [...(r.input?.flat().includes(old) ? [r.output, r.alternates].flat(2) : []), ...[...(r.sets || []), ...(r.pairs || []), ...(r.cases || []).map(c => [r.sign, c.to])].filter(l => l.includes(old)).flat()]));
  return p.glyphs.reduce((a, g, i) => (i !== gid && !g.removed && !g.unicodes.length && g.name.startsWith(`${old}.`) && (FORM_NAME.test(g.name.slice(old.length + 1)) || ruled.has(g.name)) ? renameGlyph(a, i, name + g.name.slice(old.length)) : a), q);
};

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

/**
 * Add a glyph, in the place of a deleted one of the same name or character when there is one: the
 * font's own rules, kerning and marks go by place, so they work for it again.
 * @returns {{ project, gid: number }}
 */
export const putGlyph = (p, spec = {}) => {
  const { unicodes = [], ...rest } = spec;
  const { live, gone } = namesOf(p.glyphs);
  let at = spec.name && !live.has(spec.name) ? gone.get(spec.name) ?? -1 : -1;
  if (at < 0 && gone.size && unicodes.length && (!spec.name || spec.name === uniName(unicodes[0]))) at = p.glyphs.findIndex(g => g.removed && g.had?.includes(unicodes[0]) && !live.has(g.name));
  if (at < 0) { const project = addGlyph(p, spec); return { project, gid: project.glyphs.length - 1 }; }
  const { vorg } = p.glyphs[at];
  const g = { advance: Math.round(p.upm / 2), contours: [], components: [], ...Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined)), name: p.glyphs[at].name, unicodes: [], overlap: false, instructions: null, vars: null, edited: true, ...(vorg !== undefined && { vorg }) };
  const q = replaceGlyphs(p, new Map([[at, g]]));
  return { project: unicodes.length ? setUnicodes(q, at, unicodes) : q, gid: at };
};

/** Add a glyph at the end. A deleted glyph gives its name up: rules and kerning kept for it are for the new one. */
export const addGlyph = (p, { name, unicodes = [], advance = Math.round(p.upm / 2), contours = [], components = [] } = {}) => {
  const names = namesOf(p.glyphs); const taken = names.live;
  let base = name || (unicodes.length ? uniName(unicodes[0]) : `glyph${p.glyphs.length}`);
  let n = base; let k = 1;
  while (taken.has(n)) n = `${base}.${k++}`;
  const g = { name: n, unicodes: [], advance, contours, components, overlap: false, instructions: null, vars: null, edited: true };
  const before = withoutName(p.glyphs, n); const q = { ...p, glyphs: [...before, g] };
  if (before === p.glyphs) { namesIn.delete(before); taken.add(n); namesIn.set(q.glyphs, names); } // (the list goes on with the longer one)
  return unicodes.length ? setUnicodes(q, q.glyphs.length - 1, unicodes) : q;
};

/**
 * Remove glyphs: their code points and outlines go; the slot stays until export compacts the font.
 * Glyphs built from them keep their look: they become plain outlines.
 */
export const clearGlyphs = (project, gids) => {
  const gone = new Set(gids.filter(gid => gid > 0 && project.glyphs[gid]));
  const masters = mastersOf(project).masters.map(m => m.name);
  const blank = (gid) => !resolveContours(project, gid).length && masters.every(m => !masterDrawnOut(project, gid, m)?.contours.length);
  const p = project.glyphs.reduce((q, g, i) => {
    if (gone.has(i) || !g.components?.some(c => gone.has(c.glyph))) return q;
    // a part that was never drawn is only let go
    if (g.components.every(c => !gone.has(c.glyph) || blank(c.glyph))) {
      const stays = (_, k) => !gone.has(g.components[k].glyph);
      const own = g.meta?.masters && Object.fromEntries(Object.entries(g.meta.masters).map(([name, m]) => [name, m.parts?.length === g.components.length ? { ...m, parts: m.parts.filter(stays) } : m]));
      return replaceGlyphs(q, new Map([[i, { ...g, components: g.components.filter(stays), edited: true, vars: null, ...(own && { meta: { ...g.meta, masters: own } }) }]]));
    }
    return decompose(q, i);
  }, project);
  const changes = new Map();
  gone.forEach(gid => { changes.set(gid, { ...p.glyphs[gid], unicodes: [], contours: [], components: [], vars: null, instructions: null, edited: true, removed: true, ...(p.glyphs[gid].unicodes.length && { had: p.glyphs[gid].unicodes }) }); });
  return replaceGlyphs(p, changes);
};

/** Turn components into plain contours, in every master. */
export const decompose = (p, gid) => {
  const g = p.glyphs[gid];
  if (!g.components?.length) return p;
  const next = { ...g, ...drawnOut(p, gid), components: [], edited: true, instructions: null };
  return mastersOf(p).masters.reduce((q, { name }) => {
    const there = masterDrawnOut(p, gid, name);
    return there ? setMasterGlyph(q, gid, name, { ...there, parts: [] }) : q;
  }, replaceGlyphs(p, new Map([[gid, next]])));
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
/** A new version number, with the version text and the start of the unique ID that repeat it. */
export const setVersion = (p, v) => {
  const text = getName(p.names, 5); const id = getName(p.names, 3); const old = `${(p.head.fontRevision ?? 1).toFixed(3)};`;
  return setNames(setHead(p, { fontRevision: v }), {
    5: /^Version \d+(\.\d+)?/i.test(text) ? text.replace(/^Version \d+(\.\d+)?/i, `Version ${v.toFixed(3)}`) : `Version ${v.toFixed(3)}`,
    ...(id.startsWith(old) ? { 3: `${v.toFixed(3)};${id.slice(old.length)}` } : {}),
  });
};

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

// ---------------------------------------------------------------------------
// Bringing outlines in: from SVG drawings and from other fonts
// ---------------------------------------------------------------------------

const roundContours = (contours) => contours.map(c => c.map(pt => ({ ...pt, x: Math.round(pt.x), y: Math.round(pt.y) })));

/** Where an imported drawing goes, as a bottom and a height in font units. */
export const fitTarget = (p, gid, fit) => {
  const ink = gid !== null && gid !== undefined ? inkBounds(p, gid) : null;
  const cap = p.os2.sCapHeight || Math.round(p.upm * 0.7);
  if (fit === 'glyph' && ink && ink.yMax > ink.yMin) return { bottom: ink.yMin, height: ink.yMax - ink.yMin, left: ink.xMin };
  if (fit === 'x') return { bottom: 0, height: p.os2.sxHeight || Math.round(p.upm * 0.5) };
  if (fit === 'em') {
    // the drawing's page becomes one em, split around the baseline like the font's line
    const line = (p.hhea.ascender - p.hhea.descender) || p.upm;
    return { bottom: Math.round((p.hhea.descender * p.upm) / line), height: p.upm, useViewBox: true };
  }
  return { bottom: 0, height: cap };
};

/**
 * Put drawn contours (in a drawing's own units, y down as in SVG) into a glyph. A drawing with no
 * filled shape in it (only lines) changes nothing.
 * @param {{ fit?: 'glyph'|'cap'|'x'|'em', keepWidth?: boolean, viewBox?: {x,y,w,h}|null }} opts
 */
export const importDrawing = (p, gid, drawing, { fit = 'glyph', keepWidth = false, viewBox = null } = {}) => {
  const contours = drawing.filter(c => c.length && !isFlat(c));
  if (!contours.length) return p;
  const g = p.glyphs[gid];
  const up = contours.map(c => c.map(pt => ({ ...pt, y: -pt.y })));
  const ink = boundsOfContours(up);
  const target = fitTarget(p, gid, fit);
  const src = target.useViewBox && viewBox ? { xMin: viewBox.x, xMax: viewBox.x + viewBox.w, yMin: -(viewBox.y + viewBox.h), yMax: -viewBox.y } : ink;
  const h = src.yMax - src.yMin; const w = src.xMax - src.xMin;
  // something almost without a height (a dash) goes by its width
  const s = target.height / (h * 50 < w ? w : h);
  const sb = Math.round(p.upm * 0.06);
  const left = target.left ?? (target.useViewBox ? 0 : sb);
  const m = [s, 0, 0, s, left - src.xMin * s, target.bottom - src.yMin * s];
  const placed = roundContours(correctDirections(transformContours(up, m)));
  const nb = boundsOfContours(placed);
  const width = target.useViewBox && viewBox ? Math.round(viewBox.w * s) : Math.round(nb.xMax + sb);
  const oldInk = inkBounds(p, gid);
  const advance = keepWidth ? g.advance : (fit === 'glyph' && oldInk ? Math.round(nb.xMax + (g.advance - oldInk.xMax)) : width);
  const next = { ...g, contours: placed, components: [], advance: Math.max(0, advance), edited: true, instructions: null };
  next.vars = null;
  const glyphs = p.glyphs.slice(); glyphs[gid] = next;
  return { ...p, glyphs };
};

/**
 * Copy a glyph from another project (another font), scaled to this font's units per em.
 * @param {{ keepWidth?: boolean, dx?: number, dy?: number, scale?: number }} opts
 */
export const copyGlyphFrom = (p, gid, src, srcGid, { keepWidth = false, scale = 1, dx = 0, dy = 0 } = {}) => {
  const g = p.glyphs[gid];
  const k = (p.upm / src.upm) * scale;
  const contours = roundContours(transformContours(resolveContours(src, srcGid), [k, 0, 0, k, dx, dy]).map(c => c.map(pt => ({ ...pt }))));
  const advance = keepWidth ? g.advance : Math.round(src.glyphs[srcGid].advance * k);
  const next = { ...g, contours, components: [], advance, edited: true, instructions: null };
  next.vars = structureKey(g) === structureKey(next) ? g.vars : null;
  return replaceGlyphs(p, new Map([[gid, next]]));
};

/**
 * Give glyph `gid`, made from glyph `from`, that one's places for marks (or its place on letters, for
 * a mark). `move`: { x: [scale, shift], y: [scale, shift] } from the one drawing to the other.
 * Places the font came with are looked up by meta.like when the font is built.
 */
export const placeLike = (p, gid, from, move = null) => {
  const { name } = p.glyphs[gid]; const of = p.glyphs[from]; const on = (k, d, v) => Math.round(v * k + d);
  const at = (a) => (a && move ? [on(...move.x, a[0]), on(...move.y, a[1])] : a);
  const anchors = (p.anchors || []).map(c => ['marks', 'bases'].reduce((q, role) => {
    const a = c[role]?.[of.name]; if (!a || q[role][name]) return q;
    const lig = role === 'bases' && c.ligs?.[of.name];
    return { ...q, [role]: { ...q[role], [name]: at(a) }, ...(lig && { ligs: { ...q.ligs, [name]: lig.map(at) } }), ...(c.own?.[role]?.includes(of.name) && { own: { ...q.own, [role]: [...q.own[role], name] } }) };
  }, c));
  const q = anchors.some((c, i) => c !== p.anchors[i]) ? { ...p, anchors } : p; if (!p.raw?.GPOS) return q;
  const far = of.meta?.like; const join = (s) => { const [k, d] = move?.[s] || [1, 0]; const [k0, d0] = far?.[s] || [1, 0]; return [k * k0, k * d0 + d]; };
  const like = { glyph: far?.glyph || of.name, ...((move || far?.x) && { x: join('x'), y: join('y') }) };
  return { ...q, glyphs: q.glyphs.map((g, i) => (i === gid ? { ...g, meta: { ...g.meta, like } } : g)) };
};

/** Copies of glyphs, added at the end without code points (and without being the conjunct the glyph is). `named`: what the copy of a glyph is called. */
export const duplicateGlyphs = (p, gids, named = (g) => `${g.name}.copy`) => gids.reduce((acc, _, k) => withOwnLayers(acc, p.glyphs.length + k), gids.reduce((acc, gid) => {
  const g = acc.glyphs[gid];
  const q = addGlyph(acc, { name: named(g), advance: g.advance, contours: g.contours, components: g.components });
  const { conjunct, madeAs, madeWide, ...meta } = g.meta || {}; // eslint-disable-line no-unused-vars
  return placeLike(setGlyphProps(q, q.glyphs.length - 1, { vars: g.vars, instructions: g.instructions, overlap: g.overlap, ...(g.meta && { meta }) }), q.glyphs.length - 1, gid);
}, p));

const FS_ITALIC = 1; const FS_BOLD = 32; const FS_REGULAR = 64;
/**
 * Rename a font everywhere it matters: family and style names (with the four-style legacy names
 * older apps use), full and PostScript names, and the style flags that go with the style.
 */
export const renameFamily = (p, fam, sty) => {
  const { names, bold, italic } = familyNames(fam, sty);
  let q = setNames(p, { ...names, 3: uniqueName(p, names[6]) });
  let sel = q.os2.fsSelection & ~(FS_BOLD | FS_ITALIC | FS_REGULAR);
  if (bold) sel |= FS_BOLD; if (italic) sel |= FS_ITALIC; if (!bold && !italic) sel |= FS_REGULAR;
  q = setOS2(q, { fsSelection: sel });
  return setHead(q, { macStyle: (bold ? 1 : 0) | (italic ? 2 : 0) });
};


/**
 * Put other glyphs into a glyph as parts, side by side like typed text, starting at its width
 * (or at 0 when it is empty). `parts` are { src, gid } with `src` this project or another font.
 * Linked parts (same font only, glyph without its own contours) become components, so later
 * changes to the original glyph show up here too; otherwise the outlines are copied.
 * @returns {{ project, added: number }} added = contours (or components) appended
 */
export const addParts = (p, gid, parts, { linked = false } = {}) => {
  const g = p.glyphs[gid];
  const empty = !g.contours.length && !g.components?.length;
  let x = empty ? 0 : g.advance;
  if (linked && !g.contours.length) {
    const components = [...(g.components || [])];
    parts.forEach(({ gid: sg }) => {
      components.push({ glyph: sg, dx: Math.round(x), dy: 0, a: 1, b: 0, c: 0, d: 1, flags: 0x0004, match: null });
      x += p.glyphs[sg].advance;
    });
    const next = { ...g, contours: [], components, advance: empty ? Math.round(x) : Math.max(g.advance, Math.round(x)), edited: true, instructions: null, vars: null };
    return { project: replaceGlyphs(p, new Map([[gid, next]])), added: parts.length };
  }
  const own = g.components?.length ? resolveContours(p, gid) : g.contours;
  const contours = own.slice();
  parts.forEach(({ src, gid: sg }) => {
    const k = p.upm / src.upm;
    transformContours(resolveContours(src, sg), [k, 0, 0, k, x, 0]).forEach(c => contours.push(c.map(pt => ({ ...pt, x: Math.round(pt.x), y: Math.round(pt.y) }))));
    x += src.glyphs[sg].advance * k;
  });
  const next = { ...g, contours: roundContours(contours), components: [], advance: empty ? Math.round(x) : Math.max(g.advance, Math.round(x)), edited: true, instructions: null, vars: null };
  return { project: replaceGlyphs(p, new Map([[gid, next]])), added: contours.length - own.length };
};

/**
 * Turn some contours of a glyph into a component (FontLab "Element › Make component", FontForge
 * "Copy reference"): the picked contours become a new glyph, the rest another one, and the glyph
 * is built from the two, so the part can be reused in other glyphs. Returns { project, part }.
 */
export const contoursToComponent = (p, gid, picked, { name } = {}) => {
  const g = p.glyphs[gid];
  const set = new Set(picked);
  const part = g.contours.filter((_, i) => set.has(i));
  const rest = g.contours.filter((_, i) => !set.has(i));
  if (!part.length) return { project: p, part: -1 };
  let q = addGlyph(p, { name: name || `${g.name}.part`, advance: g.advance, contours: part.map(c => c.map(pt => ({ ...pt }))) });
  const partGid = q.glyphs.length - 1;
  const comps = [];
  if (rest.length) {
    q = addGlyph(q, { name: `${g.name}.base`, advance: g.advance, contours: rest.map(c => c.map(pt => ({ ...pt }))) });
    comps.push({ glyph: q.glyphs.length - 1, dx: 0, dy: 0, a: 1, b: 0, c: 0, d: 1, flags: 0x0004, match: null });
  }
  comps.push({ glyph: partGid, dx: 0, dy: 0, a: 1, b: 0, c: 0, d: 1, flags: 0x0004, match: null });
  q = setOutline(q, gid, { contours: [], components: comps });
  // the other masters' drawings are split the same way; one with other contours stays as it is
  Object.entries(g.meta?.masters || {}).forEach(([m, own]) => {
    if (!sameShape(own.contours, g.contours)) return;
    const give = (id, contours, parts) => { q = setMasterGlyph(q, id, m, { contours, advance: own.advance, parts }); };
    give(partGid, own.contours.filter((_, i) => set.has(i)));
    if (rest.length) give(comps[0].glyph, own.contours.filter((_, i) => !set.has(i)));
    give(gid, [], comps.map(() => ({ dx: 0, dy: 0 })));
  });
  return { project: q, part: partGid };
};

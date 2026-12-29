// Variable fonts: reading axes, building a variable font from static masters, and the names
// and tables that go with it. The interpolation model is a port of fontTools' VariationModel,
// so masters anywhere in the design space give the same deltas fontmake would.

import { Reader, Writer } from './binary';
import { getName, setName, psName, familyNames, uniqueName } from './tables/name';
import { encodeGlyphVariations } from './gvar';
import { cubicsToQuadratic } from './cu2qu';
import { familyName, resolveContours, styleName, withoutDamaged } from './project';
import { buildMvar, buildAvar } from './varStore';
import { buildVariableLayout } from './varLayout';
import { foldsBetween } from './matchmaker';
import { readLayout, mergeLayout, kernAsGpos, rightToLeftPairs } from './layoutMerge';

// --- names for axis values ----------------------------------------------------------------
export const WEIGHT_NAMES = [[100, 'Thin'], [200, 'ExtraLight'], [300, 'Light'], [400, 'Regular'], [500, 'Medium'], [600, 'SemiBold'], [700, 'Bold'], [800, 'ExtraBold'], [900, 'Black']];
export const WIDTH_NAMES = [[50, 'UltraCondensed'], [62.5, 'ExtraCondensed'], [75, 'Condensed'], [87.5, 'SemiCondensed'], [100, 'Normal'], [112.5, 'SemiExpanded'], [125, 'Expanded'], [150, 'ExtraExpanded'], [200, 'UltraExpanded']];
/** OS/2 usWidthClass 1–9 → wdth axis percent. */
export const WIDTH_CLASS_PERCENT = [null, 50, 62.5, 75, 87.5, 100, 112.5, 125, 150, 200];
export const weightName = (v) => WEIGHT_NAMES.find(([w]) => w === v)?.[1] ?? null;
export const widthName = (v) => WIDTH_NAMES.find(([w]) => w === v)?.[1] ?? null;
export const widthClassOf = (percent) => {
  let best = 5; let d = Infinity;
  WIDTH_CLASS_PERCENT.forEach((p, i) => { if (p !== null && Math.abs(p - percent) < d) { d = Math.abs(p - percent); best = i; } });
  return best;
};
export const AXIS_NAMES = { wght: 'Weight', wdth: 'Width', ital: 'Italic', slnt: 'Slant', opsz: 'Optical size' };

/**
 * Style name for a location: "SemiBold", "Bold Condensed", "Italic", "Regular".
 * @param {{ italic?: boolean }} [opts] italic: the font is an italic one, whatever its axes say
 */
export const styleForLocation = (loc, axes, { italic = false } = {}) => {
  const parts = [];
  axes.forEach(a => {
    const v = loc[a.tag];
    // leaning letters are the italic; a lean on the way there is named too
    if ((a.tag === 'ital' || a.tag === 'slnt') && v) { italic = true; if (v === 1 || v === a.min || (a.tag === 'slnt' && a.min === undefined)) return; }
    if (v === 0 && (a.tag === 'ital' || a.tag === 'slnt')) return;
    if (a.tag === 'wdth') { const n = widthName(v); if (n && n !== 'Normal') parts.push(n); else if (!n) parts.push(`Width ${v}`); }
    else if (a.tag === 'wght') { const n = weightName(v); if (n && n !== 'Regular') parts.push(n); else if (!n) parts.push(`Weight ${v}`); }
    else if (v !== a.default) parts.push(`${a.name || a.tag} ${v}`);
  });
  if (italic) parts.push('Italic');
  return parts.length ? parts.join(' ') : 'Regular';
};

// --- fvar ----------------------------------------------------------------------------------
export const readFvar = (bytes) => {
  const r = new Reader(bytes);
  r.u16(); r.u16();
  const axesOffset = r.u16(); r.u16();
  const axisCount = r.u16(); const axisSize = r.u16(); const instanceCount = r.u16(); const instanceSize = r.u16();
  const axes = [];
  for (let i = 0; i < axisCount; i++) {
    const a = new Reader(bytes, axesOffset + i * axisSize);
    axes.push({ tag: a.tag(), min: a.fixed(), default: a.fixed(), max: a.fixed(), flags: a.u16(), nameID: a.u16() });
  }
  const instances = [];
  const base = axesOffset + axisCount * axisSize;
  for (let i = 0; i < instanceCount; i++) {
    const a = new Reader(bytes, base + i * instanceSize);
    const nameID = a.u16(); a.u16();
    const location = {};
    axes.forEach(ax => { location[ax.tag] = Math.round(a.fixed() * 1000) / 1000; });
    const psNameID = instanceSize >= axisCount * 4 + 6 ? a.u16() : null;
    instances.push({ nameID, location, psNameID });
  }
  return { axes, instances };
};

export const writeFvar = (axes, instances) => {
  const withPs = instances.some(i => i.psNameID);
  const instanceSize = axes.length * 4 + 4 + (withPs ? 2 : 0);
  const w = new Writer(16 + axes.length * 20 + instances.length * instanceSize);
  w.u16(1).u16(0).u16(16).u16(2).u16(axes.length).u16(20).u16(instances.length).u16(instanceSize);
  axes.forEach(a => { w.tag(a.tag).fixed(a.min).fixed(a.default).fixed(a.max).u16(a.flags || 0).u16(a.nameID); });
  instances.forEach(i => {
    w.u16(i.nameID).u16(0);
    axes.forEach(a => w.fixed(i.location[a.tag] ?? a.default));
    if (withPs) w.u16(i.psNameID || 0xFFFF);
  });
  return w.toBytes();
};

/** Axes and named instances of a project, with their names. */
export const variationInfo = (p) => {
  if (!p.raw.fvar) return null;
  const { axes, instances } = readFvar(p.raw.fvar);
  const italic = !!(p.os2?.fsSelection & 1) && !axes.some(a => a.tag === 'ital' || a.tag === 'slnt');
  return {
    italic,
    axes: axes.map(a => ({ ...a, name: getName(p.names, a.nameID) || AXIS_NAMES[a.tag] || a.tag })),
    instances: instances.map(i => ({ ...i, name: getName(p.names, i.nameID) || styleForLocation(i.location, axes, { italic }) })),
  };
};

// --- STAT ----------------------------------------------------------------------------------
/**
 * Style attributes: one design axis per fvar axis and a value for each named stop.
 * @param {{tag, nameID, values: {value, nameID, elidable}[]}[]} axes
 */
export const writeStat = (axes, elidedFallbackNameID = 2) => {
  const values = axes.flatMap((a, ai) => a.values.map(v => ({ ...v, axisIndex: ai })));
  const designOffset = 20;
  const valueOffsets = designOffset + axes.length * 8;
  const w = new Writer(valueOffsets + values.length * 2 + values.length * 12);
  w.u16(1).u16(1).u16(8).u16(axes.length).u32(designOffset).u16(values.length).u32(values.length ? valueOffsets : 0).u16(elidedFallbackNameID);
  axes.forEach((a, i) => w.tag(a.tag).u16(a.nameID).u16(i));
  values.forEach((_, i) => w.u16(values.length * 2 + i * 12));
  values.forEach(v => w.u16(1).u16(v.axisIndex).u16(v.elidable ? 2 : 0).u16(v.nameID).fixed(v.value));
  return w.toBytes();
};

// --- the interpolation model (fontTools.varLib.models) -------------------------------------
export const normalize = (v, a) => {
  if (v === a.default) return 0;
  if (v < a.default) return a.default === a.min ? 0 : Math.max(-1, (v - a.default) / (a.default - a.min));
  return a.max === a.default ? 0 : Math.min(1, (v - a.default) / (a.max - a.default));
};

export const supportScalar = (loc, support) => {
  let scalar = 1;
  for (const [axis, [lower, peak, upper]] of Object.entries(support)) {
    if (peak === 0) continue;
    if (lower > peak || peak > upper) continue;
    if (lower < 0 && upper > 0) continue;
    const v = loc[axis] ?? 0;
    if (v === peak) continue;
    if (v <= lower || upper <= v) return 0;
    scalar *= v < peak ? (v - lower) / (peak - lower) : (v - upper) / (peak - upper);
  }
  return scalar;
};

const sortKey = (locations, axisOrder) => {
  const axisPoints = {};
  locations.forEach(loc => {
    const keys = Object.keys(loc);
    if (keys.length !== 1) return;
    (axisPoints[keys[0]] ||= new Set([0])).add(loc[keys[0]]);
  });
  const sign = (v) => (v < 0 ? -1 : v > 0 ? 1 : 0);
  return (loc) => {
    const keys = Object.keys(loc);
    const onPoint = keys.filter(a => axisPoints[a]?.has(loc[a])).length;
    const ordered = [...axisOrder.filter(a => a in loc), ...keys.filter(a => !axisOrder.includes(a)).sort()];
    return [keys.length, -onPoint, ...ordered.map(a => (axisOrder.includes(a) ? axisOrder.indexOf(a) : 0x10000)), ...ordered.map(a => sign(loc[a])), ...ordered.map(a => Math.abs(loc[a]))];
  };
};
const cmpKeys = (a, b) => { for (let i = 0; i < Math.max(a.length, b.length); i++) { const d = (a[i] ?? -Infinity) - (b[i] ?? -Infinity); if (d) return d; } return 0; };

export class VariationModel {
  /** @param {Object<string, number>[]} locations normalized, one per master; one must be {} (all zero) */
  constructor(locations, axisOrder = []) {
    const locs = locations.map(l => Object.fromEntries(Object.entries(l).filter(([, v]) => v !== 0)));
    const key = sortKey(locs, axisOrder);
    const order = locs.map((l, i) => i).sort((a, b) => cmpKeys(key(locs[a]), key(locs[b])));
    this.locations = order.map(i => locs[i]);
    this.reverseMapping = order; // sorted position → original index
    if (Object.keys(this.locations[0]).length) throw new Error('One master has to sit at the default of every axis.');
    this.computeSupports();
  }

  computeSupports() {
    const minV = {}; const maxV = {};
    this.locations.forEach(l => Object.entries(l).forEach(([k, v]) => { minV[k] = Math.min(v, minV[k] ?? v); maxV[k] = Math.max(v, maxV[k] ?? v); }));
    const regions = this.locations.map(loc => Object.fromEntries(Object.entries(loc).map(([axis, v]) => [axis, v > 0 ? [0, v, maxV[axis]] : [minV[axis], v, 0]])));
    this.supports = [];
    regions.forEach((region, i) => {
      const axes = Object.keys(region).sort().join();
      regions.slice(0, i).forEach(prev => {
        if (Object.keys(prev).sort().join() !== axes) return;
        const relevant = Object.entries(region).every(([axis, [lower, peak, upper]]) => prev[axis][1] === peak || (lower < prev[axis][1] && prev[axis][1] < upper));
        if (!relevant) return;
        let best = {}; let bestRatio = -1;
        Object.keys(prev).forEach(axis => {
          const val = prev[axis][1];
          const [lower, locV, upper] = region[axis];
          let nl = lower; let nu = upper; let ratio;
          if (val < locV) { nl = val; ratio = (val - locV) / (lower - locV); }
          else if (locV < val) { nu = val; ratio = (val - locV) / (upper - locV); }
          else return;
          if (ratio > bestRatio) { best = {}; bestRatio = ratio; }
          if (ratio === bestRatio) best[axis] = [nl, locV, nu];
        });
        Object.assign(region, best);
      });
      this.supports.push(region);
    });
    this.deltaWeights = this.locations.map((loc, i) => {
      const dw = new Map();
      this.supports.slice(0, i).forEach((s, j) => { const sc = supportScalar(loc, s); if (sc) dw.set(j, sc); });
      return dw;
    });
  }

  /** Master values (numbers or arrays of numbers, in the original master order) → deltas per support. */
  getDeltas(values) {
    const out = [];
    this.deltaWeights.forEach((weights, i) => {
      let delta = values[this.reverseMapping[i]];
      delta = Array.isArray(delta) ? delta.slice() : delta;
      weights.forEach((w, j) => {
        if (Array.isArray(delta)) delta = delta.map((d, k) => d - out[j][k] * w);
        else delta -= out[j] * w;
      });
      out.push(delta);
    });
    return out;
  }

  /** The region of each support as gvar tuple coordinates. */
  tuples(axisTags) {
    return this.supports.map(s => {
      const peak = axisTags.map(t => s[t]?.[1] ?? 0);
      const start = axisTags.map(t => s[t]?.[0] ?? 0);
      const end = axisTags.map(t => s[t]?.[2] ?? 0);
      const plain = peak.every((p, i) => start[i] === Math.min(p, 0) && end[i] === Math.max(p, 0));
      return plain ? { peak } : { peak, start, end };
    });
  }
}

// --- masters ---------------------------------------------------------------------------------
/** A guess at each master's place on weight and width, from OS/2. */
export const guessDesignSpace = (projects) => {
  const locs = projects.map(p => ({ wght: p.os2.usWeightClass || 400, wdth: WIDTH_CLASS_PERCENT[p.os2.usWidthClass] || 100 }));
  const axes = [];
  ['wght', 'wdth'].forEach(tag => {
    const vals = locs.map(l => l[tag]);
    if (new Set(vals).size > 1) axes.push({ tag, name: AXIS_NAMES[tag], min: Math.min(...vals), max: Math.max(...vals) });
  });
  if (!axes.length) axes.push({ tag: 'wght', name: 'Weight', min: Math.min(...locs.map(l => l.wght)), max: Math.max(...locs.map(l => l.wght)) });
  // the default master: Regular / 400 / normal width if there is one, else the lightest
  const score = (l) => axes.reduce((s, a) => s + Math.abs(l[a.tag] - (a.tag === 'wght' ? 400 : 100)), 0);
  let def = 0; locs.forEach((l, i) => { if (score(l) < score(locs[def])) def = i; });
  return { axes: axes.map(a => ({ ...a, default: locs[def][a.tag] })), locations: locs.map(l => Object.fromEntries(axes.map(a => [a.tag, l[a.tag]]))), defaultIndex: def };
};

const glyphKey = (g) => g.name;
const pointKinds = (c) => c.map(p => (p.on ? 'o' : p.cubic ? 'c' : 'q')).join('');

/** Make cubic contours quadratic in the same way in every master, so the points still match. */
export const compatibleQuadratic = (sets) => sets[0].map((_, ci) => {
  const cs = sets.map(s => s[ci]);
  if (!cs[0].some(p => p.cubic)) return cs;
  const start = cs[0].findIndex(p => p.on);
  if (start < 0) return cs.map(c => c.map(p => ({ x: p.x, y: p.y, on: false })));
  const rot = cs.map(c => [...c.slice(start), ...c.slice(0, start)]);
  const outs = rot.map(() => []);
  const n = rot[0].length;
  for (let i = 0; i < n;) {
    rot.forEach((pts, m) => outs[m].push({ x: pts[i].x, y: pts[i].y, on: true }));
    let j = i + 1;
    while (j < i + n + 1 && !rot[0][j % n].on) j++;
    const offs = rot.map(pts => { const o = []; for (let k = i + 1; k < j; k++) o.push(pts[k % n]); return o; });
    if (offs[0].length === 2 && offs[0].every(o => o.cubic)) {
      const splines = cubicsToQuadratic(rot.map((pts, m) => [[pts[i].x, pts[i].y], [offs[m][0].x, offs[m][0].y], [offs[m][1].x, offs[m][1].y], [pts[j % n].x, pts[j % n].y]]));
      splines.forEach((sp, m) => sp.slice(1, -1).forEach(([x, y]) => outs[m].push({ x, y, on: false })));
    } else offs.forEach((o, m) => o.forEach(q => outs[m].push({ x: q.x, y: q.y, on: false })));
    i = j;
  }
  return outs;
}).reduce((acc, perMaster) => { perMaster.forEach((c, m) => (acc[m] ||= []).push(c)); return acc; }, []);

/**
 * Which glyphs can vary. A glyph varies when every master has it, with the same contours and
 * points (or the same components, all of which vary); other glyphs stay as the default master draws them.
 */
export const checkMasters = (projects, defaultIndex = 0) => {
  const base = projects[defaultIndex];
  const maps = projects.map(p => new Map(p.glyphs.map((g, i) => [glyphKey(g), i])));
  const problems = [];
  const matches = base.glyphs.map((g, gi) => {
    if (g.removed) return null;
    const ids = maps.map(m => m.get(glyphKey(g)));
    const missing = ids.map((id, m) => (id === undefined ? m : -1)).filter(m => m >= 0);
    if (missing.length) { problems.push({ gid: gi, name: g.name, kind: 'missing', masters: missing }); return null; }
    const gs = ids.map((id, m) => projects[m].glyphs[id]);
    if (g.components?.length) {
      const sig = (p, x) => (x.components || []).map(c => p.glyphs[c.glyph]?.name).join('|');
      const want = sig(base, g);
      const off = gs.map((x, m) => (sig(projects[m], x) !== want ? m : -1)).filter(m => m >= 0);
      // a part's place can vary, its size and turn can't
      gs.forEach((x, m) => { if (!off.includes(m) && x.components.some((c, k) => ['a', 'b', 'c', 'd'].some(f => Math.abs(c[f] - g.components[k][f]) > 1e-4))) off.push(m); });
      if (off.length) { problems.push({ gid: gi, name: g.name, kind: 'components', masters: off }); return null; }
      return { gid: gi, ids, composite: true };
    }
    const want = g.contours.map(pointKinds).join('/');
    const off = gs.map((x, m) => ((x.components?.length || x.contours.map(pointKinds).join('/') !== want) ? m : -1)).filter(m => m >= 0);
    if (off.length) { problems.push({ gid: gi, name: g.name, kind: 'points', masters: off }); return null; }
    // points that do not stand for the same places: the letter would shrink to a line between the styles
    const folds = gs.map((x, m) => (m !== defaultIndex && foldsBetween(g.contours, x.contours) ? m : -1)).filter(m => m >= 0);
    if (folds.length) { problems.push({ gid: gi, name: g.name, kind: 'folds', masters: folds }); return null; }
    return { gid: gi, ids, composite: false };
  });
  // a glyph of parts stays when one of its parts does: the places and the width of a bold ơ don't go with a regular o
  const stays = (g) => g.components?.some(c => base.glyphs[c.glyph] && !base.glyphs[c.glyph].removed && !matches[c.glyph]);
  for (let more = true; more;) { more = false; matches.forEach((m, gid) => { if (m?.composite && stays(base.glyphs[gid])) { matches[gid] = null; problems.push({ gid, name: base.glyphs[gid].name, kind: 'parts', masters: [] }); more = true; } }); }
  return { matches, problems, varying: matches.filter(Boolean).length };
};

const OS2_LENGTHS = ['xAvgCharWidth', 'ySubscriptXSize', 'ySubscriptYSize', 'ySubscriptXOffset', 'ySubscriptYOffset', 'ySuperscriptXSize', 'ySuperscriptYSize', 'ySuperscriptXOffset', 'ySuperscriptYOffset',
  'yStrikeoutSize', 'yStrikeoutPosition', 'sTypoAscender', 'sTypoDescender', 'sTypoLineGap', 'usWinAscent', 'usWinDescent', 'sxHeight', 'sCapHeight'];
/** A master drawn on another em, scaled to the em of the default master: outlines, metrics, kerning and marks. */
const atUpm = (p, upm) => {
  if (p.upm === upm) return p;
  const k = upm / p.upm; const s = (v) => Math.round(v * k);
  const each = (o, keys) => ({ ...o, ...Object.fromEntries(keys.filter(f => Number.isFinite(o[f])).map(f => [f, s(o[f])])) });
  const raw = { ...kernAsGpos(p.raw, rightToLeftPairs(p.glyphs)) };
  if (raw.GPOS) raw.GPOS = mergeLayout('GPOS', null, raw.GPOS, { glyphOffset: 0, scale: k });
  return { ...p, upm, raw, head: { ...p.head, unitsPerEm: upm }, hhea: each(p.hhea, ['ascender', 'descender', 'lineGap']), os2: each(p.os2, OS2_LENGTHS), post: each(p.post, ['underlinePosition', 'underlineThickness']),
    glyphs: p.glyphs.map(g => ({ ...g, advance: s(g.advance), contours: g.contours.map(c => c.map(pt => ({ ...pt, x: s(pt.x), y: s(pt.y) }))), components: g.components?.map(c => ({ ...c, dx: s(c.dx), dy: s(c.dy) })) })) };
};

const nextNameID = (names) => Math.max(255, ...names.map(r => r.nameID)) + 1;

/**
 * Build a variable font from static masters.
 * @param {object[]} given      the masters (opened static TrueType or CFF fonts)
 * @param {object} spec
 * @param {{tag, name, min, default, max}[]} spec.axes   user values
 * @param {Object<string, number>[]} spec.locations     each master's user location
 * @param {number} spec.defaultIndex
 * @param {{name: string, location: Object<string, number>}[]} spec.instances
 * @param {string} [spec.family]
 * @param {Object<string, number[][]>} [spec.avar]  per axis, [style value, design value] pairs
 * @param {{ raw: object, glyphs: { name: string }[] }[]} [spec.layouts]  where each master's kerning and marks are, when not in the masters themselves (on the default one's em)
 * @param {boolean} [spec.layout]  vary kerning and mark positions between masters (default true)
 * @returns {{ project, report }}  report.hinting: the default master had hinting, which was left out
 */
export const buildVariable = (given, { axes, locations, defaultIndex, instances, family, avar = {}, layout = true, layouts = null, layoutAt = null }) => {
  const masters = given.map(withoutDamaged); const base = masters[defaultIndex];
  const projects = masters.map(p => atUpm(p, base.upm));
  const tags = axes.map(a => a.tag);
  const places = locations.map(l => axes.map(a => l[a.tag] ?? a.default).join());
  if (new Set(places).size < places.length) throw new Error('Two masters sit at the same place on every axis.');
  const norm = locations.map(l => Object.fromEntries(axes.map(a => [a.tag, normalize(l[a.tag] ?? a.default, a)])));
  const model = new VariationModel(norm, tags);
  const tupleShapes = model.tuples(tags);
  const report = checkMasters(projects, defaultIndex);

  // hinting made for one style would pull every other style to its stem widths, so it stays out
  const HINTS = ['cvt ', 'fpgm', 'prep'];
  report.hinting = HINTS.some(t => base.raw[t]) || base.glyphs.some(g => g.instructions?.length);
  const glyphs = base.glyphs.map(g => ({ ...g, vars: null, instructions: null, edited: true, lsbDelta: 0 }));
  // a letter of parts that stays has its outline of its own where one of the parts changes: a bold accent would grow on a regular a
  const changes = (gid, depth = 0) => !!report.matches[gid] || (depth < 8 && !!base.glyphs[gid]?.components?.some(c => changes(c.glyph, depth + 1)));
  base.glyphs.forEach((g, i) => { if (!g.removed && !report.matches[i] && g.components?.length && changes(i)) glyphs[i] = { ...glyphs[i], components: [], contours: resolveContours(base, i).map(c => c.map(p => ({ ...p, x: Math.round(p.x), y: Math.round(p.y) }))) }; });
  report.matches.forEach(mt => {
    if (!mt) return;
    const gs = mt.ids.map((id, m) => projects[m].glyphs[id]);
    let values;
    if (mt.composite) {
      values = gs.map(g => [...g.components.flatMap(c => [c.dx, c.dy]), 0, 0, g.advance, 0, 0, 0, 0, 0]);
      // "use this part's width" only while the widths agree in every master, as in a static font (project.js)
      glyphs[mt.gid].components = glyphs[mt.gid].components.map((c, k) => (c.flags & 0x0200 && gs.some((g, m) => g.advance !== projects[m].glyphs[g.components[k].glyph]?.advance) ? { ...c, flags: c.flags & ~0x0200 } : c));
    } else {
      const sets = gs.some(g => g.contours.some(c => c.some(p => p.cubic))) ? compatibleQuadratic(gs.map(g => g.contours)) : gs.map(g => g.contours);
      glyphs[mt.gid] = { ...glyphs[mt.gid], contours: sets[defaultIndex].map(c => c.map(p => ({ x: Math.round(p.x), y: Math.round(p.y), on: p.on }))) };
      values = sets.map((cs, m) => [...cs.flatMap(c => c.flatMap(p => [Math.round(p.x), Math.round(p.y)])), 0, 0, gs[m].advance, 0, 0, 0, 0, 0]);
    }
    const deltas = model.getDeltas(values).slice(1); // the first is the default itself
    const tuples = deltas.map((d, k) => ({ ...tupleShapes[k + 1], x: d.filter((_, i) => i % 2 === 0), y: d.filter((_, i) => i % 2 === 1) }));
    glyphs[mt.gid].vars = encodeGlyphVariations(tuples);
  });

  // names: axes, instances, STAT values
  let names = base.names;
  const fam = family || familyName(base);
  let id = nextNameID(names);
  const named = new Map();
  // an italic font is the italic of its family, beside the upright one
  const usual = base.os2.fsSelection & 1 && !tags.some(t => t === 'ital' || t === 'slnt') ? 'Italic' : 'Regular';
  const nameFor = (text) => {
    if (text === usual) return 2;
    if (!named.has(text)) { names = setName(names, id, text); named.set(text, id++); }
    return named.get(text);
  };
  const fvarAxes = axes.map(a => ({ tag: a.tag, min: a.min, default: a.default, max: a.max, nameID: nameFor(a.name || AXIS_NAMES[a.tag] || a.tag) }));
  const fvarInstances = instances.map(inst => ({ nameID: nameFor(inst.name), location: inst.location, psNameID: nameFor(psName(fam, inst.name)) }));
  const statAxes = axes.map(a => {
    const stops = [...new Set(instances.map(i => i.location[a.tag] ?? a.default))].sort((x, y) => x - y);
    return {
      tag: a.tag, nameID: fvarAxes.find(f => f.tag === a.tag).nameID,
      values: stops.map(v => {
        const text = a.tag === 'wght' ? weightName(v) || String(v) : a.tag === 'wdth' ? widthName(v) || String(v) : a.tag === 'ital' && v === 1 ? 'Italic' : a.tag === 'ital' && v === 0 ? 'Roman' : String(v);
        // apps leave an elidable name out, so of weights and widths only the normal one is
        const elidable = v === a.default && (!['wght', 'wdth'].includes(a.tag) || text === 'Regular' || text === 'Normal');
        return { value: v, nameID: elidable && (text === 'Regular' || text === 'Normal') ? nameFor('Regular') : nameFor(text), elidable };
      }),
    };
  });
  const defStyle = styleName(base);
  names = setName(names, 1, fam); names = setName(names, 2, usual);
  names = setName(names, 16, ''); names = setName(names, 17, '');
  names = setName(names, 4, defStyle === 'Regular' ? fam : `${fam} ${defStyle}`);
  names = setName(names, 6, psName(fam, defStyle));
  names = setName(names, 25, psName(fam));
  names = setName(names, 3, uniqueName(base, psName(fam, defStyle))); // (that of the default font belongs to that font)

  const raw = { ...base.raw };
  ['fvar', 'gvar', 'avar', 'STAT', 'HVAR', 'MVAR', 'cvar', 'hdmx', 'LTSH', 'VDMX', 'DSIG', ...HINTS].forEach(t => delete raw[t]);
  raw.fvar = writeFvar(fvarAxes, fvarInstances);
  raw.STAT = writeStat(statAxes);
  // line spacing and other font-wide metrics that differ between masters
  const mvar = buildMvar(projects, model, tags);
  if (mvar) raw.MVAR = mvar;
  // how style values map to the design (HVAR comes from the outlines when the font is written)
  const avarBytes = buildAvar(axes, avar, normalize);
  if (avarBytes) raw.avar = avarBytes;
  // kerning and mark positions per master
  report.layout = { kerning: 0, anchors: 0, skipped: [] };
  if (layout && projects.length > 1) {
    // (`layoutAt`: only these masters have kerning and marks of their own to say; the others lie between them)
    const at = layoutAt || projects.map((_, i) => i); const some = (l) => at.map(i => l[i]);
    const lay = buildVariableLayout(some(layouts || projects), at.indexOf(defaultIndex), layoutAt ? new VariationModel(some(norm), tags) : model, tags, new Set(base.glyphs.filter((g, i) => !report.matches[i]).map(g => g.name)));
    if (lay.GPOS) raw.GPOS = lay.GPOS;
    if (lay.GDEF) raw.GDEF = lay.GDEF;
    report.layout = lay.report;
  }

  // the styles are in the tables now: masters kept beside them would be changed without the font changing
  const { axes: _a, masters: _m, mainMaster: _n, styles: _s, ...design } = base.design || {};
  glyphs.forEach((g, i) => { if (g.meta?.masters) { const { masters: _, ...meta } = g.meta; glyphs[i] = { ...g, meta: Object.keys(meta).length ? meta : undefined }; } });
  const project = { ...base, ...(base.design && { design }), glyphs, names, raw, gvarInfo: { axisCount: axes.length, shared: [] }, source: 'glyf' };
  return { project, report };
};

/** Name IDs above 255 that something else than the axes uses: stylistic sets, character variants, size and palettes. */
const namesInUse = (raw) => {
  const ids = new Set();
  ['GSUB', 'GPOS'].forEach(t => readLayout(raw[t], t).features.forEach(({ tag, params }) => {
    if (!params) return;
    const v = new DataView(params.buffer, params.byteOffset, params.byteLength);
    if (tag.startsWith('ss')) ids.add(v.getUint16(2));
    else if (tag === 'size') ids.add(v.getUint16(4));
    else { [2, 4, 6].forEach(at => ids.add(v.getUint16(at))); for (let i = 0; i < v.getUint16(8); i++) ids.add(v.getUint16(10) + i); }
  }));
  const cpal = raw.CPAL;
  if (cpal?.length >= 12) {
    const v = new DataView(cpal.buffer, cpal.byteOffset, cpal.byteLength); const at = 12 + v.getUint16(4) * 2;
    if (v.getUint16(0) >= 1 && at + 12 <= cpal.length) [[v.getUint32(at + 4), v.getUint16(4)], [v.getUint32(at + 8), v.getUint16(2)]].forEach(([off, n]) => { if (off) for (let i = 0; i < n && off + i * 2 + 2 <= cpal.length; i++) ids.add(v.getUint16(off + i * 2)); });
  }
  return ids;
};

/**
 * Names, classes and flags for one static instance (after HarfBuzz has pinned the axes).
 * @param {object} p  the instance as a project
 * @param {{ varies?: boolean }} [opts] varies: some axes are left, so what belongs to them stays
 */
export const nameInstance = (p, family, style, location, { varies = false } = {}) => {
  const { names: styled, bold, italic } = familyNames(family, style);
  const used = varies ? null : namesInUse(withoutDamaged(p).raw);
  let names = varies ? p.names : p.names.filter(r => r.nameID < 256 || r.nameID > 32767 || used.has(r.nameID));
  Object.entries({ ...styled, 3: uniqueName(p, styled[6]), ...(!varies && { 25: '' }) }).forEach(([nid, v]) => { names = setName(names, Number(nid), v); });
  const FS_ITALIC = 1; const FS_BOLD = 32; const FS_REGULAR = 64;
  let sel = p.os2.fsSelection & ~(FS_ITALIC | FS_BOLD | FS_REGULAR);
  if (italic) sel |= FS_ITALIC; if (bold) sel |= FS_BOLD; if (!italic && !bold) sel |= FS_REGULAR;
  const os2 = { ...p.os2, fsSelection: sel };
  if (location.wght !== undefined) os2.usWeightClass = Math.max(1, Math.min(1000, Math.round(location.wght)));
  if (location.wdth !== undefined) os2.usWidthClass = widthClassOf(location.wdth);
  const head = { ...p.head, macStyle: (bold ? 1 : 0) | (italic ? 2 : 0) };
  if (varies) return { ...p, names, os2, head };
  const raw = { ...p.raw };
  ['fvar', 'gvar', 'avar', 'STAT', 'HVAR', 'MVAR', 'cvar'].forEach(t => delete raw[t]);
  return { ...p, names, os2, raw, gvarInfo: null, head, glyphs: p.glyphs.map(g => ({ ...g, vars: null })) };
};

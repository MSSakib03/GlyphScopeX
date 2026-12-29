// Effects and batch actions for the Actions dialog (FontLab Actions, FontForge Element menu):
// each takes a glyph's contours and settings and returns new contours. Applying keeps the
// glyph's side bearings, so the spacing stays as it was.

import { evalMath } from '../../editor/numberMath';
import { boundsOfContours, exactBounds, correctDirections, transformContours, makeMatrix, multiply, IDENTITY } from './outline';
import { offsetOutline, strokeContours, combine, removeOverlaps, joinedOutline, pathOpsReady } from './pathops';
import { addExtrema, cleanUp, harmonize, roundPoints, lineHits, toSegments, splitAny } from './contourOps';
import { fixOutline, OUTLINE_CHECK_IDS } from './outlineChecks';
import { editedWidth, setOutline, replaceGlyphs, decompose, transformGlyphs, setSpacing } from './edits';
import { inkBounds, resolveContours } from './project';
import { hasMasters, joinInMasters } from './masters';
import { followingLayers } from './color';
import { keepLean, keepLinks } from './conjunctBuilder';
import { shippedContours } from './layerOps';
import { inOneLayer } from './layers';
import { holesIn, turnInMasters, wrongWay } from './tidyMasters';

const r = Math.round;

/** Rounded corners where two straight lines meet (radius > 0), leaving curves as they are. */
export const roundCorners = (contours, radius) => contours.map((c) => {
  if (radius <= 0 || c.length < 3) return c;
  const n = c.length;
  const out = [];
  c.forEach((p, i) => {
    const a = c[(i - 1 + n) % n]; const b = c[(i + 1) % n];
    if (!p.on || !a.on || !b.on) { out.push(p); return; }
    const la = Math.hypot(a.x - p.x, a.y - p.y); const lb = Math.hypot(b.x - p.x, b.y - p.y);
    // straight-through points (no corner) stay
    const cross = (a.x - p.x) * (b.y - p.y) - (a.y - p.y) * (b.x - p.x);
    if (Math.abs(cross) < 1e-6 * la * lb) { out.push(p); return; }
    const k = Math.min(radius, la / 2, lb / 2);
    if (k < 1) { out.push(p); return; }
    out.push({ x: r(p.x + ((a.x - p.x) * k) / la), y: r(p.y + ((a.y - p.y) * k) / la), on: true });
    out.push({ x: p.x, y: p.y, on: false });
    out.push({ x: r(p.x + ((b.x - p.x) * k) / lb), y: r(p.y + ((b.y - p.y) * k) / lb), on: true });
  });
  return out;
});

/** The usual thickness of the upright strokes: crossings of a line across the middle, in pairs. */
export const stemWidth = (contours, b = boundsOfContours(contours)) => {
  if (!b) return 0;
  const ws = [];
  [0.35, 0.5, 0.65].forEach((f) => {
    const y = b.yMin + (b.yMax - b.yMin) * f;
    const hits = lineHits(contours, { x: b.xMin - 10, y }, { x: b.xMax + 10, y }).map(h => h.x).sort((a, c) => a - c);
    for (let i = 0; i + 1 < hits.length; i += 2) ws.push(hits[i + 1] - hits[i]);
  });
  if (!ws.length) return 0;
  ws.sort((a, c) => a - c);
  return ws[Math.floor(ws.length / 2)];
};

/** A seeded random number, so the same settings give the same result. */
const rng = (seed) => { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 100000) / 100000; }; };

/** Move every point by up to `amount` units, for a hand-made, uneven look. */
export const roughen = (contours, amount, seed = 7) => {
  const rand = rng(seed);
  return contours.map(c => c.map(p => ({ ...p, x: r(p.x + (rand() * 2 - 1) * amount), y: r(p.y + (rand() * 2 - 1) * amount) })));
};

/**
 * What the outline passes over on its way to (dx, dy): the edges facing one way together, so a
 * straight side gives one four-sided shape. All run the same way round, so none cuts into another.
 */
const sweep = (contours, dx, dy) => contours.flatMap((c) => {
  const k = (a, b) => (b.x - a.x) * dy - (b.y - a.y) * dx;
  // where a curve runs along the move it turns from one side to the other
  const turns = ({ kind, P }) => {
    if (kind === 'line') return [];
    const a = k(P[0], P[1]); const b = k(P[1], P[2]);
    if (kind === 'quad') return [a / (a - b)];
    const e = k(P[2], P[3]); const q = a - 2 * b + e; const h = b - a;
    if (Math.abs(q) < 1e-9) return [-a / (2 * h)];
    const d = h * h - q * a;
    return d < 0 ? [] : [(-h + Math.sqrt(d)) / q, (-h - Math.sqrt(d)) / q];
  };
  const parts = toSegments(c).flatMap(s => splitAny(s, turns(s).filter(t => t > 0.001 && t < 0.999)))
    .map(s => ({ ...s, side: Math.sign(k(s.P[0], s.P[s.P.length - 1])) }));
  const first = Math.max(0, parts.findIndex((s, i) => s.side !== parts[(i - 1 + parts.length) % parts.length].side));
  const chains = [];
  [...parts.slice(first), ...parts.slice(0, first)].forEach((s, i, all) => { if (i && all[i - 1].side === s.side) chains[chains.length - 1].push(s); else chains.push([s]); });
  return chains.filter(ch => ch[0].side).map((ch) => {
    const there = ch.flatMap(({ kind, P }) => P.slice(0, -1).map((p, i) => ({ x: p.x, y: p.y, on: i === 0, ...(i && kind === 'cubic' ? { cubic: true } : {}) })));
    const end = ch[ch.length - 1].P; there.push({ x: end[end.length - 1].x, y: end[end.length - 1].y, on: true });
    const shape = [...there, ...there.map(p => ({ ...p, x: p.x + dx, y: p.y + dy })).reverse()];
    return ch[0].side > 0 ? shape : shape.reverse();
  });
});

/** The effects that make a letter's whole outline anew, whatever it was drawn in. */
const WHOLE = new Set(['weight', 'outline', 'shadow', 'condense']);

/** The actions, by group. Each has settings (with defaults) and `run(contours, settings, ctx)`. */
export const ACTIONS = [
  { id: 'weight', group: 'Effects', label: 'Bolder or lighter', help: 'Adds (or takes away) the same amount all round each stroke. Keep the height pulls the top and bottom back to where they were.', needsPathOps: true,
    settings: [{ key: 'amount', label: 'Amount (units per side, minus for lighter)', value: 10 }, { key: 'keepHeight', label: 'Keep the height', value: true, type: 'bool' }],
    run: (cs, s) => {
      const out = offsetOutline(cs, Number(s.amount) || 0);
      if (!s.keepHeight) return out;
      const a = boundsOfContours(cs); const b = boundsOfContours(out);
      if (!a || !b || b.yMax === b.yMin) return out;
      const k = (a.yMax - a.yMin) / (b.yMax - b.yMin);
      return transformContours(out, [1, 0, 0, k, 0, a.yMin - b.yMin * k]).map(c => c.map(p => ({ ...p, x: r(p.x), y: r(p.y) })));
    } },
  { id: 'outline', group: 'Effects', label: 'Outline (hollow letters)', help: 'Draws a line of this width along the outline and leaves the inside empty.', needsPathOps: true,
    settings: [{ key: 'width', label: 'Line width (units)', value: 24 }],
    run: (cs, s) => strokeContours(joinedOutline(cs), Math.max(1, Number(s.width) || 1)) }, // (round the letter, not round each of its strokes)
  { id: 'shadow', group: 'Effects', label: 'Shadow', help: 'Adds a solid copy of the letter, moved by the amounts below, behind it.', needsPathOps: true,
    settings: [{ key: 'dx', label: 'Across (units)', value: 30 }, { key: 'dy', label: 'Down (units)', value: 30 }, { key: 'solid', label: 'Fill the gap (extrude)', value: true, type: 'bool' }],
    run: (cs, s) => {
      const dx = Number(s.dx) || 0; const dy = -(Number(s.dy) || 0);
      if (!dx && !dy) return cs;
      const both = combine(cs, cs.map(c => c.map(p => ({ ...p, x: r(p.x + dx), y: r(p.y + dy) }))), 'union');
      return s.solid ? combine(both, sweep(cs, dx, dy), 'union') : both;
    } },
  { id: 'condense', group: 'Effects', label: 'Condense or extend, keeping stems', help: 'Makes the glyphs narrower or wider and then puts back the weight of their upright strokes, which plain scaling thins or thickens.', needsPathOps: true,
    settings: [{ key: 'width', label: 'Width (%)', value: 90, min: 1 }, { key: 'keepStems', label: 'Keep the stems as thick as they were', value: true, type: 'bool' }],
    run: (cs, s) => {
      const k = (Number(s.width) || 100) / 100;
      const b = boundsOfContours(cs);
      if (!b || k === 1) return cs;
      let out = transformContours(cs, [k, 0, 0, 1, b.xMin * (1 - k), 0]).map(c => c.map(p => ({ ...p, x: r(p.x), y: r(p.y) })));
      if (!s.keepStems) return out;
      const stem = stemWidth(cs, b);
      if (!stem) return out;
      out = offsetOutline(out, (stem * (1 - k)) / 2);
      const nb = boundsOfContours(out);
      const ky = (b.yMax - b.yMin) / ((nb.yMax - nb.yMin) || 1);
      return transformContours(out, [1, 0, 0, ky, 0, b.yMin - nb.yMin * ky]).map(c => c.map(p => ({ ...p, x: r(p.x), y: r(p.y) })));
    } },
  { id: 'round', group: 'Effects', label: 'Round corners', help: 'Rounds every corner where two straight lines meet. Curves stay as they are.',
    settings: [{ key: 'radius', label: 'Radius (units)', value: 20 }],
    run: (cs, s) => roundCorners(cs, Number(s.radius) || 0) },
  { id: 'roughen', group: 'Effects', label: 'Roughen', help: 'Moves every point a little, at random, for an uneven, hand-made look.',
    settings: [{ key: 'amount', label: 'Up to (units)', value: 6 }, { key: 'seed', label: 'Variation', value: 7 }],
    run: (cs, s) => roughen(cs, Number(s.amount) || 0, Number(s.seed) || 7) },
  { id: 'overlaps', group: 'Contours', label: 'Remove overlaps', help: 'Joins overlapping shapes into one outline.', needsPathOps: true, run: (cs) => removeOverlaps(cs) },
  { id: 'extrema', group: 'Contours', label: 'Add points at extremes', run: (cs) => addExtrema(cs).contours },
  { id: 'cleanup', group: 'Contours', label: 'Clean up points', help: 'Removes points that change nothing.', run: (cs) => cleanUp(cs).contours },
  { id: 'harmonize', group: 'Contours', label: 'Harmonize curves', help: 'Smooths the join at smooth points between curves (cubic outlines).', run: (cs) => harmonize(cs).contours },
  { id: 'directions', group: 'Contours', label: 'Fix contour directions', run: (cs) => correctDirections(cs) },
  { id: 'roundpts', group: 'Contours', label: 'Round coordinates to whole units', run: (cs) => roundPoints(cs) },
  { id: 'problems', group: 'Contours', label: 'Fix outline problems', help: 'Every fix from Problems: extremes, close points, near-straight lines, flat curves, kinks, tiny contours.',
    run: (cs) => ['tiny', 'close', 'flat', 'straight', 'kink', 'extrema'].filter(k => OUTLINE_CHECK_IDS.includes(k)).reduce((acc, k) => fixOutline(acc, k), cs) },
  { id: 'slant', group: 'Transform', label: 'Slant (oblique)', kind: 'glyph',
    settings: [{ key: 'angle', label: 'Angle (degrees, to the right)', value: 10 }] },
  { id: 'scale', group: 'Transform', label: 'Scale', kind: 'glyph',
    settings: [{ key: 'x', label: 'Across (%)', value: 100, notZero: true }, { key: 'y', label: 'Up (%)', value: 100, notZero: true }] },
  { id: 'width', group: 'Metrics', label: 'Set the width', kind: 'glyph',
    settings: [{ key: 'width', label: 'Width (units)', value: 600 }, { key: 'centre', label: 'Centre the drawing in it', value: true, type: 'bool' }] },
  { id: 'xheight', group: 'Metrics', label: 'Change the x-height', help: 'Moves everything above half the old x-height up or down so its top sits at the new one; the lower half and the baseline stay. Stems keep their width. Use it on lowercase letters.',
    settings: [{ key: 'from', label: 'Now (units)', value: 500 }, { key: 'to', label: 'New (units)', value: 520 }],
    run: (cs, s) => moveHeight(cs, Number(s.from) || 0, Number(s.to) || 0) },
  { id: 'sides', group: 'Metrics', label: 'Set the side bearings', kind: 'glyph', settings: [{ key: 'lsb', label: 'Left (units, empty keeps it)', value: '', optional: true }, { key: 'rsb', label: 'Right (units, empty keeps it)', value: '', optional: true }] },
];

/** Stretch only the upper part of an outline: points above half of `from` move by up to to−from. */
export const moveHeight = (contours, from, to) => {
  if (!(from > 0) || from === to) return contours;
  const d = to - from; const half = from / 2;
  return contours.map(c => c.map((pt) => {
    if (pt.y <= half) return pt;
    const k = Math.min(1, (pt.y - half) / (from - half));
    return { ...pt, y: Math.round(pt.y + d * k) };
  }));
};

export const actionById = (id) => ACTIONS.find(a => a.id === id);
export const defaultsOf = (a) => Object.fromEntries((a.settings || []).map(s => [s.key, s.value]));

const blank = (v) => v === undefined || v === null || String(v).trim() === '';
/** A typed setting as a number: 40, 40,5, -3 or 80 %. */
const toNumber = (v) => (typeof v === 'number' ? v : evalMath(String(v).replace(/,/g, '.').replace(/%\s*$/, '')));
/** Whether a setting's value can be used as it is typed. */
export const settingOk = (s, v) => {
  if (s.type === 'bool') return true;
  if (blank(v)) return !!s.optional;
  const n = toNumber(v);
  return Number.isFinite(n) && !(s.notZero && n === 0) && !(s.min !== undefined && n < s.min);
};
/** The settings with their numbers read, or null when one of them is no number. */
const readSettings = (a, settings) => {
  const all = { ...defaultsOf(a), ...settings }; const list = a.settings || [];
  if (!list.every(s => settingOk(s, all[s.key]))) return null;
  list.forEach((s) => { if (s.type !== 'bool') all[s.key] = blank(all[s.key]) ? undefined : toNumber(all[s.key]); });
  return all;
};

/** Whether an action can run now (the PathKit ones need it loaded). */
export const actionReady = (a) => !a.needsPathOps || pathOpsReady();

const sameContours = (a, b) => a === b || (a.length === b.length && a.every((c, i) => c.length === b[i].length && c.every((pt, k) => { const o = b[i][k]; return pt.x === o.x && pt.y === o.y && !!pt.on === !!o.on && !!pt.cubic === !!o.cubic && !!pt.smooth === !!o.smooth; })));
const PART = ['glyph', 'a', 'b', 'c', 'd', 'dx', 'dy'];
const sameParts = (a = [], b = []) => a === b || (a.length === b.length && a.every((c, i) => PART.every(k => c[k] === b[i][k])));

/**
 * Apply an action to glyphs; a setting that is no number changes nothing. Every glyph is made from
 * the project as it came in, so one built from others in the run doesn't get the action twice.
 * Composites are made plain outlines for outline actions, unless the outline stays as it was.
 * Conjuncts keep the link to their letters where they can be built from them as they are now; `cut` counts
 * those that can't (letters made hollow, a conjunct changed by itself).
 * Returns { project, changed, failed, cut? }.
 */
export const runAction = (p, action, settings, gids) => {
  const s = readSettings(action, settings);
  const changes = new Map(); const failed = []; let changed = null;
  if (!s) return { project: p, changed: [], failed };
  // colour layers whose letter is in the run too are made again from what that becomes (followColours), not changed by themselves
  const layers = followingLayers(p, gids); const live = gids.filter(gid => p.glyphs[gid] && !p.glyphs[gid].removed && !layers.has(gid));
  if (action.id === 'overlaps' && (hasMasters(p) || live.some(gid => p.glyphs[gid].meta?.layers))) { // in every master at once, so that the glyph still varies, and beside the layers that are cut out
    try {
      const res = joinInMasters(live.reduce((q, gid) => (q.glyphs[gid].components?.length ? decompose(q, gid) : q), p), live);
      res.changed.forEach(gid => changes.set(gid, res.project.glyphs[gid])); failed.push(...res.left);
    } catch { failed.push(...live); }
  } else if (action.id === 'directions') { // in every master too, and only where the letter goes on showing the same
    const ready = live.reduce((q, gid) => { if (!q.glyphs[gid].components?.length) return q; const flat = decompose(q, gid); return wrongWay(flat.glyphs[gid], undefined, holesIn(p, p.glyphs[gid])).length ? flat : q; }, p);
    const q = turnInMasters(ready, live); live.forEach((gid) => { if (q.glyphs[gid] !== p.glyphs[gid]) changes.set(gid, q.glyphs[gid]); });
  } else if (action.kind === 'glyph') {
    const made = new Map(live.map(gid => [gid, glyphAction(p, gid, action.id, s)]).filter(([, m]) => m));
    made.forEach(({ g, m }, gid) => {
      const was = p.glyphs[gid];
      const next = !g.components?.length ? g : { ...g, components: g.components.map((c, i) => { const part = made.get(c.glyph); return part ? replaced(was.components[i], m, part.m) : c; }) };
      if (next.advance !== was.advance || !sameContours(next.contours, was.contours) || !sameParts(next.components, was.components)) changes.set(gid, next);
    });
    changed = [...changes.keys()];
    // letters outside the run that stand on one whose drawing moved sideways: their accents go along
    if (action.group === 'Metrics') p.glyphs.forEach((g, i) => {
      if (made.has(i) || g.removed || !g.components?.length) return;
      let on = i; for (let k = 0; k < 16 && on !== undefined && !made.has(on); k++) on = p.glyphs[on]?.components?.[0]?.glyph;
      const to = made.get(on)?.to; const next = to ? setSpacing(p, on, to).glyphs[i] : g;
      if (next !== g) changes.set(i, next);
    });
  } else live.forEach((gid) => {
    const g = p.glyphs[gid]; const built = !!g.components?.length;
    try {
      const q = built ? decompose(p, gid) : p; const drawn = q.glyphs[gid].contours;
      // an effect that goes round the letter takes it as the font has it: a layer cut out of another is cut out, one left out is left out
      const cs = WHOLE.has(action.id) && !built && g.meta?.layers ? shippedContours(g) : drawn; const flat = cs !== drawn;
      if (!cs.length) return;
      const next = action.run(cs, s);
      if (!next || next === cs) return;
      // thinned away to nothing: the letter stays as it was
      if (!next.length) { failed.push(gid); return; }
      const b0 = exactBounds(cs); const b1 = exactBounds(next);
      // keep the side bearings: the drawing starts where it did, the width grows or shrinks with it
      // (a mark takes no room before or after: it grows about its middle)
      const dx = g.advance ? r(b0.xMin - b1.xMin) : r((b0.xMin + b0.xMax - b1.xMin - b1.xMax) / 2);
      const moved = dx ? next.map(c => c.map(pt => ({ ...pt, x: pt.x + dx }))) : next;
      const advance = g.advance && Math.max(0, r(g.advance + (b1.xMax - b1.xMin) - (b0.xMax - b0.xMin)));
      if (advance === g.advance && sameContours(moved, cs)) return;
      const made = { ...setOutline(q, gid, { contours: moved }).glyphs[gid], advance };
      changes.set(gid, flat ? inOneLayer(made) : made); // (what the layers made together is one drawing now)
    } catch { failed.push(gid); }
  });
  let project = changes.size ? replaceGlyphs(p, changes) : p; const linked = (i) => { const c = project.glyphs[i].meta?.conjunct; return c && c.live !== false; };
  const tidy = action.group === 'Contours'; const by = { slant: { slant: Math.max(-60, Math.min(60, s.angle)) }, scale: { sx: s.x / 100, sy: s.y / 100 }, condense: { sx: (s.width || 100) / 100 }, weight: {} }[action.id];
  const ran = [...new Set([...changes.keys(), ...live])]; if (by?.slant !== undefined) project = keepLean(p, project, ran, by.slant); else if (tidy || by) project = keepLinks(p, project, ran, { tidy, ...by });
  const cut = [...changes.keys()].filter(i => linked(i) && project.glyphs[i].meta.conjunct === p.glyphs[i].meta?.conjunct && !['width', 'sides'].includes(action.id) && !sameContours(project.glyphs[i].contours, p.glyphs[i].contours)).length;
  return { project, changed: changed || [...changes.keys()], failed, ...(cut && { cut }) };
};

/** A part of a glyph that moves by `m`, when the part's own glyph has moved by `by` already: only what is left to do. */
const replaced = (c, m, by) => {
  const [a, b, cc, d, e, f] = by; const det = a * d - b * cc;
  const back = [d / det, -b / det, -cc / det, a / det, (cc * f - d * e) / det, (b * e - a * f) / det];
  const n = multiply(multiply(m, [c.a, c.b, c.c, c.d, c.dx || 0, c.dy || 0]), back);
  const [na, nb, nc, nd] = n.map(v => +v.toFixed(9));
  return { ...c, a: na, b: nb, c: nc, d: nd, dx: r(n[4]), dy: r(n[5]) };
};

/** One glyph after a Transform or Metrics action, and the matrix its drawing moved by; null when it has nothing to change. */
const glyphAction = (p, gid, id, s) => {
  const g = p.glyphs[gid];
  const b = inkBounds(p, gid);
  const spaced = (to) => ({ to, g: setSpacing(p, gid, to).glyphs[gid], m: [1, 0, 0, 1, to.lsb !== undefined && r(to.lsb) !== r(b.xMin) ? r(to.lsb - b.xMin) : 0, 0] });
  if (id === 'slant' || id === 'scale') {
    if (!b) return null;
    // a positive angle leans to the right, as in FontLab; near 90 degrees nothing is left of a letter
    const spec = id === 'slant' ? { skewX: Math.max(-60, Math.min(60, s.angle)), ox: 0, oy: 0 } : { sx: s.x / 100, sy: s.y / 100, ox: b.xMin, oy: 0 };
    const m = makeMatrix(spec);
    const made = transformGlyphs(p, [gid], spec, { keepSidebearings: true }).glyphs[gid];
    return { g: g.advance ? made : { ...made, advance: 0 }, m: multiply([1, 0, 0, 1, b.xMin - exactBounds(transformContours(resolveContours(p, gid), m)).xMin, 0], m) };
  }
  if (id === 'width') {
    const w = Math.max(0, r(s.width));
    if (!b || !s.centre) return { g: { ...g, advance: w, edited: editedWidth(g) }, m: IDENTITY };
    return spaced({ lsb: r((w - (b.xMax - b.xMin)) / 2), advance: w });
  }
  return !b || (s.lsb === undefined && s.rsb === undefined) ? null : spaced({ lsb: s.lsb, rsb: s.rsb });
};


// ---- action sets (FontLab "Actions" sets, saved and shared as JSON) ------------------------------

/** Run several actions one after the other, as one change. Steps are { id, settings }. */
export const runActionSet = (p, steps, gids) => {
  let q = p; const changed = new Set(); const failed = new Set(); const skipped = []; let cut = 0; const layers = followingLayers(p, gids); if (layers.size) gids = gids.filter(i => !layers.has(i)); // (told before the first step changes their letters)
  steps.forEach((step) => {
    const a = actionById(step.id);
    if (!a || !actionReady(a) || !readSettings(a, step.settings)) { skipped.push(step.id); return; }
    const res = runAction(q, a, step.settings, gids);
    q = res.project; cut = Math.max(cut, res.cut || 0); res.changed.forEach(g => changed.add(g)); res.failed.forEach(g => failed.add(g));
  });
  return { project: q, changed: [...changed], failed: [...failed], skipped, ...(cut && { cut }) };
};

const SETS_KEY = 'gsx.lab.actionSets';
const store0 = () => { try { return globalThis.localStorage || null; } catch { return null; } };
const cleanSteps = (steps) => (Array.isArray(steps) ? steps : []).filter(s => s && actionById(s.id)).map(s => ({ id: s.id, settings: s.settings && typeof s.settings === 'object' ? { ...s.settings } : {} }));

export const listActionSets = (store = store0()) => {
  try { const v = JSON.parse(store?.getItem(SETS_KEY) || '[]'); return Array.isArray(v) ? v.filter(x => x?.name).map(x => ({ name: String(x.name), steps: cleanSteps(x.steps) })) : []; } catch { return []; }
};
/** The list as stored, or null when the browser refused to keep it. */
const writeSets = (list, store) => { try { store.setItem(SETS_KEY, JSON.stringify(list)); return list; } catch { return null; } };
/** Save a set (one of the same name is replaced). Returns the sets, or null when they could not be stored. */
export const saveActionSet = (name, steps, store = store0()) => {
  const n = String(name || '').trim();
  if (!n || !steps?.length) return listActionSets(store);
  return writeSets([{ name: n, steps: cleanSteps(steps) }, ...listActionSets(store).filter(s => s.name !== n)], store);
};
export const removeActionSet = (name, store = store0()) => writeSets(listActionSets(store).filter(s => s.name !== name), store);

/** A set as a file to share, and back. Unknown actions are dropped. */
export const actionSetToJson = (set) => JSON.stringify({ glyphscopeActionSet: 1, name: set.name, steps: cleanSteps(set.steps) }, null, 2);
export const actionSetFromJson = (text) => {
  const v = JSON.parse(text);
  const steps = cleanSteps(v?.steps);
  if (!steps.length) throw new Error('This file has no actions this app knows.');
  return { name: String(v.name || 'Imported set'), steps };
};

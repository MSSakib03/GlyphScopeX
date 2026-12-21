// Effects and batch actions for the Actions dialog (FontLab Actions, FontForge Element menu):
// each takes a glyph's contours and settings and returns new contours. Applying keeps the
// glyph's side bearings, so the spacing stays as it was.

import { boundsOfContours, correctDirections, transformContours, makeMatrix } from './outline';
import { offsetOutline, strokeContours, combine, removeOverlaps, pathOpsReady } from './pathops';
import { addExtrema, cleanUp, harmonize, roundPoints, lineHits } from './contourOps';
import { fixOutline, OUTLINE_CHECK_IDS } from './outlineChecks';
import { setOutline, replaceGlyphs, decompose, transformGlyphs, setSpacing } from './edits';
import { glyphBounds } from './project';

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
    run: (cs, s) => strokeContours(cs, Math.max(1, Number(s.width) || 1)) },
  { id: 'shadow', group: 'Effects', label: 'Shadow', help: 'Adds a solid copy of the letter, moved by the amounts below, behind it.', needsPathOps: true,
    settings: [{ key: 'dx', label: 'Across (units)', value: 30 }, { key: 'dy', label: 'Down (units)', value: 30 }, { key: 'solid', label: 'Fill the gap (extrude)', value: true, type: 'bool' }],
    run: (cs, s) => {
      const dx = Number(s.dx) || 0; const dy = -(Number(s.dy) || 0);
      const steps = s.solid ? Math.max(1, Math.ceil(Math.hypot(dx, dy) / 6)) : 1;
      let acc = cs;
      for (let k = 1; k <= steps; k++) acc = combine(acc, transformContours(cs, makeMatrix({ dx: (dx * k) / steps, dy: (dy * k) / steps })).map(c => c.map(p => ({ ...p, x: r(p.x), y: r(p.y) }))), 'union');
      return acc;
    } },
  { id: 'condense', group: 'Effects', label: 'Condense or extend, keeping stems', help: 'Makes the glyphs narrower or wider and then puts back the weight of their upright strokes, which plain scaling thins or thickens.', needsPathOps: true,
    settings: [{ key: 'width', label: 'Width (%)', value: 90 }, { key: 'keepStems', label: 'Keep the stems as thick as they were', value: true, type: 'bool' }],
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
    settings: [{ key: 'x', label: 'Across (%)', value: 100 }, { key: 'y', label: 'Up (%)', value: 100 }] },
  { id: 'width', group: 'Metrics', label: 'Set the width', kind: 'glyph',
    settings: [{ key: 'width', label: 'Width (units)', value: 600 }, { key: 'centre', label: 'Centre the drawing in it', value: true, type: 'bool' }] },
  { id: 'xheight', group: 'Metrics', label: 'Change the x-height', help: 'Moves everything above half the old x-height up or down so its top sits at the new one; the lower half and the baseline stay. Stems keep their width. Use it on lowercase letters.',
    settings: [{ key: 'from', label: 'Now (units)', value: 500 }, { key: 'to', label: 'New (units)', value: 520 }],
    run: (cs, s) => moveHeight(cs, Number(s.from) || 0, Number(s.to) || 0) },
  { id: 'sides', group: 'Metrics', label: 'Set the side bearings', kind: 'glyph', settings: [{ key: 'lsb', label: 'Left (units, empty keeps it)', value: '' }, { key: 'rsb', label: 'Right (units, empty keeps it)', value: '' }] },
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

/** Whether an action can run now (the PathKit ones need it loaded). */
export const actionReady = (a) => !a.needsPathOps || pathOpsReady();

/** Apply an action to glyphs. Composites are made plain outlines first for outline actions. Returns { project, changed, failed }. */
export const runAction = (p, action, settings, gids) => {
  let q = p; const changed = []; const failed = [];
  gids.forEach((gid) => {
    const g = q.glyphs[gid];
    if (!g || g.removed) return;
    try {
      if (action.kind === 'glyph') {
        const before = q;
        q = glyphAction(q, gid, action.id, settings);
        if (q !== before) changed.push(gid);
        return;
      }
      if (!g.contours.length && !g.components?.length) return;
      if (g.components?.length) q = decompose(q, gid);
      const cs = q.glyphs[gid].contours;
      const next = action.run(cs, settings);
      if (!next || next === cs) return;
      const b0 = boundsOfContours(cs); const b1 = boundsOfContours(next);
      // keep the side bearings: the drawing starts where it did, the width grows or shrinks with it
      const dx = b0 && b1 ? b0.xMin - b1.xMin : 0;
      const moved = dx ? next.map(c => c.map(pt => ({ ...pt, x: pt.x + dx }))) : next;
      q = setOutline(q, gid, { contours: moved });
      if (b0 && b1) q = replaceGlyphs(q, new Map([[gid, { ...q.glyphs[gid], advance: Math.max(0, r(g.advance + (b1.xMax - b1.xMin) - (b0.xMax - b0.xMin))) }]]));
      changed.push(gid);
    } catch { failed.push(gid); }
  });
  return { project: q, changed, failed };
};

const glyphAction = (p, gid, id, s) => {
  const g = p.glyphs[gid];
  const b = glyphBounds(p, gid);
  if (id === 'slant' || id === 'scale') {
    if (!b) return p;
    // a positive angle leans to the right, as in FontLab
    const spec = id === 'slant' ? { skewX: Number(s.angle) || 0, ox: 0, oy: 0 } : { sx: (Number(s.x) || 100) / 100, sy: (Number(s.y) || 100) / 100, ox: b.xMin, oy: 0 };
    return transformGlyphs(p, [gid], spec, { keepSidebearings: true });
  }
  if (id === 'width') {
    const w = Math.max(0, Number(s.width) || 0);
    if (!b || !s.centre) return replaceGlyphs(p, new Map([[gid, { ...g, advance: w, edited: true }]]));
    const ink = b.xMax - b.xMin; const lsb = r((w - ink) / 2);
    return setSpacing(p, gid, { lsb, advance: w });
  }
  if (id === 'sides') {
    const lsb = s.lsb === '' || s.lsb === undefined ? undefined : Number(s.lsb);
    const rsb = s.rsb === '' || s.rsb === undefined ? undefined : Number(s.rsb);
    if (!b || (lsb === undefined && rsb === undefined)) return p;
    return setSpacing(p, gid, { lsb, rsb });
  }
  return p;
};


// ---- action sets (FontLab "Actions" sets, saved and shared as JSON) ------------------------------

/** Run several actions one after the other, as one change. Steps are { id, settings }. */
export const runActionSet = (p, steps, gids) => {
  let q = p; const changed = new Set(); const failed = new Set(); const skipped = [];
  steps.forEach((step) => {
    const a = actionById(step.id);
    if (!a || !actionReady(a)) { skipped.push(step.id); return; }
    const res = runAction(q, a, { ...defaultsOf(a), ...(step.settings || {}) }, gids);
    q = res.project; res.changed.forEach(g => changed.add(g)); res.failed.forEach(g => failed.add(g));
  });
  return { project: q, changed: [...changed], failed: [...failed], skipped };
};

const SETS_KEY = 'gsx.lab.actionSets';
const store0 = () => { try { return globalThis.localStorage || null; } catch { return null; } };
const cleanSteps = (steps) => (Array.isArray(steps) ? steps : []).filter(s => s && actionById(s.id)).map(s => ({ id: s.id, settings: s.settings && typeof s.settings === 'object' ? { ...s.settings } : {} }));

export const listActionSets = (store = store0()) => {
  try { const v = JSON.parse(store?.getItem(SETS_KEY) || '[]'); return Array.isArray(v) ? v.filter(x => x?.name).map(x => ({ name: String(x.name), steps: cleanSteps(x.steps) })) : []; } catch { return []; }
};
const writeSets = (list, store) => { try { store?.setItem(SETS_KEY, JSON.stringify(list)); } catch { /* keep what is there */ } return list; };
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

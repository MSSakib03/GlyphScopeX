// A headline style is a function of the drawing. The drawing is kept (`meta.headed.base`, and `meta.headed.masters[name].base`
// for each other master); what the glyph shows and the font gets is made from it. Whatever is built from letters is built
// from the drawings (`drawnOf`) and takes its style afterwards (`dress`), so a style never gets into a drawing. A change made to
// the shown outline goes to the drawing first (`followHeadline`).

import { breath, inOneGo } from './pieces';
import { metaOf, sourceOf } from './source';
import { combine, pathOpsReady } from './pathops';
import { exactBounds, makeMatrix, transformContours } from './outline';
import { carry, distanceTo } from './carry';
import { masterDrawnOut, mastersOf, sameShape } from './masters';
import { resolveContours } from './project';
import { inkOff, withCuts } from './conjunctBuilder';
import { followColours, followingLayers } from './color';
import { lateDesigns } from './lateDesigns';
import { bandIn, canHang, headlineIn } from './headline';
import { asInFont, keepKnown, knownOf, layersBack, layersChanged, layersToKeep, shownInOne, stillKnown } from './layersKept';
import { followLayersIn } from './layers';

const r = Math.round;
const whole = (cs) => cs.map(c => c.map(q => ({ ...q, x: r(q.x), y: r(q.y) })));
const shift = (cs, dx, dy) => (dx || dy ? cs.map(c => c.map(q => ({ ...q, x: q.x + dx, y: q.y + dy }))) : cs);
// An outline as a short text. (Until now it was a number, which stayed the same when a point moved by 1 across and 7 down: fonts saved with one are still known by it.)
const keyOf = (cs, dx = 0, dy = 0) => { let h = 2166136261; const mix = (n) => { h = Math.imul(h ^ (n & 0xFFFF), 16777619) >>> 0; }; (cs || []).forEach((c) => { mix(c.length); c.forEach((q) => { mix(r(q.x - dx)); mix(r(q.y - dy)); }); }); return h.toString(36); };
/** The same wherever the outline stands. */
const keyHere = (cs) => { const { x, y } = firstOf(cs); return keyOf(cs, x, y); };
const oldKeyOf = (cs, dx = 0, dy = 0) => { let h = 5381; (cs || []).forEach(c => c.forEach((q) => { h = (Math.imul(h, 33) ^ (r(q.x - dx) * 7 + r(q.y - dy))) >>> 0; })); return h; };

/** The first point of an outline (a damaged file can have an empty contour before it). */
const firstOf = (cs) => cs?.find(c => c.length)?.[0] || { x: 0, y: 0 };

// --- what is kept -------------------------------------------------------------------------------------

const keptIn = (g, name) => { const m = metaOf(g).headed; return name ? m?.masters?.[name] : m; };
const shownIn = (g, name) => (name ? metaOf(g).masters?.[name]?.contours : g.contours);
const baseOf = new WeakMap(); // shown outline → what was kept with it, and the drawing where it stands now
/** The drawing a glyph's headline style was made from (in another master: `name`), where the glyph stands now, or null: it has no style, or was drawn on by an older version. */
export const headedBase = (g, name = null) => {
  const m = keptIn(g, name); const cs = shownIn(g, name); if (!m?.base || !cs?.length) return null;
  const had = baseOf.get(cs); if (had && had.m === m) return had.base;
  const { x, y } = firstOf(cs); const dx = m.at ? x - m.at[0] : 0; const dy = m.at ? y - m.at[1] : 0; // (moved by its side bearings)
  const base = m.key === (typeof m.key === 'number' ? oldKeyOf : keyOf)(cs, dx, dy) ? stillKnown(m.base, shift(m.base, dx, dy)) : null; baseOf.set(cs, { m, base }); return base;
};
const kept = (base, made, own = false) => ({ base, key: keyOf(made), at: [firstOf(made).x, firstOf(made).y], ...(own && { own: true }) });
/** What is kept of a style with a glyph: `made`, drawn from `base`. */
export const headedMeta = ({ style, amount }, base, made) => ({ style, amount, ...kept(base, made) });
const anyHeaded = (p) => p.glyphs.some(g => g.meta?.headed);

// A letter with a style can be drawn on in a layer of its own: the layers that are seen then hold the contours shown, and a style has other contours than its drawing.
const inkIn = (recs) => (Array.isArray(recs) ? recs.filter(l => l?.kind === 'ink') : []);
/** Whether a letter with a style shows several drawing layers that hold what is shown (not the drawing's own, which are kept in its note). */
const layered = (g) => !g.meta?.headed?.layers && inkIn(g.meta?.layers).length > 1 && inkIn(g.meta.layers).reduce((n, l) => n + l.n, 0) === g.contours.length;
/** For the contours of a drawing the layers of what is shown: { recs, order: the numbers of its contours as the layers have them }. A contour is in the layer it shares most points with, else in the one it lies on. */
const layersUnder = (shown, recs, base) => {
  const ink = inkIn(recs); const twin = twinsIn(shown); const boxes = shown.map(c => exactBounds([c])); const layer = []; const first = []; let at = 0; ink.forEach((l, k) => { first.push(at); for (let i = 0; i < l.n; i++) layer.push(k); at += l.n; });
  const from = base.map((c) => {
    const n = new Map(); c.forEach((_, k) => { const t = twin(c, k); if (t) n.set(t[0], (n.get(t[0]) || 0) + 1); }); const best = [...n].sort((a, b) => b[1] - a[1])[0]; if (best) return best[0];
    const b = exactBounds([c]); let most = 0; let on = 0; if (b) boxes.forEach((w, i) => { const s = w ? Math.max(0, Math.min(b.xMax, w.xMax) - Math.max(b.xMin, w.xMin)) * Math.max(0, Math.min(b.yMax, w.yMax) - Math.max(b.yMin, w.yMin)) : 0; if (s > most) { most = s; on = i; } }); return on;
  });
  const runs = ink.map((_, k) => from.flatMap((i, j) => (layer[i] === k ? [j] : []))); let k = 0;
  return { order: runs.flat(), recs: recs.map((l) => { if (l?.kind !== 'ink') return l; const run = runs[k]; const out = { ...l, n: run.length }; ['hid', 'fix'].forEach((key) => { if (!l[key]) return; const those = run.flatMap((j, i) => (l[key].includes(from[j] - first[k]) ? [i] : [])); if (those.length) out[key] = those; else delete out[key]; }); k++; return out; }) };
};
const inOrder = (cs, order) => (cs.length !== order.length || order.every((j, i) => j === i) ? cs : order.map(j => cs[j]));
/**
 * New shapes drawn on a letter that shows a style and whose drawing has a layer that is cut out or left out: they stand on what is shown,
 * in the layer they were drawn in or in one of their own, and not in that other one (where they were cut out or left out themselves).
 * { rest, top: numbers of contours of `base`, recs: the layers of `top` }, or null when the layers of the drawing have a place for them.
 */
const drawnOver = (g, was, old, base, kept) => {
  if (base.length <= old.length) return null; const has = (cs, c) => cs.findIndex(o => o === c || (sameShape([o], [c]) && within([o], [c], 0)));
  const had = new Set(inkIn(was.meta?.layers).filter(l => l.n > 0).map(l => l.id)); const lot = inkIn(g.meta?.layers).flatMap(l => Array(l.n || 0).fill(had.has(l.id) ? null : l));
  const fresh = base.flatMap((c, j) => { if (has(old, c) >= 0 || has(was.contours, c) >= 0) return []; const k = has(g.contours, c); return k < 0 ? [] : [[j, lot[k] || null]]; }); if (fresh.length !== base.length - old.length) return null;
  const last = kept.at(-1); if (fresh.every(([, l]) => !l) && last.out !== false && (last.mode || 'add') === 'add') return null;
  const ids = new Set(kept.map(l => l.id)); const free = (id) => { let k = 1; let out = id; while (!out || ids.has(out)) out = `i${k++}`; ids.add(out); return out; }; const top = []; const recs = [];
  new Set(fresh.map(x => x[1])).forEach((l) => { const own = fresh.filter(x => x[1] === l).map(x => x[0]); top.push(...own); recs.push({ ...l, id: free(l?.id), kind: 'ink', n: own.length }); });
  const away = new Set(top); return { rest: base.flatMap((_, j) => (away.has(j) ? [] : [j])), top, recs };
};
const wayOf = (l) => `${l.out === false ? 'out' : 'in'} ${l.mode || 'add'}`;
/** The drawing `bare` of a letter `g` that shows several layers, with those layers in it. */
const withLayersOf = (g, bare) => {
  if (!layered(g) || sameShape(bare.contours, g.contours)) return bare; const { recs, order } = layersUnder(g.contours, g.meta.layers, bare.contours); const put = (cs) => inOrder(cs, order);
  const masters = bare.meta.masters && Object.fromEntries(Object.entries(bare.meta.masters).map(([n, m]) => { const contours = put(m.contours || []); return [n, contours === m.contours || !m.contours ? m : { ...m, contours }]; }));
  return { ...bare, contours: put(bare.contours), meta: { ...bare.meta, layers: recs, ...(masters && { masters }) } };
};

const bareGlyph = new WeakMap(); const bareMaster = new WeakMap();
const drawnGlyph = (g) => {
  if (!g.meta?.headed) return g; const had = bareGlyph.get(g); if (had) return had;
  const { headed: note, ...meta } = g.meta;
  if (note.layers && headedBase(g)) { // (the drawing has its layers again, where it stands now)
    const by = (at, cs) => (at && cs ? [firstOf(cs).x - at[0], firstOf(cs).y - at[1]] : [0, 0]);
    meta.layers = layersBack(meta.layers, note.layers, { '': by(note.at, g.contours), ...Object.fromEntries(Object.entries(note.masters || {}).map(([n, o]) => [n, by(o.at, g.meta.masters?.[n]?.contours)])) });
  }
  if (meta.masters) {
    meta.masters = Object.fromEntries(Object.entries(meta.masters).map(([n, m]) => {
      const base = headedBase(g, n); if (!base) return [n, m]; const last = bareMaster.get(m);
      const own = last?.contours === base ? last : { ...m, contours: base }; bareMaster.set(m, own); return [n, own];
    }));
  }
  const base = headedBase(g); const own = { ...g, contours: base || g.contours, ...(base && (g.vars || g.instructions ? null : knownOf(base))), meta: Object.keys(meta).length ? meta : undefined }; const out = base ? withLayersOf(g, own) : own; bareGlyph.set(g, out); return out;
};
const bareFonts = new WeakMap();
/** The font as it was drawn, in every master: no glyph has a headline style. */
export const drawnOf = (p) => {
  if (!bareFonts.has(p.glyphs)) bareFonts.set(p.glyphs, anyHeaded(p) ? p.glyphs.map(drawnGlyph) : p.glyphs);
  const glyphs = bareFonts.get(p.glyphs); return glyphs === p.glyphs ? p : { ...p, glyphs };
};
export const beforeHeadline = drawnOf;

// --- the style as a function --------------------------------------------------------------------------

const FAR = 1e5;
const box = (x0, y0, x1, y1) => [[x0, y0], [x0, y1], [x1, y1], [x1, y0]].map(([x, y]) => ({ x: r(x), y: r(y), on: true }));
/** What the main drawing decides: where the headline is free and where strokes meet it, how many waves, which cuts there are. */
const decide = (contours, advance, band, style) => {
  const h = headlineIn(contours, band); if (!h) return null;
  return {
    x0: h.x0, x1: h.x1, lo: h.lo - band.lo, hi: h.hi - band.hi, joinL: h.x0 <= 2, joinR: h.x1 >= advance - 2,
    free: h.free.map(([a, b]) => ({ a, b, l: a <= h.x0 + 1, r: b >= h.x1 - 1 })), tops: style === 'wavy' ? h.stems.filter(([a, b]) => !h.above((a + b) / 2)) : [],
  };
};
/** The shapes to cut away and to add, by the numbers of one master: `to` takes a place across from the main drawing to this one, `like` is the main one's own result. */
const shapesFor = (d, advance, band, { style, amount }, to = (x) => x, like = null) => {
  // a line that lies higher or lower as a whole is styled where it is; one that is only thicker or bent gets the line of its neighbours
  const by = Math.abs(d.lo - d.hi) <= 3 ? d.hi : 0; const { upm, thick } = band; const top = band.hi + by; const foot = band.lo + by; const lo = band.lo + Math.min(by, d.lo); const hi = band.hi + Math.max(by, d.hi); const pad = 3; const x0 = to(d.x0); const x1 = to(d.x1);
  const free = d.free.map(({ a, b, l, r: right }) => [to(a) - (l ? 40 : 0), to(b) + (right ? 40 : 0)]);
  if (style === 'none') return { cuts: free.map(([a, b]) => box(a, lo - pad, b, hi + pad)), adds: [] };
  if (style === 'broken') {
    const gap = (upm * amount) / 200; const ends = [[-1e4, gap], [advance - gap, 1e4]]; const at = [];
    const cuts = ends.flatMap(([from, till], e) => free.flatMap(([a, b], i) => { const s = Math.max(a, from); const f = Math.min(b, till); if (like ? !like.at.includes(`${e} ${i}`) : f <= s) return []; at.push(`${e} ${i}`); return [box(s, lo - pad, Math.max(f, s + 1), hi + pad)]; }));
    return { cuts, adds: [], at };
  }
  if (style === 'double') { const m = (foot + top) / 2; const g = (thick * amount) / 200; return { cuts: free.map(([a, b]) => box(a, m - g, b, m + g)), adds: [] }; }
  if (style === 'weight') { const till = top - (thick * amount) / 100; return amount > 100 ? { cuts: [], adds: [box(x0, till, x1, top)] } : { cuts: free.map(([a, b]) => box(a, lo - pad, b, till)), adds: [] }; }
  if (style !== 'wavy') return null;
  const mid = (foot + top) / 2; const amp = (thick * amount) / 100; const t = thick * 0.42; const w = Math.max(1, advance); const n = like?.n ?? Math.max(1, r(w / (thick * 4.2)));
  const from = d.joinL ? Math.min(x0, 0) : x0; const till = d.joinR ? Math.max(x1, advance) : x1; const steps = like?.steps ?? Math.max(8, Math.ceil(((till - from) / w) * n * 4)); const dx = (till - from) / steps;
  const y = (x) => mid + amp * Math.sin((x / w) * n * Math.PI * 2); const slope = (x) => ((amp * n * Math.PI * 2) / w) * Math.cos((x / w) * n * Math.PI * 2);
  const edge = (off, a0, dir) => { const s = []; for (let k = 0; k < steps; k++) { const a = a0 + dir * dx * k; const b = a + dir * dx; s.push({ x: a, y: y(a) + off, on: true }, { x: a + (dir * dx) / 3, y: y(a) + off + (dir * dx * slope(a)) / 3, on: false, cubic: true }, { x: b - (dir * dx) / 3, y: y(b) + off - (dir * dx * slope(b)) / 3, on: false, cubic: true }); } const end = a0 + dir * dx * steps; s.push({ x: end, y: y(end) + off, on: true }); return s; };
  // strokes that end in the headline end inside the wave
  const tops = d.tops.map(([p, q]) => { const a = to(p); const b = to(q); return box(a - 1, Math.min(y(a), y(b), y((a + b) / 2)), b + 1, hi + pad); });
  return { cuts: [...free.map(([a, b]) => box(a, lo - pad, b, hi + pad)), ...tops], adds: [whole([[...edge(t, from, 1), ...edge(-t, till, -1)]])[0]], n, steps };
};
/** Where a place across the headline of `from` is in `there`, a drawing with the same points. */
const acrossTo = (from, there, band) => {
  const by = new Map(); const reach = 2 * band.thick;
  from.forEach((c, i) => c.forEach((q, k) => { if (q.on && q.y > band.lo - reach && q.y < band.hi + reach) { const l = by.get(q.x) || by.set(q.x, []).get(q.x); l.push(there[i][k].x); } }));
  const at = [...by].map(([x, l]) => [x, l.reduce((a, b) => a + b, 0) / l.length]).sort((a, b) => a[0] - b[0]); for (let i = 1; i < at.length; i++) at[i][1] = Math.max(at[i][1], at[i - 1][1]);
  if (!at.length) return (x) => x;
  return (x) => {
    const i = at.findIndex(([v]) => v >= x); if (i < 0) return x + at[at.length - 1][1] - at[at.length - 1][0]; if (!i || at[i][0] === x) return x + at[i][1] - at[i][0];
    const [[a, A], [b, B]] = [at[i - 1], at[i]]; return A + ((B - A) * (x - a)) / (b - a);
  };
};
const turnedLean = (cs, deg, pivot) => (deg ? transformContours(cs, makeMatrix({ skewX: deg, ox: 0, oy: pivot })) : cs);
/** Without the shavings a cut leaves of a line that is not quite level, or has an uneven edge: thin pieces right above or below where it ran. What was there before stays. */
const swept = (out, was, { lo, hi, thick: t }) => out.filter((c) => { const b = exactBounds([c]); return !b || !((b.yMax <= lo + 1 && b.yMin > lo - t * 0.4) || (b.yMin >= hi - 1 && b.yMax < hi + t * 0.4)) || was.some((o) => { const w = exactBounds([o]); return w && ['xMin', 'xMax', 'yMin', 'yMax'].every(k => Math.abs(w[k] - b[k]) <= 1); }); });
const applied = (cs, { cuts, adds }, line = null) => { let out = cs; if (cuts.length) out = combine(out, cuts, 'difference'); if (cuts.length && line) out = swept(out, cs, line); if (adds.length) out = combine(out, adds, 'union'); return out; };

/** One drawing with its headline in another style, or null when it has none. Needs PathKit. `band` has the font's `upm`. */
export const restyleHeadline = (contours, advance, band, style, amount) => {
  const d = decide(contours, advance, band, style); const shapes = d && shapesFor(d, advance, band, { style, amount }); if (!shapes) return null;
  const out = applied(contours, shapes, style === 'double' ? null : { lo: band.lo + d.lo, hi: band.hi + d.hi, thick: band.thick }); return out?.length ? out : null;
};

/** How the letters of a font lean, for a style that is worked out upright: [degrees, the height that stays in place]. */
const leanOf = (p) => {
  const deg = sourceOf(p).settings?.slant ?? (Math.abs(p.post?.italicAngle || 0) >= 1 ? -p.post.italicAngle : 0); if (!deg) return [0, 0];
  const at = p.glyphs.find(g => !g.removed && g.meta?.conjunct?.pivot !== undefined)?.meta.conjunct.pivot; return [deg, at ?? (bandIn(p)?.hi || 0) / 2];
};
/** The style for the drawings of a project: `make(g, how, names)` gives { main, there: { name: outline } } of a drawn glyph, null for one without a headline. */
const styler = (p) => {
  const [deg, pivot] = leanOf(p); const band = (name) => { const b = bandIn(p, name); return b && { ...b, upm: p.upm }; }; const up = (cs) => turnedLean(cs, -deg, pivot); const down = (cs) => (deg ? whole(turnedLean(cs, deg, pivot)) : cs);
  const alone = (cs, advance, how, name) => { try { const b = band(name) || band(null); const out = b && restyleHeadline(up(cs), advance, b, how.style, how.amount); return out && down(out); } catch { return null; } };
  /** `ref`: the shown main outline when it is not simply made from the drawing. */
  const there = (g, how, names, ref) => {
    const out = {}; const own = names.filter(n => g.meta?.masters?.[n]?.contours.length); if (!own.length) return out;
    const b = band(null); const from = up(g.contours); let d = null; let one = null; if (ref && b) try { d = decide(from, g.advance, b, how.style); one = d && shapesFor(d, g.advance, b, how); } catch { d = null; }
    const twin = twinsIn(from);
    own.forEach((n) => {
      const m = g.meta.masters[n]; const bn = band(n) || b;
      // the main one has no headline the style fits on (it was made smaller, or moved): it is as drawn, so this one is too, or they would no longer fit
      if (!one && ref && sameShape(g.contours, m.contours) && sameShape(ref, g.contours)) { out[n] = m.contours; return; }
      if (!one || !sameShape(g.contours, m.contours)) { out[n] = alone(m.contours, m.advance, how, n); return; }
      const to = up(m.contours); const line = headlineIn(to, bn); const two = shapesFor(line ? { ...d, lo: line.lo - bn.lo, hi: line.hi - bn.hi } : d, m.advance, bn, how, acrossTo(from, to, b), one); const sky = box(-FAR, -FAR, FAR, FAR); const hole = (c) => [sky, c.slice().reverse()];
      // (what is cut away bounds the ink from outside: it runs the other way round, as a hole does)
      const got = carry(up(ref), [{ from, to }, ...one.cuts.map((c, i) => ({ from: hole(c), to: hole(two.cuts[i]) })), ...one.adds.map((c, i) => ({ from: [c], to: [two.adds[i]] }))]); const seen = up(ref);
      // points of the drawing that the style left alone are the drawing's own there too
      out[n] = down(got.map((c, i) => c.map((q, k) => { const t = twin(seen[i], k, 4); return t ? { ...q, x: to[t[0]][t[1]].x, y: to[t[0]][t[1]].y } : q; })));
    });
    return out;
  };
  const late = lateDesigns(p); const at = late && new Map(p.glyphs.map((g, i) => [g.name, i]).reverse());
  /** The letter before the designs that hollow it (lateDesigns.js), or null when it shows none: the style is put on that, and those designs on what it gives. */
  const before = (g) => late?.letter(at.get(g.name), g) || null;
  /** A drawn glyph with the style on: its main outline, null without a headline. */
  const make = (g, how) => { const e = before(g); if (!e) return alone(asInFont(g).contours, g.advance, how); const out = alone(e.contours, e.advance, how); return out && late.put(out, e.advance, g); };
  /** …and those of its other masters, as `there` gives them. `ref`: the main one as it is shown. */
  const others = (g, how, names, ref) => {
    const e = names.length ? before(g) : null; const mine = e ? names.filter(n => e.masters[n]) : []; const out = there(asInFont(g), how, names.filter(n => !mine.includes(n)), ref); if (!mine.length) return out;
    const seen = { ...g, contours: e.contours, advance: e.advance, meta: { masters: e.masters } }; const main = { from: { contours: alone(e.contours, e.advance, how) || e.contours, advance: e.advance }, out: ref }; const got = there(seen, how, mine, main.from.contours); mine.forEach((n) => { out[n] = late.put(got[n] || e.masters[n].contours, e.masters[n].advance, g, main); }); return out;
  };
  /** Before `make` and `others` of a letter under such designs: what takes long in them is made by the worker (pieces.js `asks`). */
  const ahead = function* (g, how, names) {
    if (!late) return; yield* late.ahead(at.get(g.name), g); const e = before(g); if (!e) return; yield; const main = alone(e.contours, e.advance, how); if (!main) return;
    const mine = names.filter(n => e.masters[n]); const got = mine.length ? there({ ...g, contours: e.contours, advance: e.advance, meta: { masters: e.masters } }, how, mine, main) : {};
    const job = late.ask(main, e.advance, g, mine.map(n => ({ name: n, contours: got[n] || e.masters[n].contours, advance: e.masters[n].advance }))); if (job) job.keep(yield job);
  };
  return { make, others, before, ahead, late: !!late };
};

/** A style on single letters of a drawn font, as `setHeadline` makes it, for a picture of it: (g, { style, amount }) → outline or null. `key`: what it depends on beside the letter. */
export const headlineTrial = (p) => { const tool = styler(p); const make = (g, how) => tool.make(g, how); make.key = JSON.stringify([bandIn(p), leanOf(p), p.upm]); make.ahead = (g, how) => tool.ahead(g, how, []); return make; };

// --- putting it on ------------------------------------------------------------------------------------

const ownMasters = (g) => Object.keys(g.meta?.masters || {});
/** A drawn glyph with a style on. `names`: the masters that have it, `main`: the shown outline when it is known, `own`: it was changed by hand. */
const styledGlyph = (tool, g, how, names, { main = null, own = false, recs = null } = {}) => {
  const seen = asInFont(g); const made = main || tool.make(g, how) || seen.contours; const there = tool.others(g, how, names, made); const layers = recs ? null : layersToKeep(g, made); const masters = g.meta?.masters && { ...g.meta.masters }; const at = {};
  names.forEach((n) => { const m = masters?.[n]; if (!m?.contours.length) return; const cs = there[n] || seen.meta.masters?.[n]?.contours || m.contours; masters[n] = { ...m, contours: cs }; bareMaster.set(masters[n], m); at[n] = kept(m.contours, cs); }); // (the drawing taken out again is the very one that went in)
  if (made !== g.contours) keepKnown(g); // (another outline: neither the points that vary nor the hinting are its own)
  return shownInOne({ ...g, contours: made, edited: true, ...(made !== g.contours && { vars: null, instructions: null }), meta: { ...g.meta, ...(recs && { layers: recs }), ...(masters && { masters }), headed: { style: how.style, amount: how.amount, ...kept(g.contours, made, own), ...(layers && { layers }), ...(Object.keys(at).length && { masters: at }) } } }, layers);
};
const layerNames = (p) => new Set(p.glyphs.flatMap(g => (g.removed ? [] : (g.meta?.colorLayers || []).flatMap(l => (l.made ? [l.glyph] : [])))));
const byName = new WeakMap();
const namesIn = (p) => { if (!byName.has(p.glyphs)) { const m = new Map(); p.glyphs.forEach((g, i) => { if (!g.removed && !m.has(g.name)) m.set(g.name, i); }); byName.set(p.glyphs, m); } return byName.get(p.glyphs); };
/** The glyph whose style one that is made from letters takes: the first letter of a conjunct (after a reph), or the letter another form belongs to. */
const donorOf = (p, g) => {
  const at = namesIn(p); const conj = g.meta?.conjunct; const find = (n) => { let x = p.glyphs[at.get(n)]; for (let k = 0; k < 4 && x?.components?.length; k++) x = p.glyphs[x.components[0].glyph]; return x; };
  if (conj) { const { parts, preset } = conj; const x = find((preset === 'reph' && parts.length > 1 ? parts[1] : parts[0])?.glyph); return x && x.name !== g.name ? x : null; }
  if (g.unicodes.length || !g.name.includes('.') || g.name.startsWith('.')) return null; return find(g.name.split('.')[0]) || null;
};
/** A glyph of parts as donorOf reads one that is made from letters: of its first part. */
const asOfParts = (p, g) => ({ ...g, meta: { conjunct: { parts: [{ glyph: p.glyphs[g.components[0].glyph]?.name }] } } });
/**
 * `made`, a project of drawings that came of `drawn` (= drawnOf(shown)), with the styles that `shown` has. A glyph that did not change
 * shows what it showed; one made from letters takes the style of its first letter.
 */
export const dress = (made, shown, drawn) => inOneGo(dressing(made, shown, drawn));
/** The same, giving way before each glyph that gets its style anew (pieces.js). */
export const dressing = function* (made, shown, drawn = drawnOf(shown)) {
  if (made === drawn || made.glyphs === drawn.glyphs) return made === drawn ? shown : { ...made, glyphs: shown.glyphs };
  if (!anyHeaded(shown)) return made;
  let tool = null; let layers = null; const get = () => (tool ||= styler(made)); let any = false;
  const one = function* (g, i) {
    const was = drawn.glyphs[i]; const seen = shown.glyphs[i]; if (g === was) return seen; any = true;
    const headed = seen?.meta?.headed; let how = headed; let from = seen;
    if (!headed) { // (a letter that was built from parts and is drawn out now has the style its parts had: theirs is not in its drawing)
      const out = !!was?.components?.length && !g.components?.length; if (!g.contours?.length || g.components?.length || (was && !out && (was.contours === g.contours || !g.meta?.conjunct))) return g; layers ||= layerNames(made);
      from = layers.has(g.name) ? null : donorOf(shown, out ? asOfParts(shown, { ...g, components: was.components }) : g); how = from?.meta?.headed; if (!how || !headedBase(from)) return g; }
    if (!g.contours?.length) return g.meta ? { ...g, meta: { ...g.meta, ...(headed && was?.contours === g.contours && { headed }) } } : g;
    if (headed && !headedBase(seen)) return was.contours === g.contours ? { ...g, meta: { ...g.meta, headed } } : g; // drawn on by an older version: it has no style
    // a master that came with this change takes the style too, one that was plain beside a style stays so
    const names = ownMasters(g).filter(n => (was?.meta?.masters?.[n] && headed ? !!headedBase(seen, n) : !from.meta.masters?.[n] || !!headedBase(from, n)));
    const cut = (x) => asInFont(x) !== x; const relaid = headed && g.meta?.layers !== was.meta?.layers && (cut(g) || cut(was)); // (a layer is cut out now, or no longer)
    const many = headed && layered(seen) && g.meta?.layers === was.meta?.layers; // (its layers hold what it shows)
    const same = headed && was.contours === g.contours && was.advance === g.advance && !relaid;
    if (same && names.every(n => g.meta.masters[n] === was.meta?.masters?.[n])) { const masters = g.meta?.masters && Object.fromEntries(Object.entries(g.meta.masters).map(([n, m]) => [n, m === was.meta?.masters?.[n] ? seen.meta.masters[n] : m])); const { layers: _, ...note } = trimmed(headed, names); const recs = many ? seen.meta.layers : null; const layers = recs ? null : layersToKeep(g, seen.contours); return shownInOne({ ...g, contours: seen.contours, vars: seen.vars, instructions: seen.instructions, meta: { ...g.meta, ...(recs && { layers: recs }), ...(masters && { masters }), headed: { ...note, ...(layers && { layers }) } } }, layers); }
    // the shown one that was changed by hand only moves along
    yield; const by = headed?.own && !same && !relaid && movedBy(was.contours, g.contours); const main = same && !(many && !headed.own && cut(g)) ? seen.contours : by ? shift(seen.contours, by.dx, by.dy) : null;
    if (!main && !tool) for (const n of [null, ...names]) { bandIn(made, n); yield; } // (the headline of new letters is looked for once: a step of its own)
    if (!main) yield* get().ahead(g, how, names);
    const out = styledGlyph(get(), g, how, names, { main, own: !!main && !!headed.own, recs: main && many ? seen.meta.layers : null });
    names.forEach((n) => { if (same && headed && g.meta.masters[n] === was.meta?.masters?.[n] && headedBase(seen, n)) { out.meta.masters[n] = seen.meta.masters[n]; out.meta.headed.masters[n] = headed.masters[n]; } });
    return out;
  };
  const glyphs = []; for (let i = 0; i < made.glyphs.length; i++) glyphs.push(yield* one(made.glyphs[i], i));
  return any ? { ...made, glyphs } : { ...made, glyphs: shown.glyphs };
};
const trimmed = (headed, names) => { if (!headed.masters || Object.keys(headed.masters).every(n => names.includes(n))) return headed; const { masters, ...rest } = headed; const left = Object.entries(masters).filter(([n]) => names.includes(n)); return { ...rest, ...(left.length && { masters: Object.fromEntries(left) }) }; };
/** Do something to a font as it is drawn: `fn` gets the drawings and gives a project; the styles are put on again. */
export const onDrawings = (p, fn) => { const d = drawnOf(p); if (d === p) return fn(p); const q = fn(d); return q === d ? p : dress(q, p, d); };
/** The same for tools that give { project, … }. */
export const toolOnDrawings = (p, fn) => { const d = drawnOf(p); if (d === p) return fn(p); const res = fn(d); return { ...res, project: res.project === d ? p : dress(res.project, p, d) }; };
/** The same for a tool that is a generator: it gives way between its steps. */
export const toolStepsOnDrawings = function* (p, fn) { const d = drawnOf(p); if (d === p) return yield* fn(p); const res = yield* fn(d); return { ...res, project: res.project === d ? p : dress(res.project, p, d) }; };

/**
 * Another style of the font (a Bold, an Italic) that `make` draws: from the drawings, and with the headline styles put on by the new
 * font's own headline, so that a letter corrected there goes on looking like its neighbours.
 */
export const styleFrom = async (p, make) => {
  const d = drawnOf(p); const from = { ...d, glyphs: d.glyphs.map((g) => { const { conjunct } = g.meta || {}; const own = conjunct && !g.removed ? withCuts(d, conjunct) : conjunct; return own === conjunct ? g : { ...g, meta: { ...g.meta, conjunct: own } }; }) };
  const res = await make(from); if (!res || d === p) return res; const { project } = res;
  // (for a preview only some glyphs were made: the headline is read from those)
  const made = { ...project, glyphs: project.glyphs.map((g, i) => (g.contours === from.glyphs[i]?.contours ? { ...g, removed: true } : g)) }; const tool = styler(bandIn(made) ? made : project);
  const glyphs = project.glyphs.slice(); let since = performance.now();
  for (let i = 0; i < glyphs.length; i++) {
    const g = glyphs[i]; const seen = p.glyphs[i]; if (!(seen?.meta?.headed && headedBase(seen) && g.contours?.length && !g.components?.length)) continue; glyphs[i] = styledGlyph(tool, g, seen.meta.headed, ownMasters(g));
    if (performance.now() - since > 12) { await breath(); since = performance.now(); } // the page goes on meanwhile
  }
  return { ...res, project: followColours(project, { ...project, glyphs }) };
};

/**
 * For giving glyphs a headline style a few at a time (null: every glyph): `put(gids)` gives [number, glyph] of those that change. All
 * are worked out from the font as it is at the start.
 */
export const headlineMaker = (p, { style, amount, gids = null }) => {
  const all = healed(p, gids && new Set(gids)); const d = drawnOf(all); if (style !== 'plain' && !bandIn(d)) return () => [];
  // a colour layer made from a glyph is no letter of its own: it is made again from what the glyph becomes (followColours); one changed by hand is not, and takes the style itself
  const layers = followingLayers(p); const hangs = canHang(new Map(p.glyphs.flatMap(g => (g.removed ? [] : [[g.name, g]])))); const tool = styler(d);
  const put = (some) => some.flatMap((gid) => {
    const g = all.glyphs[gid]; const bare = d.glyphs[gid]; if (!g || g.removed || !bare.contours?.length) return []; const plain = style === 'plain' || layers.has(gid) || !hangs(g);
    const main = plain ? null : tool.make(bare, { style, amount }); if (!main) return g.meta?.headed ? [[gid, { ...bare, edited: true }]] : [];
    return [[gid, styledGlyph(tool, bare, { style, amount }, ownMasters(bare), { main })]];
  });
  /** Before `put` of one letter: a generator that has what takes long made by the worker (pieces.js `asks`). */
  put.ahead = function* (gid) { const g = all.glyphs[gid]; const bare = d.glyphs[gid]; if (g && !g.removed && bare.contours?.length && style !== 'plain' && !layers.has(gid) && hangs(g)) yield* tool.ahead(bare, { style, amount }, ownMasters(bare)); };
  return put;
};
/** Give glyphs a headline style, in every master. @returns {{ project, changed: number }} */
export const setHeadline = (p, o) => {
  const done = headlineMaker(p, o)(o.gids || p.glyphs.map((_, i) => i)); if (!done.length) return { project: p, changed: 0 };
  const glyphs = p.glyphs.slice(); done.forEach(([i, g]) => { glyphs[i] = g; }); return { project: { ...p, glyphs }, changed: done.length };
};
/** The style most glyphs have now. */
export const headlineNow = (p) => { const n = new Map(); p.glyphs.forEach(g => { const m = metaOf(g).headed; if (m && !g.removed) n.set(m.style, (n.get(m.style) || 0) + 1); }); return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] || 'plain'; };

// --- a change of the shown outline, carried to the drawing --------------------------------------------

/** How far an outline was moved as a whole, or null when its shape changed. */
const movedBy = (a, b) => { if (!a.length || !b.length || !sameShape(a, b)) return null; const [u, v] = [firstOf(a), firstOf(b)]; const dx = v.x - u.x; const dy = v.y - u.y; return a.every((c, i) => c.every((q, k) => b[i][k].x - q.x === dx && b[i][k].y - q.y === dy)) ? { dx, dy } : null; };
const flags = (q) => (q.on ? 1 : 0) + (q.cubic ? 2 : 0);
const close = (a, b, by = 1) => flags(a) === flags(b) && Math.abs(a.x - b.x) <= by && Math.abs(a.y - b.y) <= by;
/** For the points of one outline the same point of another, by where it stands and what stands beside it: (contour, k) → [contour, point] or null. With `least` 4 one of its neighbours has to be the same too. */
const twinsIn = (cs) => {
  const at = new Map(); const spot = (x, y) => x * 1048576 + y; cs.forEach((c, i) => c.forEach((q, k) => { const key = spot(r(q.x), r(q.y)); const l = at.get(key); if (l) l.push([i, k]); else at.set(key, [[i, k]]); }));
  return (c, k, least = 0) => {
    const q = c[k]; const n = c.length; let best = null; let most = least - 1;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) at.get(spot(r(q.x) + dx, r(q.y) + dy))?.forEach(([i, j]) => {
      const o = cs[i]; if (!close(q, o[j])) return; const near = (a, b) => (close(a, b) ? 4 : 0); const [a, b, u, v] = [c[(k + n - 1) % n], c[(k + 1) % n], o[(j + o.length - 1) % o.length], o[(j + 1) % o.length]];
      const score = Math.max(near(a, u) + near(b, v), near(a, v) + near(b, u)) + 2 - Math.abs(dx) - Math.abs(dy); if (score > most) { most = score; best = [i, j]; }
    });
    return best;
  };
};
/** The one turn, stretch and shift that makes `b` of `a`, or null when there is none. */
const sameWay = (a, b) => {
  const A = a.flat(); const B = b.flat(); const n = A.length; if (n < 5) return null; const mean = (l, k) => l.reduce((s, q) => s + q[k], 0) / n; const [ax, ay, bx, by] = [mean(A, 'x'), mean(A, 'y'), mean(B, 'x'), mean(B, 'y')];
  let xx = 0; let xy = 0; let yy = 0; let xb = 0; let yb = 0; let xc = 0; let yc = 0; A.forEach((q, i) => { const x = q.x - ax; const y = q.y - ay; const X = B[i].x - bx; const Y = B[i].y - by; xx += x * x; xy += x * y; yy += y * y; xb += x * X; yb += y * X; xc += x * Y; yc += y * Y; });
  const det = xx * yy - xy * xy; if (!(det > 1)) return null; const m = [(yy * xb - xy * yb) / det, (yy * xc - xy * yc) / det, (xx * yb - xy * xb) / det, (xx * yc - xy * xc) / det]; m.push(bx - m[0] * ax - m[2] * ay, by - m[1] * ax - m[3] * ay);
  return A.every((q, i) => Math.abs(m[0] * q.x + m[2] * q.y + m[4] - B[i].x) <= 1.05 && Math.abs(m[1] * q.x + m[3] * q.y + m[5] - B[i].y) <= 1.05) ? m : null;
};
/** Points that only moved: the drawing's own points move as the same ones did, those of its headline with what stands there now. `loose`: a point the style made was moved by itself. */
const carryMoves = (S, T, B, { band, was, now }) => {
  const m = sameWay(S, T); if (m) return { base: whole(transformContours(B, m)), loose: false };
  const inB = twinsIn(B); const inS = twinsIn(S); const by = (i, k) => ({ x: T[i][k].x - S[i][k].x, y: T[i][k].y - S[i][k].y }); const mid = (band.lo + band.hi) / 2;
  const line = []; S.forEach((c, i) => c.forEach((q, k) => { if (!q.on || inB(c, k)) return; const a = c[(k + c.length - 1) % c.length]; const b = c[(k + 1) % c.length]; line.push({ x: q.x, y: q.y, top: b.x - a.x > 0, by: by(i, k) }); }));
  const alike = (l) => l.length > 0 && l.every(o => Math.abs(o.by.x - l[0].by.x) <= 1 && Math.abs(o.by.y - l[0].by.y) <= 1); const midOf = (l) => l.slice().sort((a, b) => a - b)[l.length >> 1]; const wavy = line.length > 7;
  const upper = S.flatMap((c, i) => c.flatMap((q, k) => (q.y > band.lo - band.thick * 1.5 ? [by(i, k).y] : []))); const lift = upper.length && upper.every(v => Math.abs(v - upper[0]) <= 1) ? upper[0] : null;
  const right = Math.max(...B.flat().map(q => q.x)); const wider = Math.abs(right - was) <= band.upm * 0.05 ? now - was : 0;
  /** A point of the headline that is not shown: it goes with the stroke that ends there, or with the line the style made in its place. */
  const inLine = (q) => {
    const here = line.filter(o => Math.abs(o.x - q.x) <= 3).sort((a, b) => Math.abs(a.y - q.y) - Math.abs(b.y - q.y))[0]; let run = null;
    if (wavy) { const l = line.filter(o => o.top === q.y >= mid).sort((a, b) => Math.abs(a.x - q.x) - Math.abs(b.x - q.x)).slice(0, 5); const c = l.length && { x: midOf(l.map(o => o.by.x)), y: midOf(l.map(o => o.by.y)) }; if (c && l.filter(o => Math.abs(o.by.x - c.x) <= 4 && Math.abs(o.by.y - c.y) <= 4).length >= Math.min(3, l.length)) run = c; }
    const x = here && (!wavy || Math.abs(here.x - q.x) <= 1.5) ? here.by.x : run?.x || (Math.abs(q.x - right) <= 3 ? wider : 0);
    return { x, y: lift ?? run?.y ?? 0 };
  };
  let off = null; let geo = null; const moves = B.map((c, i) => c.map((q, k) => {
    const s = inS(c, k); if (s) return by(...s); const [u, v] = [(k + c.length - 1) % c.length, (k + 1) % c.length].map(j => inS(c, j)).map(t => t && by(...t)); if (u && v && u.x === v.x && u.y === v.y) return u; off ||= distanceTo(S); if (off(q) <= 1.5) { geo ||= carry(B, [{ from: S, to: T }]); return { x: geo[i][k].x - q.x, y: geo[i][k].y - q.y }; }
    return q.y > band.lo - band.thick * 0.5 && q.y < band.hi + band.thick * 0.5 ? (q.on ? inLine(q) : null) : { x: 0, y: 0 };
  }));
  moves.forEach(l => l.forEach((v, k) => { if (v) return; const n = l.length; let a = k; let b = k; do a = (a + n - 1) % n; while (!l[a] && a !== k); do b = (b + 1) % n; while (!l[b] && b !== k); const [u, w] = [l[a] || { x: 0, y: 0 }, l[b] || { x: 0, y: 0 }]; l[k] = { x: (u.x + w.x) / 2, y: (u.y + w.y) / 2 }; }));
  const some = B.flatMap((c, i) => c.flatMap((q, k) => (Math.abs(moves[i][k].x) + Math.abs(moves[i][k].y) > 0.5 ? [{ x: q.x, by: moves[i][k] }] : [])));
  const loose = line.some(o => Math.abs(o.by.x) + Math.abs(o.by.y) > 0.5 && !some.some(b => Math.abs(b.x - o.x) <= band.thick * 1.5 && Math.abs(b.by.x - o.by.x) <= 4 && Math.abs(b.by.y - o.by.y) <= 4)) && !(alike(line) && some.length);
  if (!some.length) return { base: B, loose }; const went = (i, k) => ({ x: B[i][k].x + moves[i][k].x, y: B[i][k].y + moves[i][k].y });
  // (a place between two handles goes with the handles; only one that was moved by itself is a point of its own)
  return { base: B.map((c, i) => c.map((q, k) => { const [a, b] = [(k + c.length - 1) % c.length, (k + 1) % c.length]; const { x, y } = q.between && [a, b].some(j => moves[i][j].x || moves[i][j].y) ? midway(went(i, a), went(i, b)) : went(i, k); return { ...q, x: r(x), y: r(y) }; })), loose };
};
const exact = (a, b) => a.length === b.length && a.every((q, i) => close(q, b[i], 0) && !q.smooth === !b[i].smooth);
/** Whether a point lies on the straight line from `a` to `b`, or up to `past` beyond its ends (where the stroke runs into a wave). */
const along = (a, b, q, past) => { const x = b.x - a.x; const y = b.y - a.y; const l = Math.hypot(x, y); if (l < 1) return false; const t = ((q.x - a.x) * x + (q.y - a.y) * y) / l; return t >= -past && t <= l + past && Math.abs((q.x - a.x) * y - (q.y - a.y) * x) / l <= 1; };
/** Points that came or went: each run of points that is another one now is put into the drawing between the same two points. Null when the drawing does not have what was changed. */
const carryRuns = (S, T, B, band) => {
  const left = S.map((_, i) => i); const fresh = []; const pairs = []; let loose = false; const id = (q) => `${q.x} ${q.y} ${flags(q)}`;
  T.forEach((c) => { const i = left.findIndex(k => exact(S[k], c)); if (i >= 0) left.splice(i, 1); else fresh.push(c); }); let out = B.slice(); const add = [];
  fresh.forEach((c) => {
    const mine = new Set(c.map(id)); const best = left.map(k => [k, S[k].filter(q => mine.has(id(q))).length]).sort((a, b) => b[1] - a[1])[0];
    if (best && best[1] >= Math.max(1, Math.min(c.length, S[best[0]].length) * 0.3)) { left.splice(left.indexOf(best[0]), 1); pairs.push([S[best[0]], c]); } else add.push(c);
  });
  for (const [s, t] of pairs) {
    // the points both have, in their order round the contour
    const m = t.length; const n = s.length; const where = new Map(); s.forEach((q, k) => { const l = where.get(id(q)); if (l) l.push(k); else where.set(id(q), [k]); });
    const first = t.findIndex(q => where.get(id(q))?.length === 1); if (first < 0) return null; const s0 = where.get(id(t[first]))[0]; const both = [[0, 0]]; let last = 0;
    for (let k = 1; k < m; k++) { const l = (where.get(id(t[(first + k) % m])) || []).map(j => (j - s0 + n) % n).filter(j => j > last); if (l.length) { last = Math.min(...l); both.push([last, k]); } }
    both.push([n, m]);
    for (let e = 0; e + 1 < both.length; e++) {
      const [a, x] = both[e]; const [b, y] = both[e + 1]; const old = Array.from({ length: b - a - 1 }, (_, k) => s[(s0 + a + 1 + k) % n]); const run = Array.from({ length: y - x - 1 }, (_, k) => t[(first + x + 1 + k) % m]);
      const P = s[(s0 + a) % n]; const Q = s[(s0 + b) % n]; const P2 = t[(first + x) % m]; const flag = !P.smooth !== !P2.smooth; if (exact(old, run) && !flag) continue;
      let done = false; let known = false;
      out = out.map((c) => {
        if (done) return c;
        for (let i = 0; i < c.length; i++) {
          if (!close(c[i], P)) continue; known = true; const len = c.length; let take = b - a; let j = (i + take) % len;
          // (a handle that lies on the straight line between them is not shown)
          if (!old.length && !close(c[j], Q)) for (let k = 2; k < 4 && k < len; k++) if (close(c[(i + k) % len], Q) && Array.from({ length: k - 1 }, (_, x) => c[(i + 1 + x) % len]).every(q => !q.on && along(P, Q, q, 0))) { take = k; j = (i + k) % len; break; }
          if (take > len || (take === len && a !== b - n) || !close(c[j], Q) || !old.every((q, k) => close(q, c[(i + 1 + k) % len]))) continue;
          done = true; const rest = []; for (let k = take % len; k < len; k++) rest.push(c[(i + k) % len]); const head = { ...c[i] }; if (P2.smooth) head.smooth = true; else delete head.smooth;
          const made = take === len ? [head, ...run] : [head, ...run, ...rest]; const start = i ? made.indexOf(c[0]) : 0; return start > 0 ? [...made.slice(start), ...made.slice(0, start)] : made; // (it begins where it began)
        }
        return c;
      });
      // (a side of a stroke that the style cut short: the points go on the whole side)
      if (!done && !old.length) out = out.map((c) => { if (done) return c; const i = c.findIndex((q, k) => { const w = c[(k + 1) % c.length]; return q.on && w.on && along(q, w, P, band.thick * 1.5) && along(q, w, Q, band.thick * 1.5) && (Q.x - P.x) * (w.x - q.x) + (Q.y - P.y) * (w.y - q.y) > 0; }); if (i < 0) return c; done = true; return [...c.slice(0, i + 1), ...run, ...c.slice(i + 1)]; });
      if (!done) { if (known && out.some(c => c.some(q => close(q, Q)))) return null; loose = true; }
    }
  }
  for (const k of left) { const i = out.findIndex(c => c.length === S[k].length && c.some((_, j) => c.every((q, x) => close(q, S[k][(x + j) % c.length])))); if (i >= 0) out.splice(i, 1); else { const inB = twinsIn(B); if (S[k].some((_, x) => inB(S[k], x))) return null; loose = true; } }
  return { base: [...out, ...add], loose };
};
/** What came and went as ink; a new drawing altogether is the new drawing. */
const carryInk = (S, T, B) => {
  const inS = twinsIn(S); const n = T.flat().length; const shared = T.reduce((s, c) => s + c.filter((_, k) => inS(c, k)).length, 0); if (shared < n * 0.25 && inkOff(S, T) > 0.25) return { base: T, loose: false };
  if (!pathOpsReady()) return { base: T, loose: false }; const gone = combine(S, T, 'difference').filter(thick); const come = combine(T, S, 'difference').filter(thick); if (!gone.length && !come.length) return { base: B, loose: false };
  let base = gone.length ? combine(B, gone, 'difference') : B; if (come.length) base = combine(base, come, 'union'); return { base, loose: false };
};
const thick = (c) => { let a = 0; let l = 0; c.forEach((q, i) => { const w = c[(i + 1) % c.length]; a += q.x * w.y - w.x * q.y; l += Math.hypot(w.x - q.x, w.y - q.y); }); return Math.abs(a) / Math.max(1, l) > 1.5; };
const within = (a, b, by) => a === b || (sameShape(a, b) && a.every((c, i) => c.every((q, k) => Math.abs(q.x - b[i][k].x) <= by && Math.abs(q.y - b[i][k].y) <= by)));
const midway = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }); const soft = (q) => !q.on && !q.cubic;
/** Quadratic curves run on through places between two handles that need no point. Where the shown outline has one, the drawing gets it for as long as a change is carried over. */
const opened = (B, S) => {
  let any = false; const has = new Set(S.flatMap(c => c.flatMap(q => (q.on ? [`${r(q.x)} ${r(q.y)}`] : []))));
  const out = B.map(c => c.flatMap((q, k) => { const w = c[(k + 1) % c.length]; if (!soft(q) || !soft(w)) return [q]; const m = midway(q, w); const [x, y] = [r(m.x), r(m.y)]; if (![-1, 0, 1].some(a => [-1, 0, 1].some(b => has.has(`${x + a} ${y + b}`)))) return [q]; any = true; return [q, { x, y, on: true, smooth: true, between: true }]; }));
  return any ? out : B;
};
/** Those points taken out again where the curve still runs through them. `grown`: [contour, point] after which one stays. */
const settled = (B) => {
  const grown = []; const cs = B.map((c, i) => { let n = -1; return c.flatMap((q, k) => {
    if (!q.between) { n++; return [q]; } const { between: _, ...own } = q; const [a, b] = [c[(k + c.length - 1) % c.length], c[(k + 1) % c.length]]; const m = midway(a, b);
    if (soft(a) && soft(b) && Math.abs(m.x - q.x) <= 1 && Math.abs(m.y - q.y) <= 1) return []; grown.push([i, n]); return [own];
  }); }); return { cs, grown };
};
/** The same points given to a drawing of another master, on its curves. */
const grow = (B, grown) => B.map((c, i) => { const at = new Set(grown.flatMap(([n, k]) => (n === i ? [k] : []))); return at.size ? c.flatMap((q, k) => { if (!at.has(k)) return [q]; const m = midway(q, c[(k + 1) % c.length]); return [q, { x: r(m.x), y: r(m.y), on: true, smooth: true }]; }) : c; });
/** A drawing after its shown outline `S` was changed to `T`: { base, loose, grown }. */
const carried = (S, T, B, o) => {
  const by = movedBy(S, T); if (by) return { base: shift(B, by.dx, by.dy), loose: false };
  const drawn = opened(B, S); const moved = sameShape(S, T); let res;
  if (moved) res = carryMoves(S, T, drawn, o); else try { res = carryRuns(S, T, drawn, o.band) || carryInk(S, T, B); } catch { return { base: T, loose: false }; }
  if (res.base === drawn) return { ...res, base: B }; if (drawn === B) return res; const { cs, grown } = settled(res.base); return { ...res, base: cs, ...(moved && grown.length && { grown }) };
};

/** Letters an older version left with the style in the drawing: the drawing that was kept, with what was changed since. */
const healed = (p, want) => {
  const old = p.glyphs.flatMap((g, i) => (!g.removed && g.meta?.headed?.base && g.contours?.length && (!want || want.has(i)) && !headedBase(g) ? [i] : [])); if (!old.length || !pathOpsReady()) return p;
  const d = drawnOf(p); const band = bandIn({ ...d, glyphs: d.glyphs.map((g, i) => (old.includes(i) ? { ...g, contours: p.glyphs[i].meta.headed.base } : g)) }); if (!band) return p;
  const glyphs = p.glyphs.slice(); const b = { ...band, upm: p.upm };
  old.forEach((i) => {
    const g = p.glyphs[i]; const { base, style, amount, at } = g.meta.headed; let S = null; try { S = restyleHeadline(base, g.advance, b, style, amount); } catch { /* as below */ }
    if (S && at) S = shift(S, at[0] - firstOf(S).x, at[1] - firstOf(S).y); if (!S) return;
    const res = carried(S, g.contours, base, { band: b, was: g.advance, now: g.advance }); glyphs[i] = { ...g, meta: { ...g.meta, headed: { ...g.meta.headed, ...kept(res.base, g.contours) } } };
  });
  return { ...p, glyphs };
};

/**
 * After a change to the shown outlines: the drawing of each glyph that was changed takes the same change, and the glyph shows the
 * drawing with its style again (in every master). Outlines that came with their drawing are left as they are.
 */
export const followHeadline = (prev, next) => {
  if (!prev || prev.glyphs === next.glyphs || !(anyHeaded(prev) || anyHeaded(next))) return next;
  let tool = null; let band = null; let keys = null; let layers = null; const glyphs = next.glyphs.slice(); let any = false; const bands = (n) => { band ||= new Map(); if (!band.has(n)) { const b = bandIn(drawnOf(prev), n) || bandIn(drawnOf(prev)); band.set(n, b && { ...b, upm: next.upm }); } return band.get(n); };
  const get = () => (tool ||= styler(drawnOf(next)));
  /** The glyph that shows this very outline (a copy of it was put here). */
  const sameAs = (cs) => { if (!keys) { keys = new Map(); prev.glyphs.forEach((g) => { if (headedBase(g)) keys.set(keyHere(g.contours), g); }); } const g = keys.get(keyHere(cs)); return g && sameShape(g.contours, cs) ? g : null; };
  const copied = (g, cs, name = null) => { const [a, b] = [firstOf(shownIn(g, name)), firstOf(cs)]; return shift(headedBase(g, name), b.x - a.x, b.y - a.y); };
  next.glyphs.forEach((g, i) => {
    const was = prev.glyphs[i]; if (g === was || g.removed || !g.contours?.length || g.components?.length) return; let { headed } = g.meta || {}; const before = headed; let src = null; let base = headed && headedBase(g); let own = headed?.own; let fresh = false; let S = null; let more = null; const first = was && headedBase(was);
    if (!headed || !base) {
      if (was && was.contours === g.contours) return; // (as an older version left it, or plain)
      const twin = sameAs(g.contours);
      if (!headed) { // a copy of a letter, or a form made from one, goes on having a drawing
        if (was?.meta?.headed || was?.contours?.length) { if (!twin || was.meta?.headed) return; } layers ||= layerNames(next); if (layers.has(g.name) || g.meta?.tags?.includes('colour layer')) return;
        src = twin || (was?.components?.length ? drawnOut(prev, i) : null); if (!src) { const d = donorOf(prev, g); if (g.meta?.conjunct || !d || !headedBase(d) || !sameShape(d.contours, g.contours)) return; src = d; }
      } else src = twin || (was && headedBase(was) ? was : null);
      if (!src || !bands(null)) return; const { style, amount } = src.meta.headed; headed = { ...src.meta.headed, style, amount }; S = src.contours;
      const res = src === twin ? { base: copied(src, g.contours), loose: false } : carried(S, g.contours, headedBase(src), { band: bands(null), was: src.advance, now: g.advance }); base = res.base; more = res.grown; own = src.meta.headed.own || res.loose; fresh = true;
    } else if (was && (was.advance !== g.advance || was.contours !== g.contours) && was.meta?.headed === headed && !own) { S = was.contours; fresh = 'width'; }
    else if (was && !own && was.contours === g.contours && was.meta?.layers !== g.meta?.layers && layered(g) && inkIn(was.meta?.layers).map(wayOf).join() !== inkIn(g.meta.layers).map(wayOf).join()) { S = g.contours; fresh = 'cut'; } // (a layer is cut out or left out now, or no longer)
    // the other masters: the same in each
    const masters = g.meta?.masters ? { ...g.meta.masters } : null; const from = src || was; const drawings = {}; const shownThere = {}; const again = [];
    Object.entries(masters || {}).forEach(([n, m]) => {
      if (!m.contours.length) return; const entry = before?.masters?.[n] && headedBase(g, n); if (entry) { drawings[n] = entry; shownThere[n] = m; const a = was?.meta?.masters?.[n]; if (a && a !== m && (a.advance !== m.advance || movedBy(a.contours, m.contours)?.dx || (!sameShape(m.contours, g.contours) && sameShape(entry, base))) && !before.masters[n].own) again.push(n); return; }
      const a = from?.meta?.masters?.[n]; if (a && !headedBase(from, n)) return; // plain there
      const seen = a ? a.contours : from?.meta?.headed && headedBase(from) ? from.contours : g.contours; const drawn = a ? headedBase(from, n) : seen === g.contours ? base : headedBase(from); if (!drawn?.length || !bands(n)) return;
      if (a?.contours !== m.contours) { const res = carried(seen, m.contours, drawn, { band: bands(n), was: a?.advance ?? from?.advance ?? m.advance, now: m.advance }); if (!a && !movedBy(seen, m.contours) && !sameShape(seen, m.contours)) return; drawings[n] = res.base; if (res.grown && first && sameShape(first, drawn)) { more ||= res.grown; if (more === res.grown && sameShape(first, base)) base = grow(base, more); } if (res.loose || from?.meta?.headed?.masters?.[n]?.own) shownThere[n] = { ...m, own: true }; else again.push(n); } else drawings[n] = drawn;
      shownThere[n] ||= m;
    });
    // a point that a curve got in one master, it gets in all that fitted
    if (more) Object.keys(drawings).forEach((n) => { if (first && sameShape(first, drawings[n])) drawings[n] = grow(drawings[n], more); });
    if (!fresh && !again.length && !more && Object.keys(drawings).every(n => before?.masters?.[n])) return; any = true;
    let recs = g.meta?.layers;
    if (headed.layers) { // the layers of the drawing go with it
      const from1 = src || (was?.meta?.headed === before ? was : null); /* (a drawing that came with the letter has its layers already) */ const old = (from1 && headedBase(from1)) || base; const by = movedBy(old, base);
      if (by) recs = layersBack(recs, headed.layers, { '': [by.dx, by.dy], ...Object.fromEntries(Object.keys(drawings).map((n) => { const o = from1 && headedBase(from1, n); const m = o && movedBy(o, drawings[n]); return [n, m ? [m.dx, m.dy] : [0, 0]]; })) });
      else {
        const own1 = layersChanged(headed.layers); const over = from1 && drawnOver(g, from1, old, base, own1); const split = (cs) => (over && cs.length === base.length ? [over.rest.map(j => cs[j]), over.top.map(j => cs[j])] : [cs, []]); const [rest, top] = split(base); const there = Object.fromEntries(Object.entries(drawings).map(([n, cs]) => [n, split(cs)]));
        const { glyph } = followLayersIn({ contours: old, meta: { layers: own1 } }, { contours: rest, meta: { layers: own1, masters: Object.fromEntries(Object.entries(there).map(([n, [contours]]) => [n, { contours }])) } });
        base = [...glyph.contours, ...top]; Object.keys(drawings).forEach((n) => { drawings[n] = [...glyph.meta.masters[n].contours, ...there[n][1]]; }); const ink = [...inkIn(glyph.meta?.layers), ...(over?.recs || [])]; if (ink.length) recs = layersBack(recs, ink); // (a new drawing altogether is one layer)
      }
    }
    const bare = { ...g, contours: base, meta: { ...g.meta, headed: undefined, layers: recs, ...(masters && { masters: Object.fromEntries(Object.entries(masters).map(([n, m]) => [n, drawings[n] ? { ...m, contours: drawings[n] } : m])) }) } }; const many = !headed.layers && layered(g);
    // (its layers hold what it shows: the drawing has them too, and what is cut out is compared as the font has it)
    const under = many ? withLayersOf(g, bare) : bare; const look = many ? asInFont(g).contours : g.contours; const cut = look !== g.contours; if (many) { base = under.contours; Object.keys(drawings).forEach((n) => { drawings[n] = under.meta.masters[n].contours; }); }
    let seenIn = many ? g.meta.layers : null;
    let main = g.contours;
    // a hollow letter that was changed by hand has no strokes to put the style on any more: what is shown is its outline
    if (fresh && !own && !movedBy((was?.contours || []), g.contours) && (under.meta?.designed?.base || (g.meta?.conjunct && g.meta.conjunct.live !== false)) && get().late && !get().before(under)) own = true;
    if (fresh && !own && pathOpsReady()) {
      const R = get().make(under, headed); // what looks as it did under the hand stays, point by point
      if (!R) own = true; else if (!(sameShape(R, look) ? within(R, look, 2) : inkOff(R, look) < 0.004)) main = R;
      // another outline has its contours in the layers of the drawing they came from; where the style made one shape of two layers it is one layer
      if (many && main === R) { seenIn = null; if (!cut) { const { recs: there, order } = layersUnder(base, under.meta.layers, R); const cs = inOrder(R, order); const again1 = layersUnder(cs, there, base); if (again1.order.every((j, k) => j === k) && inkIn(again1.recs).every((l, k) => l.n === inkIn(under.meta.layers)[k].n)) { main = cs; seenIn = there; } } }
    }
    const names = Object.keys(drawings); const at = {};
    // an outline there that fitted the main one goes on doing so
    const redo = cut && main === g.contours ? [] : names.filter(n => again.includes(n) || (!shownThere[n].own && !before?.masters?.[n]?.own && sameShape(base, drawings[n]) && !sameShape(main, shownThere[n].contours)));
    const made = redo.length && pathOpsReady() ? get().others(under, headed, redo, main) : {};
    names.forEach((n) => { const { own: hand, ...m } = shownThere[n]; const got = made[n]; const cs = got && !(sameShape(got, m.contours) && within(got, m.contours, 2)) ? got : m.contours; if (cs !== m.contours) masters[n] = { ...m, contours: cs }; at[n] = kept(drawings[n], cs, hand || before?.masters?.[n]?.own); });
    const keep = seenIn ? null : layersToKeep(under, main); glyphs[i] = shownInOne({ ...g, contours: main, meta: { ...g.meta, ...(seenIn && { layers: seenIn }), ...(masters && { masters }), headed: { style: headed.style, amount: headed.amount, ...kept(base, main, own), ...(keep && { layers: keep }), ...(names.length && { masters: at }) } } }, keep);
  });
  return any ? { ...next, glyphs } : next;
};
/** A glyph of parts as one outline, with the drawing under the styles of its parts, for when it is drawn out. Null without a style in it. */
const drawnOut = (p, gid) => {
  const d = drawnOf(p); const g = p.glyphs[gid]; const from = donorOf(p, asOfParts(p, g)); const how = from?.meta?.headed; if (!how || !headedBase(from)) return null;
  const contours = resolveContours(p, gid); const masters = {}; const at = {};
  mastersOf(p).masters.forEach(({ name }) => { const m = masterDrawnOut(p, gid, name); const base = m && masterDrawnOut(d, gid, name); if (!m?.contours.length || !base) return; masters[name] = m; at[name] = kept(base.contours, m.contours); });
  return { ...g, contours, components: [], meta: { masters, headed: { style: how.style, amount: how.amount, ...kept(resolveContours(d, gid), contours), masters: at } } };
};
/** After a style was given to a letter alone: the conjuncts that begin with it take it too. */
export const followStyle = (prev, next) => {
  const how = (g) => { const m = g?.meta?.headed; return m ? `${m.style} ${m.amount}` : ''; }; const some = new Set(next.glyphs.flatMap((g, i) => (prev.glyphs[i] && prev.glyphs[i] !== g && how(prev.glyphs[i]) !== how(g) ? [g.name] : []))); if (!some.size) return next;
  const by = new Map();
  next.glyphs.forEach((g, gid) => {
    if (g.removed || !g.meta?.conjunct || g.meta.conjunct.live === false || some.has(g.name) || !g.contours.length) return;
    const from = donorOf(next, g); if (!from || !some.has(from.name) || how(from) === how(g)) return; const key = how(from); (by.get(key) || by.set(key, []).get(key)).push([gid, from.meta?.headed]);
  });
  return [...by.values()].reduce((q, l) => setHeadline(q, { style: l[0][1]?.style || 'plain', amount: l[0][1]?.amount, gids: l.map(x => x[0]) }).project, next);
};

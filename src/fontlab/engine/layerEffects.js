// Lasting effects of a drawing layer (L25): all of it heavier or lighter, with round corners, slanted. The font gets the
// outline with the effects, and the layer keeps the plain one beside it, so every effect can be set anew, switched off
// to change the shapes, or taken away, as often as one likes, also after the font was saved and opened.
//
//   layer.fx = { weight, round, slant, off?: true, from: { '': plain contours, [master]: … }, live: recipes of the plain contours }
//   (`from` and `live` only while the effects are on: switched off, the letter itself has the plain outline)
//
// What is drawn into the layer afterwards gets the effects too, and a layer that is moved stays as it is. Any other change
// to its outline makes the effects part of the shape: they cannot be taken off a form that somebody changed since.

import { metaOf, openContour, packContour } from './source';
import { livePieces } from './live';
import { followLayersIn, layerWork, layersOf, listsOf, madeIn, onGlyph, putLayers } from './layers';
import { layerOps } from './layerOps';
import { pathOpsReady } from './pathops';
import { withEffects } from './effectShapes';

export const EFFECTS = [
  { key: 'weight', name: 'Heavier', least: -40, most: 40 },
  { key: 'round', name: 'Round corners', least: 0, most: 100 },
  { key: 'slant', name: 'Slant', least: -30, most: 30 },
];
const r = Math.round; const LIMIT = Object.fromEntries(EFFECTS.map(e => [e.key, e]));
/** The settings as they can be used: whole numbers within their bounds. */
export const cleanEffects = (fx) => Object.fromEntries(EFFECTS.map(({ key, least, most }) => [key, Number.isFinite(fx?.[key]) ? Math.max(least, Math.min(most, r(fx[key]))) : 0]));
export const anyEffect = (fx) => !!fx && EFFECTS.some(({ key }) => !!fx[key]);
/** Whether a layer looks other than it was drawn. */
export const effectsOn = (l) => anyEffect(l?.fx) && !l.fx.off;
/** Whether these settings need the shape tools (`loadPathOps`). */
export const needsShapes = (fx) => !!fx?.weight;

const range = (a, b) => Array.from({ length: Math.max(0, b - a) }, (_, i) => a + i);
const layerIn = (g, id) => layersOf(g).find(l => l.id === id && l.kind === 'ink') || null;
const runOf = (contours, there = {}) => contours.map((c, k) => ({ c, in: Object.fromEntries(Object.entries(there).filter(([, cs]) => cs[k]).map(([name, cs]) => [name, cs[k]])) }));
const setLive = (g, gone, more) => { const list = (metaOf(g).live || []).filter(it => !gone.has(it.id)); const has = new Set(list.map(it => it.id)); return { live: [...list, ...more.filter(it => !has.has(it.id))] }; };

/** The glyph with the plain outline of a layer, its recipes with it, and no effects. `extra`: numbers in the run of contours that were drawn since, which are plain. */
const plainLayer = (g, id, extra = []) => {
  const l = layerIn(g, id); if (!l?.fx) return g; const work = layerWork(g); const w = work.find(x => x.id === id); const { fx } = l; w.fx = null; if (fx.off || !fx.from) return putLayers(g, work);
  const open = Object.fromEntries(Object.entries(fx.from).map(([name, cs]) => [name, cs.map(openContour)])); const names = Object.keys(listsOf(g)).filter(Boolean);
  // (a master whose plain shapes are not known keeps what it shows, unless that is what the main one shows)
  const lists = listsOf(g); const plainIn = (name) => { if (open[name]?.length === open[''].length) return open[name]; const own = lists[name].slice(l.start, l.end); return own.length !== open[''].length || own.every((c, i) => same(c, lists[''][l.start + i])) ? open[''] : own; };
  w.run = [...runOf(open[''], Object.fromEntries(names.map(name => [name, plainIn(name)]))), ...extra.map(k => l.start + k)];
  return putLayers(g, work, { meta: setLive(g, new Set(), fx.live || []) });
};

/**
 * One layer with these effects: { weight, round, slant, off? }, over whatever it had before. The glyph itself when nothing
 * changes; null when it cannot be done: nothing would be left of the shape, the shape tools are not there yet, or the
 * masters would no longer fit each other.
 */
export const setEffects = (g, id, settings) => {
  const l = layerIn(g, id); if (!l || l.hid.length || l.fix.length) return l ? null : g;
  const fx = cleanEffects(settings); const off = !!settings?.off; if (l.fx && !!l.fx.off === off && EFFECTS.every(({ key }) => l.fx[key] === fx[key])) return g;
  return dressLayer(plainLayer(g, id), id, fx, off);
};
/** The plain contours of a layer in every master (the drawn one first): what its effects are worked out from. */
export const effectLists = (g, id) => { const plain = plainLayer(g, id); const l = layerIn(plain, id); return l ? Object.values(listsOf(plain)).map(list => list.slice(l.start, l.end)) : []; };
const ready = []; // the newest answers of the worker: { contours, fx, same, made }
const alike = (a, b) => a.length === b.length && a.every((c, i) => c === b[i] || (c.length === b[i].length && c.every((p, k) => { const q = b[i][k]; return p.x === q.x && p.y === q.y && !!p.on === !!q.on && !!p.cubic === !!q.cubic && !!p.smooth === !!q.smooth; })));
/** What the worker made of these contours, so that `setEffects` need not make it again. */
export const knowEffects = (contours, fx, same, made) => { ready.unshift({ contours, fx: cleanEffects(fx), same, made }); ready.length = Math.min(ready.length, 12); };
const effectsOf = (contours, fx, { same }) => { const got = ready.find(q => q.same === same && EFFECTS.every(({ key }) => q.fx[key] === fx[key]) && alike(q.contours, contours)); return got ? got.made : withEffects(contours, fx, { same }); };
const dressLayer = (plain, id, fx, off = false) => {
  if (!anyEffect(fx)) return plain; const work = layerWork(plain); const w = work.find(x => x.id === id); if (off || !w.run.length) { w.fx = { ...fx, off: true }; return putLayers(plain, work); }
  if (needsShapes(fx) && !pathOpsReady()) return null;
  const { start, end } = layerIn(plain, id); const lists = listsOf(plain); let made; try { made = madeIn(plain, list => effectsOf(list.slice(start, end), fx, { same: Object.keys(lists).length > 1 }), layerOps().match); } catch { return null; }
  if (!made?.length || made.some(e => e.c.length < 3)) return null;
  const live = livePieces(plain).filter(x => x.idx.every(i => i >= start && i < end)).map(x => x.item);
  w.run = made; w.fx = { ...fx, from: Object.fromEntries(Object.entries(lists).map(([name, list]) => [name, list.slice(start, end).map(packContour)])), ...(live.length && { live }) };
  return putLayers(plain, work, { meta: setLive(plain, new Set(live.map(it => it.id)), []) });
};
/**
 * What there is to show while a slider moves: { plain, same, of(made) }: the layer's plain contours, whether the letter has other masters, and the letter's visible
 * ones with `made` in their place. Null when the layer is not drawn as plain ink.
 */
export const effectView = (g, id) => {
  const l = layerIn(g, id); if (!l || l.mode !== 'add' || !l.out || l.hide || !l.n || g.components?.length) return null;
  const plain = l.fx && !l.fx.off && l.fx.from ? l.fx.from[''].map(openContour) : g.contours.slice(l.start, l.end); const seen = layersOf(g).filter(x => x.kind === 'ink' && !x.hide && x.out && x.mode === 'add');
  return { plain, same: Object.keys(listsOf(g)).length > 1, of: made => seen.flatMap(x => (x.id === id ? made : g.contours.slice(x.start, x.end).filter((_, k) => !x.hid.includes(k)))) };
};
/** The effects become part of the shape: it stays as it looks. */
export const keepEffects = (g, id) => { const work = layerWork(g); const w = work.find(x => x.id === id); if (!w?.fx) return g; w.fx = null; return putLayers(g, work); };

const same = (a, b) => a === b || (a.length === b.length && a.every((p, i) => p.x === b[i].x && p.y === b[i].y && !p.on === !b[i].on));
/** How far a run was moved as a whole, or null when more than that happened to it. */
const movedBy = (a, b) => { if (!a.length || a.length !== b.length || !b[0].length || !a[0].length) return null; const dx = b[0][0].x - a[0][0].x; const dy = b[0][0].y - a[0][0].y; return a.every((c, i) => c.length === b[i].length && c.every((p, k) => b[i][k].x - p.x === dx && b[i][k].y - p.y === dy && !p.on === !b[i][k].on)) ? { dx, dy } : null; };
const shifted = (packed, { dx, dy }) => packed.map(c => c.map((v, i) => (i % 3 === 0 ? v + dx : i % 3 === 1 ? v + dy : v)));

/** One glyph after an edit: see the head of this file. */
const followIn = (was, now) => {
  let g = now;
  layersOf(was).forEach((l0) => {
    if (l0.kind !== 'ink' || !effectsOn(l0)) return; const l = layerIn(g, l0.id); if (!l?.fx || l.fx.off || l.fx !== l0.fx) return; // (set just now: the outline came with it)
    const A = listsOf(was); const B = listsOf(g); const names = Object.keys(B).filter(name => A[name]); const fresh = Object.keys(B).filter(name => !A[name]); const run = (list, x) => list.slice(x.start, x.end); const pairs = names.map(name => [name, run(A[name], l0), run(B[name], l)]);
    const still = pairs.every(([, a, b]) => a.length === b.length && a.every((c, i) => same(c, b[i])));
    // a master that came: a copy of the main one has its plain shapes too; of one with a drawing of its own nobody knows them, so there the effects are part of the shape
    if (fresh.length) {
      const main = run(B[''], l); if (!still || !fresh.every(name => run(B[name], l).every((c, i) => same(c, main[i])))) { g = keepEffects(g, l.id); return; }
      const work = layerWork(g); work.find(x => x.id === l.id).fx = { ...l.fx, from: { ...l.fx.from, ...Object.fromEntries(fresh.map(name => [name, l.fx.from['']])) } }; g = putLayers(g, work); return;
    }
    if (still) return;
    const moves = pairs.map(([name, a, b]) => [name, movedBy(a, b)]);
    if (moves.every(([, m]) => m)) { const work = layerWork(g); const w = work.find(x => x.id === l.id); w.fx = { ...l.fx, from: { ...l.fx.from, ...Object.fromEntries(moves.filter(([name]) => l.fx.from[name]).map(([name, m]) => [name, shifted(l.fx.from[name], m)])) } }; g = putLayers(g, work); return; }
    const [, a, b] = pairs[0]; const used = new Set(); const there = b.map((c) => { const k = a.findIndex((o, i) => !used.has(i) && same(o, c)); if (k >= 0) used.add(k); return k; }); const extra = range(0, b.length).filter(i => there[i] < 0);
    const more = used.size === a.length && extra.length ? dressLayer(plainLayer(g, l.id, extra), l.id, cleanEffects(l.fx)) : null;
    g = more || keepEffects(g, l.id);
  });
  return g;
};
/** After a change to the project: the layers with effects follow it. Goes first, so that what is built from a letter gets it as it looks. */
export const followEffects = (prev, next) => {
  if (!prev || !next || prev.glyphs === next.glyphs) return next; let q = next;
  next.glyphs.forEach((g, gid) => { const was = prev.glyphs[gid]; if (!was || g === was || g.removed || g.name !== was.name || !was.meta?.layers?.some?.(l => l?.fx?.from) || !g.meta?.layers) return; q = onGlyph(q, gid, () => followIn(was, followLayersIn(was, g).glyph)); });
  return q;
};
/** The ids of recipes that rest under an effect: they are not lost. */
export const restingLive = (g) => (Array.isArray(g?.meta?.layers) ? g.meta.layers.flatMap(l => (l?.fx?.live || []).flatMap(it => [it.id, ...(it.items || []).map(o => o.id)])) : []);

// Designs that hollow a letter or put something beside it (Hollow letters, Line inside, Shadow). They come last of all: after them a
// letter has no strokes to read any more, only walls. So whatever is worked out from the strokes looks at the letter as it was just
// before them: the headline and its style (headStyle.js), and what a conjunct cuts and joins (conjunctBuilder.js). These designs are
// then put on what was made. What is kept in a project is the same as for every other design: the letters before them are worked out again.

import { sourceOf } from './source';
import { designAsk, designContext, designed, designedBase, designedThere, designsOn, designless, forWorker } from './designs';
import { drawnOf } from './headStyle';
import { composeRaw, carriedRaw } from './conjunctBuilder';
import { sameShape } from './masters';
import { asInFont } from './layersKept';

const HOLLOWING = ['inline', 'shadow', 'hollow'];
const LAST = new Set([...HOLLOWING, 'stencil']); // (a stencil's bridges come between these)

// What designs made of outlines, by all that goes into it. It takes long, and the same is asked for several times: to count, to look, and when
// it is put on. Whoever works in pieces has it made by the worker first (`ask`, pieces.js), and it is found here.
const MOST = 6000; const laid = new Map();
const keep = (key, x) => { laid.delete(key); laid.set(key, x); if (laid.size > MOST) laid.delete(laid.keys().next().value); return x; };
/** An outline as a few numbers. */
const sumOf = (cs) => { let a = 7; let b = 11; let n = 0; const mix = (v) => { a = Math.imul(a ^ v, 16777619); b = Math.imul(b + v, 1540483477) ^ (b >>> 13); n++; }; cs.forEach((c) => { mix(-99991); c.forEach((q) => { mix(Math.round(q.x * 64)); mix(Math.round(q.y * 64)); mix((q.on ? 1 : q.cubic ? 2 : 3) + (q.smooth ? 4 : 0)); }); }); return `${a >>> 0}.${b >>> 0}.${n}`; };
/** `steps` on the letter `x` ({ contours, advance, c, p?, g? }): as `designed` gives it. */
const inMain = (steps, x) => {
  if (!forWorker(steps)) return designed(x.contours, x.advance, steps, x.c, { p: x.p || null, g: x.g || null }); const key = keyOf(steps, x); const had = laid.get(key);
  const got = had || keep(key, designed(x.contours, x.advance, steps, x.c)); return { contours: got.contours || x.contours, advance: got.advance };
};
/** …and on the same letter `y` ({ contours, advance, c, p? }) in another master, where the main one became `out`: as `designedThere` gives it. */
const inOther = (steps, x, out, y) => {
  const make = () => designedThere(steps, { from: { contours: x.contours, advance: x.advance }, out, c: x.c, p: x.p, g: x.g }, { from: { contours: y.contours, advance: y.advance }, c: y.c, p: y.p, write: y.write });
  if (!forWorker(steps)) return make(); const key = `${keyOf(steps, x)} ${sumOf(out)} ${keyOf(steps, y)}`; return laid.get(key) || keep(key, make());
};
const keyOf = (steps, x) => { const { contours: _, there: __, ...ask } = designAsk([], x.advance, steps, x.c); return `${sumOf(x.contours)} ${JSON.stringify(ask)}`; };
/** The job for the worker that makes these, so that `inMain` and `inOther` find them; null when they are there, or it cannot. `others`: [{ name, contours, advance, c }]. */
const jobFor = (steps, x, others) => {
  if (!steps.length || !x.contours.length || !forWorker(steps)) return null; const key = keyOf(steps, x); const main = laid.get(key); if (main && others.every(y => laid.has(`${key} ${sumOf(main.contours || x.contours)} ${keyOf(steps, y)}`))) return null;
  return { ask: run => run('design', designAsk(x.contours, x.advance, steps, x.c, others.map(({ name, contours, advance, c }) => ({ name, contours, advance, c })))), keep: (q) => { if (!q) return; const out = q.contours || x.contours; keep(key, { contours: out, advance: q.advance }); others.forEach((y) => { if (q.there?.[y.name]) keep(`${key} ${sumOf(out)} ${keyOf(steps, y)}`, q.there[y.name]); }); } };
};

const before = new WeakMap(); // a glyph → { on, main, masters }: its letter before the last designs
const known = new WeakMap(); // glyphs of a font → { on, api }
/**
 * What a font with such a design on is asked for; null for any other font.
 *   letter(gid, g?)       the letter before the last designs, in every master: { contours, advance, masters: { name: { contours, advance } } }; null when it does not show one
 *   put(contours, advance, g, main?)  the last designs put on an outline of the glyph g; for another master `main`: { from: { contours, advance }, out }, the main one before them and with them, whose points it is given where it can
 *   ahead(gid, g?)        a generator that has what `letter` needs made by the worker (pieces.js `asks`)
 *   ask(contours, advance, g, others)  the same for `put`: a job, or null; `others`: the letter in the other masters, [{ name, contours, advance }]
 *   project(gid)          the font with this glyph, and those it is built from, as they were before
 */
export const lateDesigns = (p) => {
  const on = sourceOf(p).settings?.designs; if (!on || !HOLLOWING.some(id => on[id])) return null;
  const d = drawnOf(p); const had = known.get(d.glyphs); if (had?.on === on) return had.api; const api = made(d, on); known.set(d.glyphs, { on, api }); return api;
};
const made = (p, on) => {
  const steps = designsOn(p); let context = null; const about = () => (context ||= designContext(p));
  const lastOf = (g) => about.mine(g).filter(x => LAST.has(x.design.id)); about.mine = (g) => designContext.stepsFor(p, g, steps);
  const sizes = (advance) => ({ upm: p.upm, k: p.upm / 1000, advance });
  const put = (contours, advance, g, main = null) => { const mine = lastOf(g); if (!mine.length) return contours; const c = sizes(advance); return (main ? inOther(mine, { ...main.from, c: sizes(main.from.advance) }, main.out, { contours, advance, c }) : inMain(mine, { contours, advance, c })).contours; };
  const ask = (contours, advance, g, others) => jobFor(lastOf(g), { contours, advance, c: sizes(advance) }, others.map(y => ({ ...y, c: sizes(y.advance) })));
  /** A conjunct as its letters made it, when that is what it shows. */
  const ofConjunct = (g, gid) => {
    const conj = g.meta.conjunct; if (!lastOf(g).length) return null; const one = composeRaw(p, conj); if (!one) return null;
    const shown = put(one.contours, one.advance, g); const [a, b] = [shown, g.contours]; if (!a.length || !sameShape(a, b)) return null; const dx = b[0][0].x - a[0][0].x; const dy = b[0][0].y - a[0][0].y;
    if (!a.every((c, i) => c.every((q, k) => Math.abs(q.x + dx - b[i][k].x) <= 1 && Math.abs(q.y + dy - b[i][k].y) <= 1))) return null;
    const contours = one.contours.map(c => c.map(q => ({ ...q, x: q.x + dx, y: q.y + dy }))); const there = {};
    Object.entries(g.meta.masters || {}).forEach(([n, m]) => { if (!m.contours?.length || conj.masters?.[n]?.hand) return; const got = carriedRaw(p, gid, conj, n, { contours, advance: g.advance }); if (got) there[n] = got; });
    return { contours, advance: g.advance, masters: there };
  };
  /** A drawn letter with the designs that come before those: { base, first, x, there: { name: y } } as `inMain` and `inOther` want them. */
  const startOf = (g, gid) => {
    const base = designedBase(g); if (!base) return null; const mine = about.mine(g); if (!mine.some(x => LAST.has(x.design.id))) return null;
    const first = mine.filter(x => !LAST.has(x.design.id)); const plain = designless(g); const inFont = asInFont(plain); const c = first.length ? about() : null;
    const x = { contours: inFont.contours, advance: base.advance, c: c?.contextOf(g, base, gid), p: c?.bare, g: { ...plain, contours: inFont.contours } }; const there = {};
    Object.keys(g.meta.masters || {}).forEach((n) => { const b = designedBase(g, n); if (b) there[n] = { contours: inFont.meta?.masters?.[n]?.contours || b.contours, advance: b.advance, ...(c && { c: c.contextIn(n, g, b, gid), p: c.fontIn(n).q, write: c.writer(g, n, b.contours) }) }; });
    return { first, x, there };
  };
  const ofLetter = (g, gid) => {
    const s = startOf(g, gid); if (!s) return null; const { first, x, there } = s; const main = first.length ? inMain(first, x) : x;
    return { contours: main.contours, advance: main.advance, masters: Object.fromEntries(Object.entries(there).map(([n, y]) => [n, first.length ? inOther(first, x, main.contours, y) : { contours: y.contours, advance: y.advance }])) };
  };
  const ahead = function* (gid, g = p.glyphs[gid]) {
    if (!g || g.removed || g.components?.length || !g.contours?.length) return; const conj = g.meta?.conjunct;
    if (conj && conj.live !== false) { if (!lastOf(g).length) return; yield; const one = composeRaw(p, conj); const job = one && ask(one.contours, one.advance, g, []); if (job) job.keep(yield job); return; }
    if (!g.meta?.designed?.base || before.get(g)?.on === on) return; yield;
    if (about.mine(g).some(x => !LAST.has(x.design.id))) { about(); yield; for (const n of Object.keys(g.meta.masters || {})) { about().fontIn(n); yield; } } // (what they are told of the font, once for all letters)
    const s = startOf(g, gid); const job = s?.first.length && jobFor(s.first, s.x, Object.entries(s.there).map(([name, y]) => ({ name, ...y }))); if (job) job.keep(yield job);
  };
  const letter = (gid, g = p.glyphs[gid]) => {
    if (!g || g.removed || g.components?.length || !g.contours?.length) return null; const live = g.meta?.conjunct && g.meta.conjunct.live !== false; if (!live && !g.meta?.designed?.base) return null;
    if (live) return ofConjunct(g, gid); // (it hangs on its letters: worked out each time)
    const kept = before.get(g); if (kept?.on === on) return kept.got; const got = ofLetter(g, gid); before.set(g, { on, got }); return got;
  };
  const shown = new WeakMap(); // a glyph → the same before the last designs
  const glyphBefore = (gid) => {
    const g = p.glyphs[gid]; if (!shown.has(g)) { const e = letter(gid); let out = g; if (e) { const { designed: _, layers: __, ...meta } = g.meta; out = { ...g, contours: e.contours, advance: e.advance, meta: { ...meta, ...(meta.masters && { masters: Object.fromEntries(Object.entries(meta.masters).map(([n, m]) => [n, e.masters[n] ? { ...m, ...e.masters[n] } : m])) }) } }; } shown.set(g, out); } return shown.get(g);
  };
  const project = (gid) => {
    let glyphs = null; const seen = new Set(); const add = (i) => { const g = p.glyphs[i]; if (!g || seen.has(i)) return; seen.add(i); const e = glyphBefore(i); if (e !== g) (glyphs ||= p.glyphs.slice())[i] = e; g.components?.forEach(c => add(c.glyph)); }; add(gid); return glyphs ? { ...p, glyphs } : p;
  };
  return { letter, put, ahead, ask, project, shows: (gid) => project(gid) !== p };
};

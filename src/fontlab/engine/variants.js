// Letters with more than one form, chosen by the font while one types: the same letter written
// again a little differently (several forms used in turn), and forms for the first and the last
// letter of a word. The rules are of two kinds of their own (rules.js writes them as `calt`):
//
//   { kind: 'cycle', feature: 'calt', sets: [[letter, second form, third form], …] }
//   { kind: 'edge', where: 'start' | 'end', feature: 'calt', pairs: [[letter, its form], …] }

import { addGlyph, setOutline } from './edits';
import { setMeta, metaOf } from './source';
import { resolveContours } from './project';
import { handVary, seedOf } from './warps';
import { headlineBand } from './headline';
import { headedBase } from './headStyle';
import { designedBase, toolUnderDesigns } from './designs';
import { drawnInMasters } from './generators';

const isLetter = (cp) => /\p{L}/u.test(String.fromCodePoint(cp));
const inked = (g) => !g.removed && (g.contours?.length || g.components?.length);

/** Letters that can have more forms: drawn, encoded, and not a form or a sign. */
export const letterGids = (p) => p.glyphs.flatMap((g, i) => (inked(g) && g.unicodes.some(isLetter) ? [i] : []));

export const summary = (list) => ({ input: list.slice(0, 6), output: list.length > 6 ? `+${list.length - 6}` : '' });
export const cycleRule = (p) => (p.rules || []).find(r => r.kind === 'cycle') || null;
export const edgeRule = (p, where) => (p.rules || []).find(r => r.kind === 'edge' && r.where === where) || null;
export const putRule = (p, match, rule) => {
  const rules = (p.rules || []).slice(); const at = rules.findIndex(match);
  if (rule) { if (at >= 0) rules[at] = rule; else rules.push(rule); } else if (at >= 0) rules.splice(at, 1);
  return { ...p, rules };
};

/**
 * More forms of letters, used in turn. Forms made here before are drawn again only with `again`,
 * and never when they were changed by hand.
 * @returns {{ project, made: number, letters: number }}
 */
export const makeForms = (p, gids, o) => toolUnderDesigns(p, d => formsMade(d, gids, o));
const formsMade = (p, gids, { count = 2, amount = 30, again = false } = {}) => {
  let q = p; let made = 0; let letters = 0;
  const at = new Map(); p.glyphs.forEach((g, i) => { if (!g.removed) at.set(g.name, i); });
  const band = headlineBand(p); const still = band ? [[band.lo, band.hi]] : [];
  const sets = new Map((cycleRule(p)?.sets || []).map(s => [s[0], s])); const inMasters = drawnInMasters(p);
  gids.forEach((gid) => {
    const g = q.glyphs[gid]; if (!inked(g)) return;
    const base = resolveContours(q, gid); if (!base.length) return;
    letters++;
    const names = [g.name];
    for (let k = 1; k <= count; k++) {
      const name = `${g.name}.var${k}`; let id = at.get(name);
      const vary = (cs, advance) => handVary(cs, advance, { amount, seed: seedOf(g.name, k), still });
      const there = (acc) => inMasters(acc, id, gid, m => ({ contours: vary(resolveContours(m, gid), m.glyphs[gid].advance), advance: m.glyphs[gid].advance }));
      if (id === undefined) {
        const cs = vary(base, g.advance); q = addGlyph(q, { name, advance: g.advance, contours: cs }); id = q.glyphs.length - 1; at.set(name, id); made++;
        q = there(setMeta(q, [id], { tags: ['another form'], madeAs: shapeKey(cs) }));
      } else if (again && metaOf(q.glyphs[id]).madeAs === shapeKey(q.glyphs[id].contours)) {
        const cs = vary(base, g.advance); q = there(setMeta(setOutline(q, id, { contours: cs }), [id], { madeAs: shapeKey(cs) })); made++;
      }
      names.push(name);
    }
    sets.set(g.name, names);
  });
  const list = [...sets.values()];
  return { project: list.length ? putRule(q, r => r.kind === 'cycle', { kind: 'cycle', feature: 'calt', sets: list, ...summary(list.map(s => s[0])) }) : q, made, letters };
};
/** The drawing of a glyph beneath the headline style and the designs it shows. */
export const drawingOf = (g) => { if (!g.meta?.headed && !g.meta?.designed) return g.contours; const contours = headedBase(g) || g.contours; return designedBase({ ...g, contours })?.contours || contours; };
/** Whether a glyph a tool made was changed by hand since (one made before that was kept says no). */
export const drawnSince = (g) => { const key = metaOf(g).madeAs; return key !== undefined && !!g.contours?.length && key !== shapeKey(drawingOf(g)); };
/** A short key of an outline, to tell whether it was changed since. */
export const shapeKey = (contours) => { let h = 2166136261; contours.forEach(c => c.forEach((pt) => { h = Math.imul(h ^ (Math.round(pt.x) & 0xFFFF), 16777619); h = Math.imul(h ^ (Math.round(pt.y) & 0xFFFF), 16777619) >>> 0; })); return h >>> 0; };

/** Forms for the start or the end of a word (`.beg`, `.end`), copies of the letters, ready to redraw. */
export const makeWordForms = (p, gids, where) => toolUnderDesigns(p, d => wordFormsMade(d, gids, where));
const wordFormsMade = (p, gids, where) => {
  let q = p; let made = 0; const suffix = where === 'start' ? 'beg' : 'end'; const inMasters = drawnInMasters(p);
  const at = new Map(); p.glyphs.forEach((g, i) => { if (!g.removed) at.set(g.name, i); });
  const pairs = new Map((edgeRule(p, where)?.pairs || []).map(x => [x[0], x]));
  gids.forEach((gid) => {
    const g = q.glyphs[gid]; if (!inked(g)) return;
    const name = `${g.name}.${suffix}`;
    if (!at.has(name)) { q = addGlyph(q, { name, advance: g.advance, contours: resolveContours(q, gid).map(c => c.map(pt => ({ ...pt }))) }); at.set(name, q.glyphs.length - 1); q = setMeta(q, [q.glyphs.length - 1], { tags: [where === 'start' ? 'word start' : 'word end'] }); q = inMasters(q, q.glyphs.length - 1, gid, m => ({ contours: resolveContours(m, gid), advance: m.glyphs[gid].advance })); made++; }
    pairs.set(g.name, [g.name, name]);
  });
  const list = [...pairs.values()];
  return { project: list.length ? putRule(q, r => r.kind === 'edge' && r.where === where, { kind: 'edge', where, feature: 'calt', pairs: list, ...summary(list.map(s => s[0])) }) : q, made };
};
export const dropForms = (p, kind, where) => putRule(p, r => r.kind === kind && (kind !== 'edge' || r.where === where), null);

// --- for rules.js ------------------------------------------------------------------------------------

/** Letters (with their other forms, conjuncts and ligatures) and marks, for telling where a word begins. */
const wordClasses = (p) => {
  const letters = []; const marks = [];
  p.glyphs.forEach((g, i) => {
    if (g.removed || i === 0 || !inked(g)) return;
    if (g.unicodes.length) { if (g.unicodes.some(cp => /[\p{Mn}\p{Me}]/u.test(String.fromCodePoint(cp)))) marks.push(i); else if (g.unicodes.some(cp => /[\p{L}\p{Mc}'’]/u.test(String.fromCodePoint(cp)))) letters.push(i); }
    else if (g.advance === 0 || /comb$|\.mark$/.test(g.name)) marks.push(i); else if (!g.name.startsWith('.')) letters.push(i);
  });
  return { letters, marks };
};
/**
 * The subtables of such a rule, tried in order: [{ backtrack, input, lookahead, map | null }]
 * (`map` null: here nothing changes). `at`: glyph name → id.
 */
export const formSubtables = (p, r, at) => {
  const id = (n) => at.get(n); const known = (n) => id(n) !== undefined;
  if (r.kind === 'edge') {
    const pairs = r.pairs.filter(x => x.every(known)); if (!pairs.length) return [];
    const { letters, marks } = wordClasses(p); const input = [pairs.map(x => id(x[0]))]; const map = new Map(pairs.map(([a, b]) => [id(a), id(b)]));
    const side = (l) => (r.where === 'start' ? { backtrack: l, input, lookahead: [] } : { backtrack: [], input, lookahead: l });
    const stop = [[letters]]; if (marks.length) stop.push(...[1, 2].map(n => (r.where === 'start' ? [letters, ...Array(n).fill(marks)] : [...Array(n).fill(marks), letters])));
    return [...(letters.length ? stop.map(l => ({ ...side(l), map: null })) : []), { ...side([]), map }];
  }
  const sets = r.sets.map(s => s.filter(known)).filter(s => s.length > 1 && s[0] === r.sets.find(x => x[0] === s[0])?.[0]); if (!sets.length) return [];
  const n = Math.max(...sets.map(s => s.length)); const col = (k) => sets.map(s => id(s[k % s.length]));
  const classes = Array.from({ length: n }, (_, k) => [...new Set(sets.flatMap(s => (s.length > k ? [id(s[k])] : [])))]);
  const all = new Set(classes.flat()); const rest = p.glyphs.flatMap((g, i) => (g.removed || all.has(i) ? [] : [i]));
  const out = [];
  for (let gap = 0; gap <= (rest.length ? 2 : 0); gap++) for (let k = 0; k < n - 1; k++) {
    const to = col(k + 1); out.push({ backtrack: [classes[k], ...Array(gap).fill(rest)], input: [sets.map(s => id(s[0]))], lookahead: [], map: new Map(sets.map((s, i) => [id(s[0]), to[i]])) });
  }
  return out;
};

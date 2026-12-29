// Kerning that knows heights (S22), for hands that step down as they join (Nastaliq). A joined group hangs from the line by its
// last letter, so its first letter stands the higher the more letters follow. Beside a letter that does not join on (ا ر و د)
// a group of two is close by and a group of four stands far above: there the letters can come nearer, one over the other.
// Plain kerning has one value for a pair; here the value depends on how many letters the next group has (two, three, four or more).
//
// What is kept: design.settings.heightKern = { step, rows: [{ left: name, by: [two, three, four] }] }. In the font it is a
// GPOS rule in context: the letter, the first form after it, then the middle forms up to the last.

import { resolveContours } from './project';
import { sideProfile } from './kernGroups';
import { joiningType } from './joining';
import { formsFrom } from './ownForms';
import { setSource, sourceOf } from './source';
import { chainSubtable } from './layoutMerge';
import { Writer } from './binary';

const r = Math.round; const median = (l) => { const s = l.slice().sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : 0; };
export const GROUPS = ['two letters', 'three letters', 'four or more'];
/** How far down each join steps, from the joining points of the middle forms: 0 on one line. */
export const stepOf = (p) => r(median(p.glyphs.flatMap(g => (!g.removed && g.meta?.curs?.entry && g.meta.curs.exit ? [g.meta.curs.entry[1] - g.meta.curs.exit[1]] : []))));

const partsOf = (p) => {
  const ids = (re, form) => p.glyphs.flatMap((g, i) => (!g.removed && (re.test(g.name) || formsFrom(p, i).some(x => x.form === form)) && (g.contours?.length || g.components?.length) ? [i] : [])); const by = new Map(p.glyphs.flatMap((g, i) => (g.removed ? [] : [[g.name, i]])));
  const lefts = p.glyphs.flatMap((g, i) => { if (g.removed || !(g.contours?.length || g.components?.length)) return []; const last = formsFrom(p, i).find(x => x.form === 'fina'); const root = last ? p.glyphs[last.letter] : g.name.endsWith('.fina') ? p.glyphs[by.get(g.name.slice(0, -5))] : g; return root?.unicodes?.some(c => joiningType(c) === 'R') && (root === g || root) ? [i] : []; });
  return { lefts, init: ids(/\.init$/, 'init'), medi: ids(/\.medi$/, 'medi'), fina: ids(/\.fina$/, 'fina') };
};
/** The nearest two inks come when the second stands `up` units higher; Infinity when they share no height. */
const nearest = (a, b) => { let best = Infinity; for (let i = 0; i < a.left.length; i++) { const x = a.left[i]; if (x === null) continue; for (let j = Math.max(0, i - 2); j <= Math.min(b.right.length - 1, i + 2); j++) if (b.right[j] !== null) best = Math.min(best, x + b.right[j] + Math.abs(i - j) * 4); } return best; };
/**
 * Work the values out from the shapes.
 * @returns {{ project, rows: { left: string, by: number[] }[], step: number }}  no rows when the letters do not step down
 */
export const measureHeightKern = (p, { bottom, top, most = 0.22 } = {}) => {
  const step = stepOf(p); const { lefts, init, medi, fina } = partsOf(p); if (step < p.upm * 0.01 || !lefts.length || !init.length || !fina.length) return { project: setHeightKern(p, null), rows: [], step };
  const prof = (gid, up = 0) => sideProfile(resolveContours(p, gid), p.glyphs[gid].advance, { bottom: bottom - up, top: top - up }); const firsts = init.slice(0, 40).map(g => [0, 1, 2, 3].map(n => prof(g, n * step)));
  const L = lefts.map(g => ({ g, s: prof(g) })); const flat = L.flatMap(({ s }) => firsts.map(f => nearest(s, f[0]))).filter(Number.isFinite); const usual = Math.max(p.upm * 0.02, median(flat));
  const rows = L.flatMap(({ g, s }) => { const cap = Math.min(p.upm * most, p.glyphs[g].advance * 0.6); const by = [1, 2, 3].map((n) => { const d = Math.min(...firsts.map(f => nearest(s, f[n]))); const v = Number.isFinite(d) ? usual - d : -cap; return r(Math.max(-cap, Math.min(p.upm * 0.06, v)) / 5) * 5 || 0; }); return by.some(v => Math.abs(v) >= p.upm * 0.012) ? [{ left: p.glyphs[g].name, by }] : []; });
  return { project: rows.length ? setHeightKern(p, { step, rows }) : setHeightKern(p, null), rows, step, medi: medi.length };
};
export const heightKernOf = (p) => sourceOf(p).settings?.heightKern || null;
export const setHeightKern = (p, v) => { const s = sourceOf(p).settings || {}; if (!v && !s.heightKern) return p; return setSource(p, { settings: { ...s, heightKern: v || undefined } }); };

/** The lookups for GPOS: the rule in context first, then the single adjustments it calls. `at`: the number the first of them will have. */
export const heightKernLookups = (p, at) => {
  const set = heightKernOf(p); if (!set?.rows?.length) return null; const id = new Map(p.glyphs.flatMap((g, i) => (g.removed ? [] : [[g.name, i]]))); const { init, medi, fina } = partsOf(p); if (!init.length || !fina.length) return null;
  const adjust = (n) => { const l = set.rows.flatMap(x => (id.has(x.left) && x.by[n] ? [[id.get(x.left), x.by[n]]] : [])).sort((a, b) => a[0] - b[0]); if (!l.length) return null; const w = new Writer(32 + l.length * 6); /* (the group stands at the left of the letter: to come nearer the letter moves as well, or only what is written before it would) */ w.u16(2).u16(8 + l.length * 4).u16(5).u16(l.length); l.forEach(([, v]) => w.i16(v).i16(v)); w.u16(1).u16(l.length); l.forEach(([g]) => w.u16(g)); return { gids: l.map(x => x[0]), table: w.toBytes() }; };
  const ways = [[2, [init, medi, medi]], [1, [init, medi, fina]], [0, [init, fina]]].flatMap(([n, ahead]) => { const a = adjust(n); return a && ahead.every(x => x.length) ? [{ a, ahead }] : []; }); if (!ways.length) return null;
  return [{ type: 8, flag: 8, subtables: ways.map((w, k) => chainSubtable({ input: [w.a.gids], lookahead: w.ahead, records: [{ seq: 0, lookup: at + 1 + k }] })) }, ...ways.map(w => ({ type: 1, flag: 0, subtables: [w.a.table] }))];
};

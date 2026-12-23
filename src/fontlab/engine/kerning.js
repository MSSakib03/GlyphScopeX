// Kerning kept in the project's source data: pairs of glyph names or @groups, compiled to GPOS.

import { sourceOf, setSource } from './source';

// ---------------------------------------------------------------------------
// Kerning: pairs of glyph names or @groups (kerning groups from source.js: @kern1.X / @kern2.X)
// ---------------------------------------------------------------------------

const groupsOf = (p) => sourceOf(p).groups || {};
const leftGroup = (p, name) => Object.keys(groupsOf(p)).find(k => k.startsWith('@kern1.') && groupsOf(p)[k].includes(name)) || null;
const rightGroup = (p, name) => Object.keys(groupsOf(p)).find(k => k.startsWith('@kern2.') && groupsOf(p)[k].includes(name)) || null;
/** Forms that stand in for a letter by a rule (in turn, at a word's edge, fitted): they are kerned as the letter. */
const standIns = (p) => {
  const of = new Map(); const put = (form, letter) => { if (form !== letter && !of.has(form)) of.set(form, letter); };
  (p.rules || []).forEach((r) => { if (r.kind === 'cycle') r.sets.forEach(s => s.slice(1).forEach(f => put(f, s[0]))); else if (r.kind === 'edge') r.pairs.forEach(([a, b]) => put(b, a)); else if (r.kind === 'fit') r.cases.forEach(c => put(c.to, r.sign)); });
  return of;
};
export const pairKey = (l, r) => `${l}|${r}`;

/**
 * The kerning value that applies to two glyphs, with where it comes from, in AFDKO's order:
 * glyph–glyph, glyph–group, group–glyph, group–group.
 */
export const kernFor = (p, leftName, rightName) => {
  const k = sourceOf(p).kerning || {};
  const lg = leftGroup(p, leftName); const rg = rightGroup(p, rightName);
  for (const key of [pairKey(leftName, rightName), rg && pairKey(leftName, rg), lg && pairKey(lg, rightName), lg && rg && pairKey(lg, rg)]) {
    if (key && k[key] !== undefined) return { value: k[key], key };
  }
  const of = standIns(p); if (of.has(leftName) || of.has(rightName)) return kernFor(p, of.get(leftName) || leftName, of.get(rightName) || rightName);
  return { value: 0, key: null };
};

/** Set a pair's value (0 removes it). By default the pair goes on the glyphs' groups when they have them. */
export const setKern = (p, left, right, value, { exception = false } = {}) => {
  const of = exception ? new Map() : standIns(p); const own = sourceOf(p).kerning?.[pairKey(left, right)] !== undefined; const leftName = own ? left : of.get(left) || left; const rightName = own ? right : of.get(right) || right;
  const l = exception ? leftName : leftGroup(p, leftName) || leftName;
  const r = exception ? rightName : rightGroup(p, rightName) || rightName;
  const kerning = { ...(sourceOf(p).kerning || {}) };
  const key = pairKey(l, r);
  if (!value) delete kerning[key]; else kerning[key] = Math.round(value);
  return setSource(p, { kerning });
};

/** Every pair as glyph ids, groups expanded, the more specific pair winning: Map left → [[right, value]]. */
export const flattenKerning = (p) => {
  const k = sourceOf(p).kerning || {};
  const groups = groupsOf(p);
  const ids = new Map(); p.glyphs.forEach((g, i) => { if (!g.removed && !ids.has(g.name)) ids.set(g.name, i); });
  const expand = (n) => (n.startsWith('@') ? (groups[n] || []) : [n]).map(x => ids.get(x)).filter(x => x !== undefined);
  const rank = (l, r) => (l.startsWith('@') ? 2 : 0) + (r.startsWith('@') ? 1 : 0); // lower wins
  const best = new Map(); // "l,r" → [rank, value]
  Object.entries(k).forEach(([key, v]) => {
    const [l, r] = key.split('|');
    const rk = rank(l, r);
    expand(l).forEach(a => expand(r).forEach((b) => {
      const id = `${a},${b}`;
      const cur = best.get(id);
      if (!cur || rk < cur[0]) best.set(id, [rk, v]);
    }));
  });
  const forms = [...standIns(p)].map(([f, l]) => [ids.get(f), ids.get(l)]).filter(x => x[0] !== undefined && x[1] !== undefined);
  if (forms.length && best.size) {
    const by = new Map(); forms.forEach(([f, l]) => (by.get(l) || by.set(l, []).get(l)).push(f));
    [...best].forEach(([id, [rk, v]]) => { const [a, b] = id.split(',').map(Number); [a, ...(by.get(a) || [])].forEach(x => [b, ...(by.get(b) || [])].forEach((y) => { const to = `${x},${y}`; const cur = best.get(to); if (!cur || cur[0] > rk + 4) best.set(to, [rk + 4, v]); })); });
  }
  const out = new Map();
  best.forEach(([, v], id) => { if (!v) return; const [a, b] = id.split(',').map(Number); (out.get(a) || out.set(a, []).get(a)).push([b, v]); });
  return out;
};

export const hasKerning = (p) => Object.keys(sourceOf(p).kerning || {}).length > 0;


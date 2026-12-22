// Kerning kept in the project's source data: pairs of glyph names or @groups, compiled to GPOS.

import { sourceOf, setSource } from './source';

// ---------------------------------------------------------------------------
// Kerning: pairs of glyph names or @groups (kerning groups from source.js: @kern1.X / @kern2.X)
// ---------------------------------------------------------------------------

const groupsOf = (p) => sourceOf(p).groups || {};
const leftGroup = (p, name) => Object.keys(groupsOf(p)).find(k => k.startsWith('@kern1.') && groupsOf(p)[k].includes(name)) || null;
const rightGroup = (p, name) => Object.keys(groupsOf(p)).find(k => k.startsWith('@kern2.') && groupsOf(p)[k].includes(name)) || null;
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
  return { value: 0, key: null };
};

/** Set a pair's value (0 removes it). By default the pair goes on the glyphs' groups when they have them. */
export const setKern = (p, leftName, rightName, value, { exception = false } = {}) => {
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
  const out = new Map();
  best.forEach(([, v], id) => { if (!v) return; const [a, b] = id.split(',').map(Number); (out.get(a) || out.set(a, []).get(a)).push([b, v]); });
  return out;
};

export const hasKerning = (p) => Object.keys(sourceOf(p).kerning || {}).length > 0;


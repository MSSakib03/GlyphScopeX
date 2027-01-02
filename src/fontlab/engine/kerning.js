// Kerning kept in the project's source data: pairs of glyph names or @groups, compiled to GPOS.

import { sourceOf, setSource } from './source';
import { readLayout, readKernPairs, kernAsGpos, kernTableUsed } from './layoutMerge';
import { readCoverage, readClassDef } from './layout';
import { SCRIPT_BY_ID, scriptOf, scriptOfName } from './scripts';

// ---------------------------------------------------------------------------
// Kerning: pairs of glyph names or @groups (kerning groups from source.js: @kern1.X / @kern2.X)
// ---------------------------------------------------------------------------

const groupsOf = (p) => sourceOf(p).groups || {};
const members = new WeakMap(); // the font's groups → by side, glyph name → its group
const groupOf = (p, name, side) => {
  const groups = groupsOf(p); if (!members.has(groups)) members.set(groups, {});
  const by = members.get(groups); if (!by[side]) { by[side] = new Map(); Object.keys(groups).forEach((k) => { if (k.startsWith(side)) groups[k].forEach(n => by[side].has(n) || by[side].set(n, k)); }); }
  return by[side].get(name) || null;
};
const leftGroup = (p, name) => groupOf(p, name, '@kern1.');
const rightGroup = (p, name) => groupOf(p, name, '@kern2.');
/** Forms that stand in for a letter by a rule (in turn, at a word's edge, fitted, in one language): they are kerned as the letter. */
const standing = new WeakMap(); // rules → their stand-ins
const standIns = (p) => {
  if (!p.rules) return new Map(); if (standing.has(p.rules)) return standing.get(p.rules);
  const of = new Map(); standing.set(p.rules, of); const put = (form, letter) => { if (form !== letter && !of.has(form)) of.set(form, letter); };
  (p.rules || []).forEach((r) => { if (r.kind === 'cycle') r.sets.forEach(s => s.slice(1).forEach(f => put(f, s[0]))); else if (r.kind === 'edge') r.pairs.forEach(([a, b]) => put(b, a)); else if (r.kind === 'fit') r.cases.forEach(c => put(c.to, r.sign)); else if (r.kind === 'near') r.cases.forEach(c => c.to.forEach((n, i) => put(n, (c.of || c.from)[i]))); else if (r.kind === 'sub' && r.feature === 'locl' && r.input.length === 1 && typeof r.output === 'string' && r.output.startsWith(`${r.input[0]}.`)) put(r.output, r.input[0]); });
  return of;
};
/** A glyph and what it stands in for, step by step, the glyph itself first (two forms that stand in for each other end it). */
const lineOf = (of, name) => { const line = [name]; for (let up = of.get(name); up !== undefined && !line.includes(up); up = of.get(up)) line.push(up); return line; };
/** A letter → the forms that stand in for it. */
export const formsOf = (p) => { const of = standIns(p); const out = new Map(); of.forEach((_, form) => lineOf(of, form).slice(1).forEach(n => (out.get(n) || out.set(n, []).get(n)).push(form))); return out; };
/** The glyph names of a group; a kerning group only has those that are in it first (a file can have a glyph in two of one side). */
export const inGroup = (p, name) => { const side = /^@kern[12]\./.exec(name)?.[0]; const list = groupsOf(p)[name] || []; return side ? list.filter(x => groupOf(p, x, side) === name) : list; };
/** What a new pair of two glyphs is kept under: their kerning groups, where they have them, else the letters themselves (a form that stands in for a letter goes with it). */
export const widePair = (p, left, right) => { const of = standIns(p); return [[left, leftGroup], [right, rightGroup]].map(([n, group]) => { const name = lineOf(of, n).pop(); return group(p, name) || name; }); };
/** Which of two pairs decides, where forms stand in for letters: the fewer steps up to the letters the sooner, then the glyphs before their groups; lower wins. */
const stepRank = (i, j, rank) => ((i + j) * 64 + i) * 4 + rank;
export const pairKey = (l, r) => `${l}|${r}`;

/** Names every font program takes ("|" and "@" mean something in kerning), and the same in words. */
export const validGlyphName = (n) => typeof n === 'string' && n.length <= 63 && /^[A-Za-z_.][A-Za-z0-9_.-]*$/.test(n);
export const GLYPH_NAME_RULE = 'A glyph name can have the letters A to Z, digits, dots, hyphens and underscores. It starts with a letter, a dot or an underscore, and has at most 63 characters.';

// ---------------------------------------------------------------------------
// The kerning an opened font brought along (GPOS 'kern', or an old 'kern' table)
// ---------------------------------------------------------------------------

const valueSize = (vf) => { let n = 0; for (let b = 0; b < 8; b++) if (vf & (1 << b)) n++; return n * 2; };
const NO_KERN = [0, true];
/** Which marks a lookup looks past: its flags without the one for joins, and the set of marks it goes by. */
export const laneOf = (l) => ({ flag: l.flag & 0xFF1E, markSet: l.flag & 0x10 ? l.markSet : null });
export const laneKey = ({ flag, markSet }) => `${flag} ${markSet ?? ''}`;
const pairReader = (bytes) => {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength); const u16 = (q) => v.getUint16(q);
  const L = readLayout(bytes, 'GPOS');
  const lookup = (l) => {
    const subs = l.subtables.map((st) => {
      const vf1 = u16(st + 4); const s1 = valueSize(vf1); const size = s1 + valueSize(u16(st + 6)); const at = (vf1 & 1 ? 2 : 0) + (vf1 & 2 ? 2 : 0);
      const cov = new Map(readCoverage(bytes, st + u16(st + 2)).map((g, i) => [g, i]));
      const val = (q) => (vf1 & 4 ? v.getInt16(q + at) : 0);
      if (u16(st) === 1) {
        return (a, b) => {
          if (!cov.has(a)) return null;
          const ps = st + u16(st + 10 + cov.get(a) * 2); let lo = 0; let hi = u16(ps) - 1;
          while (lo <= hi) { const m = (lo + hi) >> 1; const rec = ps + 2 + m * (2 + size); const g = u16(rec); if (g === b) return val(rec + 2); if (g < b) lo = m + 1; else hi = m - 1; }
          return null;
        };
      }
      const c1 = readClassDef(bytes, st + u16(st + 8)); const c2 = readClassDef(bytes, st + u16(st + 10)); const n1 = u16(st + 12); const n2 = u16(st + 14);
      return (a, b) => { const x = c1.get(a) || 0; const y = c2.get(b) || 0; return !cov.has(a) || x >= n1 || y >= n2 ? null : val(st + 16 + (x * n2 + y) * size); };
    });
    // the first subtable that knows the pair decides it
    return { skips: !!(l.flag & 8), lane: laneOf(l), find: (a, b) => { for (const s of subs) { const x = s(a, b); if (x !== null) return x; } return 0; } };
  };
  const made = new Map(); const get = (i) => { if (!made.has(i)) made.set(i, lookup(L.lookups[i])); return made.get(i); };
  const lists = new Map(); // script tag → its kerning lookups
  L.scripts.forEach((s) => {
    const list = [...new Set((s.dflt?.features || []).map(i => L.features[i]).filter(f => f?.tag === 'kern').flatMap(f => f.lookups))].filter(i => L.lookups[i]?.type === 2);
    if (list.length) lists.set(s.tag, list);
  });
  if (!lists.size) return null;
  const first = lists.get('DFLT') || lists.get('latn') || [...lists.values()][0];
  const all = [...new Map([first, ...lists.values()].map(l => [l.join(), l])).values()];
  const valueIn = (list, a, b) => {
    let sum = 0; let skips = true; let lane = null; let one = true;
    list.forEach((i) => { const l = get(i); const x = l.find(a, b); if (x) { sum += x; skips &&= l.skips; one &&= !lane || laneKey(lane) === laneKey(l.lane); lane = l.lane; } });
    return sum ? [sum, skips, one ? lane : undefined] : NO_KERN;
  };
  return (a, b, tags) => {
    if (tags) return valueIn(lists.get(tags.find(t => lists.has(t))) || first, a, b);
    // nothing tells the script: the first that kerns the pair is taken
    for (const list of all) { const x = valueIn(list, a, b); if (x[0]) return x; }
    return NO_KERN;
  };
};
const readers = new WeakMap(); // table bytes → reader (tables never change in place)
const filled = new WeakMap(); // a GPOS table → the same with the pairs of the font's old 'kern' table, for the scripts it doesn't kern itself
const withOldTable = (raw) => { if (!raw?.GPOS || !raw.kern) return raw; const had = filled.get(raw.GPOS); if (had?.kern === raw.kern) return had.to; let to = raw; try { to = kernAsGpos(raw); } catch { /* damaged: as it is */ } filled.set(raw.GPOS, { kern: raw.kern, to }); return to; };
const readerOf = (font) => {
  const raw = withOldTable(font);
  const read = (bytes, make) => { if (!bytes) return null; if (!readers.has(bytes)) { let r = null; try { r = make(bytes); } catch { /* a damaged table has no kerning */ } readers.set(bytes, r); } return readers.get(bytes); };
  return read(raw?.GPOS, pairReader) || read(raw?.kern, (bytes) => { const pairs = readKernPairs(bytes); return pairs.size ? (a, b) => { const x = pairs.get((a << 16) | b); return x ? [x, true] : NO_KERN; } : null; }); // (as kernToGpos writes them, and as text engines read them)
};
/** Whether some of the font's text is kerned by its old 'kern' table. */
export const kernsByTable = (p) => { try { return kernTableUsed(p.raw); } catch { return !!p.raw?.kern; } };

/** The OpenType scripts a pair is written in: by its characters, else by a glyph's name; null when nothing says. */
export const pairTags = (a, b) => {
  const cp = (g) => g?.unicodes[0]; const byChar = (g) => (cp(g) === undefined ? null : SCRIPT_BY_ID[scriptOf(cp(g))]?.ot);
  const known = byChar(a) || byChar(b); if (known) return known;
  // joining forms, conjuncts and alternates have no character; a plain name that reads as Latin says nothing
  const bare = [a, b].filter(g => g && cp(g) === undefined); if (!bare.length) return [];
  const id = bare.map(g => scriptOfName(g.name || '')).find(x => x && x !== 'Latn'); return id ? SCRIPT_BY_ID[id].ot : null;
};

/**
 * The font's own kerning, by glyph id: (left, right) → [value, does it look past marks, the lane of its lookup (laneOf) when it has one], or null
 * when it has none. A pair of the project replaces the font's; projects saved when the two were
 * added up (`kernAdds`) keep adding, so they look as they did.
 */
export const ownKern = (p) => {
  const read = sourceOf(p).kernAdds ? null : readerOf(p.raw);
  return read && ((a, b) => read(a, b, pairTags(p.glyphs[a], p.glyphs[b])));
};
const idMaps = new WeakMap();
const idsOf = (p) => { if (!idMaps.has(p.glyphs)) { const m = new Map(); p.glyphs.forEach((g, i) => { if (!g.removed && !m.has(g.name)) m.set(g.name, i); }); idMaps.set(p.glyphs, m); } return idMaps.get(p.glyphs); };
const ownValue = (p, l, r) => { const own = ownKern(p); if (!own) return 0; const ids = idsOf(p); const a = ids.get(l); const b = ids.get(r); return a === undefined || b === undefined ? 0 : own(a, b)[0]; };

/**
 * The kerning value that applies to two glyphs, with where it comes from, in AFDKO's order:
 * glyph–glyph, glyph–group, group–glyph, group–group, then the font's own (key null).
 */
export const kernFor = (p, leftName, rightName) => {
  const hit = projectKern(p, leftName, rightName);
  return hit.key ? hit : { value: ownValue(p, leftName, rightName), key: null };
};
const projectKern = (p, leftName, rightName) => {
  const k = sourceOf(p).kerning || {};
  const hit = (l, r) => {
    const lg = leftGroup(p, l); const rg = rightGroup(p, r); const key = [pairKey(l, r), rg && pairKey(l, rg), lg && pairKey(lg, r), lg && rg && pairKey(lg, rg)].find(x => x && k[x] !== undefined);
    return key ? { value: k[key], key } : null;
  };
  const own = hit(leftName, rightName); if (own) return own;
  const of = standIns(p);
  if (of.has(leftName) || of.has(rightName)) {
    const L = lineOf(of, leftName); const R = lineOf(of, rightName);
    for (const [i, j] of L.flatMap((_, a) => R.map((__, b) => [a, b])).slice(1).sort((a, b) => stepRank(...a, 0) - stepRank(...b, 0))) { const x = hit(L[i], R[j]); if (x) return x; }
  }
  return { value: 0, key: null };
};

/** Put a kerning table in, marked as one whose pairs replace the font's own (see ownKern). */
export const setKerning = (p, kerning) => setSource(p, { kerning, ...(!sourceOf(p).kernAdds && { kernOver: true }) });

/** How plain a pair is: glyph and glyph 0, glyph and group 1, group and glyph 2, two groups 3. */
export const rankOf = (key) => { const [l, r] = key.split('|'); return (l.startsWith('@') ? 2 : 0) + (r.startsWith('@') ? 1 : 0); }; // lower wins

/** Set a pair's value (0 removes it, or stays as 0 where a wider pair or the font's own would show through). By default the key that decides the pair now is changed (an exception stays one); a new pair goes on the glyphs' groups when they have them. */
export const setKern = (p, left, right, value, { exception = false } = {}) => {
  const now = exception ? pairKey(left, right) : projectKern(p, left, right).key;
  const [l, r] = now ? now.split('|') : widePair(p, left, right);
  const kerning = { ...(sourceOf(p).kerning || {}) };
  const key = pairKey(l, r);
  kerning[key] = Math.round(value) || 0;
  if (!kerning[key]) {
    const { [key]: _, ...without } = kerning;
    const bare = setKerning(p, without); const rest = projectKern(bare, left, right);
    const members = (n) => (n.startsWith('@') ? groupsOf(p)[n] || [] : [n]);
    const under = rest.key ? rest.value : ownKern(p) && members(l).some(a => members(r).some(b => ownValue(p, a, b)));
    if (!under) return bare;
  }
  return setKerning(p, kerning);
};

/**
 * Set many pairs one after the other, as setKern does each, without copying the whole kerning every time.
 * @param {(p, item) => [string, string, number]|null} pairOf  a pair's glyph names and value, or null to leave it; asked with those before it set
 */
export const setKerns = (p, items, pairOf) => {
  let q = p; let kerning = null; // (the object in `q`, which nobody else has yet)
  items.forEach((item) => {
    const pair = pairOf(q, item); if (!pair) return; const [left, right, value] = pair; const v = Math.round(value) || 0;
    if (!v) { q = setKern(q, left, right, 0); kerning = null; return; }
    const key = projectKern(q, left, right).key || pairKey(...widePair(q, left, right));
    if (!kerning) { kerning = { ...(sourceOf(q).kerning || {}) }; q = setKerning(q, kerning); }
    kerning[key] = v;
  });
  return q;
};

/** Every pair as glyph ids, groups expanded, the more specific pair winning: Map left → [[right, value]]. Pairs of 0 only with `zeros`. */
export const flattenKerning = (p, { zeros = false } = {}) => {
  const k = sourceOf(p).kerning || {};
  const ids = idsOf(p);
  const expand = (n) => (n.startsWith('@') ? inGroup(p, n) : [n]).map(x => ids.get(x)).filter(x => x !== undefined);
  const best = new Map(); // "l,r" → [rank, value]
  Object.entries(k).forEach(([key, v]) => {
    const [l, r] = key.split('|');
    const rk = rankOf(key);
    expand(l).forEach(a => expand(r).forEach((b) => {
      const id = `${a},${b}`;
      const cur = best.get(id);
      if (!cur || rk < cur[0]) best.set(id, [rk, v]);
    }));
  });
  const of = standIns(p); const by = new Map(); // a letter → the forms that stand in for it, with how many steps they are from it
  if (best.size) of.forEach((_, f) => { const form = ids.get(f); if (form !== undefined) lineOf(of, f).forEach((n, i) => { const l = ids.get(n); if (i && l !== undefined) (by.get(l) || by.set(l, []).get(l)).push([form, i]); }); });
  if (by.size) [...best].forEach(([id, [rk, v]]) => {
    const [a, b] = id.split(',').map(Number); const with0 = (g) => [[g, 0], ...(by.get(g) || [])];
    with0(a).forEach(([x, i]) => with0(b).forEach(([y, j]) => { if (!i && !j) return; const to = `${x},${y}`; const rank = stepRank(i, j, rk); const cur = best.get(to); if (!cur || cur[0] > rank) best.set(to, [rank, v]); }));
  });
  const out = new Map();
  best.forEach(([, v], id) => { if (!v && !zeros) return; const [a, b] = id.split(',').map(Number); (out.get(a) || out.set(a, []).get(a)).push([b, v]); });
  return out;
};

export const hasKerning = (p) => Object.keys(sourceOf(p).kerning || {}).length > 0;

/** Take kerning groups away together with the pairs (and the rooms of three glyphs) that use them. */
export const dropKernGroup = (p, name) => {
  const { [name]: _, ...groups } = groupsOf(p);
  const without = (o) => Object.fromEntries(Object.entries(o || {}).filter(([k]) => !k.split('|').includes(name))); const { kernIn } = sourceOf(p);
  return setSource(p, { groups, kerning: without(sourceOf(p).kerning), ...(kernIn && { kernIn: without(kernIn) }) });
};

/**
 * The glyphs a typed list means, among the ones the font has: names, /names, U+0995, or the
 * characters themselves ("O C G Q", "OCGQ").
 * @returns {{ names: string[], unknown: string[] }}
 */
export const glyphNamesIn = (p, text) => {
  const ids = idsOf(p); const byCp = new Map(); p.glyphs.forEach((g) => { if (!g.removed) g.unicodes.forEach((cp) => { if (!byCp.has(cp)) byCp.set(cp, g.name); }); });
  const names = new Set(); const unknown = new Set();
  String(text).split(/[\s,]+/).filter(Boolean).forEach((tok) => {
    const bare = tok.length > 1 && tok.startsWith('/') ? tok.slice(1) : tok;
    const code = /^(?:u\+?|uni)([0-9a-f]{4,6})$/i.exec(bare); const coded = code && byCp.get(parseInt(code[1], 16));
    if (ids.has(bare)) names.add(bare); else if (coded) names.add(coded);
    else if (bare === tok && [...tok].every(c => byCp.has(c.codePointAt(0)))) [...tok].forEach(c => names.add(byCp.get(c.codePointAt(0))));
    else unknown.add(tok);
  });
  return { names: [...names], unknown: [...unknown] };
};


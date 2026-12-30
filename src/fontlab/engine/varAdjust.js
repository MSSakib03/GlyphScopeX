// Position adjustments that change from master to master in a variable font, beside plain kerning
// and marks (varLayout.js): single adjustments (GPOS type 1), pairs outside 'kern' or called by a
// contextual rule (type 2) and the places where letters join (type 3).
//
// Lookup numbers say nothing across masters: a compiler shares or splits the lookups its rules call
// by the values in them. So they are matched by where they act: the feature that lists one, or the
// contextual rule (by glyph names) and the place in it that calls it. Where the masters' values ask
// for more lookups than the default master has, the others are added and its rules point to them.

import { Writer } from './binary';
import { readLayout } from './layoutMerge';
import { readCoverage, readClassDef } from './layout';

const MOST_PAIRS = 60000; const MOST_BYTES = 40000;
const viewOf = (b) => new DataView(b.buffer, b.byteOffset, b.byteLength);
export const sizeOf = (vf) => { let n = 0; for (let b = 0; b < 8; b++) if (vf & (1 << b)) n += 2; return n; };
/** The four plain numbers of a value record: x and y placement, x and y advance. */
export const numbers = (v, at, vf) => [0, 1, 2, 3].map((b) => { if (!(vf & (1 << b))) return 0; const n = v.getInt16(at); at += 2; return n; });

/**
 * What a lookup does by glyph name: `vals`, "name" or "left right" → its numbers (4 of a single adjustment, 8 of a
 * pair, 4 of a join, null where it has no such place); `bits`, the kinds of numbers it names for each glyph.
 * `apart`, the pairs that stand in a table with values for second glyphs: such a pair uses its second glyph up, whatever its own
 * values are, so that one is not looked at with the glyph behind it; `whole`, the first glyphs that such a table of classes has, which
 * use up any glyph behind them. Null when it names too many pairs.
 */
const readValues = (gpos, look, names) => {
  const v = viewOf(gpos); const u16 = (p) => v.getUint16(p); const vals = new Map(); const bits = [0, 0]; const apart = new Set(); const whole = new Set(); const shut = new Set(); // (first glyphs that a table of classes has decided)
  const put = (g, list) => { const n = names[g]; if (n && !vals.has(n)) vals.set(n, list); };
  for (const s of look.subtables) {
    const cov = readCoverage(gpos, s + u16(s + 2));
    if (look.type === 1) {
      const vf = u16(s + 4); bits[0] |= vf & 15; cov.forEach((g, i) => put(g, numbers(v, u16(s) === 2 ? s + 8 + i * sizeOf(vf) : s + 6, vf)));
    } else if (look.type === 3) {
      cov.forEach((g, i) => put(g, [0, 2].flatMap((k) => { const off = u16(s + 6 + i * 4 + k); return off ? [v.getInt16(s + off + 2), v.getInt16(s + off + 4)] : [null, null]; })));
    } else {
      const f1 = u16(s + 4); const f2 = u16(s + 6); const n1 = sizeOf(f1); const step = n1 + sizeOf(f2); bits[0] |= f1 & 15; bits[1] |= f2 & 15;
      const add = (l, r, at) => { const key = `${names[l]} ${names[r]}`; if (names[l] && names[r] && !vals.has(key) && !shut.has(l)) { vals.set(key, [...numbers(v, at, f1), ...numbers(v, at + n1, f2)]); if (f2) apart.add(key); } };
      if (u16(s) === 1) cov.forEach((l, i) => { const set = s + u16(s + 10 + i * 2); for (let k = 0; k < u16(set); k++) { const at = set + 2 + k * (2 + step); add(l, u16(at), at + 2); } });
      else {
        const c1 = readClassDef(gpos, s + u16(s + 8)); const c2 = readClassDef(gpos, s + u16(s + 10)); const cols = u16(s + 14);
        const rights = Array.from({ length: cols }, () => []); names.forEach((n, g) => { if (n) rights[c2.get(g) || 0]?.push(g); });
        for (const l of cov) {
          if (shut.has(l)) continue;
          for (let c = 0; c < cols; c++) {
            const at = s + 16 + ((c1.get(l) || 0) * cols + c) * step; const some = [...numbers(v, at, f1), ...numbers(v, at + n1, f2)].some(Boolean);
            if (some || (f2 && c)) rights[c].forEach(r => add(l, r, at));
            if (vals.size > MOST_PAIRS) return null;
          }
          shut.add(l); if (f2 && names[l]) whole.add(names[l]);
        }
      }
      if (vals.size > MOST_PAIRS) return null;
    }
  }
  return { vals, bits, apart, whole };
};

/** Every rule of a contextual lookup: the glyphs of each place (`before`, `input`, `after`) and what it calls (`at`: where the lookup's number stands). */
export const rulesOf = (gpos, { type, subtables }) => {
  const v = viewOf(gpos); const u16 = (p) => v.getUint16(p); const out = []; const chain = type === 8;
  const calls = (at, n) => Array.from({ length: n }, (_, i) => ({ place: u16(at + i * 4), at: at + i * 4 + 2, lookup: u16(at + i * 4 + 2) }));
  const run = (at, n) => Array.from({ length: n }, (_, i) => u16(at + i * 2));
  subtables.forEach((s) => {
    const f = u16(s);
    if (f === 3) {
      const cov = (list) => list.map(off => readCoverage(gpos, s + off));
      if (!chain) { const n = u16(s + 2); out.push({ before: [], input: cov(run(s + 6, n)), after: [], calls: calls(s + 6 + n * 2, u16(s + 4)) }); return; }
      let q = s + 2; const [before, input, after] = [0, 1, 2].map(() => { const n = u16(q); const list = cov(run(q + 2, n)); q += 2 + n * 2; return list; });
      out.push({ before, input, after, calls: calls(q + 2, u16(q)) }); return;
    }
    if (f !== 1 && f !== 2) return;
    const cov = readCoverage(gpos, s + u16(s + 2)); const defs = f === 1 ? [] : (chain ? [4, 6, 8] : [4]).map(at => readClassDef(gpos, s + u16(s + at)));
    // the glyphs of a class; class 0 is every glyph that no other class has
    const byClass = defs.map((d) => { const m = new Map(); d.forEach((c, g) => { if (c) (m.get(c) || m.set(c, []).get(c)).push(g); }); return m; });
    const glyphsIn = (k) => (c) => { if (f === 1) return [c]; const i = chain ? k : 0; return c ? byClass[i].get(c) || [] : { not: [...defs[i].keys()].filter(g => defs[i].get(g)) }; };
    const own = f === 2 && defs[chain ? 1 : 0]; const head = f === 1 ? 4 : chain ? 10 : 6;
    for (let i = 0; i < u16(s + head); i++) {
      const set = u16(s + head + 2 + i * 2) && s + u16(s + head + 2 + i * 2); if (!set) continue;
      const first = f === 1 ? [cov[i]] : cov.filter(g => (own.get(g) || 0) === i);
      for (let j = 0; j < u16(set); j++) {
        let q = set + u16(set + 2 + j * 2);
        if (!chain) { const n = u16(q); out.push({ before: [], input: [first, ...run(q + 4, n - 1).map(glyphsIn(0))], after: [], calls: calls(q + 4 + (n - 1) * 2, u16(q + 2)) }); continue; }
        const part = (less, k) => { const n = u16(q) - less; const list = run(q + 2, n).map(glyphsIn(k)); q += 2 + n * 2; return list; };
        const before = part(0, 0); const input = [first, ...part(1, 1)]; const after = part(0, 2);
        out.push({ before, input, after, calls: calls(q + 2, u16(q)) });
      }
    }
  });
  return out;
};

const ADJUSTS = new Set([1, 2, 3]);
/**
 * Where the adjusting lookups of one master act: a name of the place that is the same in every master → { lookup, at } (`at` null: a feature lists it).
 * `rooms`: the layer some contextual lookups are in (roomLayers.js), and the glyphs that count there. `every`: calls of other lookups (marks) too.
 */
export const placesOf = (gpos, L, names, shared, idOf, rooms = null, every = false) => {
  const tags = L.lookups.map(() => new Set()); L.features.forEach(f => f.lookups.forEach(i => tags[i]?.add(f.tag)));
  const listed = tags.map(t => [...t].sort().join()); const places = new Map(); const times = new Map();
  const nth = (key) => { const n = times.get(key) || 0; times.set(key, n + 1); return `${key}#${n}`; };
  const group = new Map(); L.lookups.forEach((l, i) => { if (listed[i] && ADJUSTS.has(l.type)) { const k = `${l.type} ${listed[i]}`; (group.get(k) || group.set(k, []).get(k)).push(i); } });
  group.forEach((list, k) => list.forEach((i, n) => { if (L.lookups[i].type !== 2 || !tags[i].has('kern')) places.set(`${k} ${n + 1}/${list.length}`, { lookup: i, at: null }); }));
  const setId = (known) => (gids) => { const not = gids.not; const list = [...new Set((not || gids).map(g => names[g]).filter(n => known.has(n)))].sort(); return !list.length && !not ? null : idOf(`${not ? '!' : ''}${list.join(' ')}`); };
  L.lookups.forEach((l, i) => {
    if (l.type !== 7 && l.type !== 8) return;
    const layer = rooms?.layers.get(i); const id = setId(layer === undefined ? shared : rooms.known); const room = layer !== undefined && { layer, kerns: tags[i].has('kern') || tags[i].has('dist') };
    rulesOf(gpos, l).forEach((r) => {
      const ids = [r.before, r.input, r.after].map(list => list.map(id)); if (ids.flat().includes(null)) return; // about glyphs that not every master has
      const rule = `${layer ? `~${layer} ` : ''}${listed[i]}:${ids.map(x => x.join(' ')).join('|')}`;
      if (!r.calls.length) places.set(nth(`${rule}@`), { lookup: null, at: null, rule: i });
      r.calls.forEach((c) => { const type = L.lookups[c.lookup]?.type; if (every || ADJUSTS.has(type)) places.set(nth(`${rule}@${c.place} ${type}`), { lookup: c.lookup, at: c.at, rule: i, ...room }); });
    });
  });
  return places;
};

/** The values of two lookups that both act on a place. */
const together = (a, b) => { if (!a || !b) return null; const vals = new Map(a.vals); b.vals.forEach((v, g) => { const had = vals.get(g); vals.set(g, had ? had.map((n, k) => n + v[k]) : v); }); return { vals, bits: [a.bits[0] | b.bits[0], a.bits[1] | b.bits[1]], apart: new Set([...a.apart, ...b.apart]), whole: new Set([...a.whole, ...b.whole]) }; };

const deviceAt = (w, from, at, inner, had) => { if (!had.has(inner)) { had.set(inner, w.pos - from); w.u16(0).u16(inner).u16(0x8000); } w.setU16(at, had.get(inner)); };
/** The bits of a value record: the kinds of numbers it names, and one more for each that varies. */
const bitsOf = (rows, from, least) => [0, 1, 2, 3].reduce((f, b) => f | (rows.some(x => x.now[from + b] || x.inner[from + b] !== null) ? 1 << b : 0) | (rows.some(x => x.inner[from + b] !== null) ? 16 << b : 0), least);
const writeValue = (w, x, from, vf, fix) => {
  for (let b = 0; b < 4; b++) if (vf & (1 << b)) w.i16(x.now[from + b]);
  for (let b = 0; b < 4; b++) if (vf & (16 << b)) { if (x.inner[from + b] !== null) fix.push([w.pos, x.inner[from + b]]); w.u16(0); }
};
const writeCov = (w, at, gids) => { w.setU16(at, w.pos); w.u16(1).u16(gids.length); gids.forEach(g => w.u16(g)); };
const chunksOf = (rows, size) => { const out = []; for (let i = 0; i < rows.length; i += size) out.push(rows.slice(i, i + size)); return out; };

/** Subtables of single adjustments: rows of { l, now: 4 numbers, inner: 4 rows of the variation store or null }. */
export const singles = (rows, bits) => chunksOf(rows.sort((a, b) => a.l - b.l), 1000).map((list) => {
  const vf = bitsOf(list, 0, bits[0]) || 4; const w = new Writer(1024); const fix = []; const had = new Map();
  w.u16(2).u16(0).u16(vf).u16(list.length); list.forEach(x => writeValue(w, x, 0, vf, fix));
  writeCov(w, 2, list.map(x => x.l)); fix.forEach(([at, inner]) => deviceAt(w, 0, at, inner, had));
  return w.toBytes();
});
/** Subtables of joins: rows of { l, now, inner }, the entry and then the exit. */
export const joins = (rows) => chunksOf(rows.sort((a, b) => a.l - b.l), 1000).map((list) => {
  const w = new Writer(1024); w.u16(1).u16(0).u16(list.length); const rec = list.map(() => { const at = w.pos; w.u16(0).u16(0); return at; });
  writeCov(w, 2, list.map(x => x.l));
  list.forEach((x, i) => [0, 2].forEach((k) => {
    if (x.now[k] === null) return;
    const from = w.pos; const [ix, iy] = [x.inner[k], x.inner[k + 1]]; const vary = ix !== null || iy !== null; w.setU16(rec[i] + k, from);
    w.u16(vary ? 3 : 1).i16(x.now[k]).i16(x.now[k + 1]); if (!vary) return;
    w.u16(0).u16(0); const had = new Map(); if (ix !== null) deviceAt(w, from, from + 6, ix, had); if (iy !== null) deviceAt(w, from, from + 8, iy, had);
  }));
  return w.toBytes();
});
/** Subtables of pairs: rows of { l, r, now: 8 numbers, inner, both }; `both`: it uses its second glyph up; `whole`: first glyphs that use up any glyph behind them (see readValues). */
const pairs = (rows, bits, whole) => [...[true, false].flatMap(both => pairsOf(rows.filter(x => x.both === both), both ? [bits[0], bits[1] || 4] : [bits[0], 0])), ...(whole.length ? [usedUp(whole)] : [])];
/** A table of classes that moves nothing: what stands behind these glyphs is used up. */
const usedUp = (gids) => { const w = new Writer(64); w.u16(2).u16(0).u16(4).u16(4).u16(0).u16(0).u16(1).u16(1).i16(0).i16(0); writeCov(w, 2, gids.sort((a, b) => a - b)); [8, 10].forEach((at) => { w.setU16(at, w.pos); w.u16(2).u16(0); }); return w.toBytes(); };
/** The same as tables of one kind: with values for second glyphs (`bits[1]`) or without. */
export const pairsOf = (rows, bits) => {
  const f1 = bitsOf(rows, 0, bits[0]) || 4; const f2 = bitsOf(rows, 4, bits[1]); const one = 2 + sizeOf(f1) + sizeOf(f2); const most = Math.floor(MOST_BYTES / (one + 24));
  const byLeft = new Map(); rows.forEach(x => (byLeft.get(x.l) || byLeft.set(x.l, []).get(x.l)).push(x));
  const tables = []; let left = 0; // (a first glyph with more pairs than fit goes on in the next subtable)
  [...byLeft].sort((a, b) => a[0] - b[0]).forEach(([l, list]) => chunksOf(list.sort((a, b) => a.r - b.r), most).forEach((part) => { if (part.length > left || tables[tables.length - 1].some(([g]) => g === l)) { tables.push([]); left = most; } tables[tables.length - 1].push([l, part]); left -= part.length; }));
  return tables.map((sets) => {
    const w = new Writer(2048); w.u16(1).u16(0).u16(f1).u16(f2).u16(sets.length); const rec = sets.map(() => { const at = w.pos; w.u16(0); return at; });
    writeCov(w, 2, sets.map(([l]) => l));
    sets.forEach(([, list], i) => {
      const from = w.pos; const fix = []; const had = new Map(); w.setU16(rec[i], from); w.u16(list.length);
      list.forEach((x) => { w.u16(x.r); writeValue(w, x, 0, f1, fix); writeValue(w, x, 4, f2, fix); }); fix.forEach(([at, inner]) => deviceAt(w, from, at, inner, had));
    });
    return w.toBytes();
  });
};

/**
 * The adjustments of the default master's GPOS that vary.
 * @param {{ glyphs: { name: string }[], raw: { GPOS?: Uint8Array }, joins?: Map<string, (number|null)[]>, rooms?: { layer: number, layers: Map<number, number>, known: Set<string> } }[]} projects  the masters; `joins`: where glyphs join in one, entry and exit, instead of what its table says; `rooms`: see roomLayers.js
 * @param {number} main  the default one
 * @param {(values: number[]) => number|null} rowFor  a value in each master → its row in the variation store, null when it stays
 * @param {Set<string>} still  glyphs whose drawing does not vary: they are moved as in the default
 * @returns {{ replaced: Map<number, Uint8Array[]>, added: object[], calls: Map<number, number>, varying: number, skipped: string[] }}
 *   replaced: lookup → its new subtables; added: lookups that come after the font's own; calls: where a rule names a lookup → its new number
 */
export const varyingAdjustments = (projects, main, rowFor, still) => {
  const out = { replaced: new Map(), added: [], calls: new Map(), varying: 0, skipped: [] }; const tables = projects.map(p => p.raw.GPOS || null);
  if (!tables[main]) return out;
  const names = projects.map((p) => { const seen = new Set(); return p.glyphs.map((g) => { const n = g?.name; if (!n || seen.has(n)) return null; seen.add(n); return n; }); });
  const has = names.map(list => new Set(list.filter(Boolean))); const shared = new Set([...has[main]].filter(n => has.every(s => s.has(n)))); const gidOf = new Map(names[main].flatMap((n, i) => (n ? [[n, i]] : [])));
  const layouts = tables.map(t => readLayout(t, 'GPOS')); const L = layouts[main];
  if (!L.lookups.some(l => ADJUSTS.has(l.type) || l.type > 6) && !layouts.some(x => x.lookups.some(l => l.type === 7 || l.type === 8))) return out;
  const ids = new Map(); const idOf = (text) => { if (!ids.has(text)) ids.set(text, ids.size); return ids.get(text); };
  const places = layouts.map((x, m) => (tables[m] ? placesOf(tables[m], x, names[m], shared, idOf, projects[m].rooms) : new Map()));
  const read = new Map(); const valuesOf = (m, i) => { const key = `${m} ${i}`; if (!read.has(key)) read.set(key, readValues(tables[m], layouts[m].lookups[i], names[m])); return read.get(key); };

  const sites = new Map(); // the default's lookups → where they act
  places[main].forEach((site, key) => { if (site.lookup !== null) (sites.get(site.lookup) || sites.set(site.lookup, []).get(site.lookup)).push({ ...site, key }); });
  // a master can say more of a place than the default: a change of a room of three glyphs is a rule of its own, on top of the one in the master's table. What it adds goes with the last of the default's
  const more = places.map(() => new Map()); const nextOf = (key) => key.replace(/#(\d+)$/, (_, n) => `#${Number(n) + 1}`);
  places.forEach((x, m) => m !== main && places[main].forEach((site, key) => {
    if (site.lookup === null || L.lookups[site.lookup].type !== 1 || !key.includes('#') || places[main].has(nextOf(key)) || !x.has(key)) return;
    const acting = new Set([x.get(key).rule]); const list = []; for (let k = nextOf(key); x.has(k); k = nextOf(k)) { const { lookup, rule } = x.get(k); if (!acting.has(rule)) { acting.add(rule); list.push(lookup); } x.delete(k); } // (of two in one lookup the first acts alone)
    if (list.length) more[m].set(key, list);
  }));
  if (places.some((x, m) => m !== main && [...x.keys()].some(k => !places[main].has(k)))) out.skipped.push('position adjustments that the default font does not have');
  sites.forEach((list, i) => {
    const look = L.lookups[i]; const own = valuesOf(main, i); const name = `position lookup ${i + 1}`;
    if (!own) { out.skipped.push(`${name}, which has too many pairs`); return; }
    const KEEP = 'as it is'; const made = new Map(); // which lookup of each master it is → what that gives
    const tableFor = (site) => {
      const away = (m) => site.layer !== undefined && (projects[m].rooms?.layer || 0) !== site.layer; // (a master whose contexts are another layer: what this one says is nothing there)
      const stays = (l) => still.has(l) && look.type !== 2 && !site.kerns;
      const joined = (m) => (look.type === 3 && m !== main && projects[m].joins) || null; const twins = places.map((x, m) => (m === main ? i : away(m) ? -3 : x.get(site.key)?.lookup ?? (joined(m) ? -2 : -1))); if (twins.includes(-1)) return null;
      const id = twins.map((j, m) => [j, ...(more[m].get(site.key) || [])].join('+')).join() + (site.kerns ? ' kerns' : ''); if (made.has(id)) return made.get(id);
      const all = twins.map((j, m) => (j < -1 ? { vals: new Map(), bits: [0, 0], apart: new Set(), whole: new Set() } : [j, ...(more[m].get(site.key) || [])].map(k => valuesOf(m, k)).reduce(together))); if (all.some(x => !x)) return null;
      const zero = own.vals.size ? [...own.vals.values()][0].map(() => (look.type === 3 ? null : 0)) : Array(look.type === 2 ? 8 : 4).fill(0);
      const rows = []; let varies = 0; const text = [];
      new Set(all.flatMap(x => [...x.vals.keys()])).forEach((key) => {
        const [l, r] = key.split(' '); if (!gidOf.has(l) || (r && !gidOf.has(r))) return;
        const now = own.vals.get(key) || (look.type === 3 ? null : zero); if (!now) return;
        // (a master without one of the glyphs says nothing of it)
        const each = all.map((x, m) => (stays(l) ? now : joined(m)?.get(l) || (has[m].has(l) && (!r || has[m].has(r)) ? x.vals.get(key) || (look.type === 3 ? now : zero) : now)));
        const inner = now.map((n, k) => (n === null ? null : rowFor(each.map(x => x[k] ?? n))));
        if (inner.some(x => x !== null)) { varies++; text.push(`${key} ${inner.join()}`); } else if (!own.vals.has(key)) return;
        rows.push({ l: gidOf.get(l), ...(r && { r: gidOf.get(r), both: (own.vals.has(key) ? own.apart.has(key) : all.some(x => x.apart.has(key))) || now.slice(4).some(Boolean) || inner.slice(4).some(x => x !== null) }), now, inner });
      });
      const bits = all.reduce((b, x) => [b[0] | x.bits[0], b[1] | x.bits[1]], [0, 0]);
      const result = varies ? { id: text.sort().join(';'), rows, bits, varies } : { id: KEEP };
      made.set(id, result); return result;
    };
    let failed = false; const wants = list.map((site) => { const t = tableFor(site); if (!t) failed = true; return { site, t: t || { id: KEEP } }; });
    // rules kept once in the file for several places can only call one lookup
    const byAt = new Map(); wants.forEach((x) => { if (x.site.at !== null) (byAt.get(x.site.at) || byAt.set(x.site.at, []).get(x.site.at)).push(x); });
    byAt.forEach((same) => { if (new Set(same.map(x => x.t.id)).size > 1) { failed = true; same.forEach((x) => { x.t = { id: KEEP }; }); } });
    if (failed) out.skipped.push(name);
    const results = new Map(wants.map(x => [x.t.id, x.t])); if (!wants.some(x => x.t.varies)) return;
    // what a feature lists keeps its number; so does what stays as it is
    const kerns = look.type === 2 && L.features.some(f => f.tag === 'kern' && f.lookups.includes(i));
    const first = kerns ? KEEP : wants.find(x => x.site.at === null)?.t.id ?? (results.has(KEEP) ? KEEP : wants[0].t.id);
    results.forEach((t) => {
      const rows = t.varies ? t.rows : [...own.vals].filter(([key]) => key.split(' ').every(n => gidOf.has(n))).map(([key, now]) => { const [l, r] = key.split(' '); return { l: gidOf.get(l), ...(r && { r: gidOf.get(r), both: own.apart.has(key) }), now, inner: now.map(() => null) }; });
      const subtables = () => (look.type === 1 ? singles(rows, t.bits || own.bits) : look.type === 2 ? pairs(rows, t.bits || own.bits, [...own.whole].flatMap(n => (gidOf.has(n) ? [gidOf.get(n)] : []))) : joins(rows)); if (t.varies) out.varying += t.varies;
      if (t.id === first) { if (t.varies) out.replaced.set(i, subtables()); return; }
      const number = L.lookups.length + out.added.length; out.added.push({ type: look.type, flag: look.flag, markSet: look.markSet, subtables: subtables() });
      wants.forEach(({ site, t: to }) => { if (to.id === t.id) out.calls.set(site.at, number); });
    });
  });
  return out;
};

/** Whether a pair lookup moves anything but the first glyph along the line (kerning right to left moves it by as much as its room). */
const movesMore = (gpos, l) => {
  const v = viewOf(gpos); const u16 = (p) => v.getUint16(p);
  return l.subtables.some((s) => {
    const [f1, f2] = [u16(s + 4), u16(s + 6)]; if (!(f1 & 0x0B) && !(f2 & 0x0F)) return false; const n1 = sizeOf(f1); const step = n1 + sizeOf(f2);
    const more = (at) => { const [x, y, room, down] = numbers(v, at, f1); return !!(y || down || (x && x !== room)) || numbers(v, at + n1, f2).some(Boolean); };
    if (u16(s) === 2) { for (let i = u16(s + 12) * u16(s + 14) - 1; i >= 0; i--) if (more(s + 16 + i * step)) return true; return false; }
    for (let i = 0; i < u16(s + 8); i++) { const set = s + u16(s + 10 + i * 2); for (let k = 0; k < u16(set); k++) if (more(set + 4 + k * (2 + step))) return true; } return false;
  });
};
/**
 * What the kerning of the masters moves besides the room behind a first glyph (varLayout.js): up or down, or the second glyph. Pair lookups
 * that are nothing by themselves and vary, to stand beside the font's own. `rtl(l, r)`: there a glyph is moved by as much as its room;
 * `usersOf(layout, i)`: which languages have a lookup, null for every one of its scripts.
 * @returns {{ lookups: object[], skipped: string[] }}
 */
export const varyingRest = (projects, main, rowFor, rtl, usersOf) => {
  const out = { lookups: [], skipped: [] }; const gidOf = new Map(); projects[main].glyphs.forEach((g, i) => { if (g?.name && !gidOf.has(g.name)) gidOf.set(g.name, i); });
  const have = projects.map(p => new Set(p.glyphs.map(g => g?.name))); const uses = new Map(); // who has them, and past which marks → { use, flag, markSet, looks: of each master }
  [main, ...projects.map((_, m) => m).filter(m => m !== main)].forEach((m) => {
    const { GPOS } = projects[m].raw;
    if (!GPOS) return; const L = readLayout(GPOS, 'GPOS');
    new Set(L.features.filter(f => f.tag === 'kern').flatMap(f => f.lookups)).forEach((i) => {
      const l = L.lookups[i]; if (l?.type !== 2 || !movesMore(GPOS, l)) return;
      const use = usersOf(L, i); const key = `${l.flag} ${JSON.stringify(use)}`; const u = uses.get(key) || uses.set(key, { use, flag: m === main ? l.flag : l.flag & ~0x10, markSet: m === main ? l.markSet : null, looks: projects.map(() => []) }).get(key); u.looks[m].push(l);
    });
  });
  uses.forEach(({ use, flag, markSet, looks }) => {
    const read = looks.map((list, m) => { const names = list.length ? projects[m].glyphs.map(g => g?.name || null) : null; return list.map(l => readValues(projects[m].raw.GPOS, l, names)).reduce(together, { vals: new Map(), bits: [0, 0], apart: new Set(), whole: new Set() }); });
    if (read.includes(null)) { out.skipped.push('kerning that moves letters up or down, which has too many pairs'); return; }
    const rows = [];
    new Set(read.flatMap(x => [...x.vals.keys()])).forEach((key) => {
      const [l, r] = key.split(' '); if (!gidOf.has(l) || !gidOf.has(r)) return; const [a, b] = [gidOf.get(l), gidOf.get(r)]; const moved = rtl(a, b);
      const rest = (v) => (v ? v.map((n, k) => (k === 2 ? 0 : k === 0 && moved ? n - v[2] : n)) : Array(8).fill(0)); const own = rest(read[main].vals.get(key));
      const each = read.map((x, m) => (have[m].has(l) && have[m].has(r) ? rest(x.vals.get(key)) : own)); const inner = own.map((n, k) => rowFor(each.map(v => v[k] - n)));
      if (inner.some(x => x !== null)) rows.push({ l: a, r: b, now: Array(8).fill(0), inner, both: inner.slice(4).some(x => x !== null) });
    });
    if (rows.length) out.lookups.push({ type: 2, flag, markSet, use, subtables: pairs(rows, [0, 0], []) });
  });
  return out;
};

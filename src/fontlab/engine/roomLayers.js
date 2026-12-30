// Rules in context that not every master has (kerning of three letters above all), for a variable font built from masters.
//
// What varies are the values of the default master's lookups (varAdjust.js). A master whose rules in context are not those of the
// default gets a layer: a copy of all its own, put behind the default's, in which every value is 0. At that master the values of its
// layer grow to its own while those of the default's rules go to 0; at every other master the layer says nothing. So each
// master has exactly its own rules, also where two of them speak of the same letters. Masters with the same rules share a layer.
// Only lookups whose rules call nothing but adjustments and pairs can be such a copy: a mark or a join has no place that is nothing.

import { gdefWithSets } from './gdef';
import { layoutInOrder, marksSeen, marksThere } from './layoutOrder';
import { mergeLayout, readLayout } from './layoutMerge';
import { placesOf, rulesOf } from './varAdjust';
import { styleName } from './project';

const MOST_BYTES = 300000; // a layer larger than this is out of proportion to the font

/** The contextual lookups a feature lists whose rules call single adjustments and pairs only, and what they call. */
const plainContexts = (gpos, L) => {
  const listed = new Set(L.features.flatMap(f => f.lookups)); const all = new Set(); const called = new Set();
  L.lookups.forEach((l, i) => {
    if ((l.type !== 7 && l.type !== 8) || !listed.has(i)) return; const calls = [...new Set(rulesOf(gpos, l).flatMap(r => r.calls.map(c => c.lookup)))];
    if (calls.every(c => L.lookups[c]?.type === 1 || L.lookups[c]?.type === 2)) { all.add(i); calls.forEach(c => called.add(c)); }
  });
  return { all, called };
};

/**
 * @param {{ glyphs: { name: string }[], raw: { GPOS?: Uint8Array, GDEF?: Uint8Array }, marks?: object, style?: string }[]} projects
 * @returns {{ projects: object[], skipped: string[] }} the default one with the layers in its tables; each with `rooms`, its layer and that of its contextual lookups
 */
export const withRoomLayers = (projects, main) => {
  const skipped = []; const none = { projects, skipped }; const tables = projects.map(p => p.raw.GPOS || null); const layouts = tables.map(t => readLayout(t, 'GPOS')); if (!layouts.some(L => L.lookups.some(l => l.type === 7 || l.type === 8))) return none;
  const contexts = layouts.map((L, m) => plainContexts(tables[m], L));
  const names = projects.map((p) => { const seen = new Set(); return p.glyphs.map((g) => { const n = g?.removed ? null : g?.name; if (!n || seen.has(n)) return null; seen.add(n); return n; }); });
  const has = names.map(list => new Set(list.filter(Boolean))); const shared = new Set([...has[main]].filter(n => has.every(s => s.has(n)))); const ids = new Map(); const idOf = (text) => { if (!ids.has(text)) ids.set(text, ids.size); return ids.get(text); };
  // rules that place marks or joins cannot be a layer: those the default lacks are told of
  const others = layouts.map((L, m) => (L.lookups.some((l, i) => l.type > 6 && !contexts[m].all.has(i)) ? [...placesOf(tables[m], L, names[m], shared, idOf, null, true)].filter(([, x]) => x.rule !== undefined && !contexts[m].all.has(x.rule)).map(x => x[0].replace(/#\d+$/, '')) : [])); const here = new Set(others[main]);
  others.forEach((list, m) => { if (list.some(k => !here.has(k))) skipped.push(`rules in context for marks that only ${projects[m].style || styleName(projects[m])} has`); }); if (!contexts.some(c => c.all.size)) return none;
  const keysOf = (known) => layouts.map((L, m) => (tables[m] ? [...placesOf(tables[m], L, names[m], known, idOf)].filter(([, x]) => contexts[m].all.has(x.rule)).map(x => x[0]) : []));
  // (a glyph that some master lacks does not count, unless a rule would be forgotten for it)
  let known = shared; let keys = keysOf(shared); const wide = keysOf(has[main]); if (wide.some((k, m) => k.length !== keys[m].length)) { known = has[main]; keys = wide; }
  const own = new Set(keys[main]); const fits = (list) => { const mine = new Set(list); return list.every(k => own.has(k) || own.has(k.replace(/#\d+$/, '#0'))) && keys[main].every(k => mine.has(k)); };
  const at = new Map(names[main].flatMap((n, i) => (n ? [[n, i]] : []))); const layers = new Map(); let count = 0;
  let { GPOS = null, GDEF = null } = projects[main].raw; const first = new Map([...contexts[main].all].map(i => [i, 0]));
  const rooms = projects.map((p, m) => {
    if (m === main || fits(keys[m])) return { layer: 0, layers: new Map([...contexts[m].all].map(i => [i, 0])), known };
    const L = layouts[m]; const { all, called } = contexts[m]; const to = names[m].map(n => (n ? at.get(n) : undefined)); const seen = p.marks?.sets || p.marks?.attach ? p.marks : marksSeen(tables[m], p.raw.GDEF);
    const { look, added } = marksThere(GDEF, seen, to); const flags = [...all].map((i) => { const x = look(L.lookups[i]); return `${x.flag} ${x.markSet}`; }); const same = `${flags.join()}:${keys[m].join(' ')}`;
    if (!layers.has(same)) {
      let table = null; try { table = all.size ? layoutInOrder(tables[m], to, { zero: true, keep: i => all.has(i) || called.has(i), named: i => all.has(i), look }) : null; if (table && table.length > MOST_BYTES) throw new Error('too large'); const from = readLayout(GPOS, 'GPOS').lookups.length; const next = table ? mergeLayout('GPOS', GPOS, table, { glyphOffset: 0 }) : GPOS; count++; layers.set(same, count); all.forEach(i => first.set(from + i, count)); GPOS = next; if (table && added.length) GDEF = gdefWithSets(projects[main], GDEF, added); }
      catch { layers.set(same, 0); }
    }
    const layer = layers.get(same); if (!layer) skipped.push(`rules in context that only ${p.style || styleName(p)} has, which are too many`);
    return { layer, layers: new Map([...all].map(i => [i, layer])), known };
  });
  if (!count) return { projects, skipped };
  return { skipped, projects: projects.map((p, m) => ({ ...p, rooms: m === main ? { layer: 0, layers: first, known } : rooms[m], ...(m === main && { raw: { ...p.raw, ...(GPOS && { GPOS }), ...(GDEF && { GDEF }) } }) })) };
};

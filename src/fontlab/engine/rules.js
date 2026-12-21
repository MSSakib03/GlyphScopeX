// Rules a person writes for a font: ligatures, conjuncts and other replacements (GSUB), and
// kerning pairs (GPOS). They are kept with the project as data and joined to the font's own
// layout each time the font is built, so they can be changed or removed later.

import { writeLayout, ligatureSubtable, singleSubtable, multipleSubtable, alternateSubtable, chainSubtable, pairPosSubtables, mergeLayout } from './layoutMerge';
import { buildAnchorLookups, gdefWithMarks, gdefWithCarets } from './anchors';
import { flattenKerning, hasKerning } from './kerning';

/** Features a rule can go in, with what they are for. Indic forms (Bangla, Hindi and the other Indic scripts) only act in Indic text. */
export const RULE_FEATURES = [
  { tag: 'liga', label: 'Ligature (on by default)', kind: 'sub' },
  { tag: 'dlig', label: 'Optional ligature (off unless asked for)', kind: 'sub' },
  { tag: 'salt', label: 'Alternate (off unless asked for)', kind: 'sub' },
  { tag: 'ss01', label: 'Style set 1 (off unless asked for)', kind: 'sub' },
  { tag: 'ss02', label: 'Style set 2 (off unless asked for)', kind: 'sub' },
  { tag: 'akhn', label: 'Conjunct (যুক্তাক্ষর), such as ক্ষ or न्त', kind: 'sub', indic: true },
  { tag: 'rphf', label: 'Reph (র্ or र् above the letter)', kind: 'sub', indic: true },
  { tag: 'blwf', label: 'Below form, such as ra-phala (্র)', kind: 'sub', indic: true },
  { tag: 'pstf', label: 'After form, such as ya-phala (্য)', kind: 'sub', indic: true },
  { tag: 'half', label: 'Half form (a letter with hasanta before another)', kind: 'sub', indic: true },
  { tag: 'pres', label: 'Presentation form, such as রু or ক্র', kind: 'sub', indic: true },
  { tag: 'kern', label: 'Kerning pair', kind: 'kern' },
];
// Every script a rule may be for: Latin, Greek and Cyrillic, and the Indic scripts (old and new tags)
export const RULE_SCRIPTS = ['DFLT', 'latn', 'grek', 'cyrl', 'beng', 'bng2', 'deva', 'dev2', 'guru', 'gur2', 'gujr', 'gjr2', 'orya', 'ory2', 'taml', 'tml2', 'telu', 'tel2', 'knda', 'knd2', 'mlym', 'mlm2'];

/** Glyph ids for names (first match), or null where a name isn't in the font. */
const idsOf = (p, names) => {
  const at = new Map(); p.glyphs.forEach((g, i) => { if (!g.removed && !at.has(g.name)) at.set(g.name, i); });
  return names.map(n => (at.has(n) ? at.get(n) : null));
};

/**
 * Lookups for a project's rules.
 * @returns {{ GSUB: Uint8Array|null, GPOS: Uint8Array|null, problems: { index: number, message: string }[] }}
 */
export const buildRuleTables = (p, rules = p.rules || []) => {
  const problems = [];
  const sub = new Map(); // feature|flag → { ligs: [], singles: Map, multi, alts, ctx: [] }
  const slot = (r) => { const k = `${r.feature}|${r.flag || 0}`; if (!sub.has(k)) sub.set(k, { tag: r.feature, flag: r.flag || 0, ligs: [], singles: new Map(), multi: new Map(), alts: new Map(), ctx: [] }); return sub.get(k); };
  // kerning from the source data (groups expanded), then pairs written as rules
  const pairs = flattenKerning(p); // left → [[right, value]]
  rules.forEach((r, index) => {
    if (r.kind === 'ctx') {
      const sets = (list) => (list || []).map(names => idsOf(p, names));
      const all = [...(r.backtrack || []), ...r.input, ...(r.lookahead || [])].flat();
      const outNames = [].concat(r.output);
      const missing = [...all, ...outNames].filter(n => idsOf(p, [n])[0] === null);
      if (missing.length) { problems.push({ index, message: `Not in the font: ${[...new Set(missing)].join(', ')}` }); return; }
      if (r.input.length !== 1) { problems.push({ index, message: 'A rule in context replaces one marked glyph (or class).' }); return; }
      const from = idsOf(p, r.input[0]); const to = idsOf(p, outNames);
      if (to.length !== 1 && to.length !== from.length) { problems.push({ index, message: 'The marked class and the result need the same number of glyphs.' }); return; }
      const map = new Map(from.map((g, k) => [g, to.length === 1 ? to[0] : to[k]]));
      slot(r).ctx.push({ backtrack: sets(r.backtrack), input: [from], lookahead: sets(r.lookahead), map });
      return;
    }
    const outs = r.kind === 'alt' ? (r.alternates || []) : r.kind === 'sub' ? (r.outputs?.length ? r.outputs : [r.output]) : [];
    const ids = idsOf(p, [...r.input, ...outs]);
    const missing = [...r.input, ...outs].filter((_, i) => ids[i] === null);
    if (missing.length) { problems.push({ index, message: `Not in the font: ${missing.join(', ')}` }); return; }
    if (r.kind === 'alt' || (r.kind === 'sub' && r.outputs?.length > 1)) {
      if (r.input.length !== 1 || !outs.length) { problems.push({ index, message: r.kind === 'alt' ? 'Alternates replace one glyph.' : 'Only one glyph can become several.' }); return; }
      const f = slot(r); const key = r.kind === 'alt' ? 'alts' : 'multi';
      f[key] ||= new Map();
      if (f[key].has(ids[0])) { problems.push({ index, message: 'An earlier rule in this feature already replaces that glyph.' }); return; }
      f[key].set(ids[0], ids.slice(1));
      return;
    }
    if (r.kind === 'kern') {
      if (r.input.length !== 2 || !Number.isFinite(r.value)) { problems.push({ index, message: 'A kerning pair needs two glyphs and a number.' }); return; }
      const [l, rt] = ids;
      const list = pairs.get(l) || pairs.set(l, []).get(l);
      const at = list.findIndex(([x]) => x === rt);
      if (at >= 0) list[at] = [rt, Math.round(r.value)]; else list.push([rt, Math.round(r.value)]);
      return;
    }
    const input = ids.slice(0, r.input.length); const out = ids[ids.length - 1];
    if (!input.length) { problems.push({ index, message: 'Nothing to replace.' }); return; }
    const f = slot(r);
    if (input.length === 1) {
      if (f.singles.has(input[0])) { problems.push({ index, message: 'An earlier rule in this feature already replaces that glyph.' }); return; }
      f.singles.set(input[0], out);
    } else {
      if (f.ligs.some(l => l.input.join() === input.join())) { problems.push({ index, message: 'An earlier rule in this feature already replaces those glyphs.' }); return; }
      f.ligs.push({ input, out });
    }
  });

  let GSUB = null;
  if (sub.size) {
    const lookups = []; const byTag = new Map(); const nested = [];
    [...sub.keys()].sort().forEach(k => {
      const f = sub.get(k); const idx = byTag.get(f.tag) || byTag.set(f.tag, []).get(f.tag);
      const flag = f.flag;
      // rules in context first: they look at the glyphs before the plain rules change them
      f.ctx.forEach((c) => { idx.push(lookups.length); lookups.push({ type: 6, flag, ctx: c }); });
      if (f.ligs.length) { idx.push(lookups.length); lookups.push({ type: 4, flag, subtables: [ligatureSubtable(f.ligs)] }); }
      if (f.singles.size) { idx.push(lookups.length); lookups.push({ type: 1, flag, subtables: [singleSubtable(f.singles)] }); }
      if (f.multi?.size) { idx.push(lookups.length); lookups.push({ type: 2, flag, subtables: [multipleSubtable(f.multi)] }); }
      if (f.alts?.size) { idx.push(lookups.length); lookups.push({ type: 3, flag, subtables: [alternateSubtable(f.alts)] }); }
    });
    // the single substitutions that rules in context call go after every feature's lookups
    lookups.forEach((l) => {
      if (!l.ctx) return;
      const at = lookups.length + nested.length;
      nested.push({ type: 1, flag: 0, subtables: [singleSubtable(l.ctx.map)] });
      l.subtables = [chainSubtable({ backtrack: l.ctx.backtrack, input: l.ctx.input, lookahead: l.ctx.lookahead, records: [{ seq: 0, lookup: at }] })];
      delete l.ctx;
    });
    lookups.push(...nested);
    const features = [...byTag].map(([tag, ls]) => ({ tag, lookups: ls }));
    GSUB = writeLayout('GSUB', RULE_SCRIPTS, features, lookups);
  }
  // GPOS: kerning, then the mark anchors (each anchor group is a lookup)
  const posLookups = pairs.size ? [{ type: 2, subtables: pairPosSubtables(pairs) }] : [];
  const posFeatures = pairs.size ? [{ tag: 'kern', lookups: [0] }] : [];
  const anchors = buildAnchorLookups(p, p.anchors || [], posLookups.length);
  posLookups.push(...anchors.lookups);
  anchors.features.forEach(f => posFeatures.push(f));
  const GPOS = posLookups.length ? writeLayout('GPOS', RULE_SCRIPTS, posFeatures, posLookups) : null;
  return { GSUB, GPOS, problems, anchorProblems: anchors.problems, marks: anchors.marks, bases: anchors.bases };
};

/** The font's own GSUB and GPOS with the rules joined in (glyph ids already match). */
export const withRules = (p, tables) => {
  if (!hasUserLayout(p)) return tables;
  const { GSUB, GPOS, marks, bases } = buildRuleTables(p);
  const out = { ...tables };
  if (GSUB) out.GSUB = mergeLayout('GSUB', tables.GSUB || null, GSUB, { glyphOffset: 0 });
  if (GPOS) out.GPOS = mergeLayout('GPOS', tables.GPOS || null, GPOS, { glyphOffset: 0 });
  const gdef = gdefWithMarks(p, tables.GDEF || null, marks, bases);
  if (gdef) out.GDEF = gdef;
  const carets = caretsOf(p);
  if (carets.size) { const withCarets = gdefWithCarets(p, out.GDEF || null, carets); if (withCarets) out.GDEF = withCarets; }
  return out;
};

/** Ligature carets set in the project: glyph id → x positions. */
const caretsOf = (p) => new Map(p.glyphs.map((g, i) => [i, g.removed ? null : g.meta?.carets]).filter(([, c]) => Array.isArray(c) && c.length));

/** Whether the project has rules or anchors of its own to join to the font's. */
export const hasUserLayout = (p) => !!(p.rules?.length || hasKerning(p) || p.glyphs.some(g => g.meta?.carets?.length) || p.anchors?.some(c => Object.keys(c.marks || {}).length && Object.keys(c.bases || {}).length));

// Rules travel inside the saved project as a private table, never in a downloaded font.
export const RULES_TAG = 'GSXr';
export const encodeRules = (rules, anchors = [], extra = null) => new TextEncoder().encode(JSON.stringify(
  extra && (extra.design || extra.meta) ? { v: 3, rules, anchors, ...extra } : anchors.length ? { v: 2, rules, anchors } : { v: 1, rules },
));
const decoded = (bytes) => { try { return JSON.parse(new TextDecoder().decode(bytes)) || {}; } catch { return {}; } };
export const decodeRules = (bytes) => { const d = decoded(bytes); return Array.isArray(d.rules) ? d.rules : []; };
export const decodeAnchors = (bytes) => { const d = decoded(bytes); return Array.isArray(d.anchors) ? d.anchors : []; };
/** Source data (version 3): font-wide `design` and per-glyph `meta` by glyph name. */
export const decodeSourceData = (bytes) => { const d = decoded(bytes); return { design: d.design || null, meta: d.meta || null }; };

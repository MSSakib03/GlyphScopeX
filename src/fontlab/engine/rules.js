// Rules a person writes for a font: ligatures, conjuncts and other replacements (GSUB), and
// kerning pairs (GPOS). They are kept with the project as data and joined to the font's own
// layout each time the font is built, so they can be changed or removed later.

import { cursLookup, hasCurs } from './joins';
import { formSubtables } from './variants';
import { fitSubtables } from './headline';
import { writeLayout, ligatureSubtable, singleSubtable, multipleSubtable, alternateSubtable, chainSubtable, pairPosSubtables, mergeLayout } from './layoutMerge';
import { buildAnchorLookups, gdefWithMarks } from './anchors';
import { gdefWithDesign, hasGdefEdits } from './gdef';
import { flattenKerning, hasKerning } from './kerning';
import { scriptOf, SCRIPT_BY_ID } from './scripts';

/** Features a rule can go in, grouped by what they are for. `indic` marks forms that act only in Indic (and similar) text. */
export const RULE_FEATURES = [
  { tag: 'liga', label: 'Ligature (on by default)', kind: 'sub', group: 'Common' },
  { tag: 'dlig', label: 'Optional ligature (off unless asked for)', kind: 'sub', group: 'Common' },
  { tag: 'calt', label: 'Contextual alternate (on)', kind: 'sub', group: 'Common' },
  { tag: 'ccmp', label: 'Compose or decompose (on, runs first)', kind: 'sub', group: 'Common' },
  { tag: 'locl', label: 'Local form for a language', kind: 'sub', group: 'Common' },
  { tag: 'salt', label: 'Alternate (off unless asked for)', kind: 'sub', group: 'Common' },
  ...Array.from({ length: 20 }, (_, i) => ({ tag: `ss${String(i + 1).padStart(2, '0')}`, label: `Style set ${i + 1}`, kind: 'sub', group: 'Style sets' })),
  { tag: 'cv01', label: 'Character variant 1', kind: 'sub', group: 'Style sets' },
  { tag: 'cv02', label: 'Character variant 2', kind: 'sub', group: 'Style sets' },
  { tag: 'swsh', label: 'Swash', kind: 'sub', group: 'Style sets' },
  { tag: 'smcp', label: 'Small capitals', kind: 'sub', group: 'Letters and figures' },
  { tag: 'c2sc', label: 'Capitals to small capitals', kind: 'sub', group: 'Letters and figures' },
  { tag: 'case', label: 'Forms for capitals', kind: 'sub', group: 'Letters and figures' },
  { tag: 'onum', label: 'Old-style figures', kind: 'sub', group: 'Letters and figures' },
  { tag: 'lnum', label: 'Lining figures', kind: 'sub', group: 'Letters and figures' },
  { tag: 'tnum', label: 'Tabular figures', kind: 'sub', group: 'Letters and figures' },
  { tag: 'pnum', label: 'Proportional figures', kind: 'sub', group: 'Letters and figures' },
  { tag: 'zero', label: 'Slashed zero', kind: 'sub', group: 'Letters and figures' },
  { tag: 'frac', label: 'Fractions', kind: 'sub', group: 'Letters and figures' },
  { tag: 'sups', label: 'Superscript', kind: 'sub', group: 'Letters and figures' },
  { tag: 'subs', label: 'Subscript', kind: 'sub', group: 'Letters and figures' },
  { tag: 'ordn', label: 'Ordinals', kind: 'sub', group: 'Letters and figures' },
  { tag: 'isol', label: 'Isolated form (joining scripts)', kind: 'sub', group: 'Arabic and other joining scripts' },
  { tag: 'init', label: 'Initial form (start of a word)', kind: 'sub', group: 'Arabic and other joining scripts' },
  { tag: 'medi', label: 'Medial form (middle of a word)', kind: 'sub', group: 'Arabic and other joining scripts' },
  { tag: 'fina', label: 'Final form (end of a word)', kind: 'sub', group: 'Arabic and other joining scripts' },
  { tag: 'rlig', label: 'Required ligature, such as lam-alef', kind: 'sub', group: 'Arabic and other joining scripts' },
  { tag: 'akhn', label: 'Conjunct (akhand), such as ক্ষ or क्ष', kind: 'sub', indic: true, group: 'Indic and Brahmic' },
  { tag: 'nukt', label: 'Nukta form', kind: 'sub', indic: true, group: 'Indic and Brahmic' },
  { tag: 'rphf', label: 'Reph (ra above the letter)', kind: 'sub', indic: true, group: 'Indic and Brahmic' },
  { tag: 'pref', label: 'Pre-base form (Khmer, Myanmar, Malayalam)', kind: 'sub', indic: true, group: 'Indic and Brahmic' },
  { tag: 'blwf', label: 'Below form, such as ra-phala or a subscript', kind: 'sub', indic: true, group: 'Indic and Brahmic' },
  { tag: 'abvf', label: 'Above form (Khmer)', kind: 'sub', indic: true, group: 'Indic and Brahmic' },
  { tag: 'half', label: 'Half form (a letter with virama before another)', kind: 'sub', indic: true, group: 'Indic and Brahmic' },
  { tag: 'pstf', label: 'After form, such as ya-phala', kind: 'sub', indic: true, group: 'Indic and Brahmic' },
  { tag: 'vatu', label: 'Vattu (ra below joined to the letter)', kind: 'sub', indic: true, group: 'Indic and Brahmic' },
  { tag: 'cjct', label: 'Conjunct form after half forms', kind: 'sub', indic: true, group: 'Indic and Brahmic' },
  { tag: 'pres', label: 'Presentation form, such as রু or क्र', kind: 'sub', indic: true, group: 'Indic and Brahmic' },
  { tag: 'abvs', label: 'Above-base presentation form', kind: 'sub', indic: true, group: 'Indic and Brahmic' },
  { tag: 'blws', label: 'Below-base presentation form', kind: 'sub', indic: true, group: 'Indic and Brahmic' },
  { tag: 'psts', label: 'Post-base presentation form', kind: 'sub', indic: true, group: 'Indic and Brahmic' },
  { tag: 'haln', label: 'Halant (virama) form', kind: 'sub', indic: true, group: 'Indic and Brahmic' },
  { tag: 'ljmo', label: 'Leading jamo (Hangul)', kind: 'sub', group: 'East Asian' },
  { tag: 'vjmo', label: 'Vowel jamo (Hangul)', kind: 'sub', group: 'East Asian' },
  { tag: 'tjmo', label: 'Trailing jamo (Hangul)', kind: 'sub', group: 'East Asian' },
  { tag: 'vert', label: 'Vertical form (vertical writing)', kind: 'sub', group: 'East Asian' },
  { tag: 'vrt2', label: 'Vertical rotation', kind: 'sub', group: 'East Asian' },
  { tag: 'fwid', label: 'Full width', kind: 'sub', group: 'East Asian' },
  { tag: 'hwid', label: 'Half width', kind: 'sub', group: 'East Asian' },
  { tag: 'kern', label: 'Kerning pair', kind: 'kern', group: 'Spacing' },
];
// Scripts a rule is always registered for; scripts the font has letters of are added when it is built
export const RULE_SCRIPTS = ['DFLT', 'latn', 'grek', 'cyrl', 'beng', 'bng2', 'deva', 'dev2', 'guru', 'gur2', 'gujr', 'gjr2', 'orya', 'ory2', 'taml', 'tml2', 'telu', 'tel2', 'knda', 'knd2', 'mlym', 'mlm2', 'arab', 'hebr', 'syrc', 'thaa', 'nko '];

/** The script tags a font's rules are registered for: the usual ones plus every script it has letters of. */
export const ruleScriptsOf = (p) => {
  const tags = new Set(RULE_SCRIPTS);
  const seen = new Set();
  p.glyphs.forEach((g) => {
    if (g.removed) return;
    g.unicodes.forEach((cp) => { const id = scriptOf(cp); if (!seen.has(id)) { seen.add(id); (SCRIPT_BY_ID[id]?.ot || []).forEach(t => { if (t !== 'DFLT') tags.add(t); }); } });
  });
  return [...tags];
};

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
  const slot = (r) => { const k = `${r.feature}|${r.flag || 0}`; if (!sub.has(k)) sub.set(k, { tag: r.feature, flag: r.flag || 0, ligs: [], singles: new Map(), multi: new Map(), alts: new Map(), ctx: [], runs: [] }); return sub.get(k); };
  const byName = new Map(); p.glyphs.forEach((g, i) => { if (!g.removed && !byName.has(g.name)) byName.set(g.name, i); });
  // kerning from the source data (groups expanded), then pairs written as rules
  const pairs = flattenKerning(p); // left → [[right, value]]
  rules.forEach((r, index) => {
    if (['cycle', 'edge', 'fit'].includes(r.kind)) { // several subtables tried in order, in one lookup
      const subs = r.kind === 'fit' ? fitSubtables(p, r, byName) : formSubtables(p, r, byName);
      if (!subs.length) problems.push({ index, message: 'The glyphs of this rule are no longer in the font.' }); else slot(r).runs.push({ rank: r.kind === 'edge' ? 0 : 1, subs });
      return;
    }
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
      f.runs.sort((a, b) => a.rank - b.rank).forEach((c) => { idx.push(lookups.length); lookups.push({ type: 6, flag, runs: c.subs }); });
      f.ctx.forEach((c) => { idx.push(lookups.length); lookups.push({ type: 6, flag, ctx: c }); });
      if (f.ligs.length) { idx.push(lookups.length); lookups.push({ type: 4, flag, subtables: [ligatureSubtable(f.ligs)] }); }
      if (f.singles.size) { idx.push(lookups.length); lookups.push({ type: 1, flag, subtables: [singleSubtable(f.singles)] }); }
      if (f.multi?.size) { idx.push(lookups.length); lookups.push({ type: 2, flag, subtables: [multipleSubtable(f.multi)] }); }
      if (f.alts?.size) { idx.push(lookups.length); lookups.push({ type: 3, flag, subtables: [alternateSubtable(f.alts)] }); }
    });
    // the single substitutions that rules in context call go after every feature's lookups
    const single = (map) => { nested.push({ type: 1, flag: 0, subtables: [singleSubtable(map)] }); return lookups.length + nested.length - 1; };
    lookups.forEach((l) => {
      if (l.runs) { l.subtables = l.runs.map(c => chainSubtable({ ...c, records: c.map ? [{ seq: 0, lookup: single(c.map) }] : [] })); delete l.runs; return; }
      if (!l.ctx) return;
      const at = lookups.length + nested.length;
      nested.push({ type: 1, flag: 0, subtables: [singleSubtable(l.ctx.map)] });
      l.subtables = [chainSubtable({ backtrack: l.ctx.backtrack, input: l.ctx.input, lookahead: l.ctx.lookahead, records: [{ seq: 0, lookup: at }] })];
      delete l.ctx;
    });
    lookups.push(...nested);
    const features = [...byTag].map(([tag, ls]) => ({ tag, lookups: ls }));
    GSUB = writeLayout('GSUB', ruleScriptsOf(p), features, lookups);
  }
  // GPOS: kerning, then the mark anchors (each anchor group is a lookup)
  const posLookups = pairs.size ? [{ type: 2, subtables: pairPosSubtables(pairs) }] : [];
  const posFeatures = pairs.size ? [{ tag: 'kern', lookups: [0] }] : [];
  const anchors = buildAnchorLookups(p, p.anchors || [], posLookups.length);
  posLookups.push(...anchors.lookups);
  anchors.features.forEach(f => posFeatures.push(f));
  const curs = cursLookup(p); // letters that join at places of their own
  if (curs) { posFeatures.push({ tag: 'curs', lookups: [posLookups.length] }); posLookups.push(curs); }
  const GPOS = posLookups.length ? writeLayout('GPOS', ruleScriptsOf(p), posFeatures, posLookups) : null;
  return { GSUB, GPOS, problems, anchorProblems: anchors.problems, marks: anchors.marks, bases: anchors.bases };
};

/** The font's own GSUB and GPOS with the rules joined in (glyph ids already match). */
export const withRules = (p, tables) => {
  if (!hasUserLayout(p)) return tables;
  if (!(p.rules?.length || hasKerning(p) || p.anchors?.length || hasCurs(p))) { const own = gdefWithDesign(p, tables.GDEF || null); return own ? { ...tables, GDEF: own } : tables; }
  const { GSUB, GPOS, marks, bases } = buildRuleTables(p);
  const out = { ...tables };
  if (GSUB) out.GSUB = mergeLayout('GSUB', tables.GSUB || null, GSUB, { glyphOffset: 0 });
  if (GPOS) out.GPOS = mergeLayout('GPOS', tables.GPOS || null, GPOS, { glyphOffset: 0 });
  const gdef = gdefWithMarks(p, tables.GDEF || null, marks, bases);
  if (gdef) out.GDEF = gdef;
  const own = gdefWithDesign(p, out.GDEF || null);
  if (own) out.GDEF = own;
  return out;
};

/** Whether the project has rules or anchors of its own to join to the font's. */
export const hasUserLayout = (p) => !!(hasGdefEdits(p) || p.rules?.length || hasKerning(p) || hasCurs(p) || p.anchors?.some(c => Object.keys(c.marks || {}).length && Object.keys(c.bases || {}).length));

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

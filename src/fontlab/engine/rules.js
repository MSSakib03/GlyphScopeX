// Rules a person writes for a font: ligatures, conjuncts and other replacements (GSUB), and
// kerning pairs (GPOS). They are kept with the project as data and joined to the font's own
// layout each time the font is built, so they can be changed or removed later.

import { inOrthographies } from './malayalam';
import { cursLookup, hasCurs } from './joins';
import { heightKernLookups, heightKernOf } from './heightKern';
import { formSubtables } from './variants';
import { fitSubtables } from './headline';
import { nearSubtables } from './nastaliq';
import { readGdef, writeLayout, ligatureSubtable, singleSubtable, multipleSubtable, alternateSubtable, chainSubtable, pairPosSubtables, mergeLayout, kernAsGpos, rightToLeftPairs } from './layoutMerge';
import { Writer } from './binary';
import { buildAnchorLookups, gdefWithMarks } from './anchors';
import { gdefWithDesign, gdefWithSets, hasGdefEdits } from './gdef';
import { flattenKerning, hasKerning, laneKey, ownKern, kernsByTable } from './kerning';
import { scriptOf, SCRIPT_BY_ID, JOINS_BELOW } from './scripts';
import { IGNORE_MARKS, joinsPastMarks } from './joining';
import { asSet } from './signOrder';
import { resolveContours } from './project';
import { exactBounds } from './outline';
import { hasDrawing, needsDrawing } from './drawn';
import { readSaved } from './savedData';
import { inOneGo } from './pieces';
import { actsIn, hasCodeLookups, languagesOf, tableOf } from './codeLookups';
import { compileLookups } from './compileLookups';
import { hasContexts, lookupsOf } from './contextKern';
import { kernFlags } from './kernFlags';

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
/** The script tags a font's rules are registered for: the default, Latin, and every script it has letters of. */
export const ruleScriptsOf = (p) => {
  const tags = new Set(['DFLT', 'latn']);
  const seen = new Set();
  p.glyphs.forEach((g) => {
    if (g.removed) return;
    g.unicodes.forEach((cp) => { const id = scriptOf(cp); if (!seen.has(id)) { seen.add(id); (SCRIPT_BY_ID[id]?.ot || []).forEach(t => { if (t !== 'DFLT') tags.add(t); }); } });
  });
  return [...tags];
};

/** Languages whose text asks for letterforms of its own (locl), by OpenType tag, with the code to test them with. */
export const RULE_LANGUAGES = [
  ['TRK', 'Turkish', 'tr'], ['AZE', 'Azerbaijani', 'az'], ['CRT', 'Crimean Tatar', 'crh'], ['KAZ', 'Kazakh', 'kk'], ['TAT', 'Tatar', 'tt'],
  ['ROM', 'Romanian', 'ro'], ['MOL', 'Moldavian', 'ro-MD'], ['CAT', 'Catalan', 'ca'], ['NLD', 'Dutch', 'nl'], ['PLK', 'Polish', 'pl'], ['DEU', 'German', 'de'], ['LTH', 'Lithuanian', 'lt'], ['VIT', 'Vietnamese', 'vi'],
  ['SRB', 'Serbian', 'sr'], ['MKD', 'Macedonian', 'mk'], ['BGR', 'Bulgarian', 'bg'],
  ['BEN', 'Bengali', 'bn'], ['ASM', 'Assamese', 'as'], ['HIN', 'Hindi', 'hi'], ['MAR', 'Marathi', 'mr'], ['NEP', 'Nepali', 'ne'],
  ['MAL', 'Malayalam, traditional', 'ml'], ['MLR', 'Malayalam, reformed', 'ml-x-hbotmlr'],
  ['ARA', 'Arabic', 'ar'], ['FAR', 'Persian', 'fa'], ['URD', 'Urdu', 'ur'], ['SND', 'Sindhi', 'sd'], ['KUR', 'Kurdish', 'ku'],
  ['ZHS', 'Chinese, simplified', 'zh-Hans'], ['ZHT', 'Chinese, traditional', 'zh-Hant'], ['ZHH', 'Chinese, Hong Kong', 'zh-HK'], ['JAN', 'Japanese', 'ja'], ['KOR', 'Korean', 'ko'],
].map(([tag, label, code]) => ({ tag, label, code }));

// The order features act in, whatever order the rules were made in: what the text is made of
// first, then the forms a script needs (a ya-phala before half forms, or the virama is gone when
// it is looked for: the Universal Shaping Engine takes both in one go), figures and small capitals, ligatures, and style sets.
const FEATURE_ORDER = ('rvrn ltra ltrm rtla rtlm locl ccmp ljmo vjmo tjmo nukt akhn rphf rkrf pref blwf abvf pstf half vatu cjct cfar stch isol fina fin2 fin3 medi med2 init rlig pres abvs blws psts haln '
  + 'numr dnom frac ordn sups subs sinf pnum lnum tnum onum zero c2sc smcp c2pc pcap unic titl case calt clig liga dlig hlig * fwid hwid vert vrt2').split(' ');
/** Where a feature stands in that order. */
export const featureRank = (tag) => { const i = FEATURE_ORDER.indexOf(tag); return i < 0 ? FEATURE_ORDER.indexOf('*') : i; };

/**
 * The rules of one feature as lookups in the order they are written. Neighbours of one kind share
 * a lookup, and a rule joins an earlier one of its kind when nothing in between touches its
 * glyphs. A rule for a glyph that a plain rule before it has already replaced could never act, so
 * it goes before that one.
 */
const placeRule = (list, r) => {
  const looks = r.kind === 'ligs' || r.kind === 'ctx';
  const gone = (i) => ['singles', 'multi', 'alts'].includes(list[i].kind) && r.needs.some(set => set.every(g => list[i].ins.has(g) && !list.some((t, j) => j >= i && t.outs.has(g))));
  let end = list.length;
  if (looks) for (let i = 0; i < list.length; i++) if (gone(i)) { end = i; break; }
  const meets = (a, b) => { const [x, y] = a.size < b.size ? [a, b] : [b, a]; for (const g of x) if (y.has(g)) return true; return false; };
  for (let i = end - 1; i >= 0; i--) {
    const t = list[i];
    if (t.kind === r.kind && t.flag === r.flag && r.kind !== 'ctx') { r.ins.forEach(g => t.ins.add(g)); r.outs.forEach(g => t.outs.add(g)); t.rules.push(r.rule); return; }
    if (meets(r.ins, t.outs) || meets(r.ins, t.ins) || meets(r.outs, t.ins)) break;
  }
  list.splice(end, 0, { kind: r.kind, flag: r.flag, ins: r.ins, outs: r.outs, rules: [r.rule] });
};

// (text marked only as Malayalam looks for MAL, then for MLR: without a MAL of its own it would get the reformed letters)
const BESIDE = { 'MLR ': 'MAL ' };
/** Put languages into a table from writeLayout: a feature with `lang` acts only in that language, one with `not` in every other, one with `use` where that says (`features` in the table's order). */
const withLanguages = (table, scriptTags, features) => {
  if (!features.some(f => f.lang || f.not || f.use)) return table;
  const v = new DataView(table.buffer, table.byteOffset, table.byteLength);
  const w = new Writer(1024); const tags = [...new Set(scriptTags)].sort();
  const langSys = (lang, script) => { const at = w.pos; const idx = features.flatMap((f, i) => ((!f.lang || f.lang === lang) && !(lang && f.not === lang) && (!f.use || actsIn(f.use, script, lang)) ? [i] : [])); w.u16(0).u16(0xFFFF).u16(idx.length); idx.forEach(i => w.u16(i)); return at; };
  w.u16(tags.length); const rec = tags.map((t) => { w.tag(t); const at = w.pos; w.u16(0); return at; });
  tags.forEach((t, i) => {
    const s = w.pos; w.setU16(rec[i], s);
    const named = features.flatMap(f => (f.use ? languagesOf(f.use).flatMap(([s, l]) => (s === t.trim() ? [l.padEnd(4)] : [])) : []));
    const langs = [...new Set([...named, ...(t === 'DFLT' ? [] : features.filter(f => (f.lang || f.not) && f.scripts.has(t)).flatMap(f => (f.lang ? [f.lang] : BESIDE[f.not] ? [f.not, BESIDE[f.not]] : [f.not])))])].sort();
    w.u16(0).u16(langs.length); const at = langs.map((l) => { w.tag(l); const q = w.pos; w.u16(0); return q; });
    w.setU16(s, langSys(null, t) - s); langs.forEach((l, k) => w.setU16(at[k], langSys(l, t) - s));
  });
  w.pad(4);
  // the list stands right after the header: the feature and lookup lists move along behind it
  const list = w.toBytes(); const from = v.getUint16(6); const by = 10 + list.length - from;
  if (v.getUint16(8) + by > 0xFFFF) throw new Error('Too many rules for one font.');
  const out = new Uint8Array(table.length + by); out.set(table.subarray(0, 10)); out.set(list, 10); out.set(table.subarray(from), 10 + list.length);
  const o = new DataView(out.buffer); o.setUint16(6, from + by); o.setUint16(8, v.getUint16(8) + by);
  return out;
};

/**
 * The lookups of the project's own code (codeLookups.js) between those made of its rules: each stands where the code has
 * it, and what the code does not name goes by its rank, as ever. `own`: [{ rank, tag }], in order.
 * @returns {({ own } | { code: number, not? })[]}  `code`: which of `entries` it is
 */
export const inCodeOrder = (own, entries, rankOf) => {
  const left = new Set(own); const out = []; let code = 0; let last = 0;
  entries.forEach((e) => {
    if (e.plain) own.filter(o => left.has(o) && o.tag === e.plain).forEach((o) => { left.delete(o); out.push({ own: o, rank: o.rank, ...(e.not && { use: { not: e.not } }) }); });
    else { if (e.uses?.length) last = Math.min(...e.uses.map(u => rankOf(u.feature))); out.push({ code: code++, rank: last }); }
  });
  left.forEach((o) => { const at = out.findIndex(x => x.rank > o.rank); out.splice(at < 0 ? out.length : at, 0, { own: o, rank: o.rank }); });
  return out;
};
/**
 * What a rule puts in the place of drawn letters, without the glyphs that have no drawing yet.
 * @returns {(r) => { rule: object|null, waits: string[] }}  the rule as it can act now (null: not at all), and the glyphs it waits for
 */
const drawnPart = (p) => {
  const byName = new Map(); p.glyphs.forEach((g) => { if (!g.removed && !byName.has(g.name)) byName.set(g.name, g); });
  const drawn = (n) => hasDrawing(p, byName.get(n));
  const empty = (n) => { const g = byName.get(n); return !!g && needsDrawing(g, p); };
  return (r) => {
    const waits = [];
    const fits = (from, to) => { if (!empty(to) || !from.some(drawn)) return true; waits.push(to); return false; };
    const kept = (list, ok) => { const l = list.filter(ok); return l.length === list.length ? list : l; };
    let rule = r;
    if (r.kind === 'edge') { const pairs = kept(r.pairs, ([a, b]) => fits([a], b)); if (pairs !== r.pairs) rule = pairs.length ? { ...r, pairs } : null; }
    else if (r.kind === 'cycle') { const sets = r.sets.map(s => kept(s, (n, i) => !i || fits([s[0]], n))); if (sets.some((s, i) => s !== r.sets[i])) rule = sets.some(s => s.length > 1) ? { ...r, sets: sets.filter(s => s.length > 1) } : null; }
    else if (r.kind === 'fit') { const cases = kept(r.cases, c => fits([r.sign], c.to)); if (cases !== r.cases) rule = cases.length ? { ...r, cases } : null; }
    else if (r.kind === 'alt') { const alternates = kept(r.alternates || [], n => fits(r.input, n)); if (waits.length) rule = alternates.length ? { ...r, alternates } : null; }
    else if (r.kind === 'ctx' && r.input.length === 1) {
      const from = r.input[0]; const to = [].concat(r.output); const at = (i) => (to.length === 1 ? to[0] : to[i]);
      const stay = from.map((n, i) => i).filter(i => at(i) === undefined || fits([from[i]], at(i)));
      if (stay.length < from.length) rule = stay.length ? { ...r, input: [stay.map(i => from[i])], output: to.length === 1 ? r.output : stay.map(i => to[i]) } : null;
    } else if (r.kind === 'sub' && r.outputs?.length > 1) { if (r.outputs.every(n => !fits(r.input, n))) rule = null; else waits.length = 0; }
    else if (r.kind === 'sub' && typeof r.output === 'string' && !fits(r.input, r.output)) rule = null;
    // a rule that reads several glyphs acts only when all of them are drawn: the font that is downloaded
    // leaves out a character without a drawing (ক + ্ + ত with no ্ drawn is ক, a gap and ত, there and here)
    // (a form without a character that is not drawn is a step on the way: see activeRules)
    // (ড + its dot → ড়, drawn: neither of the two is seen, so they need not be drawn: see blankDots)
    const needs = rule && r.kind === 'sub' && r.input.length > 1 && r.input.some(drawn) ? [...new Set(r.input.filter(n => empty(n) && byName.get(n).unicodes.length && !(r.feature === 'nukt' && drawn(r.output))))] : [];
    return needs.length ? { rule: null, waits, needs } : { rule, waits, needs };
  };
};
/** The dots below that are not drawn while a letter with one is, with the letter it stands on: typed as two characters, the letter comes only when the font has the dot, as a blank. Names of glyphs. */
export const blankDots = (p) => {
  const rules = (p.rules || []).filter(r => r.kind === 'sub' && r.feature === 'nukt' && r.input.length === 2); if (!rules.length) return new Set();
  const byName = new Map(); p.glyphs.forEach((g) => { if (!g.removed && !byName.has(g.name)) byName.set(g.name, g); }); const drawn = (n) => byName.has(n) && hasDrawing(p, byName.get(n));
  return new Set(rules.filter(r => byName.has(r.input[1]) && needsDrawing(byName.get(r.input[1]), p) && drawn(r.input[0]) && drawn(r.output)).map(r => r.input[1]));
};
/**
 * The rules that cannot act because a glyph they read is not drawn, by that glyph:
 * [{ name, gid, rules: [{ index, rule }] }], the glyph most rules wait for first.
 */
export const rulesWaiting = (p) => {
  const part = drawnPart(p); const by = new Map(); const gidOf = new Map(); p.glyphs.forEach((g, i) => { if (!g.removed && !gidOf.has(g.name)) gidOf.set(g.name, i); });
  (p.rules || []).forEach((rule, index) => part(rule).needs.forEach((name) => { (by.get(name) || by.set(name, []).get(name)).push({ index, rule }); }));
  return [...by].map(([name, rules]) => ({ name, gid: gidOf.get(name), rules })).sort((a, b) => b.rules.length - a.rules.length);
};
/** The glyphs without a drawing that the project's rules wait for: they would take the place of drawn letters. */
export const undrawnOutputs = (p) => { const part = drawnPart(p); return new Set((p.rules || []).flatMap(r => part(r).waits)); };

// Features that act without being asked for: a step in one of them can be skipped over
const ALWAYS_ON = new Set('rvrn locl ccmp nukt akhn rphf rkrf pref blwf abvf half pstf vatu cjct cfar isol fina fin2 fin3 medi med2 init rlig pres abvs blws psts haln calt clig liga ljmo vjmo tjmo'.split(' '));
/**
 * Whether a glyph is still only these letters side by side: as wide as they are together, each drawn with
 * the points it has and in its own place (the letters may have been drawn on since).
 */
const lettersBeside = (p, gid, letters) => {
  const g = p.glyphs[gid]; const cs = resolveContours(p, gid); if (!cs.length || letters.length < 2 || Math.abs(g.advance - letters.reduce((s, i) => s + p.glyphs[i].advance, 0)) > 2) return false;
  let x = 0; let at = 0; const near = p.upm * 0.06;
  const ok = letters.every((i) => {
    const own = resolveContours(p, i); const mine = cs.slice(at, at + own.length); at += own.length; const a = exactBounds(own); const b = exactBounds(mine); const from = x; x += p.glyphs[i].advance;
    return mine.length === own.length && mine.every((c, k) => c.length === own[k].length) && (a ? ['xMin', 'xMax'].every(k => Math.abs(b[k] - from - a[k]) < near) && ['yMin', 'yMax'].every(k => Math.abs(b[k] - a[k]) < near) : !b);
  });
  return ok && at === cs.length;
};
/**
 * Conjuncts of the scripts that join through below forms (JOINS_BELOW), on the glyphs their shapers
 * have by then: ក + ្ + ក → ក + ក.below → the conjunct. As typed, they would never act in Khmer
 * and Myanmar, and in Telugu and Kannada they would take the end of a longer cluster (స్త్రీ).
 * And required ligatures of joined letters, which step over the marks between them.
 * A conjunct of theirs that is still its letters side by side, as it was made, gives null: it would
 * take the place of the letter and its below form, which are right.
 * Where a letter has no below form, Khmer and Myanmar get the letters themselves in the rule.
 * And in every script the signs written before a letter stand in front of it (signOrder.js).
 */
export const asShaped = (p, rules) => signsSet(p, belowShaped(p, rules));
// what is looked for once the signs are in their places; the shaper of these scripts puts them there first of all, the others after the conjuncts
const LATE = new Set(['pres', 'abvs', 'blws', 'psts', 'haln']);
const signsSet = (p, rules) => {
  if (!rules.some(r => r?.kind === 'sub' && r.input.length > 1 && (LATE.has(r.feature) || r.feature === 'akhn'))) return rules; const cpOf = new Map(); const nameOf = new Map();
  p.glyphs.forEach((g) => { if (g.removed) return; if (g.unicodes.length && !cpOf.has(g.name)) cpOf.set(g.name, g.unicodes[0]); g.unicodes.forEach(cp => { if (!nameOf.has(cp)) nameOf.set(cp, g.name); }); });
  return rules.map((r) => {
    if (r?.kind !== 'sub' || r.input.length < 2 || !(LATE.has(r.feature) || r.feature === 'akhn')) return r; const cps = r.input.map(n => cpOf.get(n) ?? n); const first = cps.find(cp => typeof cp === 'number');
    const set = asSet(cps, cp => nameOf.has(cp), { move: r.feature !== 'akhn' || SCRIPT_BY_ID[scriptOf(first ?? 0)]?.model === 'indic' }); return set === cps ? r : { ...r, input: set.map((cp, i) => (cp === cps[i] ? r.input[i] : typeof cp === 'number' ? nameOf.get(cp) : cp)) };
  });
};
const VIRAMAS_BELOW = new Set([...JOINS_BELOW].map(id => SCRIPT_BY_ID[id].virama));
const belowShaped = (p, rules) => {
  const past = joinsPastMarks(p); if (rules.some(r => r.flag === undefined && past(r))) return belowShaped(p, rules.map(r => (r.flag === undefined && past(r) ? { ...r, flag: IGNORE_MARKS } : r)));
  const viramas = new Set(p.glyphs.flatMap(g => (g.removed ? [] : g.unicodes.some(cp => VIRAMAS_BELOW.has(cp) && JOINS_BELOW.has(scriptOf(cp)) && SCRIPT_BY_ID[scriptOf(cp)].virama === cp) ? [g.name] : [])));
  if (!viramas.size) return rules;
  const forms = new Map(); rules.forEach((r) => { if (r.kind === 'sub' && ['blwf', 'pref', 'rphf'].includes(r.feature)) forms.set(r.input.join(' '), [r.output, r.feature]); });
  const late = new Set([...viramas].filter(n => p.glyphs.some(g => !g.removed && g.name === n && g.unicodes.some(cp => cp === 0x17D2 || cp === 0x1039)))); const ro = p.glyphs.findIndex(g => !g.removed && g.unicodes.includes(0x179A)); const asat = p.glyphs.find(g => !g.removed && g.unicodes.includes(0x103A))?.name;
  const byName = new Map(p.glyphs.flatMap((g, i) => (g.removed ? [] : [[g.name, i]]))); const waiting = (r) => { const gid = byName.get(r.output); return gid !== undefined && lettersBeside(p, gid, r.input.map(n => byName.get(n)).filter(i => i !== undefined && !/\p{Mn}/u.test(String.fromCodePoint(p.glyphs[i].unicodes[0] ?? 0x20)))); };
  return rules.map((r) => {
    if (r.kind !== 'sub' || r.feature !== 'akhn' || !r.input.some(n => viramas.has(n))) return r;
    // (a kinzi is set behind its letter, before all else that hangs on that: as its form, or as the three characters it is typed with)
    const head = r.input.length > 3 && r.input.slice(0, 3); const form = head && forms.get(head.join(' ')); const kinzi = form ? [form[0]] : head && asat !== undefined && head[1] === asat && late.has(head[2]) ? head : [];
    let rest = kinzi.length ? r.input.slice(3) : r.input; const first = rest[0]; const front = []; const after = []; let bare = kinzi.length > 1; rest = rest.slice(1);
    for (let i = 0; i < rest.length; i++) {
      if (!viramas.has(rest[i])) { after.push(rest[i]); continue; }
      const f = forms.get(`${rest[i]} ${rest[i + 1]}`);
      // no form for that letter: the shapers of Khmer and Myanmar have the two as they are typed (្រ moved to the front), and do not know this feature
      if (!f) { if (!late.has(rest[i]) || rest[i + 1] === undefined) return r; (byName.get(rest[i + 1]) === ro ? front : after).push(rest[i], rest[i + 1]); i++; bare = true; continue; }
      (f[1] === 'pref' ? front : after).push(f[0]); i++;
    }
    if (!bare && waiting(r)) return null;
    return { ...r, feature: 'blws', input: [...front, first, ...kinzi, ...after] };
  });
};
// (the scripts whose shapers set some vowel signs right behind the first letter, before the forms below it)
const SIGN_BETWEEN = ['Telu', 'Knda', 'Orya'];
/**
 * What brings a conjunct back where a vowel sign has come between its letter and the form below: ନ + ି + ତ.below → ନ୍ତ + ି.
 * `rules`: those that can act. Cases for a lookup in context, the longest conjuncts first: the letter becomes the
 * conjunct (`map`), and the forms behind the sign go (`ligs`: the sign and the forms → the sign).
 */
const pastSigns = (p, rules, byName) => {
  const at = (cp) => p.glyphs.findIndex(g => !g.removed && g.unicodes.includes(cp));
  return SIGN_BETWEEN.flatMap((id) => {
    const v = p.glyphs[at(SCRIPT_BY_ID[id].virama)]?.name; if (!v) return [];
    const forms = new Map(rules.flatMap(r => (r.kind === 'sub' && ['blwf', 'pstf'].includes(r.feature) && r.input.length === 2 && r.input[0] === v && !r.lang ? [[r.input[1], r.output]] : []))); if (!forms.size) return [];
    const below = new Set(forms.values()); const by = new Map();
    rules.forEach((r) => {
      if (r.kind !== 'sub' || r.lang || r.not || r.input.length < 2 || !byName.has(r.output)) return; let under = null;
      if (r.feature === 'blws') under = r.input.slice(1); else if (r.feature === 'akhn' && r.input.length % 2 && r.input.every((n, i) => (i % 2 ? n === v : n !== v))) under = r.input.filter((n, i) => i && !(i % 2)).map(n => forms.get(n));
      if (!under?.length || !under.every(n => below.has(n))) return; const key = under.join(' '); if (!by.has(key)) by.set(key, { under, map: new Map() }); const { map } = by.get(key); const from = byName.get(r.input[0]); if (!map.has(from)) map.set(from, byName.get(r.output));
    });
    const reph = new Set(rules.flatMap(r => (r.kind === 'sub' && r.feature === 'rphf' && r.input[1] === v ? [r.output] : []))); // (it stands there too)
    const signs = p.glyphs.flatMap((g, i) => (!g.removed && g.name !== v && (reph.has(g.name) || g.unicodes.some(cp => scriptOf(cp) === id && /\p{M}/u.test(String.fromCodePoint(cp)) && (cp & 0x7F) !== 0x3C)) ? [i] : [])); if (!signs.length) return [];
    return [...by.values()].sort((a, b) => b.under.length - a.under.length).flatMap(({ under, map }) => { const forms = under.map(n => byName.get(n)); const ligs = signs.map(g => ({ input: [g, ...forms], out: g })); return [1, 2].map(n => ({ backtrack: [], input: [[...map.keys()], ...Array(n).fill(signs), ...forms.map(g => [g])], lookahead: [], map, ligs, seq: n })); });
  });
};
/**
 * The rules that can act now. A step whose glyph is not drawn is left out, and a rule that goes on
 * from it takes what the step was made of (ক + ্ → half form, not drawn; half form + ষ → ক্ষ, drawn: then ক + ্ + ষ → ক্ষ).
 * @returns {{ r: object, index: number, quiet?: boolean }[]}
 */
const activeRules = (p, rules) => {
  const shaped = asShaped(p, rules);
  const part = drawnPart(p); const out = []; const steps = new Map(); // glyph not drawn → the rules that would put it there
  shaped.forEach((r, index) => { if (!r) return; const { rule, needs } = part(r); if (rule) out.push({ r: rule, index }); else if (!needs.length && r.kind === 'sub' && !(r.outputs?.length > 1)) (steps.get(r.output) || steps.set(r.output, []).get(r.output)).push(r); });
  if (!steps.size) return out;
  const MOST = 64;
  // every way to write a glyph with those that do come up: [names, lang]
  const ways = (name, feature, seen) => {
    if (!steps.has(name)) return [[[name], '']];
    return seen.includes(name) ? [] : steps.get(name).filter(s => s.feature === feature || ALWAYS_ON.has(s.feature)).flatMap(s => spelled(s.input, s.lang || '', feature, [...seen, name]));
  };
  const spelled = (input, lang, feature, seen) => input.reduce((all, n) => all.flatMap(([l, la]) => ways(n, feature, seen).flatMap(([more, lb]) => (la && lb && la !== lb ? [] : [[[...l, ...more], la || lb]]))).slice(0, MOST), [[[], lang]]);
  return out.flatMap((x) => {
    const { r } = x;
    if (r.kind !== 'sub' || r.outputs?.length > 1 || !r.input.some(n => steps.has(n))) return [x];
    return [x, ...spelled(r.input, r.lang || '', r.feature, []).map(([input, lang]) => ({ r: { ...r, input, ...(lang && { lang }) }, index: x.index, quiet: true })).filter(y => !part(y.r).needs.length)];
  });
};

/** A rule in context for the letters of its classes that are in the font (`has`): one that was deleted does not stop it for the others. Null when it can't act any more. */
export const contextHere = (r, has) => {
  const sets = (list) => (list || []).map(l => l.filter(has)); const [backtrack, lookahead] = [sets(r.backtrack), sets(r.lookahead)]; const to = [].concat(r.output); const stay = r.input[0].map((_, i) => i).filter(i => has(r.input[0][i]) && has(to.length === 1 ? to[0] : to[i]));
  return !stay.length || [...backtrack, ...lookahead].some(l => !l.length) ? null : { ...r, backtrack, input: [stay.map(i => r.input[0][i])], lookahead, output: to.length === 1 ? r.output : stay.map(i => to[i]) };
};
/** Tells what of a rule can stand in code: the rule, a rule in context without the letters of its classes that were deleted, or null when it needs a glyph that is not in the font. */
export const ruleHere = (p) => {
  const names = new Set(p.glyphs.flatMap(g => (g.removed ? [] : [g.name]))); const has = (n) => names.has(n);
  return (r) => {
    if (!['sub', 'alt', 'ctx', 'kern'].includes(r.kind)) return r; const outs = r.kind === 'alt' ? r.alternates : r.kind === 'kern' ? [] : r.outputs?.length ? r.outputs : r.output;
    if ([r.input, outs, r.backtrack, r.lookahead].flat(3).every(n => !n || has(n))) return r; return r.kind === 'ctx' && r.input.length === 1 ? contextHere(r, has) : null;
  };
};

/**
 * Lookups for a project's rules.
 * @returns {{ GSUB: Uint8Array|null, GPOS: Uint8Array|null, problems: { index: number, message: string }[] }}
 */
export const buildRuleTables = (p, rules) => inOneGo(buildingRuleTables(p, rules));
/** The same as a generator, for pieces.js. `had`: how many mark sets the font's GDEF has. */
export const buildingRuleTables = function* (p, rules = p.rules || [], had = readGdef(p.raw?.GDEF).markSets.length) {
  const problems = [];
  const sub = new Map(); // feature|language → { runs: [], list: lookups in order, seen: what is replaced already }
  const byName = new Map(); p.glyphs.forEach((g, i) => { if (!g.removed && !byName.has(g.name)) byName.set(g.name, i); });
  const idsOf = (names) => names.map(n => byName.get(n) ?? null);
  const slot = (r) => {
    const lang = r.lang ? r.lang.trim().padEnd(4) : ''; const not = r.not ? r.not.padEnd(4) : ''; const k = `${r.feature}|${lang}|${not}`;
    if (!sub.has(k)) sub.set(k, { tag: r.feature, lang, not, scripts: new Set(), runs: [], list: [], seen: new Set() });
    const s = sub.get(k);
    if (lang || not) { const own = ruleScripts(p, r.input.flat().map(n => p.glyphs[byName.get(n)])); (own.length ? own : ruleScriptsOf(p)).forEach(t => s.scripts.add(t)); }
    return s;
  };
  const taken = (r, kind, input) => { const { seen } = slot(r); const k = `${kind}|${r.flag || 0}|${input.join()}`; if (seen.has(k)) return true; seen.add(k); return false; };
  const put = (r, kind, needs, outs, rule, around = []) => placeRule(slot(r).list, { kind, flag: r.flag || 0, needs, ins: new Set([...needs, ...around].flat()), outs: new Set(outs), rule });
  // kerning from the source data (groups expanded), then pairs written as rules
  const pairs = flattenKerning(p, { zeros: true }); // left → [[right, value]]
  const own = ownKern(p);
  yield; // the letters stay until what takes their place is drawn
  const active = activeRules(p, inOrthographies(p, rules));
  active.forEach(({ r, index, quiet }) => {
    if (['cycle', 'edge', 'fit', 'near'].includes(r.kind)) { // several subtables tried in order, in one lookup
      const subs = r.kind === 'near' ? nearSubtables(r, byName) : r.kind === 'fit' ? fitSubtables(p, r, byName) : formSubtables(p, r, byName);
      if (!subs.length) problems.push({ index, message: 'The glyphs of this rule are no longer in the font.' }); else slot(r).runs.push({ rank: r.kind === 'edge' ? 0 : r.kind === 'near' ? 2 : 1, flag: r.flag || 0, subs });
      return;
    }
    if (r.feature === 'locl' && !r.lang) problems.push({ index, message: 'This has no language, so it changes the text of every language. Remove it and add it again with one.' });
    if (r.kind === 'ctx') {
      const to = [].concat(r.output); const has = (n) => byName.has(n);
      if (r.input.length !== 1) { problems.push({ index, message: 'A rule in context replaces one marked glyph (or class).' }); return; }
      if (to.length !== 1 && to.length !== r.input[0].length) { problems.push({ index, message: 'The marked class and the result need the same number of glyphs.' }); return; }
      const here = contextHere(r, has); if (!here) { problems.push({ index, message: `Not in the font: ${[...new Set([...(r.backtrack || []), ...r.input, ...(r.lookahead || []), to].flat().filter(n => !has(n)))].join(', ')}` }); return; }
      const [from, outs] = [here.input[0], [].concat(here.output)].map(idsOf); const c = { backtrack: here.backtrack.map(idsOf), input: [from], lookahead: here.lookahead.map(idsOf), map: new Map(from.map((g, k) => [g, outs.length === 1 ? outs[0] : outs[k]])) };
      put(r, 'ctx', [...c.backtrack, from, ...c.lookahead], outs, c);
      return;
    }
    const outs = r.kind === 'alt' ? (r.alternates || []) : r.kind === 'sub' ? (r.outputs?.length ? r.outputs : [r.output]) : [];
    const ids = idsOf([...r.input, ...outs]);
    const missing = [...r.input, ...outs].filter((_, i) => ids[i] === null);
    if (missing.length) { problems.push({ index, message: `Not in the font: ${missing.join(', ')}` }); return; }
    if (r.kind === 'alt' || (r.kind === 'sub' && r.outputs?.length > 1)) {
      if (r.input.length !== 1 || !outs.length) { problems.push({ index, message: r.kind === 'alt' ? 'Alternates replace one glyph.' : 'Only one glyph can become several.' }); return; }
      const kind = r.kind === 'alt' ? 'alts' : 'multi';
      if (taken(r, kind, [ids[0]])) { problems.push({ index, message: 'An earlier rule in this feature already replaces that glyph.' }); return; }
      put(r, kind, [[ids[0]]], ids.slice(1), [ids[0], ids.slice(1)]);
      return;
    }
    if (r.kind === 'kern') {
      if (r.input.length !== 2 || !Number.isFinite(r.value)) { problems.push({ index, message: 'A kerning pair needs two glyphs and a number.' }); return; }
      const [l, rt] = ids;
      const list = pairs.get(l) || pairs.set(l, []).get(l);
      const at = list.findIndex(([x]) => x === rt); const value = Math.round(r.value) + (r.adds && own ? own(l, rt)[0] : 0);
      if (at >= 0) list[at] = [rt, value]; else list.push([rt, value]);
      return;
    }
    const input = ids.slice(0, r.input.length); const out = ids[ids.length - 1];
    if (!input.length) { problems.push({ index, message: 'Nothing to replace.' }); return; }
    const kind = input.length === 1 ? 'singles' : 'ligs';
    if (taken(r, kind, input)) { if (!quiet) problems.push({ index, message: `An earlier rule in this feature already replaces ${input.length === 1 ? 'that glyph' : 'those glyphs'}.` }); return; }
    put(r, kind, input.map(g => [g]), [out], kind === 'ligs' ? { input, out } : [input[0], out]);
  });
  const past = pastSigns(p, active.map(x => x.r), byName); if (past.length) slot({ feature: 'blws', input: [] }).runs.push({ rank: 3, flag: 0, subs: past });

  yield;
  const entries = lookupsOf(p); const ofTable = (t) => entries.filter(e => tableOf(e) === t);
  const coded = Object.fromEntries(['GSUB', 'GPOS'].map(t => [t, compileLookups(p, ofTable(t).filter(e => e.items), { sets: had })])); const shift = coded.GSUB.sets.length;
  coded.GPOS.made.forEach((l) => { if (l && l.markSet !== null) l.markSet += shift; }); const markSets = [...coded.GSUB.sets, ...coded.GPOS.sets];
  // what the code lookups come to once every lookup has its number: their bytes, and the features that ask for them
  const nested = []; const codeUses = (table, k) => (coded[table].made[k] ? ofTable(table).filter(e => e.items)[k].uses || [] : []);
  const build = (table, lookups, nest) => { const at = new Map(); lookups.forEach((l, i) => { if (l.build) at.set(ofTable(table).filter(e => e.items)[l.code].name, i); }); lookups.forEach((l) => { if (l.build) l.subtables = l.build(n => at.get(n), nest); }); };
  let GSUB = null;
  if (sub.size || coded.GSUB.made.some(Boolean)) {
    const lookups = []; const features = [];
    const WRITE = { ligs: [4, ligatureSubtable], singles: [1, l => singleSubtable(new Map(l))], multi: [2, l => multipleSubtable(new Map(l))], alts: [3, l => alternateSubtable(new Map(l))] };
    // within a feature the rules of one language come before the ones for all
    const slots = [...sub.values()].sort((a, b) => featureRank(a.tag) - featureRank(b.tag) || (a.tag < b.tag ? -1 : a.tag > b.tag ? 1 : 0) || !a.lang - !b.lang).map(f => Object.assign(f, { rank: featureRank(f.tag) }));
    inCodeOrder(slots, ofTable('GSUB'), featureRank).forEach(({ own: f, code, use }) => {
      if (!f) { const l = coded.GSUB.made[code]; if (l) { codeUses('GSUB', code).forEach(u => features.push({ tag: u.feature, use: u, scripts: new Set(), lookups: [lookups.length] })); lookups.push({ ...l, code }); } return; }
      const idx = []; const add = (l) => { idx.push(lookups.length); lookups.push(l); };
      f.runs.sort((a, b) => a.rank - b.rank).forEach(c => add({ type: 6, flag: c.flag, runs: c.subs }));
      f.list.forEach((l) => { if (l.kind === 'ctx') add({ type: 6, flag: l.flag, ctx: l.rules[0] }); else add({ type: WRITE[l.kind][0], flag: l.flag, subtables: [WRITE[l.kind][1](l.rules)] }); });
      if (idx.length) features.push({ tag: f.tag, lang: f.lang, not: f.not, use, scripts: f.scripts, lookups: idx });
    });
    // the single substitutions that rules in context call go after every feature's lookups
    const placed = new Map(); // (cases that put the same glyphs in place share one)
    const single = (map) => { if (!placed.has(map)) { nested.push({ type: 1, flag: 0, subtables: [singleSubtable(map)] }); placed.set(map, lookups.length + nested.length - 1); } return placed.get(map); };
    const joined = (ligs) => { if (!placed.has(ligs)) { nested.push({ type: 4, flag: 0, subtables: [ligatureSubtable(ligs)] }); placed.set(ligs, lookups.length + nested.length - 1); } return placed.get(ligs); };
    lookups.forEach((l) => {
      if (l.runs) { l.subtables = l.runs.map(c => chainSubtable({ ...c, records: c.map ? [{ seq: 0, lookup: single(c.map) }, ...(c.ligs ? [{ seq: c.seq, lookup: joined(c.ligs) }] : [])] : [] })); delete l.runs; return; }
      if (!l.ctx) return;
      const at = lookups.length + nested.length;
      nested.push({ type: 1, flag: 0, subtables: [singleSubtable(l.ctx.map)] });
      l.subtables = [chainSubtable({ backtrack: l.ctx.backtrack, input: l.ctx.input, lookahead: l.ctx.lookahead, records: [{ seq: 0, lookup: at }] })];
      delete l.ctx;
    });
    build('GSUB', lookups, (l, key) => { if (!placed.has(key)) { nested.push(l); placed.set(key, lookups.length + nested.length - 1); } return placed.get(key); });
    lookups.push(...nested);
    features.sort((a, b) => (a.tag < b.tag ? -1 : a.tag > b.tag ? 1 : 0));
    const scripts = [...new Set([...ruleScriptsOf(p), ...features.flatMap(f => [...f.scripts, ...scriptsNamed(f.use)])])];
    if (features.length) GSUB = withLanguages(writeLayout('GSUB', scripts, features, lookups), scripts, features);
  }
  yield; // GPOS: kerning, then the mark anchors (each anchor group is a lookup)
  const posLookups = kernLookups(p, pairs, own);
  const posFeatures = posLookups.length ? [{ tag: 'kern', lookups: posLookups.map((_, i) => i) }] : [];
  yield;
  const anchors = buildAnchorLookups(p, p.anchors || [], posLookups.length);
  yield;
  posLookups.push(...anchors.lookups);
  anchors.features.forEach(f => posFeatures.push(f));
  const curs = cursLookup(p); // letters that join at places of their own
  if (curs) { posFeatures.push({ tag: 'curs', lookups: [posLookups.length] }); posLookups.push(curs); }
  const byHeight = heightKernLookups(p, posLookups.length); // kerning by how high the next group stands
  if (byHeight) { const kern = posFeatures.find(f => f.tag === 'kern'); if (kern) kern.lookups.push(posLookups.length); else posFeatures.push({ tag: 'kern', lookups: [posLookups.length] }); posLookups.push(...byHeight); }
  yield; // the positions of the code go where it has them: before or after the kerning and the marks
  let GPOS = null;
  if (ofTable('GPOS').length) {
    const kerns = new Set(posFeatures.filter(f => f.tag === 'kern').flatMap(f => f.lookups)); const own = posLookups.map((l, i) => ({ l, i, tag: kerns.has(i) ? 'kern' : 'mark', rank: 0 }));
    const all = []; const to = new Map(); const features = []; let not = null;
    inCodeOrder(own, ofTable('GPOS'), () => 1).forEach(({ own: o, code, use }) => {
      if (o) { to.set(o.i, all.length); all.push(o.l); if (use && o.tag === 'kern') not = use; return; }
      const l = coded.GPOS.made[code]; if (l) { codeUses('GPOS', code).forEach(u => features.push({ tag: u.feature, use: u, scripts: new Set(), lookups: [all.length] })); all.push({ ...l, code }); }
    });
    const more = []; const placed = new Map();
    build('GPOS', all, (l, key) => { if (!placed.has(key)) { more.push(l); placed.set(key, all.length + more.length - 1); } return placed.get(key); });
    features.unshift(...posFeatures.map(f => ({ ...f, lookups: f.lookups.map(i => to.get(i)), scripts: new Set(), ...(not && f.tag === 'kern' && { use: not }) })));
    features.sort((a, b) => (a.tag < b.tag ? -1 : a.tag > b.tag ? 1 : 0)); const scripts = [...new Set([...ruleScriptsOf(p), ...features.flatMap(f => scriptsNamed(f.use))])];
    if (features.length) GPOS = withLanguages(writeLayout('GPOS', scripts, features, [...all, ...more]), scripts, features);
  } else if (posLookups.length) GPOS = writeLayout('GPOS', ruleScriptsOf(p), posFeatures, posLookups);
  coded.GPOS.marks.forEach(g => anchors.marks.add(g)); coded.GPOS.bases.forEach(g => anchors.bases.add(g));
  return { markSets, GSUB, GPOS, kerns: posFeatures.some(f => f.tag === 'kern'), problems, anchorProblems: anchors.problems, marks: anchors.marks, bases: anchors.bases };
};

/** The scripts a use names, as a table spells them. */
const scriptsNamed = (use) => (use ? [...(use.in || []), ...(use.not || [])].map(x => x.split(' ')[0].padEnd(4)) : []);

/** The OpenType scripts some glyphs are written in (none for glyphs without a character). */
const ruleScripts = (p, glyphs) => [...new Set(glyphs.flatMap(g => (g?.unicodes || []).flatMap(cp => SCRIPT_BY_ID[scriptOf(cp)]?.ot || [])))].filter(t => t !== 'DFLT');

/**
 * Pair lookups for the kerning. They come on top of the font's own, so a pair the font kerns
 * already gets the difference only. Letters with a mark between them kern too, unless a mark
 * takes up room of its own.
 */
const kernLookups = (p, pairs, own) => {
  if (!pairs.size) return [];
  const flags = kernFlags(p);
  const lanes = new Map([8, 0].map(flag => [laneKey({ flag }), { flag, pairs: new Map() }])); // (a pair goes where the font has it: some fonts look past some marks only)
  pairs.forEach((list, l) => list.forEach(([rt, value]) => {
    const [had, skips, own1] = own ? own(l, rt) : [0, false];
    if (value === had) return;
    const lane = (had && own1) || { flag: had ? (skips ? 8 : 0) : flags.of(l, rt) }; const key = laneKey(lane); const { pairs: to } = lanes.get(key) || lanes.set(key, { ...lane, pairs: new Map() }).get(key);
    (to.get(l) || to.set(l, []).get(l)).push([rt, value - had]);
  }));
  const rtl = rightToLeftPairs(p.glyphs);
  return [...lanes.values()].filter(x => x.pairs.size).map(({ flag, markSet, pairs: m }) => ({ type: 2, flag, markSet, subtables: pairPosSubtables(m, rtl) }));
};

/** The font's own GSUB and GPOS with the rules joined in (glyph ids already match). */
export const withRules = (p, tables) => inOneGo(joiningRules(p, tables));
/** The same as a generator, for pieces.js. */
export const joiningRules = function* (p, tables) {
  if (!hasUserLayout(p)) return tables;
  if (!(p.rules?.length || hasCodeLookups(p) || hasContexts(p) || heightKernOf(p)?.rows?.length || hasKerning(p) || p.anchors?.length || hasCurs(p))) { const own = gdefWithDesign(p, tables.GDEF || null); return own ? { ...tables, GDEF: own } : tables; }
  const { GSUB, GPOS, kerns, marks, bases, markSets } = yield* buildingRuleTables(p, p.rules || [], readGdef(tables.GDEF).markSets.length);
  yield; const out = { ...tables };
  if (GSUB) out.GSUB = mergeLayout('GSUB', tables.GSUB || null, GSUB, { glyphOffset: 0 });
  yield;
  if (GPOS) {
    // kerning in GPOS makes apps leave the old 'kern' table alone, so its pairs come along
    const own = kerns && ownKern(p) && kernsByTable(p) ? kernAsGpos({ ...tables, kern: p.raw.kern }, rightToLeftPairs(p.glyphs), ruleScriptsOf(p)).GPOS : tables.GPOS;
    out.GPOS = mergeLayout('GPOS', own || null, GPOS, { glyphOffset: 0 });
  }
  yield;
  const gdef = gdefWithMarks(p, tables.GDEF || null, marks, bases);
  if (gdef) out.GDEF = gdef;
  const own = gdefWithDesign(p, out.GDEF || null);
  if (own) out.GDEF = own;
  if (markSets.length) out.GDEF = gdefWithSets(p, out.GDEF || null, markSets);
  return out;
};

/** Whether the project has rules or anchors of its own to join to the font's. */
export const hasUserLayout = (p) => !!(hasGdefEdits(p) || heightKernOf(p)?.rows?.length || p.rules?.length || hasCodeLookups(p) || hasContexts(p) || hasKerning(p) || hasCurs(p) || p.anchors?.some(c => Object.keys(c.marks || {}).length && Object.keys(c.bases || {}).length));

// Rules travel inside the saved project as a private table, never in a downloaded font.
export const RULES_TAG = 'GSXr';
// It is written by encodeSaved in source.js. A project's pairs replace the font's own (`kernOver`;
// for a kerning rule, `adds: false`). In projects saved before that the two were added up, and
// they stay so (`kernAdds`, `adds: true`) to keep their look.
const decoded = (bytes) => readSaved(bytes).data;
export const decodeRules = (bytes) => { const d = decoded(bytes); return Array.isArray(d.rules) ? d.rules.map(r => (r.kind === 'kern' && r.adds === undefined ? { ...r, adds: true } : r)) : []; };
/** A group of marks made for a script by itself, under the name the script has now (the Bengali script was called something else once); its id stays. */
const nameNow = (c) => { const s = c?.auto && SCRIPT_BY_ID[c.auto.scripts?.[0]]; return s?.was && String(c.name).startsWith(`${s.was}: `) ? { ...c, name: s.name + c.name.slice(s.was.length) } : c; };
export const decodeAnchors = (bytes) => { const d = decoded(bytes); return Array.isArray(d.anchors) ? d.anchors.map(nameNow) : []; };
/** Source data (version 3): font-wide `design` and per-glyph `meta` by glyph name. */
export const decodeSourceData = (bytes) => { const d = decoded(bytes); return { design: d.design && !d.design.kernOver && Object.keys(d.design.kerning || {}).length ? { ...d.design, kernAdds: true } : d.design || null, meta: d.meta || null }; };

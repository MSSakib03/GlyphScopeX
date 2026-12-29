// Feature code (AFDKO .fea) for the Features view: the project's own rules and kerning as code,
// the font's own GSUB as code (read only), and a parser that turns code back into rules.
//
// The parser covers what the rules can hold: single, ligature, multiple and alternate
// substitutions, one glyph replaced in context, rules for one language, kerning pairs (with
// classes and kerning groups), glyph classes, feature and named lookup blocks. Everything else
// (mark positioning, tables) is reported with its line so nothing is dropped without a word.

import { feaGlyph, gsubToFea } from './ufo';
import { uniName, withoutDamaged } from './project';
import { sourceOf } from './source';
import { rankOf, setKerning } from './kerning';
import { ALL_PAIRS, readKerning } from './varLayout';
import { SCRIPT_BY_ID, scriptOf } from './scripts';
import { readLayout, rightToLeftPairs, tagsTaken } from './layoutMerge';
import { asShaped, featureRank, ruleScriptsOf } from './rules';
import { inOrthographies } from './malayalam';

const KERN1 = '@kern1.'; const KERN2 = '@kern2.';
const isKernGroup = (n) => n.startsWith(KERN1) || n.startsWith(KERN2);
/** The name each class has in code: only plain letters there, and no two alike (group name → @name). */
const classNames = (groups) => {
  const out = new Map(); const used = new Set();
  const plain = (n) => /^@?[A-Za-z0-9_.]+$/.test(n);
  // names that can stay as they are choose first
  Object.keys(groups).sort((a, b) => plain(b) - plain(a) || (a < b ? -1 : 1)).forEach((n) => {
    const want = `@${[...n.replace(/^@/, '')].map(c => (/[A-Za-z0-9_.]/.test(c) ? c : c.codePointAt(0) > 126 ? uniName(c.codePointAt(0)) : '_')).join('')}`;
    let name = want; for (let k = 2; used.has(name); k++) name = `${want}_${k}`;
    used.add(name); out.set(n, name);
  });
  return out;
};
const DESIGNED = ['cycle', 'edge', 'fit']; // made on the Design page
/** What the code has no way to say: rules, pairs and groups with glyph names it can't hold. */
const leftOut = (p) => {
  const src = sourceOf(p); const groups = src.groups || {}; const no = (n) => !feaGlyph(n);
  const dropped = new Set(Object.keys(groups).filter(n => groups[n].length && groups[n].every(no)));
  return {
    rules: (p.rules || []).filter(r => !DESIGNED.includes(r.kind) && [r.input, r.output, r.outputs, r.alternates, r.backtrack, r.lookahead].flat(3).some(n => n && no(n))),
    kerning: Object.fromEntries(Object.entries(src.kerning || {}).filter(([k]) => k.split('|').some(n => (n.startsWith('@') ? !groups[n] || dropped.has(n) : no(n))))),
    members: Object.fromEntries(Object.entries(groups).map(([n, m]) => [n, m.filter(no)]).filter(([, m]) => m.length)),
    dropped,
  };
};
/** The font's own scripts, for the tags its substitutions go by. */
const ownScripts = (p) => { try { return readLayout(p.raw?.GSUB, 'GSUB').scripts; } catch { return []; } }; // (damaged: the rules take its place)
/**
 * Tells the scripts to name before the language of a rule, each by its newest tag: those the rule's glyphs are written in, or every
 * one of the font for glyphs that belong to none (figures).
 */
const scriptsFor = (p) => {
  const own = ownScripts(p); const byName = new Map(p.glyphs.flatMap(g => (g.removed ? [] : [[g.name, g]]))); let all = null;
  const newest = (glyphs) => [...new Set(glyphs.flatMap(g => (g?.unicodes || []).map(cp => tagsTaken(own, SCRIPT_BY_ID[scriptOf(cp)]?.ot || [])[0]?.trim())))].filter(t => t && t !== 'DFLT');
  return (r) => { const of = newest(r.input.flat().map(n => byName.get(n))); if (of.length) return of; all ||= newest([...byName.values()]); return all.length ? all : ['latn']; };
};

/** Tells the pairs (by glyph or class name) of right-to-left text: a class goes by its first glyph. */
const rtlPairs = (p, groups = {}) => {
  const at = new Map(); p.glyphs.forEach((g, i) => { if (!g.removed && !at.has(g.name)) at.set(g.name, i); });
  const rtl = rightToLeftPairs(p.glyphs); const id = (n) => at.get(n.startsWith('@') ? groups[n]?.find(x => at.has(x)) : n);
  return (l, r) => rtl(id(l), id(r));
};
/** A pair's value: in right-to-left text the first glyph moves as well as its advance. */
const kernValue = (v, rtl) => (rtl ? `<${Math.round(v)} 0 ${Math.round(v)} 0>` : Math.round(v));

const sameRule = (r) => JSON.stringify([r.feature, r.input, r.kind === 'ctx' ? [r.backtrack, r.lookahead, [].concat(r.output)] : r.output, r.flag || 0, (r.lang || '').trim()]);
/** Whether some rules of a font are left out in one language (the traditional joins of Malayalam, in text marked as reformed), and the script tags that needs. */
const apartIn = (rules) => (rules.some(r => r?.not) ? { not: rules.find(r => r?.not).not, beside: 'MAL', scripts: SCRIPT_BY_ID.Mlym.ot } : null);
/** Every script and language the project's rules act in: [['DFLT', 'dflt'], ['bng2', 'dflt'], ['latn', 'TRK'], …]. */
export const systemsOf = (p) => {
  const rules = p.rules || []; const scripts = tagsTaken(ownScripts(p), ruleScriptsOf(p)).map(t => t.trim()).filter(t => t !== 'DFLT'); const first = apartIn(inOrthographies(p, rules))?.scripts || []; const namedFor = scriptsFor(p);
  const all = [['DFLT', 'dflt'], ...[...first.filter(t => scripts.includes(t)), ...scripts.filter(t => !first.includes(t))].map(s => [s, 'dflt']), ...rules.flatMap(r => ((r.lang || '').trim() ? namedFor(r).map(s => [s, r.lang.trim()]) : [])).sort((x, y) => (x.join() < y.join() ? -1 : 1))];
  return all.filter((x, i) => all.findIndex(y => y.join() === x.join()) === i);
};
/**
 * The lines that name them before the features, or '' when the default does for all of it. An Indic script that is not
 * named goes by the default, where its conjuncts are not formed, and in a language that is named for one feature alone the others would stop.
 */
export const systemsFor = (p) => { const all = systemsOf(p); return p.rules?.length && all.some(([s, l]) => l !== 'dflt' || (s !== 'DFLT' && s !== 'latn')) ? `${all.map(([s, l]) => `languagesystem ${s} ${l};`).join('\n')}\n` : ''; };
/** The project's own rules and kerning as feature code: the rules as the font gets them, so that code used elsewhere does the same. */
export const projectToFea = (p, { systems = true } = {}) => {
  const lines = []; const head = systems && systemsFor(p); if (head) lines.push(head);
  const src = sourceOf(p);
  const groups = src.groups || {};
  const names = classNames(groups); const apart = leftOut(p);
  const classLines = Object.keys(groups).filter(n => groups[n].length && !apart.dropped.has(n)).sort().map(n => `${names.get(n)} = [${groups[n].map(feaGlyph).filter(Boolean).join(' ')}];`);
  if (classLines.length) lines.push('# Glyph classes and kerning groups', ...classLines, '');

  const byFeature = new Map();
  const push = (tag, line) => (byFeature.get(tag) || byFeature.set(tag, []).get(tag)).push(line);
  const skipped = [];
  const FLAG_NAMES = [[1, 'RightToLeft'], [2, 'IgnoreBaseGlyphs'], [4, 'IgnoreLigatures'], [8, 'IgnoreMarks']];
  const flagLine = (f) => `lookupflag ${f ? FLAG_NAMES.filter(([b]) => f & b).map(([, n]) => n).join(' ') : '0'};`;
  const lastFlag = new Map(); const rtl = rtlPairs(p, groups); const namedFor = scriptsFor(p);
  const named = new Map(); // feature → its script and language statements → { lines, flag }, for the rules of one language
  const blocks = new Map(); // feature → its rules in lookups, when some are left out in one language: [{ not, lines, flag }]
  const pushRule = (r, line) => {
    const tag = r.feature; const flag = r.flag || 0; const lang = (r.lang || '').trim();
    if (apartNow && !lang) { const l = blocks.get(tag) || blocks.set(tag, []).get(tag); let b = l.find(x => x.not === !!r.not); if (!b) l.push(b = { not: !!r.not, lines: [], flag: 0 }); if (b.flag !== flag) { b.lines.push(flagLine(flag)); b.flag = flag; } b.lines.push(line); return; }
    if (lang) { namedFor(r).forEach((script) => { const at = `script ${script};\nlanguage ${lang};`; const all = named.get(tag) || named.set(tag, new Map()).get(tag); if (!all.has(at)) all.set(at, { lines: [], flag: 0 }); const b = all.get(at); if (b.flag !== flag) { b.lines.push(flagLine(flag)); b.flag = flag; } b.lines.push(line); }); return; }
    if ((lastFlag.get(tag) || 0) !== flag) { push(tag, flagLine(flag)); lastFlag.set(tag, flag); }
    push(tag, line);
  };
  const setText = (names) => { const g = names.map(feaGlyph); if (g.some(x => !x)) return null; return g.length === 1 ? g[0] : `[${g.join(' ')}]`; };
  const made = { cycle: 'forms used in turn', edge: 'forms for the start or end of a word', fit: 'signs as wide as their letter' };
  // the rules for every language first: a language statement holds until the end of the feature
  const shaped = inOrthographies(p, asShaped(p, p.rules || []).map((r, i) => { if (!r) lines.push(`# Kept until its conjunct is drawn: ${p.rules[i].input.map(feaGlyph).filter(Boolean).join(' ')}`); return r; }).filter(Boolean)); const apartNow = apartIn(shaped);
  [...shaped].sort((a, b) => ((a.lang || '') < (b.lang || '') ? -1 : (a.lang || '') > (b.lang || '') ? 1 : 0)).forEach((r) => {
    if (made[r.kind]) { lines.push(`# Made on the Design page and kept as it is: ${made[r.kind]} (${r.input.map(feaGlyph).filter(Boolean).join(' ')})`); return; }
    if (r.kind === 'ctx') {
      const parts = [...(r.backtrack || []).map(setText), ...r.input.map(x => { const t = setText(x); return t && `${t}'`; }), ...(r.lookahead || []).map(setText)];
      const out = setText([].concat(r.output));
      if (parts.some(x => !x) || !out) { skipped.push('a rule in context'); return; }
      pushRule(r, `sub ${parts.join(' ')} by ${out};`);
      return;
    }
    const input = r.input.map(feaGlyph);
    if (r.kind === 'kern') {
      if (input.some(x => !x)) { skipped.push(r.input.join(' ')); return; }
      push('kern', `pos ${input.join(' ')} ${kernValue(r.value, rtl(...r.input))};`);
      return;
    }
    const outs = (r.kind === 'alt' ? r.alternates || [] : r.outputs?.length ? r.outputs : [r.output]).map(feaGlyph);
    if (input.some(x => !x) || !outs.length || outs.some(x => !x)) { skipped.push(r.input.join(' ')); return; }
    pushRule(r, r.kind === 'alt' ? `sub ${input[0]} from [${outs.join(' ')}];` : `sub ${input.join(' ')} by ${outs.join(' ')};`);
  });
  named.forEach((all, tag) => all.forEach(({ lines: own }, at) => { [...at.split('\n'), ...own].forEach(l => push(tag, l)); }));
  // kerning: exceptions first, in the order in which one wins over the other here (see rankOf), as in AFDKO the first does
  const ref = (n) => (n.startsWith('@') ? !apart.dropped.has(n) && names.get(n) : feaGlyph(n));
  const kern = Object.entries(src.kerning || {}).map(([k, v]) => { const [l, r] = k.split('|'); return { l, r, v, rank: rankOf(k) }; })
    .sort((a, b) => a.rank - b.rank || a.l.localeCompare(b.l) || a.r.localeCompare(b.r));
  kern.forEach(({ l, r, v }) => {
    const a = ref(l); const b = ref(r);
    if (!a || !b) { skipped.push(`${l} ${r}`); return; }
    push('kern', `${l.startsWith('@') !== r.startsWith('@') ? 'enum ' : ''}pos ${a} ${b} ${kernValue(v, rtl(l, r))};`);
  });
  // every feature is named again for that language, since a language that is named has only what is named for it
  if (apartNow) new Set([...byFeature.keys(), ...blocks.keys()]).forEach((tag) => {
    if (tag === 'kern') return; const l = blocks.get(tag) || []; const some = l.some(b => b.not); const name = (b) => `${tag}_${b.not ? 'traditional' : 'both'}`;
    const body = some ? l.flatMap(b => [`lookup ${name(b)} {`, ...b.lines.map(x => `  ${x}`), `} ${name(b)};`]) : l.flatMap(b => b.lines);
    const again = apartNow.scripts.flatMap(s => [`script ${s};`, `language ${apartNow.beside};`, `language ${apartNow.not}${some ? ' exclude_dflt' : ''};`, ...(some ? l.filter(b => !b.not).map(b => `lookup ${name(b)};`) : [])]);
    byFeature.set(tag, [...body, ...again, ...(byFeature.get(tag) || [])]);
  });
  // (in the order they act in the font: a compiler numbers the lookups as they are written)
  [...byFeature.keys()].sort((a, b) => (a === 'kern') - (b === 'kern') || featureRank(a) - featureRank(b) || a.localeCompare(b)).forEach((tag) => {
    lines.push(`feature ${tag} {`, ...byFeature.get(tag).map(l => `  ${l}`), `} ${tag};`, '');
  });
  Object.values(apart.members).forEach(m => skipped.push(...m));
  if (skipped.length) lines.push(`# Not written, and kept as they are (names feature code can't hold): ${skipped.slice(0, 20).join(', ')}${skipped.length > 20 ? ' …' : ''}`);
  return lines.join('\n').trim() + (lines.length ? '\n' : '');
};

/** The font's own substitutions and kerning as feature code, to read (the tables themselves stay as they are). */
export const fontToFea = (given, { kernLimit = 400 } = {}) => {
  const p = withoutDamaged(given);
  const parts = [];
  if (p.raw.GSUB) {
    const g = gsubToFea(p);
    if (g.text.trim()) parts.push('# Substitutions (GSUB)', g.text.trim());
  }
  if (p.raw.GPOS) {
    const pairs = readKerning(p, { limit: ALL_PAIRS });
    if (pairs.size) {
      const rtl = rtlPairs(p);
      const list = [...pairs].slice(0, kernLimit).map(([k, v]) => { const names = k.split(' '); const [a, b] = names.map(feaGlyph); return a && b ? `  pos ${a} ${b} ${kernValue(v, rtl(...names))};` : null; }).filter(Boolean);
      parts.push(`# Kerning (GPOS): ${pairs.size.toLocaleString()} pair${pairs.size === 1 ? '' : 's'}${pairs.size > kernLimit ? `, the first ${kernLimit} shown` : ''}`, `feature kern {\n${list.join('\n')}\n} kern;`);
    }
  }
  return parts.join('\n\n');
};

// ---------------------------------------------------------------------------
// Parsing
// ---------------------------------------------------------------------------

const tokenize = (text) => {
  const out = [];
  const lines = text.split('\n');
  lines.forEach((raw, i) => {
    const line = raw.replace(/#.*$/, '');
    const re = /\s*(<[^>]*>|"[^"]*"|[[\]{}();=,']|[^\s[\]{}();=,'<>"]+)/g;
    let m;
    while ((m = re.exec(line))) { if (m[1]) out.push({ t: m[1], line: i + 1 }); }
  });
  return out;
};

const IGNORED = new Set(['subtable', 'useExtension']);
const NUMBER = /^-?\d+(\.\d+)?$/;

/**
 * Turn feature code into rules, kerning and groups.
 * @param {string} text
 * @param {object} p  the project (to check glyph names)
 * @returns {{ rules: object[], kerning: Record<string, number>, groups: Record<string, string[]>, classes: Record<string, string[]>, problems: { line: number, message: string }[], counts: { rules: number, pairs: number } }}
 */
export const parseFea = (text, p) => {
  const tokens = tokenize(text);
  const names = new Set(p.glyphs.filter(g => !g.removed).map(g => g.name));
  const classes = new Map(); // '@name' → names
  const classLine = new Map(); // '@name' → its line
  const ownName = new Map([...classNames(sourceOf(p).groups || {})].map(([n, code]) => [code, n]));
  const lookups = new Map(); // name → statements
  const uncalled = new Map(); // lookup written outside the features and not called yet → its line
  const problems = []; const rtl = rtlPairs(p);
  const rules = []; const kerning = {}; const groups = {};
  let i = 0;
  const peek = () => tokens[i]?.t; const line = () => tokens[i]?.line ?? tokens[tokens.length - 1]?.line ?? 0;
  const next = () => tokens[i++];
  // up to the end of the statement; the brace that closes the block around it stays
  const skipStatement = () => { while (i < tokens.length && peek() !== ';' && peek() !== '}') { if (peek() === '{') { skipBlock(); return; } i++; } if (peek() === ';') i++; };
  const skipBlock = () => { let depth = 0; while (i < tokens.length) { const t = next().t; if (t === '{') depth++; else if (t === '}') { depth--; if (depth === 0) { while (i < tokens.length && peek() !== ';') i++; i++; return; } } } };
  const glyphName = (t) => t.replace(/^\\/, '');

  // a glyph, a [list], or a @class → { names, cls }
  const readSet = () => {
    const t = peek();
    if (t === '[') {
      next(); const list = [];
      while (i < tokens.length && peek() !== ']') {
        const x = next().t;
        if (x.startsWith('@')) { if (!classes.has(x)) return { error: `Unknown class ${x}` }; list.push(...classes.get(x)); }
        else if (x !== '-') list.push(glyphName(x));
        else return { error: 'Glyph ranges (a - z) aren’t supported; list the glyphs.' };
      }
      next();
      return { names: list };
    }
    if (t?.startsWith('@')) { next(); if (!classes.has(t)) return { error: `Unknown class ${t}` }; return { names: classes.get(t), cls: t }; }
    if (!t || ['by', 'from', ';', "'", '{', '}', ']', '='].includes(t)) return { error: 'Expected a glyph' };
    next();
    return { names: [glyphName(t)] };
  };

  let flag = 0; let lang = ''; let script = ''; let bare = false; const here = new Set(); // bare: a language that has only what is named for it; here: lookups this feature has in every language
  const closed = (what, at, name) => { if (i >= tokens.length) problems.push({ line: at, message: `The ${what} is not closed: } ${name}; is missing.` }); };
  const FLAG_BITS = { RightToLeft: 1, IgnoreBaseGlyphs: 2, IgnoreLigatures: 4, IgnoreMarks: 8 };
  const statement = (feature, sink) => {
    const at = line();
    const kw = peek();
    if (kw === 'lookupflag') {
      next();
      let f = 0; let bad = null;
      while (i < tokens.length && peek() !== ';') {
        const t = next().t;
        if (/^\d+$/.test(t)) f |= Number(t);
        else if (FLAG_BITS[t] !== undefined) f |= FLAG_BITS[t];
        else bad = t;
      }
      next();
      if (bad) problems.push({ line: at, message: `Only RightToLeft, IgnoreBaseGlyphs, IgnoreLigatures and IgnoreMarks are supported (not ${bad}).` });
      flag = f & 15;
      return;
    }
    if (kw === 'script') { next(); script = peek() === 'DFLT' ? '' : peek() || ''; skipStatement(); flag = 0; lang = ''; bare = false; return; }
    if (kw === 'language') { next(); lang = peek() === 'dflt' ? '' : peek() || ''; bare = tokens[i + 1]?.t === 'exclude_dflt'; skipStatement(); return; }
    if (kw === 'sub' || kw === 'substitute' || kw === 'rsub' || kw === 'reversesub' || kw === 'ignore') {
      if (kw !== 'sub' && kw !== 'substitute') { problems.push({ line: at, message: `${kw} rules aren’t supported here.` }); skipStatement(); return; }
      next();
      const lhs = [];
      while (i < tokens.length && !['by', 'from', ';', '}'].includes(peek())) {
        if (peek() === 'lookup') { problems.push({ line: at, message: 'Calling a lookup from a rule isn’t supported; write the replacement with “by”.' }); skipStatement(); return; }
        const s = readSet(); if (s.error) { problems.push({ line: at, message: s.error }); skipStatement(); return; }
        if (peek() === "'") { next(); s.marked = true; }
        lhs.push(s);
      }
      const marked = lhs.map((s, k) => (s.marked ? k : -1)).filter(k => k >= 0);
      const how = peek() === '}' ? ';' : next()?.t;
      if (how === ';') { problems.push({ line: at, message: 'A substitution needs “by” or “from”.' }); return; }
      const rhs = [];
      while (i < tokens.length && peek() !== ';') { const s = readSet(); if (s.error) { problems.push({ line: at, message: s.error }); skipStatement(); return; } rhs.push(s); }
      next();
      if (!lhs.length || !rhs.length) { problems.push({ line: at, message: 'Something is missing on one side.' }); return; }
      if (marked.length) {
        if (how !== 'by' || marked.length !== 1 || rhs.length !== 1 || marked.some((k, n) => n && k !== marked[n - 1] + 1)) { problems.push({ line: at, message: 'In context, mark one glyph (or class) with \u2019 and give one replacement: sub a b\u2019 c by d;' }); return; }
        const m = marked[0];
        sink.push({ kind: 'ctx', feature, backtrack: lhs.slice(0, m).map(s => s.names), input: [lhs[m].names], lookahead: lhs.slice(m + 1).map(s => s.names), output: rhs[0].names.length === 1 ? rhs[0].names[0] : rhs[0].names, line: at });
        return;
      }
      if (how === 'from') {
        if (lhs.length !== 1 || lhs[0].names.length !== 1 || rhs.length !== 1) { problems.push({ line: at, message: 'Write alternates as: sub a from [a.alt1 a.alt2];' }); return; }
        sink.push({ kind: 'alt', feature, input: lhs[0].names, alternates: rhs[0].names, line: at });
        return;
      }
      if (lhs.length === 1 && rhs.length === 1) {
        const a = lhs[0].names; const b = rhs[0].names;
        if (b.length === 1) a.forEach(x => sink.push({ kind: 'sub', feature, input: [x], output: b[0], line: at }));
        else if (a.length === b.length) a.forEach((x, k) => sink.push({ kind: 'sub', feature, input: [x], output: b[k], line: at }));
        else problems.push({ line: at, message: 'The two classes need the same number of glyphs.' });
        return;
      }
      if (rhs.length === 1 && rhs[0].names.length === 1) {
        // ligature; classes in the input give one rule per combination (up to 500)
        let combos = [[]];
        if (lhs.reduce((n, s) => n * s.names.length, 1) > 500) { problems.push({ line: at, message: 'Too many combinations in one ligature rule (over 500).' }); return; }
        lhs.forEach(s => { combos = combos.flatMap(c => s.names.map(n => [...c, n])); });
        combos.forEach(c => sink.push({ kind: 'sub', feature, input: c, output: rhs[0].names[0], line: at }));
        return;
      }
      if (lhs.length === 1 && lhs[0].names.length === 1 && rhs.every(s => s.names.length === 1)) {
        sink.push({ kind: 'sub', feature, input: lhs[0].names, output: rhs[0].names[0], outputs: rhs.map(s => s.names[0]), line: at });
        return;
      }
      problems.push({ line: at, message: 'This kind of substitution isn’t supported.' });
      return;
    }
    if (kw === 'pos' || kw === 'position' || kw === 'enum') {
      if (kw === 'enum') next();
      next();
      const sets = [];
      while (i < tokens.length && peek() !== ';' && !NUMBER.test(peek()) && !peek().startsWith('<')) {
        if (['base', 'mark', 'ligature', 'cursive'].includes(peek())) { problems.push({ line: at, message: 'Mark and cursive positioning come from anchors in Marks; the line was skipped.' }); skipStatement(); return; }
        if (peek() === "'") { problems.push({ line: at, message: 'Contextual positioning isn’t supported; the line was skipped.' }); skipStatement(); return; }
        const s = readSet(); if (s.error) { problems.push({ line: at, message: s.error }); skipStatement(); return; }
        sets.push(s);
      }
      let value = peek();
      if (value?.startsWith('<')) {
        const nums = value.slice(1, -1).trim().split(/\s+/).map(Number);
        if (nums.length === 1 && Number.isFinite(nums[0])) value = String(nums[0]);
        // <v 0 v 0> is kerning in right-to-left text, where the first glyph moves too
        else if (nums.length === 4 && nums.every(Number.isFinite) && !nums[1] && !nums[3] && (!nums[0] || (nums[0] === nums[2] && sets.length === 2 && rtl(sets[0].names[0] || '', sets[1].names[0] || '')))) value = String(nums[2]);
        else { problems.push({ line: at, message: 'Only kerning values (one number) are supported.' }); skipStatement(); return; }
      }
      if (sets.length !== 2 || !NUMBER.test(value || '')) { problems.push({ line: at, message: sets.length === 2 ? 'This pair has no value; write kerning as: pos A V -40;' : 'Single adjustments aren’t supported; write kerning as: pos A V -40;' }); skipStatement(); return; }
      next(); skipStatement();
      if (lang) { problems.push({ line: at, message: 'Kerning for one language isn’t supported; the line was skipped.' }); return; }
      sink.push({ kind: 'kernpair', left: sets[0], right: sets[1], value: Math.round(Number(value)), line: at });
      return;
    }
    if (kw === 'lookup') {
      next(); const name = next()?.t;
      if (peek() === ';' && bare && here.has(name)) { next(); return; } // (named again for one language: the rules are there already)
      if (peek() === ';' && !lang) here.add(name);
      if (peek() === ';') { next(); const body = lookups.get(name); uncalled.delete(name); if (!body) problems.push({ line: at, message: `Unknown lookup ${name}` }); else body.forEach(st => sink.push({ ...st, feature })); return; }
      if (peek() === 'useExtension') next();
      if (peek() !== '{') { problems.push({ line: at, message: 'Expected { after the lookup name.' }); skipStatement(); return; }
      next();
      const body = []; const outer = flag; flag = 0;
      const own = { push: (r) => body.push(r.kind === 'kernpair' || r.flag !== undefined ? r : { ...r, flag }) };
      while (i < tokens.length && peek() !== '}') statement(feature, own);
      closed('lookup', at, name);
      flag = outer;
      next(); if (peek() === name) next(); if (peek() === ';') next();
      lookups.set(name, body);
      if (feature && !lang) here.add(name);
      if (feature) body.forEach(st => sink.push(st)); else uncalled.set(name, at);
      return;
    }
    if (kw === 'markClass') { problems.push({ line: at, message: 'Mark classes come from anchors in Marks; skipped.' }); skipStatement(); return; }
    if (IGNORED.has(kw)) { skipStatement(); return; }
    if (kw === 'featureNames' || kw === 'cvParameters') { problems.push({ line: at, message: 'Names of sets aren’t read from code; name a set in Design › Other shapes.' }); skipStatement(); return; }
    problems.push({ line: at, message: `Not understood: ${kw}` });
    skipStatement();
  };

  const top = [];
  // every rule takes the lookup flag and the language in force where it is written
  const withFlag = (sink) => ({ push: (r) => sink.push(r.kind === 'kernpair' ? r : { ...r, ...(flag && r.flag === undefined ? { flag } : {}), ...(lang ? { lang, named: script } : script ? { script } : {}) }) });
  while (i < tokens.length) {
    const t = peek(); const at = line();
    if (t === 'languagesystem') { skipStatement(); continue; }
    if (t?.startsWith('@') && tokens[i + 1]?.t === '=') {
      next(); next();
      const s = readSet();
      if (s.error) { problems.push({ line: at, message: s.error }); skipStatement(); continue; }
      classes.set(t, s.names); classLine.set(t, at);
      if (peek() === ';') next();
      continue;
    }
    if (t === 'feature') {
      next(); const tag = next()?.t;
      if (peek() === 'useExtension') next();
      if (!/^[A-Za-z0-9 ]{4}$/.test(tag || '') || peek() !== '{') { problems.push({ line: at, message: 'Expected: feature tag { … } tag;' }); skipStatement(); continue; }
      if (tag === 'aalt' || tag === 'size') { problems.push({ line: at, message: `The ${tag} feature is made by the compiler; skipped.` }); skipBlock(); continue; }
      next();
      flag = 0; lang = ''; script = ''; bare = false; here.clear();
      while (i < tokens.length && peek() !== '}') statement(tag, withFlag(top));
      closed('feature', at, tag);
      next(); if (peek() === tag) next(); if (peek() === ';') next();
      flag = 0; lang = ''; script = '';
      continue;
    }
    if (t === 'lookup') { statement(null, []); continue; }
    if (t === 'table' || t === 'anonymous' || t === 'anon') { problems.push({ line: at, message: `${t} blocks are kept out; edit those values in Info.` }); next(); skipBlock(); continue; }
    if (t === 'include') { problems.push({ line: at, message: 'include() can’t read other files here; paste the code instead.' }); skipStatement(); continue; }
    problems.push({ line: at, message: `Not understood: ${t}` });
    next(); if (t !== ';' && t !== '}') skipStatement();
  }
  uncalled.forEach((at, name) => { if (lookups.get(name).length) problems.push({ line: at, message: `No feature calls the lookup ${name}, so its rules are left out. Write: feature liga { lookup ${name}; } liga;` }); });

  const missingAt = (at, list) => { const missing = [...new Set(list.filter(n => !names.has(n)))]; if (missing.length) problems.push({ line: at, message: `Not in the font: ${missing.join(', ')}` }); return missing.length > 0; };
  const kernClass = (cls) => { const m = /^@(?:(?:public\.)?kern([12])\.|_kern([12])\.?)(.*)$/.exec(cls); return m && `@kern${m[1] || m[2]}.${m[3] || 'group'}`; };
  // kerning groups keep the name they have in the project, which code may not be able to spell
  const groupName = (cls) => (ownName.has(cls) ? ownName.get(cls) : kernClass(cls) || cls);
  const otherClasses = {};
  classes.forEach((list, cls) => {
    missingAt(classLine.get(cls), list);
    const n = groupName(cls); const have = list.filter(x => names.has(x));
    if (have.length) (isKernGroup(n) ? groups : otherClasses)[n] = [...new Set(have)];
  });
  const done = new Map(); // what a feature replaces already → by what
  const again = (st) => {
    const key = [st.feature, st.lang || '', st.flag || 0, st.kind === 'alt' ? 'alt' : st.outputs?.length > 1 ? 'multi' : 'sub', st.input.join(' ')].join('|');
    const by = JSON.stringify([st.output, st.outputs, st.alternates]);
    if (!done.has(key)) { done.set(key, by); return false; }
    if (done.get(key) !== by) problems.push({ line: st.line, message: `An earlier rule in ${st.feature} already replaces ${st.input.join(' ')}; this one would never act.` });
    return true;
  };

  // A rule under a script statement acts in that script only. Rules here act wherever their glyphs
  // stand, which is the same for letters of that script but not for figures or shared signs.
  const charsOf = new Map(p.glyphs.filter(g => !g.removed).map(g => [g.name, g.unicodes]));
  const abroad = (st) => {
    const tags = st.script && st.kind !== 'kernpair' ? st.input.flat().flatMap(n => (charsOf.get(n) || []).map(cp => SCRIPT_BY_ID[scriptOf(cp)]?.ot || [])) : [];
    if (tags.every(ot => ot.includes(st.script))) { delete st.script; return false; }
    problems.push({ line: st.line, message: `This rule is for the script ${st.script} only, but its glyphs are used in others too; it was left out.` });
    return true;
  };

  // kerning: classes named kern1./kern2. become kerning groups; other classes become pairs of their glyphs
  top.forEach((st) => {
    if (abroad(st)) return;
    if (st.kind === 'ctx') {
      if (missingAt(st.line, [...st.backtrack, ...st.input, ...st.lookahead, [].concat(st.output)].flat())) return;
      const { line: _, named, ...rule } = st; if (!rule.flag) delete rule.flag;
      // (written for each script its language is named under, as projectToFea does for figures: one rule here)
      if (named) { const key = JSON.stringify(rule); if (done.has(key) && done.get(key) !== named) return; done.set(key, named); }
      rules.push(rule);
      return;
    }
    if (st.kind !== 'kernpair') {
      if (missingAt(st.line, [...st.input, ...(st.kind === 'alt' ? st.alternates : st.outputs || [st.output])]) || again(st)) return;
      const { line: _, named: __, ...rule } = st; if (!rule.flag) delete rule.flag;
      if (!rule.outputs || rule.outputs.length < 2) delete rule.outputs;
      rules.push(rule);
      return;
    }
    const sideRefs = (s, side) => {
      const g = s.cls && groupName(s.cls);
      return g && g.startsWith(`@kern${side}.`) ? [g].filter(n => groups[n]) : s.names;
    };
    const L = sideRefs(st.left, 1); const R = sideRefs(st.right, 2);
    // the glyphs of a class were reported where it is written
    missingAt(st.line, [...(st.left.cls ? [] : L), ...(st.right.cls ? [] : R)].filter(n => !n.startsWith('@')));
    L.forEach(l => R.forEach((r) => { if ((l.startsWith('@') || names.has(l)) && (r.startsWith('@') || names.has(r)) && !(`${l}|${r}` in kerning)) kerning[`${l}|${r}`] = st.value; }));
  });
  problems.sort((a, b) => a.line - b.line);
  return { rules, kerning, groups, classes: otherClasses, problems, counts: { rules: rules.length, pairs: Object.keys(kerning).length } };
};

/** Put parsed code into the project: replaces its rules, kerning, classes and kerning groups. */
export const applyFea = (p, parsed) => {
  const src = sourceOf(p); const apart = leftOut(p);
  // rules that are written as the font gets them go back to what they were made as
  const old = p.rules || []; const shaped = asShaped(p, old); const as = new Map(); shaped.forEach((r, i) => { if (r && (r !== old[i] || r.made)) as.set(sameRule(r), old[i]); }); // (or are known as made on a page: joined writing)
  const waits = old.filter((r, i) => !shaped[i] && !apart.rules.includes(r)); const rules = parsed.rules.map(r => (['sub', 'ctx'].includes(r.kind) && as.get(sameRule(r))) || r);
  const groups = { ...(parsed.classes || Object.fromEntries(Object.entries(src.groups || {}).filter(([n]) => !isKernGroup(n)))), ...parsed.groups };
  // what code can't hold was never in it, and stays: glyphs it can't name, and what the Design page made
  Object.entries(apart.members).forEach(([n, m]) => { if (groups[n] || apart.dropped.has(n)) groups[n] = [...new Set([...(groups[n] || []), ...m])]; });
  const kerning = { ...Object.fromEntries(Object.entries(apart.kerning).filter(([k]) => k.split('|').every(n => !n.startsWith('@') || groups[n]))), ...parsed.kerning };
  return setKerning({ ...p, rules: [...rules, ...waits, ...apart.rules, ...(p.rules || []).filter(r => DESIGNED.includes(r.kind))], design: { ...src, groups } }, kerning);
};


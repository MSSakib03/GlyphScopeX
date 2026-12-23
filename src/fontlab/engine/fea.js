// Feature code (AFDKO .fea) for the Features view: the project's own rules and kerning as code,
// the font's own GSUB as code (read only), and a parser that turns code back into rules.
//
// The parser covers what the rules can hold: single, ligature, multiple and alternate
// substitutions, kerning pairs (with classes and kerning groups), glyph classes, feature and
// named lookup blocks. Everything else (contextual rules, mark positioning, tables) is reported
// with its line so nothing is dropped without a word.

import { feaGlyph, gsubToFea } from './ufo';
import { sourceOf } from './source';
import { readKerning } from './varLayout';

const KERN1 = '@kern1.'; const KERN2 = '@kern2.';
const isKernGroup = (n) => n.startsWith(KERN1) || n.startsWith(KERN2);
const feaClassName = (n) => `@${n.slice(1).replace(/[^A-Za-z0-9_.]/g, '_')}`;

/** The project's own rules and kerning as feature code. */
export const projectToFea = (p) => {
  const lines = [];
  const src = sourceOf(p);
  const groups = src.groups || {};
  const usedGroups = new Set();
  Object.keys(src.kerning || {}).forEach(k => k.split('|').forEach(n => { if (n.startsWith('@')) usedGroups.add(n); }));
  Object.keys(groups).filter(n => !isKernGroup(n)).forEach(n => usedGroups.add(n));
  const classLines = [...usedGroups].filter(n => groups[n]?.length).sort().map(n => `${feaClassName(n)} = [${groups[n].map(feaGlyph).filter(Boolean).join(' ')}];`);
  if (classLines.length) lines.push('# Glyph classes and kerning groups', ...classLines, '');

  const byFeature = new Map();
  const push = (tag, line) => (byFeature.get(tag) || byFeature.set(tag, []).get(tag)).push(line);
  const skipped = [];
  const FLAG_NAMES = [[1, 'RightToLeft'], [2, 'IgnoreBaseGlyphs'], [4, 'IgnoreLigatures'], [8, 'IgnoreMarks']];
  const flagLine = (f) => `lookupflag ${f ? FLAG_NAMES.filter(([b]) => f & b).map(([, n]) => n).join(' ') : '0'};`;
  const lastFlag = new Map();
  const pushRule = (tag, flag, line) => {
    if ((lastFlag.get(tag) || 0) !== (flag || 0)) { push(tag, flagLine(flag || 0)); lastFlag.set(tag, flag || 0); }
    push(tag, line);
  };
  const setText = (names) => { const g = names.map(feaGlyph); if (g.some(x => !x)) return null; return g.length === 1 ? g[0] : `[${g.join(' ')}]`; };
  const made = { cycle: 'forms used in turn', edge: 'forms for the start or end of a word', fit: 'signs as wide as their letter' };
  (p.rules || []).forEach((r) => {
    if (made[r.kind]) { lines.push(`# Made on the Design page and kept as it is: ${made[r.kind]} (${r.input.map(feaGlyph).filter(Boolean).join(' ')})`); return; }
    if (r.kind === 'ctx') {
      const parts = [...(r.backtrack || []).map(setText), ...r.input.map(x => { const t = setText(x); return t && `${t}'`; }), ...(r.lookahead || []).map(setText)];
      const out = setText([].concat(r.output));
      if (parts.some(x => !x) || !out) { skipped.push('a rule in context'); return; }
      pushRule(r.feature, r.flag, `sub ${parts.join(' ')} by ${out};`);
      return;
    }
    const input = r.input.map(feaGlyph);
    if (r.kind === 'kern') {
      if (input.some(x => !x)) { skipped.push(r.input.join(' ')); return; }
      push('kern', `pos ${input.join(' ')} ${Math.round(r.value)};`);
      return;
    }
    const outs = (r.kind === 'alt' ? r.alternates || [] : r.outputs?.length ? r.outputs : [r.output]).map(feaGlyph);
    if (input.some(x => !x) || !outs.length || outs.some(x => !x)) { skipped.push(r.input.join(' ')); return; }
    pushRule(r.feature, r.flag, r.kind === 'alt' ? `sub ${input[0]} from [${outs.join(' ')}];` : `sub ${input.join(' ')} by ${outs.join(' ')};`);
  });
  // kerning: exceptions (glyph pairs) first, so they win over group pairs as in AFDKO
  const ref = (n) => (n.startsWith('@') ? feaClassName(n) : feaGlyph(n));
  const kern = Object.entries(src.kerning || {}).map(([k, v]) => { const [l, r] = k.split('|'); return { l, r, v, rank: (l.startsWith('@') ? 1 : 0) + (r.startsWith('@') ? 1 : 0) }; })
    .sort((a, b) => a.rank - b.rank || a.l.localeCompare(b.l) || a.r.localeCompare(b.r));
  kern.forEach(({ l, r, v, rank }) => {
    const a = ref(l); const b = ref(r);
    if (!a || !b) { skipped.push(`${l} ${r}`); return; }
    push('kern', `${rank === 1 ? 'enum ' : ''}pos ${a} ${b} ${Math.round(v)};`);
  });
  [...byFeature.keys()].sort((a, b) => (a === 'kern') - (b === 'kern') || a.localeCompare(b)).forEach((tag) => {
    lines.push(`feature ${tag} {`, ...byFeature.get(tag).map(l => `  ${l}`), `} ${tag};`, '');
  });
  if (skipped.length) lines.push(`# Not written (names feature code can't hold): ${skipped.slice(0, 20).join(', ')}${skipped.length > 20 ? ' …' : ''}`);
  return lines.join('\n').trim() + (lines.length ? '\n' : '');
};

/** The font's own substitutions and kerning as feature code, to read (the tables themselves stay as they are). */
export const fontToFea = (p, { kernLimit = 400 } = {}) => {
  const parts = [];
  if (p.raw.GSUB) {
    const g = gsubToFea(p);
    if (g.text.trim()) parts.push('# Substitutions (GSUB)', g.text.trim());
  }
  if (p.raw.GPOS) {
    const pairs = readKerning(p, { limit: 100000 });
    if (pairs.size) {
      const list = [...pairs].slice(0, kernLimit).map(([k, v]) => { const [a, b] = k.split(' ').map(feaGlyph); return a && b ? `  pos ${a} ${b} ${v};` : null; }).filter(Boolean);
      parts.push(`# Kerning (GPOS): ${pairs.size} pair${pairs.size === 1 ? '' : 's'}${pairs.size > kernLimit ? `, the first ${kernLimit} shown` : ''}`, `feature kern {\n${list.join('\n')}\n} kern;`);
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

const IGNORED = new Set(['script', 'language', 'lookupflag', 'subtable', 'useExtension', 'featureNames', 'parameters', 'sizemenuname', 'cvParameters']);

/**
 * Turn feature code into rules, kerning and groups.
 * @param {string} text
 * @param {object} p  the project (to check glyph names)
 * @returns {{ rules: object[], kerning: Record<string, number>, groups: Record<string, string[]>, problems: { line: number, message: string }[], counts: { rules: number, pairs: number } }}
 */
export const parseFea = (text, p) => {
  const tokens = tokenize(text);
  const names = new Set(p.glyphs.filter(g => !g.removed).map(g => g.name));
  const classes = new Map(); // '@name' → names
  const lookups = new Map(); // name → statements
  const problems = [];
  const rules = []; const kerning = {}; const groups = {};
  let i = 0;
  const peek = () => tokens[i]?.t; const line = () => tokens[i]?.line ?? tokens[tokens.length - 1]?.line ?? 0;
  const next = () => tokens[i++];
  const skipStatement = () => { while (i < tokens.length && peek() !== ';') { if (peek() === '{') { skipBlock(); return; } i++; } i++; };
  const skipBlock = () => { let depth = 0; while (i < tokens.length) { const t = next().t; if (t === '{') depth++; else if (t === '}') { depth--; if (depth === 0) { while (i < tokens.length && peek() !== ';') i++; i++; return; } } } };
  const glyphName = (t) => t.replace(/^\\/, '');

  // a glyph, a [list], or a @class → { names, cls }
  const readSet = () => {
    const t = peek();
    if (t === '[') {
      next(); const list = [];
      while (i < tokens.length && peek() !== ']') {
        const x = next().t;
        if (x.startsWith('@')) list.push(...(classes.get(x) || []));
        else if (x !== '-') list.push(glyphName(x));
        else return { error: 'Glyph ranges (a - z) aren’t supported; list the glyphs.' };
      }
      next();
      return { names: list };
    }
    if (t?.startsWith('@')) { next(); if (!classes.has(t)) return { error: `Unknown class ${t}` }; return { names: classes.get(t), cls: t }; }
    if (!t || ['by', 'from', ';', "'"].includes(t)) return { error: 'Expected a glyph' };
    next();
    return { names: [glyphName(t)] };
  };

  let flag = 0;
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
    if (kw === 'sub' || kw === 'substitute' || kw === 'rsub' || kw === 'reversesub' || kw === 'ignore') {
      if (kw !== 'sub' && kw !== 'substitute') { problems.push({ line: at, message: `${kw} rules aren’t supported here.` }); skipStatement(); return; }
      next();
      const lhs = [];
      while (i < tokens.length && !['by', 'from', ';'].includes(peek())) {
        if (peek() === 'lookup') { problems.push({ line: at, message: 'Calling a lookup from a rule isn’t supported; write the replacement with “by”.' }); skipStatement(); return; }
        const s = readSet(); if (s.error) { problems.push({ line: at, message: s.error }); skipStatement(); return; }
        if (peek() === "'") { next(); s.marked = true; }
        lhs.push(s);
      }
      const marked = lhs.map((s, k) => (s.marked ? k : -1)).filter(k => k >= 0);
      const how = next()?.t;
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
        lhs.forEach(s => { combos = combos.flatMap(c => s.names.map(n => [...c, n])); });
        if (combos.length > 500) { problems.push({ line: at, message: 'Too many combinations in one ligature rule (over 500).' }); return; }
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
      while (i < tokens.length && peek() !== ';' && !/^-?\d+$/.test(peek()) && !peek().startsWith('<')) {
        if (['base', 'mark', 'ligature', 'cursive'].includes(peek())) { problems.push({ line: at, message: 'Mark and cursive positioning come from anchors in Marks; the line was skipped.' }); skipStatement(); return; }
        if (peek() === "'") { problems.push({ line: at, message: 'Contextual positioning isn’t supported; the line was skipped.' }); skipStatement(); return; }
        const s = readSet(); if (s.error) { problems.push({ line: at, message: s.error }); skipStatement(); return; }
        sets.push(s);
      }
      let value = peek();
      if (value?.startsWith('<')) {
        const nums = value.slice(1, -1).trim().split(/\s+/).map(Number);
        if (nums.length === 1 && Number.isFinite(nums[0])) value = String(nums[0]);
        else if (nums.length === 4 && nums.every(Number.isFinite) && !nums[0] && !nums[1] && !nums[3]) value = String(nums[2]);
        else { problems.push({ line: at, message: 'Only kerning values (one number) are supported.' }); skipStatement(); return; }
      }
      next();
      if (sets.length !== 2 || !/^-?\d+$/.test(value || '')) { problems.push({ line: at, message: 'Single adjustments aren’t supported; write kerning as: pos A V -40;' }); if (peek() === ';') next(); else skipStatement(); return; }
      if (peek() === ';') next();
      sink.push({ kind: 'kernpair', left: sets[0], right: sets[1], value: Number(value), line: at });
      return;
    }
    if (kw === 'lookup') {
      next(); const name = next()?.t;
      if (peek() === ';') { next(); const body = lookups.get(name); if (!body) problems.push({ line: at, message: `Unknown lookup ${name}` }); else body.forEach(st => sink.push({ ...st, feature })); return; }
      if (peek() === 'useExtension') next();
      if (peek() !== '{') { problems.push({ line: at, message: 'Expected { after the lookup name.' }); skipStatement(); return; }
      next();
      const body = []; const outer = flag; flag = 0;
      const own = { push: (r) => body.push(r.kind === 'kernpair' || r.flag !== undefined ? r : { ...r, flag }) };
      while (i < tokens.length && peek() !== '}') statement(feature, own);
      flag = outer;
      next(); if (peek() === name) next(); if (peek() === ';') next();
      lookups.set(name, body);
      if (feature) body.forEach(st => sink.push(st));
      return;
    }
    if (kw === 'markClass') { problems.push({ line: at, message: 'Mark classes come from anchors in Marks; skipped.' }); skipStatement(); return; }
    if (IGNORED.has(kw)) { skipStatement(); return; }
    problems.push({ line: at, message: `Not understood: ${kw}` });
    skipStatement();
  };

  const top = [];
  // every rule takes the lookup flag in force where it is written
  const withFlag = (sink) => ({ push: (r) => sink.push(flag && r.kind !== 'kernpair' && r.flag === undefined ? { ...r, flag } : r) });
  while (i < tokens.length) {
    const t = peek(); const at = line();
    if (t === 'languagesystem') { skipStatement(); continue; }
    if (t?.startsWith('@') && tokens[i + 1]?.t === '=') {
      next(); next();
      const s = readSet();
      if (s.error) { problems.push({ line: at, message: s.error }); skipStatement(); continue; }
      classes.set(t, s.names);
      if (peek() === ';') next();
      continue;
    }
    if (t === 'feature') {
      next(); const tag = next()?.t;
      if (peek() === 'useExtension') next();
      if (!/^[A-Za-z0-9 ]{4}$/.test(tag || '') || peek() !== '{') { problems.push({ line: at, message: 'Expected: feature tag { … } tag;' }); skipStatement(); continue; }
      if (tag === 'aalt' || tag === 'size') { problems.push({ line: at, message: `The ${tag} feature is made by the compiler; skipped.` }); skipBlock(); continue; }
      next();
      flag = 0;
      while (i < tokens.length && peek() !== '}') statement(tag, withFlag(top));
      next(); if (peek() === tag) next(); if (peek() === ';') next();
      flag = 0;
      continue;
    }
    if (t === 'lookup') { statement(null, []); continue; }
    if (t === 'table' || t === 'anonymous' || t === 'anon') { problems.push({ line: at, message: `${t} blocks are kept out; edit those values in Font info.` }); next(); skipBlock(); continue; }
    if (t === 'include') { problems.push({ line: at, message: 'include() can’t read other files here; paste the code instead.' }); skipStatement(); continue; }
    problems.push({ line: at, message: `Not understood: ${t}` });
    skipStatement();
  }

  // kerning: classes named kern1./kern2. become kerning groups; other classes become pairs of their glyphs
  top.forEach((st) => {
    if (st.kind === 'ctx') {
      const all = [...st.backtrack, ...st.input, ...st.lookahead, [].concat(st.output)].flat();
      const missing = all.filter(n => !names.has(n));
      if (missing.length) { problems.push({ line: st.line, message: `Not in the font: ${[...new Set(missing)].join(', ')}` }); return; }
      const rule = { ...st }; delete rule.line; if (!rule.flag) delete rule.flag;
      rules.push(rule);
      return;
    }
    if (st.kind !== 'kernpair') {
      const all = [...st.input, ...(st.kind === 'alt' ? st.alternates : st.outputs || [st.output])];
      const missing = all.filter(n => !names.has(n));
      if (missing.length) { problems.push({ line: st.line, message: `Not in the font: ${[...new Set(missing)].join(', ')}` }); return; }
      const rule = { ...st }; delete rule.line; if (!rule.flag) delete rule.flag;
      if (!rule.outputs || rule.outputs.length < 2) delete rule.outputs;
      rules.push(rule);
      return;
    }
    const sideRefs = (s, side) => {
      if (s.cls && (s.cls.startsWith(`@kern${side}.`) || s.cls.startsWith(`@public.kern${side}.`) || s.cls.startsWith(`@_kern${side}`))) {
        const g = `@kern${side}.${s.cls.replace(/^@(public\.)?_?kern[12]\.?/, '') || 'group'}`;
        groups[g] = s.names.filter(n => names.has(n));
        return [g];
      }
      return s.names;
    };
    const L = sideRefs(st.left, 1); const R = sideRefs(st.right, 2);
    const missing = [...L, ...R].filter(n => !n.startsWith('@') && !names.has(n));
    if (missing.length) problems.push({ line: st.line, message: `Not in the font: ${[...new Set(missing)].join(', ')}` });
    L.forEach(l => R.forEach((r) => { if ((l.startsWith('@') || names.has(l)) && (r.startsWith('@') || names.has(r)) && !(`${l}|${r}` in kerning)) kerning[`${l}|${r}`] = st.value; }));
  });
  problems.sort((a, b) => a.line - b.line);
  return { rules, kerning, groups, problems, counts: { rules: rules.length, pairs: Object.keys(kerning).length } };
};

/** Put parsed code into the project: replaces its rules, kerning and kerning groups. */
export const applyFea = (p, parsed) => {
  const src = sourceOf(p);
  const otherGroups = Object.fromEntries(Object.entries(src.groups || {}).filter(([n]) => !isKernGroup(n)));
  // what the Design page made is not in the code, and stays
  const kept = (p.rules || []).filter(r => ['cycle', 'edge', 'fit'].includes(r.kind));
  return { ...p, rules: [...parsed.rules, ...kept], design: { ...src, groups: { ...otherGroups, ...parsed.groups }, kerning: parsed.kerning } };
};


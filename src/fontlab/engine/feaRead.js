// Reading feature code (AFDKO .fea). What the rules, the kerning and the mark positions of a project can
// hold becomes those, so that it can be changed on their own pages. All else becomes lookups that are kept
// as they are written (codeLookups.js), so that the font does what the code says.
//
// The code is first read as a compiler reads it: statements of one kind and one flag that follow each other
// are one lookup, a named block is one too, and `script` and `language` say who gets it. Then every feature
// (for positions, every lookup) goes one way or the other. What cannot be read is named with its line.

import { inOneGo } from './pieces';
import { withIncludes } from './ufo';
import { sourceOf } from './source';
import { setKerning } from './kerning';
import { itemHere, tableOf, withLost } from './codeLookups';
import { pairsShadowed } from './compileLookups';
import { contextsAdrift, takeContexts } from './contextKern';
import { SCRIPT_BY_ID, scriptOf } from './scripts';
import { INDIC_TAGS } from './layoutMerge';
import { asShaped, contextHere, featureRank, ruleHere, ruleScriptsOf } from './rules';
import { inOrthographies } from './malayalam';
import { groupPlaces, newAnchorClass } from './anchors';
import { DESIGNED, classNames, glyphSaid, isKernGroup, leftOut, markNames, rtlPairs, sameRule } from './feaNames';

const tokenize = (text) => {
  const out = []; let line = 1; let at = 0;
  const re = /#[^\n]*|<(?:[^<>#;{}]|<[^<>#;{}]*>)*>|"[^"]*"|[[\]{}();=,'<>]|[^\s[\]{}();=,'<>"#]+/g; let m;
  while ((m = re.exec(text))) {
    for (; at < m.index; at++) if (text[at] === '\n') line++;
    if (m[0][0] !== '#') out.push({ t: m[0].replace(/\s+/g, ' '), line });
  }
  return out;
};

const NUMBER = /^-?\d+(\.\d+)?$/;
const FLAG_BITS = { RightToLeft: 1, IgnoreBaseGlyphs: 2, IgnoreLigatures: 4, IgnoreMarks: 8 };
const MARK_FEATURES = ['mark', 'mkmk', 'abvm', 'blwm'];
const VERTICAL = ['vkrn', 'vpal', 'vhal', 'valt']; // (a value of one number is the height there)
const MOST = 500; // combinations of glyphs from the classes of one ligature rule
const TAG = /^[!-~]{1,4}$/;
const some = (small, big) => { for (const x of small) if (big.has(x)) return true; return false; };

/** The glyphs of a range: a - z, A.sc - Z.sc, or up to three digits. Null when it is none. */
const rangeOf = (a, b) => {
  if (a.length !== b.length || a >= b) return null;
  let i = 0; while (a[i] === b[i]) i++; let j = a.length; while (j > i && a[j - 1] === b[j - 1]) j--;
  const [x, y] = [a.slice(i, j), b.slice(i, j)]; const all = (l) => l.map(s => a.slice(0, i) + s + a.slice(j));
  if ([/^[a-z]$/, /^[A-Z]$/].some(r => r.test(x) && r.test(y))) return all(Array.from({ length: y.charCodeAt(0) - x.charCodeAt(0) + 1 }, (_, k) => String.fromCharCode(x.charCodeAt(0) + k)));
  return /^\d{1,3}$/.test(x) && /^\d{1,3}$/.test(y) ? all(Array.from({ length: Number(y) - Number(x) + 1 }, (_, k) => String(Number(x) + k).padStart(x.length, '0'))) : null;
};

/** Every way to take one glyph from each set, or null when there are too many. */
const combos = (sets) => (sets.reduce((n, s) => n * s.length, 1) > MOST ? null : sets.reduce((all, s) => all.flatMap(c => s.map(n => [...c, n])), [[]]));

/**
 * Whether rules in context that follow each other in the code, one lookup there, do the same as one lookup each, as the
 * rules of a project are built. In one lookup the first that fits a place is the only one there, and what stands before a
 * place is done with while what follows is not. `rules`: [{ backtrack, input: [set], lookahead, output }].
 */
export const actApart = (rules) => {
  const sets = rules.map(r => ({ back: new Set(r.backtrack.flat()), from: new Set(r.input[0]), look: new Set(r.lookahead.flat()), to: new Set([].concat(r.output)) }));
  return sets.every((a, i) => sets.slice(i + 1).every(b => !some(a.to, b.from) && !some(b.from, a.back) && !some(b.to, a.back) && !some(a.from, b.look) && !some(a.to, b.look)));
};

const INCLUDE = /^([^#]*?)\binclude\s*\(([^)]*)\)\s*;?(.*)$/;
const nameOf = (path) => path.trim().split(/[\\/]/).pop();
/** Feature code with the files it includes put in where they are among `files` ({ name → text }); an `include` of another one stays as it is. */
export const joinIncludes = (text, files, depth = 0) => text.replace(/\r\n?/g, '\n').split('\n').map((l) => {
  const m = INCLUDE.exec(l); const at = m && depth < 8 && Object.keys(files).find(n => nameOf(n) === nameOf(m[2])); if (!at) return l;
  return [m[1].trim() && m[1], joinIncludes(files[at], files, depth + 1).trimEnd(), m[3].trim() && m[3]].filter(Boolean).join('\n');
}).join('\n');
/** Several files opened together as one: those that no other one includes, with the rest put in. */
export const joinFiles = (files) => {
  const names = Object.keys(files); const asked = new Set(names.flatMap(n => files[n].split(/\r?\n/).flatMap((l) => { const m = INCLUDE.exec(l); return m && nameOf(m[2]) !== nameOf(n) ? [nameOf(m[2])] : []; })));
  const first = names.filter(n => !asked.has(nameOf(n))); return (first.length ? first : names.slice(0, 1)).map(n => joinIncludes(files[n], files).trimEnd()).join('\n\n') + '\n';
};
/** The names of the files that code still asks for. */
export const filesMissing = (text) => [...new Set(text.split('\n').flatMap((l) => { const m = INCLUDE.exec(l); return m ? [m[2].trim()] : []; }))];

/**
 * Turn feature code into rules, kerning, groups, marks and lookups.
 * @param {string} text
 * @param {object} p  the project (to check glyph names)
 * @returns {{ rules: object[], kerning: Record<string, number>, groups: Record<string, string[]>, classes: Record<string, string[]>, lookups: object[], anchors: object[]|null, problems: { line: number, message: string }[], counts: { rules: number, pairs: number, lookups: number, marks: number } }}
 *   `lookups`: see codeLookups.js; `anchors`: the groups of marks the code places, null when it has none
 */
export const parseFea = (text, p) => inOneGo(readingFea(text, p));
/** The same in pieces (pieces.js), for a page that reads while somebody types. */
export const readingFea = function* (text, p) {
  const problems = []; const from = /\binclude\s*\(/.test(text) ? withIncludes(text, () => null) : null;
  from?.missing.forEach(x => problems.push(x));
  const tokens = tokenize(from ? from.code : text);
  const names = new Set(p.glyphs.filter(g => !g.removed).map(g => g.name));
  const classes = new Map(); // '@name' → names
  const classLine = new Map(); // '@name' → its line
  const markClasses = new Map(); // '@name' → { glyph: place }
  const anchorDefs = new Map(); const valueDefs = new Map();
  const ownName = new Map([...classNames(sourceOf(p).groups || {})].map(([n, code]) => [code, n]));
  const blocks = new Map(); // name of a lookup → the lookups it holds
  const lookups = []; const features = new Map(); const declared = new Set(); const scriptsNamed = new Set();
  const rtl = rtlPairs(p);
  let i = 0;
  const peek = () => tokens[i]?.t; const line = () => tokens[i]?.line ?? tokens[tokens.length - 1]?.line ?? 0;
  const next = () => tokens[i++];
  const say = (at, message) => { problems.push({ line: at, message }); };
  const skipBlock = () => { let depth = 0; while (i < tokens.length) { const t = next().t; if (t === '{') depth++; else if (t === '}') { depth--; if (depth === 0) { while (i < tokens.length && peek() !== ';') i++; i++; return; } } } };
  // up to the end of the statement; the brace that closes the block around it stays
  const skipStatement = () => { while (i < tokens.length && peek() !== ';' && peek() !== '}') { if (peek() === '{') { skipBlock(); return; } i++; } if (peek() === ';') i++; };
  const glyphName = (t) => t.replace(/^\\/, '');

  // a glyph, a [list], or a @class → { names, cls, many: not a glyph by itself }
  const readSet = () => {
    const t = peek();
    if (t === '[') {
      next(); const list = []; let range = false;
      const add = (n) => { if (!range) { list.push(n); return null; } range = false; const all = rangeOf(list[list.length - 1] || '', n); if (!all) return { error: `Not a range of glyphs: ${list[list.length - 1] || ''} - ${n}` }; list.push(...all.slice(1)); return null; };
      while (i < tokens.length && peek() !== ']') {
        if (peek() === ';' || peek() === '}') return { error: 'The list of glyphs is not closed: ] is missing.' };
        const x = next().t; let wrong = null;
        if (x.startsWith('@')) { if (!classes.has(x)) return { error: `Unknown class ${x}` }; list.push(...classes.get(x)); }
        else if (x === '-') range = true;
        else if (x.includes('-') && !x.startsWith('\\') && !names.has(x)) {
          // a-z written together: where both ends are glyphs of the font
          const cut = [...x].flatMap((c, k) => (c === '-' && names.has(x.slice(0, k)) && names.has(x.slice(k + 1)) ? [k] : []));
          if (cut.length === 1) { list.push(x.slice(0, cut[0])); range = true; wrong = add(x.slice(cut[0] + 1)); } else list.push(x);
        } else wrong = add(glyphName(x));
        if (wrong) return wrong;
      }
      next();
      return { names: list, many: true };
    }
    if (t?.startsWith('@')) { next(); if (!classes.has(t)) return { error: `Unknown class ${t}` }; return { names: classes.get(t), cls: t, many: true }; }
    if (!t || ['by', 'from', ';', "'", '{', '}', ']', '=', '(', ')', ',', '<', '>'].includes(t) || t.startsWith('<') || t.startsWith('"')) return { error: t === '(' ? 'Values that change along an axis aren’t read; kern each style on its own.' : 'Expected a glyph' };
    next();
    return { names: [glyphName(t)] };
  };

  let feature = null; let block = null; let cur = null; // cur: the lookup that statements are added to
  let flags = { flag: 0 }; let sys = null; let script = ''; let lang = ''; // sys: whose statements these are, 'latn' or 'latn TRK'; null before any is named

  // --- values and places ---------------------------------------------------------------------
  const isValue = (t) => !!t && (NUMBER.test(t) || (t.startsWith('<') && !t.startsWith('<anchor')));
  const readValue = () => {
    const at = line(); const t = next().t;
    if (NUMBER.test(t)) { const v = Math.round(Number(t)); return VERTICAL.includes(feature) ? [0, 0, 0, v] : [0, 0, v, 0]; }
    const inside = t.slice(1, -1).trim();
    if (inside === 'NULL') return [0, 0, 0, 0];
    if (valueDefs.has(inside)) return valueDefs.get(inside);
    const nums = inside.replace(/<[^>]*>/g, '').trim().split(/\s+/).map(Number);
    if (/<\s*device\s+[^N]/.test(inside)) say(at, 'Adjustments for single sizes (device) are left out; the value itself is used.');
    if (nums.every(Number.isFinite) && nums.length === 1) return VERTICAL.includes(feature) ? [0, 0, 0, Math.round(nums[0])] : [0, 0, Math.round(nums[0]), 0];
    return nums.length === 4 && nums.every(Number.isFinite) ? nums.map(Math.round) : null;
  };
  // <anchor 120 -20>, <anchor NAME>, <anchor NULL>: a place, null, or undefined when it can't be read
  const readAnchor = () => {
    const at = line(); const t = peek(); if (!t?.startsWith('<anchor')) return undefined; next(); const inside = t.slice(7, -1).trim();
    if (inside === 'NULL') return null; if (anchorDefs.has(inside)) return anchorDefs.get(inside);
    const m = /^(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)(.*)$/.exec(inside); if (!m) return undefined;
    if (m[3].trim() && !/^(?: ?<device NULL>)+$/.test(m[3])) say(at, 'The contour point or device of an anchor is left out; its place is used.');
    return [Math.round(Number(m[1])), Math.round(Number(m[2]))];
  };

  // --- lookups, and who gets them ------------------------------------------------------------
  const featureOf = (tag) => { if (!features.has(tag)) features.set(tag, { tag, def: [], sys: new Map(), at: features.size }); return features.get(tag); };
  // each block of a feature is read by itself: what it says of a script or language counts for its own lookups, and is added to the feature
  let here = null; // { def, sys } of the block that is read
  const inAll = (L) => here.def.includes(L) || features.get(feature).def.includes(L);
  const place = (L) => {
    if (sys === null) { if (!inAll(L)) L.sites.push({ feature }); if (!here.def.includes(L)) here.def.push(L); return; }
    const list = here.sys.get(sys); if (list.includes(L)) return; list.push(L);
    if (!inAll(L)) L.sites.push({ feature, script, lang });
  };
  const setSystem = (s, l, bare = false) => {
    const had = here.sys.get(l ? s : null) || here.def; const key = l ? `${s} ${l}` : s; const now = here.sys.get(key);
    if (!now) here.sys.set(key, bare ? [] : [...had]); else if (bare) here.sys.set(key, now.filter(L => !had.includes(L)));
    else if (l) here.sys.set(key, [...new Set([...had, ...now])]);
    sys = key; script = s === 'DFLT' ? '' : s; lang = l; cur = null; if (s !== 'DFLT') scriptsNamed.add(s);
  };
  const endBlock = () => {
    const F = features.get(feature); const both = (a, b) => [...new Set([...a, ...b])];
    // (a language that no languagesystem names has only what is written for it)
    const before = (k) => F.sys.get(k) || (!k.includes(' ') || !declared.size || declared.has(k) ? F.def : []);
    F.sys = new Map([...new Set([...F.sys.keys(), ...here.sys.keys()])].map(k => [k, both(before(k), here.sys.get(k) || (F.sys.has(k) && declared.size && !declared.has(k) ? [] : here.def))]));
    F.def = both(F.def, here.def); here = null;
  };
  /** The lookup a statement goes in: the one before it when that is of the same kind and flag. `grow`: for single glyphs, 'ligs' or 'multi' settles it. */
  const lookupFor = (table, kind, grow = '') => {
    const same = cur && cur.table === table && cur.kind === kind && cur.flags === flags && !(grow && cur.grow && cur.grow !== grow);
    if (!same) { cur = { at: lookups.length, name: block?.name, part: block || here, table, kind, flags, rows: [], sites: [], grow: '' }; lookups.push(cur); if (block) block.list.push(cur); if (feature) place(cur); }
    if (grow) cur.grow = grow; return cur;
  };
  const put = (table, kind, row, grow) => { lookupFor(table, kind, grow).rows.push(row); };

  // --- patterns ------------------------------------------------------------------------------
  // a b' lookup x c <0 0 10 0>: { before, marked, after } of { names, many, calls, value }, up to by, from, a comma or the end
  const readPattern = () => {
    const all = [];
    while (i < tokens.length && !['by', 'from', ';', ',', '}'].includes(peek())) {
      if (isValue(peek())) { const s = all[all.length - 1]; if (!s || s.value) return { error: 'A value stands after the glyph it moves: pos A 10; or pos A V -40;' }; s.value = readValue(); if (!s.value) return { error: 'A value is one number or four: <x y advance height>.' }; continue; }
      if (peek() === 'lookup') {
        const s = all[all.length - 1]; if (!s?.marked) return { error: 'A lookup is called behind a marked glyph: sub a’ lookup NAME b;' }; next(); const name = next()?.t;
        if (!blocks.has(name)) return { error: `Unknown lookup ${name}. It has to be written before the rule that calls it.` };
        s.calls.push(name); continue;
      }
      const s = readSet(); if (s.error) return s; s.calls = []; if (peek() === "'") { next(); s.marked = true; } all.push(s);
    }
    const at = all.flatMap((s, k) => (s.marked ? [k] : [])); if (!all.length) return { error: 'Something is missing on one side.' };
    if (at.length && at[at.length - 1] - at[0] !== at.length - 1) return { error: 'The marked glyphs have to stand next to each other.' };
    if (all.some(s => !s.names.length)) return { error: 'A class without glyphs stands in this rule.' };
    return at.length ? { all, before: all.slice(0, at[0]), marked: all.slice(at[0], at[0] + at.length), after: all.slice(at[0] + at.length) } : { all, before: [], marked: null, after: [] };
  };
  const setsOf = (list) => list.map(s => s.names);

  const readSub = (at, reverse) => {
    next(); const lhs = readPattern(); if (lhs.error) { say(at, lhs.error); skipStatement(); return; }
    if (lhs.all.some(s => s.value)) { say(at, 'A substitution holds no values.'); skipStatement(); return; }
    const how = peek() === '}' || peek() === undefined ? ';' : next().t; const calls = lhs.marked?.some(s => s.calls.length); const rhs = []; let none = false;
    if (how !== ';') {
      while (i < tokens.length && peek() !== ';' && peek() !== '}') { if (peek() === 'NULL') { next(); none = true; continue; } const s = readSet(); if (s.error) { say(at, s.error); skipStatement(); return; } rhs.push(s); }
      if (peek() === ';') next();
    }
    if (calls && how !== ';') { say(at, 'A rule either calls lookups or says “by”, not both.'); return; }
    const chain = (doing) => ({ k: 'chain', back: setsOf(lhs.before), input: setsOf(lhs.marked), look: setsOf(lhs.after), do: doing });
    if (calls) { put('GSUB', 'chain', { line: at, item: chain(lhs.marked.map(s => s.calls.map(lookup => ({ lookup })))) }); return; }
    if (how === ';') { say(at, 'A substitution needs “by” or “from”.'); return; }
    if (!rhs.length && !none) { say(at, 'Something is missing on one side.'); return; }
    const input = lhs.marked || lhs.all; let items = null; let grow = '';
    if (how === 'from') {
      if (input.length !== 1 || input[0].names.length !== 1 || rhs.length !== 1) { say(at, 'Write alternates as: sub a from [a.alt1 a.alt2];'); return; }
      if (!lhs.marked) { put('GSUB', 'alt', { line: at, item: { k: 'alt', from: input[0].names[0], to: rhs[0].names }, st: { kind: 'alt', input: input[0].names, alternates: rhs[0].names } }); return; }
      items = [{ k: 'alt', from: input[0].names[0], to: rhs[0].names }];
    } else if (reverse) {
      const [a, b] = [input[0].names, rhs[0]?.names || []]; if (input.length !== 1 || rhs.length !== 1 || none) { say(at, 'A reverse rule replaces one glyph by one: rsub a’ b by c;'); return; }
      if (b.length !== 1 && b.length !== a.length) { say(at, 'The two classes need the same number of glyphs.'); return; }
      put('GSUB', 'rev', { line: at, item: { k: 'rev', back: setsOf(lhs.before), input: a, look: setsOf(lhs.after), to: b } }); return;
    } else if (input.length === 1) {
      const a = input[0].names; const n = Math.max(a.length, 1);
      if (rhs.some(s => s.names.length !== 1 && s.names.length !== n)) { say(at, 'The two classes need the same number of glyphs.'); return; }
      items = a.map((x, k) => ({ k: 'sub', from: [x], to: rhs.map(s => (s.names.length === 1 ? s.names[0] : s.names[k])) })); if (rhs.length !== 1) grow = 'multi';
    } else if (rhs.length === 1 && rhs[0].names.length === 1) {
      const all = combos(setsOf(input)); if (!all) { say(at, `Too many combinations in one ligature rule (over ${MOST}).`); return; }
      items = all.map(c => ({ k: 'sub', from: c, to: [rhs[0].names[0]] })); grow = 'ligs';
    } else { say(at, 'This kind of substitution isn’t supported: several glyphs become one, or one becomes several.'); return; }
    if (lhs.marked) {
      const to = rhs[0]?.names; const plain = input.length === 1 && rhs.length === 1 && how === 'by';
      if (grow === 'multi') { items.forEach(s => put('GSUB', 'chain', { line: at, item: { ...chain([[{ sub: [s] }]]), input: [s.from] } })); return; } // (each letter by itself, as other apps want it)
      put('GSUB', 'chain', { line: at, item: chain(input.map((_, k) => (k ? [] : [{ sub: items }]))), ...(plain && { st: { kind: 'ctx', backtrack: setsOf(lhs.before), input: [input[0].names], lookahead: setsOf(lhs.after), output: to.length === 1 ? to[0] : to } }) }); return;
    }
    items.forEach(item => put('GSUB', 'sub', { line: at, item, ...(item.to.length && { st: { kind: 'sub', input: item.from, output: item.to[0], ...(item.to.length > 1 && { outputs: item.to }) } }) }, grow));
  };

  const readIgnore = (at) => {
    next(); const kw = next()?.t; const table = ['sub', 'substitute'].includes(kw) ? 'GSUB' : ['pos', 'position'].includes(kw) ? 'GPOS' : null;
    if (!table) { say(at, 'Write an exception as: ignore sub a b’ c;'); skipStatement(); return; }
    for (;;) {
      const s = readPattern(); if (s.error || s.all.some(x => x.value || x.calls.length) || ['by', 'from'].includes(peek())) { say(at, s.error || 'An exception only names glyphs: ignore sub a b’ c;'); skipStatement(); return; }
      const [marked, after] = s.marked ? [s.marked, s.after] : [s.all.slice(0, 1), s.all.slice(1)];
      put(table, 'chain', { line: at, item: { k: 'chain', back: setsOf(s.before), input: setsOf(marked), look: setsOf(after), ignore: true } });
      if (peek() !== ',') break; next();
    }
    if (peek() === ';') next();
  };

  // places for marks: <anchor 10 20> mark @TOP …, up to ligComponent or the end; null when it can't be read
  const readMarks = (at) => {
    const out = {};
    while (peek()?.startsWith('<anchor') || peek() === 'mark') {
      const a = readAnchor(); if (a === undefined) { say(at, 'An anchor is written <anchor x y>.'); return null; }
      if (peek() !== 'mark') { if (a === null) continue; say(at, 'Behind an anchor stands the class of its marks: <anchor 200 500> mark @TOP'); return null; }
      next(); const cls = next()?.t; if (!markClasses.has(cls)) { say(at, `Mark class ${cls} is not known here. Write it before: markClass acute <anchor 100 500> ${cls};`); return null; }
      if (a) out[cls] = a;
    }
    return out;
  };

  const readPos = (at) => {
    const every = peek() === 'enum' || peek() === 'enumerate'; if (every) next();
    if (!['pos', 'position'].includes(next()?.t)) { say(at, 'Behind enum stands a kerning pair: enum pos A V -40;'); skipStatement(); return; }
    const what = peek();
    if (['base', 'mark', 'ligature', 'cursive'].includes(what)) {
      next(); const set = readSet(); if (set.error) { say(at, set.error); skipStatement(); return; }
      if (what === 'cursive') {
        const [entry, exit] = [readAnchor(), readAnchor()]; if (entry === undefined || exit === undefined || peek() !== ';') { say(at, 'Write a join as: pos cursive a <anchor 0 100> <anchor 500 100>;'); skipStatement(); return; }
        next(); put('GPOS', 'curs', { line: at, item: { k: 'curs', glyphs: set.names, entry, exit } }); return;
      }
      const to = { base: 'base', mark: 'mark', ligature: 'lig' }[what]; const parts = [readMarks(at)];
      while (parts.every(Boolean) && to === 'lig' && peek() === 'ligComponent') { next(); parts.push(readMarks(at)); }
      if (!parts.every(Boolean)) { skipStatement(); return; }
      if (peek() !== ';') { say(at, `Write mark positions as: pos ${what} a <anchor 200 500> mark @TOP;`); skipStatement(); return; }
      next(); put('GPOS', to, { line: at, item: { k: 'mark', to, glyphs: set.names, at: parts } }); return;
    }
    const s = readPattern(); if (s.error) { say(at, s.error); skipStatement(); return; }
    if (peek() !== ';' && peek() !== '}') { say(at, `Not understood: ${peek()}`); skipStatement(); return; }
    if (peek() === ';') next();
    if (s.marked) {
      if (s.before.some(x => x.value)) { say(at, 'A value moves a marked glyph: pos a b’ -20 c;'); return; }
      const calls = s.marked.some(x => x.calls.length); const values = s.marked.map(x => x.value); const late = s.after.findIndex(x => x.value);
      if (calls && (values.some(Boolean) || late >= 0)) { say(at, 'A rule either calls lookups or gives values, not both.'); return; }
      // (one marked glyph can have its value at the very end)
      if (late >= 0) { if (values.some(Boolean) || values.length !== 1 || late !== s.after.length - 1) { say(at, 'A value moves a marked glyph: pos a b’ -20 c;'); return; } values[0] = s.after[late].value; }
      if (!calls && !values.some(Boolean)) { say(at, 'This rule has no value; write: pos a b’ -20 c;'); return; }
      put('GPOS', 'chain', { line: at, item: { k: 'chain', back: setsOf(s.before), input: setsOf(s.marked), look: setsOf(s.after), do: s.marked.map((x, k) => (calls ? x.calls.map(lookup => ({ lookup })) : values[k] ? [{ value: values[k] }] : [])) } }); return;
    }
    if (s.all.length === 1 && s.all[0].value) { put('GPOS', 'one', { line: at, item: { k: 'one', glyphs: s.all[0].names, value: s.all[0].value } }); return; }
    if (s.all.length !== 2) { say(at, 'Write kerning as: pos A V -40; or a move as: pos A 10;'); return; }
    const [l, r] = s.all; if (!l.value && !r.value) { say(at, 'This pair has no value; write kerning as: pos A V -40;'); return; }
    // (pos A V -40; and pos A -40 V; both move V nearer to A)
    const [value, second] = l.value ? [l.value, r.value && r.value.some(Boolean) ? r.value : null] : [r.value, null];
    const plain = !second && !value[1] && !value[3] && (!value[0] || (value[0] === value[2] && rtl(l.names[0] || '', r.names[0] || '')));
    put('GPOS', 'pair', { line: at, item: { k: 'pair', left: l.names, right: r.names, value, ...(second && { second }), ...(every ? { sure: true } : (l.many || r.many) && { classes: true }) }, ...(plain && { st: { left: l, right: r, value: value[2], sure: every || !(l.many || r.many) } }) });
  };

  const readFlag = (at) => {
    next(); let flag = 0; let bad = null; const more = {};
    while (i < tokens.length && peek() !== ';' && peek() !== '}') {
      const t = next().t;
      if (/^\d+$/.test(t)) flag |= Number(t);
      else if (FLAG_BITS[t] !== undefined) flag |= FLAG_BITS[t];
      else if (t === 'MarkAttachmentType' || t === 'UseMarkFilteringSet') { const s = readSet(); if (s.error) bad = `${t}: ${s.error}`; else more[t === 'MarkAttachmentType' ? 'attach' : 'filter'] = [...new Set(s.names)]; }
      else bad = `not ${t}`;
    }
    if (peek() === ';') next();
    if (bad) say(at, `A lookup flag is RightToLeft, IgnoreBaseGlyphs, IgnoreLigatures, IgnoreMarks, MarkAttachmentType or UseMarkFilteringSet (${bad}).`);
    if (flag & ~15) say(at, `Only the first four lookup flags have a number here (not ${flag}).`);
    const now = { flag: flag & 15, ...more }; if (JSON.stringify(now) !== JSON.stringify(flags)) flags = now;
  };

  const closed = (what, at, name) => { if (i >= tokens.length) say(at, `The ${what} is not closed: } ${name}; is missing.`); };
  const readClass = (at, t) => {
    next(); next(); const s = readSet(); if (s.error) { say(at, s.error); skipStatement(); return; }
    classes.set(t, s.names); classLine.set(t, at); if (peek() === ';') next();
  };
  const readMarkClass = (at) => {
    next(); const s = readSet(); const a = s.error ? undefined : readAnchor(); const cls = peek();
    if (s.error || !a || !cls?.startsWith('@')) { say(at, s.error || 'Write a class of marks as: markClass [acute grave] <anchor 100 500> @TOP;'); skipStatement(); return; }
    next(); const missing = s.names.filter(n => !names.has(n)); if (missing.length) say(at, `Not in the font: ${missing.join(', ')}`);
    const c = markClasses.get(cls) || {}; s.names.forEach((n) => { c[n] = a; }); markClasses.set(cls, c); classes.set(cls, Object.keys(c)); if (peek() === ';') next();
  };
  const readDefinition = (at, kw) => {
    next();
    if (kw === 'anchorDef') { const words = []; while (i < tokens.length && peek() !== ';' && peek() !== '}') words.push(next().t); if (peek() === ';') next(); const [x, y] = words.map(Number); if (words.length < 3 || !Number.isFinite(x) || !Number.isFinite(y)) say(at, 'Write a place as: anchorDef 120 -20 NAME;'); else anchorDefs.set(words[words.length - 1], [Math.round(x), Math.round(y)]); return; }
    const v = isValue(peek()) ? readValue() : null; const name = peek(); if (!v || !name || name === ';') { say(at, 'Write a value as: valueRecordDef <0 0 -40 0> NAME;'); skipStatement(); return; } next(); valueDefs.set(name, v); if (peek() === ';') next();
  };

  const statement = () => {
    const at = line(); const kw = peek();
    if (kw === ';') { next(); return; }
    if (kw === 'lookupflag') { readFlag(at); return; }
    if ((kw === 'script' || kw === 'language') && !feature) { say(at, `A ${kw} is named inside a feature.`); skipStatement(); return; }
    if (kw === 'script') { next(); const s = peek() || ''; skipStatement(); if (!TAG.test(s)) { say(at, 'Write: script latn;'); return; } flags = { flag: 0 }; setSystem(s, ''); return; }
    if (kw === 'language') {
      next(); const l = peek() || ''; const words = []; while (i < tokens.length && peek() !== ';' && peek() !== '}') words.push(next().t); if (peek() === ';') next(); if (!TAG.test(l)) { say(at, 'Write: language TRK;'); return; }
      if (words.includes('required')) say(at, 'A required feature is read as an ordinary one: text programs let people turn it off.');
      setSystem(script || 'DFLT', l === 'dflt' ? '' : l, words.includes('exclude_dflt') || words.includes('excludeDFLT')); return;
    }
    if (['sub', 'substitute', 'rsub', 'reversesub'].includes(kw)) { readSub(at, kw[0] === 'r'); return; }
    if (kw === 'ignore') { readIgnore(at); return; }
    if (['pos', 'position', 'enum', 'enumerate'].includes(kw)) { readPos(at); return; }
    if (kw === 'lookup') {
      next(); const name = next()?.t;
      if (peek() === ';') { next(); cur = null; const list = blocks.get(name); if (!list) say(at, `Unknown lookup ${name}`); else if (block) say(at, 'Inside a lookup no other one is called this way; mark a glyph: sub a’ lookup NAME b;'); else if (feature) list.forEach(place); return; }
      if (peek() === 'useExtension') next();
      if (peek() !== '{') { say(at, 'Expected { after the lookup name.'); skipStatement(); return; }
      next(); if (block) { say(at, 'A lookup can’t stand inside another one.'); i--; skipBlock(); return; }
      if (blocks.has(name)) say(at, `There are two lookups called ${name}; the second is used from here on.`);
      const outer = flags; block = { name, list: [], at }; cur = null; flags = { flag: 0 };
      while (i < tokens.length && peek() !== '}') statement();
      closed('lookup', at, name); flags = outer; cur = null; blocks.set(name, block.list); if (!feature) block.list.forEach((L) => { L.alone = at; }); block = null;
      next(); if (peek() === name) next(); if (peek() === ';') next(); return;
    }
    if (kw === 'markClass') { readMarkClass(at); return; }
    if (kw === 'anchorDef' || kw === 'valueRecordDef') { readDefinition(at, kw); return; }
    if (kw?.startsWith('@') && tokens[i + 1]?.t === '=') { readClass(at, kw); return; }
    if (kw === 'subtable') { if (cur?.kind === 'pair') cur.rows.push({ line: at, item: { k: 'break' }, st: { gap: true } }); skipStatement(); return; }
    if (kw === 'featureNames' || kw === 'cvParameters') { say(at, 'Names of sets aren’t read from code; name a set in Design › Other shapes.'); skipStatement(); return; }
    say(at, `Not understood: ${kw}`); next(); skipStatement();
  };

  while (i < tokens.length) {
    yield; const t = peek(); const at = line();
    if (t === 'languagesystem') { next(); const s = peek() || ''; if (peek() !== ';') next(); const l = peek() || ''; skipStatement(); if (!TAG.test(s) || !TAG.test(l)) say(at, 'Write: languagesystem latn dflt;'); else { declared.add(l === 'dflt' ? s : `${s} ${l}`); if (s !== 'DFLT') scriptsNamed.add(s); } continue; }
    if (t === 'feature') {
      next(); const tag = next()?.t;
      if (peek() === 'useExtension') next();
      if (!/^[A-Za-z0-9 ]{4}$/.test(tag || '') || peek() !== '{') { say(at, 'Expected: feature tag { … } tag;'); skipStatement(); continue; }
      if (tag === 'aalt' || tag === 'size') { say(at, `The ${tag} feature is made by the compiler; skipped.`); skipBlock(); continue; }
      next(); feature = tag; featureOf(tag); here = { def: [], sys: new Map() }; sys = null; script = ''; lang = ''; flags = { flag: 0 }; cur = null;
      while (i < tokens.length && peek() !== '}') { statement(); yield; }
      closed('feature', at, tag);
      next(); if (peek() === tag) next(); if (peek() === ';') next();
      endBlock(); feature = null; sys = null; script = ''; lang = ''; flags = { flag: 0 }; cur = null; continue;
    }
    if (t === 'table' || t === 'anonymous' || t === 'anon') { say(at, `${t} blocks are kept out; edit those values in Info.`); next(); skipBlock(); continue; }
    if (['lookup', 'markClass', 'anchorDef', 'valueRecordDef', ';'].includes(t) || (t?.startsWith('@') && tokens[i + 1]?.t === '=')) { statement(); continue; }
    if (['sub', 'substitute', 'rsub', 'reversesub', 'ignore', 'pos', 'position', 'enum', 'enumerate', 'lookupflag', 'script', 'language', 'subtable'].includes(t)) { say(at, `${t} stands outside a feature or a lookup.`); skipStatement(); continue; }
    say(at, `Not understood: ${t}`); next(); if (t !== '}') skipStatement();
  }

  yield; const read = settle({ p, names, lookups, features, declared, blocks, classes, classLine, markClasses, ownName, scriptsNamed, say });
  problems.sort((a, b) => a.line - b.line);
  // (lines of an included file go by the line that asks for it)
  if (from) problems.forEach((x) => { const o = from.places[x.line - 1]; const m = /^(?:(.*) )?line (\d+)$/.exec(o || ''); if (m?.[1]) { x.message = `${m[1]}, line ${m[2]}: ${x.message}`; x.line = from.asked[x.line - 1]; } else if (m) x.line = Number(m[2]); });
  return { ...read, problems };
};

// --- from the code's lookups to the project's own data -------------------------------------------------------

/** The glyphs a statement replaces or reads, and those it puts there. */
const reads = (item) => (item.k === 'chain' || item.k === 'rev' ? [...item.back, ...(item.k === 'rev' ? [item.input] : item.input), ...item.look].flat() : [].concat(item.from || []));
const puts = (item) => (item.k === 'chain' ? (item.do || []).flat().flatMap(c => (c.sub || []).flatMap(s => s.to)) : item.to || []);
const namesOf = (item) => (item.k === 'break' ? [] : item.k === 'chain' ? [...reads(item), ...(item.do || []).flat().flatMap(c => (c.sub || []).flatMap(s => [...[].concat(s.from), ...s.to]))] : item.glyphs || (item.k === 'pair' ? [...item.left, ...item.right] : [...reads(item), ...item.to]));
const meets = (a, b) => some(a.outs, b.ins) || some(b.outs, a.ins) || some(a.ins, b.ins);
const groupOf = (item) => (item.k === 'alt' ? 'alt' : item.k !== 'sub' ? 'chain' : item.from.length > 1 ? 'ligs' : item.to.length > 1 ? 'multi' : 'one');
/** Whether two ligatures have a place in some text where a lookup for each, `x` first, and one lookup for both take different ones. */
const contend = (x, y) => y.some((_, k) => (k || y.length > x.length) && x.every((g, i) => k + i >= y.length || y[k + i] === g));
/**
 * Whether two lookups of one feature, `a` before `b`, have to stay two: the rules of a feature that are of one kind become one lookup,
 * where what one of them makes is not looked at again (f f → f_f, then f_f i → f_f_i) and the longest ligature comes first.
 */
const stayTwo = (a, b) => {
  if (!some(a.outs, b.ins) && !some(a.ins, b.ins)) return false;
  // (what is replaced wherever it stands is not there any more for a later rule, which would be put before that)
  const gone = new Set(a.rows.flatMap(({ item }) => (['alt', 'multi', 'one'].includes(groupOf(item)) ? [].concat(item.from) : [])));
  if (b.rows.some(({ item }) => (item.k === 'chain' ? [...item.back, ...item.input, ...item.look] : groupOf(item) === 'ligs' ? item.from.map(n => [n]) : []).some(set => set.every(n => gone.has(n))))) return true;
  if (a.flags.flag !== b.flags.flag) return false;
  const made = new Map(); const ligs = new Map(); const add = (map, k, v) => (map.get(k) || map.set(k, []).get(k)).push(v);
  a.rows.forEach(({ item }) => { const g = groupOf(item); if (g === 'chain') return; if (!made.has(g)) made.set(g, new Set()); item.to.forEach(n => made.get(g).add(n)); if (g === 'ligs') add(ligs, item.from[0], item.from); });
  return b.rows.some(({ item }) => { const g = groupOf(item); const from = [].concat(item.from); return g !== 'chain' && (from.some(n => made.get(g)?.has(n)) || (g === 'ligs' && [...new Set(from)].some(n => ligs.get(n)?.some(x => contend(x, from))))); });
};

const settle = ({ p, names, lookups, features, declared, blocks, classes, classLine, markClasses, ownName, scriptsNamed, say }) => {
  const missingAt = (at, list) => { const missing = [...new Set(list.filter(n => !names.has(n)))]; if (missing.length) say(at, `Not in the font: ${missing.join(', ')}`); return missing.length > 0; };
  // --- who gets what: { in?, not? } for each feature a lookup is in ----------------------------
  const fontScripts = ruleScriptsOf(p).map(t => t.trim()); const unnamed = fontScripts.filter(s => s !== 'DFLT' && !scriptsNamed.has(s));
  // (a font has an Indic script under its old and its new tag; code that names one means both)
  // (and a tag that has nothing in a table is not there for a text program, which takes the other one)
  const busy = (s, table) => scriptsNamed.has(s) && [...features.values()].some(F => (F.sys.has(s) ? F.sys.get(s) : declared.has(s) ? F.def : []).some(L => L.table === table));
  const otherTag = (s) => { const pair = INDIC_TAGS.find(t => t[0] === s || t[1] === s); return pair && (pair[0] === s ? pair[1] : pair[0]); };
  const twins = (s, table) => { const x = otherTag(s); return x && !busy(x, table) && fontScripts.includes(x) ? [s, x] : [s]; };
  const spread = (keys, table) => [...new Set(keys.flatMap((k) => { const [s, l] = k.split(' '); return (s === 'DFLT' ? ['DFLT', ...unnamed] : twins(s, table)).map(x => (l ? `${x} ${l}` : x)); }))];
  const usesOf = (L, F) => {
    const keys = [...F.sys.keys()]; const has = (k) => F.sys.get(k).includes(L); const all = F.def.includes(L) || (F.sys.has('DFLT') && has('DFLT'));
    if (all) {
      const lacks = keys.filter(k => !has(k)); if (!F.def.includes(L)) scriptsNamed.forEach((s) => { if (!F.sys.has(s)) lacks.push(s); });
      const whole = lacks.filter(k => !k.includes(' ')); const not = [...whole, ...lacks.filter(k => k.includes(' ') && !whole.includes(k.split(' ')[0]))]; const yet = keys.filter(k => k.includes(' ') && has(k) && whole.includes(k.split(' ')[0]));
      return [{ feature: F.tag, ...(not.length && { not: spread(not, L.table) }) }, ...(yet.length ? [{ feature: F.tag, in: spread(yet, L.table) }] : [])];
    }
    const on = keys.filter(has); const whole = on.filter(k => !k.includes(' ')); const not = keys.filter(k => k.includes(' ') && !has(k) && whole.includes(k.split(' ')[0]));
    return on.length ? [{ feature: F.tag, in: spread([...whole, ...on.filter(k => k.includes(' ') && !whole.includes(k.split(' ')[0]))], L.table), ...(not.length && { not: spread(not, L.table) }) }] : [];
  };
  // (a language with its own list of features has of this one what stands before the scripts, and no more)
  features.forEach((F) => { declared.forEach((k) => { if (k.includes(' ') && F.sys.has(k.split(' ')[0]) && !F.sys.has(k)) F.sys.set(k, [...F.def]); }); });
  lookups.forEach((L) => {
    L.in = [...features.values()].filter(F => F.def.includes(L) || [...F.sys.values()].some(l => l.includes(L))); L.uses = L.in.flatMap(F => usesOf(L, F)).sort((a, b) => (a.feature < b.feature ? -1 : a.feature > b.feature ? 1 : 0));
    L.ins = new Set(L.rows.flatMap(r => reads(r.item))); L.outs = new Set(L.rows.flatMap(r => puts(r.item)));
  });
  // --- which are asked for at all: by a feature, or by a rule of one that is -------------------
  const called = new Set(); const live = new Set(); const wake = (L) => { if (live.has(L)) return; live.add(L); L.rows.forEach(r => (r.item.do || []).flat().forEach((c) => { if (c.lookup) (blocks.get(c.lookup) || []).forEach((x) => { called.add(x); wake(x); }); })); };
  lookups.forEach((L) => { if (L.uses.length) wake(L); });
  // (what the called ones read and put there is the work of the one that calls)
  lookups.filter(L => L.table === 'GSUB').forEach((L) => { const seen = new Set([L]); const add = (M) => M.rows.forEach(r => (r.item.do || []).flat().forEach(c => c.lookup && (blocks.get(c.lookup) || []).forEach((x) => { if (seen.has(x)) return; seen.add(x); x.rows.forEach((y) => { reads(y.item).forEach(n => L.ins.add(n)); puts(y.item).forEach(n => L.outs.add(n)); }); add(x); }))); add(L); });
  const told = new Set(); lookups.forEach((L) => { if (!live.has(L) && L.rows.length && !told.has(L.name)) { told.add(L.name); say(L.alone ?? L.rows[0].line, `No feature calls the lookup ${L.name}, so its rules are left out. Write: feature liga { lookup ${L.name}; } liga;`); } });

  // --- substitutions: a feature is one of rules, or of lookups kept as they are ----------------
  const charsOf = new Map(p.glyphs.filter(g => !g.removed).map(g => [g.name, g.unicodes]));
  // (a rule under a script acts wherever its glyphs stand, which is the same for letters of that script but not for figures or shared signs)
  const inScript = (L, scripts) => [...L.ins].every(n => (charsOf.get(n) || []).every(cp => scripts.every(s => (SCRIPT_BY_ID[scriptOf(cp)]?.ot || []).includes(s))));
  const reformed = (L) => inOrthographies(p, L.rows.map(r => ({ ...r.st, feature: L.in[0].tag }))).every(r => r.not === 'MLR');
  const plainUse = (L, u) => {
    // (code that names an Indic script under both its tags can say something of one alone)
    if (u.in?.some((k) => { const [s, l] = k.split(' '); const x = otherTag(s); return x && busy(x, 'GSUB') && !u.in.includes(l ? `${x} ${l}` : x) && !u.in.includes(x); })) return false;
    if (u.in) return u.in.every(k => k.includes(' ')) || (!u.not && !u.in.some(k => k.includes(' ')) && inScript(L, [u.in[0]]) && u.in.every(k => k === u.in[0] || k === otherTag(u.in[0])));
    return !u.not;
  };
  const subs = lookups.filter(L => L.table === 'GSUB' && live.has(L) && L.rows.length); const kept = new Set(); const keep = (L) => { kept.add(L); };
  const plainIn = (F) => subs.filter(L => L.in.includes(F) && !kept.has(L)); const getsIn = (L, F) => L.uses.filter(u => u.feature === F.tag);
  // a lookup that several features ask for acts once in a font: as rules it would act once for each, which shows when it finds its own work
  subs.filter(L => called.has(L) || L.flags.attach || L.flags.filter || !L.rows.every(r => r.st) || (L.kind === 'chain' && !actApart(L.rows.map(r => r.st))) || (L.in.length > 1 && some(L.outs, L.ins)) || (L.name && some(L.outs, L.ins) && new Set(L.rows.map(r => groupOf(r.item))).size > 1)).forEach(keep);
  const apart = new Map(); // a feature that none of its rules has in some language → { not }
  const fits = (L, F) => { const u = getsIn(L, F); return u.length === 1 && (plainUse(L, u[0]) || (!u[0].in && u[0].not?.every(x => x.endsWith(' MLR')) && reformed(L))); };
  const tags = [...features.values()];
  tags.forEach((F) => {
    const mine = plainIn(F); if (!mine.length || mine.every(L => fits(L, F))) return; const [first] = mine.map(L => getsIn(L, F));
    if (first[0].not?.every(k => k.includes(' ')) && !first[0].in && mine.every(L => JSON.stringify(getsIn(L, F)) === JSON.stringify(first))) apart.set(F, { not: first[0].not }); else mine.filter(L => !fits(L, F)).forEach(keep);
  });
  // (rules left out in one language are lookups of their own already; those of one language alone come before the ones for all)
  const oneLang = (L, F) => !!getsIn(L, F)[0]?.in?.every(k => k.includes(' ')); const forWhom = (L, F) => JSON.stringify(getsIn(L, F));
  tags.forEach((F) => { const mine = plainIn(F); mine.forEach((a, i) => mine.slice(i + 1).forEach((b) => { if (kept.has(a) && kept.has(b)) return; if (forWhom(a, F) !== forWhom(b, F) ? !oneLang(a, F) && oneLang(b, F) && meets(a, b) : a.part !== b.part && stayTwo(a, b)) { keep(a); keep(b); } })); });
  // the rules of one feature stand together: behind the lookups that work before one of them, and not at all when one of those has to come behind another of them
  const standsAt = new Map();
  for (let n = -1; n !== kept.size;) {
    n = kept.size; standsAt.clear();
    tags.forEach((F) => {
      const mine = plainIn(F); if (!mine.length) return; const [a, b] = [mine[0].at, mine[mine.length - 1].at]; let from = a; let to = Infinity;
      if (b > a) subs.forEach((L) => { if (L.at < a || L.at > b || mine.includes(L)) return; const near = mine.filter(M => meets(L, M)); if (near.some(M => M.at > L.at)) from = Math.max(from, L.at + 0.5); if (near.some(M => M.at < L.at)) to = Math.min(to, L.at); });
      if (from > to) mine.forEach(keep); else standsAt.set(F, from);
    });
    // (two features whose rules had to move, each for the other)
    const placeOf = (L) => (kept.has(L) ? L.at : Math.min(...L.in.map(F => standsAt.get(F) ?? L.at)));
    if (n === kept.size && standsAt.size && [...standsAt].some(([F, at]) => at !== plainIn(F)[0].at)) subs.forEach((L, i) => subs.slice(i + 1).forEach((M) => { if (placeOf(L) > placeOf(M) && (!kept.has(L) || !kept.has(M)) && !L.in.some(F => M.in.includes(F)) && meets(L, M)) [L, M].forEach((x) => { if (!kept.has(x)) x.in.forEach(F => plainIn(F).forEach(keep)); }); }));
  }

  // --- positions: plain pairs are the kerning, marks in their usual features the mark positions -
  const poses = lookups.filter(L => L.table === 'GPOS' && live.has(L) && L.rows.length); const kerns = []; const marked = [];
  const onlyIn = (L, list) => !called.has(L) && L.in.every(F => list.includes(F.tag)) && !L.flags.attach && !L.flags.filter;
  const kernLike = poses.filter(L => L.kind === 'pair' && onlyIn(L, ['kern']) && !(L.flags.flag & ~8) && L.rows.every(r => r.st) && L.uses.length === 1 && !L.uses[0].in && (L.uses[0].not || []).every(k => k.includes(' ')));
  // (pairs of classes behind others with the same first glyph never act; the kerning of a project would have them all)
  kernLike.filter(L => L.rows.some(r => !r.st.sure)).forEach((L) => { const hid = pairsShadowed(L.rows.map(r => r.item)); if (!hid.size) return; kernLike.splice(kernLike.indexOf(L), 1); L.rows.forEach((r) => { if (hid.has(r.item)) say(r.line, 'This kerning acts only in part, or never: a pair of classes above has its first glyph too. Write enum pos, or make the classes one.'); }); });
  const kernNot = kernLike[0]?.uses[0].not || null; const sameNot = (L) => JSON.stringify(L.uses[0].not || null) === JSON.stringify(kernNot);
  // (two lookups that both have a pair add up; the kerning of a project has one value for it)
  const twice = (L) => { const mine = new Map(); L.rows.forEach(({ item: x }) => x.left?.forEach(g => (mine.get(g) || mine.set(g, []).get(g)).push(x.right))); return kerns.some(K => K.rows.some(({ item: x }) => x.left && x.left.some(g => mine.get(g)?.some(r => { const s = new Set(r); return x.right.some(y => s.has(y)); })))); };
  poses.forEach((L) => {
    if (kernLike.includes(L) && sameNot(L) && !twice(L)) kerns.push(L);
    else if (['base', 'lig', 'mark'].includes(L.kind) && onlyIn(L, MARK_FEATURES) && !L.flags.flag && L.uses.every(u => !u.in && !u.not) && !(L.kind === 'mark' && L.rows.some(r => r.item.at.some(c => Object.keys(c).some((n) => { const m = Object.keys(markClasses.get(n)); return m.length === 1 && r.item.glyphs.includes(m[0]); }))))) marked.push(L);
    else kept.add(L);
  });

  // --- classes --------------------------------------------------------------------------------
  const kernClass = (cls) => { const m = /^@(?:(?:public\.)?kern([12])\.|_kern([12])\.?)(.*)$/.exec(cls); return m && `@kern${m[1] || m[2]}.${m[3] || 'group'}`; };
  // kerning groups keep the name they have in the project, which code may not be able to spell
  const groupName = (cls) => (ownName.has(cls) ? ownName.get(cls) : kernClass(cls) || cls);
  const groups = {}; const otherClasses = {};
  classes.forEach((list, cls) => {
    if (markClasses.has(cls)) return;
    missingAt(classLine.get(cls), list);
    const n = groupName(cls); const have = list.filter(x => names.has(x));
    if (have.length) (isKernGroup(n) ? groups : otherClasses)[n] = [...new Set(have)];
  });

  // --- rules ----------------------------------------------------------------------------------
  const rules = []; const done = new Map(); // what a feature replaces already → by what
  const again = (st) => {
    const key = [st.feature, st.lang || '', st.flag || 0, st.kind === 'alt' ? 'alt' : st.outputs?.length > 1 ? 'multi' : 'sub', st.input.join(' ')].join('|');
    const by = JSON.stringify([st.output, st.outputs, st.alternates]);
    if (!done.has(key)) { done.set(key, by); return false; }
    if (done.get(key) !== by) say(st.line, `An earlier rule in ${st.feature} already replaces ${st.input.join(' ')}; this one would never act.`);
    return true;
  };
  tags.forEach(F => plainIn(F).forEach(L => L.sites.filter(s => s.feature === F.tag).forEach(({ script, lang }) => L.rows.forEach(({ st, line }) => {
    // (a class goes on without a glyph that is not there, as in a font whose glyph was deleted)
    const lacks = missingAt(line, [st.backtrack, st.input, st.lookahead, st.output, st.outputs, st.alternates].flat(2).filter(x => x !== undefined)); const left = !lacks ? st : st.kind === 'ctx' && st.input.length === 1 ? contextHere(st, n => names.has(n)) : null; if (!left) return;
    const { kind, ...rest } = left; const rule = { kind, feature: F.tag, ...rest, ...(L.flags.flag && { flag: L.flags.flag }), ...(lang && { lang }) };
    // (written for each script its language is named under, as projectToFea does for figures: one rule here)
    if (kind === 'ctx') { if (lang) { const key = JSON.stringify(rule); const s = script || ' '; if (done.has(key) && done.get(key) !== s) return; done.set(key, s); } rules.push(rule); return; }
    if (!again({ ...rule, line })) rules.push(rule);
  }))));

  // --- kerning --------------------------------------------------------------------------------
  // classes named kern1./kern2. become kerning groups; other classes become pairs of their glyphs
  const kerning = {}; const said = new Set();
  const side = (s, n) => { const g = s.cls && groupName(s.cls); return g && g.startsWith(`@kern${n}.`) ? [g].filter(x => groups[x]) : s.names; };
  kerns.forEach(L => [...L.rows.filter(r => r.st.sure), ...L.rows.filter(r => !r.st.sure && !r.st.gap)].forEach(({ st, line }) => {
    const [A, B] = [side(st.left, 1), side(st.right, 2)];
    // the glyphs of a class were reported where it is written
    if (!said.has(st)) { said.add(st); missingAt(line, [...(st.left.cls ? [] : A), ...(st.right.cls ? [] : B)].filter(n => !n.startsWith('@'))); }
    A.forEach(l => B.forEach((r) => { if ((l.startsWith('@') || names.has(l)) && (r.startsWith('@') || names.has(r)) && !(`${l}|${r}` in kerning)) kerning[`${l}|${r}`] = st.value; }));
  }));

  // --- marks ---------------------------------------------------------------------------------
  const anchors = [];
  marked.forEach(L => L.rows.forEach(({ item, line }) => {
    missingAt(line, item.glyphs); const glyphs = item.glyphs.filter(n => names.has(n)); if (!glyphs.length) return; const kind = L.kind === 'mark' ? 'mark' : 'base';
    item.at.forEach((c, k) => Object.entries(c).forEach(([code, at]) => {
      let g = anchors.find(x => x.code === code && x.kind === kind); if (!g) anchors.push(g = { code, kind, marks: Object.fromEntries(Object.entries(markClasses.get(code)).filter(([n]) => names.has(n))), bases: {}, ligs: {} });
      glyphs.forEach((n) => { if (L.kind !== 'lig') { g.bases[n] = at; delete g.ligs[n]; } else { if (!g.ligs[n] || g.ligs[n].length !== item.at.length) g.ligs[n] = item.at.map(() => null); g.ligs[n][k] = at; delete g.bases[n]; } });
    }));
  }));

  // --- lookups kept as they are, and where the rest stands between them ------------------------
  const used = new Set([...blocks.keys()]); const nameOf = new Map(); const entries = [];
  const free = (want) => { let n = want; for (let k = 2; used.has(n); k++) n = `${want}_${k}`; used.add(n); return n; };
  [...kept].sort((a, b) => a.at - b.at).forEach((L) => { const list = blocks.get(L.name); nameOf.set(L, L.name && list?.[0] === L && !nameOf.has(L) ? L.name : L.name ? free(L.name) : free(`${L.in[0]?.tag || 'code'}_${1 + [...nameOf.keys()].filter(x => !x.name && x.in[0] === L.in[0]).length}`)); });
  const seen = new Map();
  kept.forEach((L) => {
    const rows = L.rows.flatMap((row) => {
      if (!missingAt(row.line, namesOf(row.item))) return [row];
      const [left] = itemHere(names)(row.item); return left && !left.ignore === !row.item.ignore ? [{ ...row, item: left }] : [];
    }).filter(({ item, line }) => {
      if (item.k !== 'sub' && item.k !== 'alt') return true;
      const key = `${L.at}|${[].concat(item.from).join(' ')}`; const by = item.to.join(' '); if (!seen.has(key)) { seen.set(key, by); return true; }
      if (seen.get(key) !== by) say(line, `An earlier rule in this lookup already replaces ${[].concat(item.from).join(' ')}; this one would never act.`); return false;
    });
    if (!rows.some(r => r.item.k !== 'break')) return; const codes = [...new Set(rows.flatMap(r => (r.item.k === 'mark' ? r.item.at.flatMap(c => Object.keys(c)) : [])))];
    const items = rows.map(({ item }) => (item.do ? { ...item, do: item.do.map(l => l.flatMap(c => (c.lookup ? (blocks.get(c.lookup) || []).filter(x => nameOf.has(x)).map(x => ({ lookup: nameOf.get(x) })) : [c]))) } : item));
    entries.push({ at: L.at, e: { name: nameOf.get(L), table: L.table, ...(L.flags.flag && { flag: L.flags.flag }), ...(L.flags.attach && { attach: L.flags.attach }), ...(L.flags.filter && { filter: L.flags.filter }), uses: L.uses, ...(codes.length && { marks: Object.fromEntries(codes.map(c => [c, Object.fromEntries(Object.entries(markClasses.get(c)).filter(([n]) => names.has(n)))])) }), items } });
  });
  const lookupCount = entries.length;
  // places for the rules are only told when they are not where they would stand by themselves
  const plain = tags.map(F => ({ F, mine: plainIn(F) })).filter(x => x.mine.length).map(x => ({ ...x, at: standsAt.get(x.F) ?? x.mine[0].at, rank: featureRank(x.F.tag) })).sort((a, b) => a.at - b.at);
  if (entries.some(x => x.e.table === 'GSUB') || apart.size || plain.some((a, k) => plain.slice(k + 1).some(b => a.rank > b.rank && a.mine.some(L => b.mine.some(M => meets(L, M)))))) plain.forEach(({ F, at }) => entries.push({ at, e: { plain: F.tag, ...(apart.has(F) && apart.get(F)) } }));
  if (entries.some(x => x.e.table === 'GPOS') || (kerns.length && kernNot)) { if (kerns.length) entries.push({ at: kerns[0].at, e: { plain: 'kern', ...(kernNot && { not: kernNot }) } }); if (marked.length) entries.push({ at: marked[0].at, e: { plain: 'mark' } }); }
  entries.sort((a, b) => (tableOf(a.e) === 'GPOS') - (tableOf(b.e) === 'GPOS') || a.at - b.at);
  return { rules, kerning, groups, classes: otherClasses, lookups: entries.map(x => x.e), anchors: marked.length ? anchors : null, counts: { rules: rules.length, pairs: Object.keys(kerning).length, lookups: lookupCount, marks: anchors.length } };
};

/** The groups of marks the code has, on the project's own: one that is as it was written stays what it is. */
const anchorsFrom = (p, read) => {
  const own = p.anchors || []; const said = glyphSaid(p); const code = markNames(own); const built = groupPlaces(p, own); const like = (a, b) => JSON.stringify(a) === JSON.stringify(b); const byName = (m) => Object.fromEntries([...m].map(([g, at]) => [p.glyphs[g].name, at]).filter(([n]) => said(n)).sort(([a], [b]) => (a < b ? -1 : 1)));
  const sorted = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1))); const left = new Set(own);
  const next = read.map((g) => {
    const c = own.find(x => left.has(x) && code.get(x) === g.code && (x.kind === 'mark') === (g.kind === 'mark')); const ligs = Object.fromEntries(Object.entries(g.ligs).filter(([, l]) => l.some(Boolean))); const last = Object.fromEntries(Object.entries(ligs).map(([n, l]) => [n, l.findLast(Boolean)]));
    const made = { marks: g.marks, bases: { ...g.bases, ...last }, ...(Object.keys(ligs).length && { ligs }), given: true };
    if (!c) return { ...newAnchorClass(g.code.slice(1), g.kind), ...made };
    left.delete(c); const was = built.get(c); const [m, b, l] = [was.marks, was.bases, was.ligs].map(byName);
    if (like(sorted(g.marks), m) && like(sorted(g.bases), b) && like(sorted(ligs), l)) return c;
    // what is new or was moved here is placed by hand; the rest still follows its drawing
    const moved = (now, before) => Object.keys(now).filter(n => !like(now[n], before[n])); const hand = { marks: moved(g.marks, m), bases: [...moved(g.bases, b), ...moved(ligs, l)] };
    const { stem: _, ...rest } = c; void _;
    // (letters that were deleted, or whose names code can't hold, were never in it, and stay)
    ['marks', 'bases'].forEach((role) => { const more = Object.fromEntries(Object.entries(c[role] || {}).filter(([n]) => !said(n))); made[role] = { ...more, ...made[role] }; });
    return { ...rest, ...made, ...(c.auto && { own: { ...c.own, marks: [...new Set([...(c.own?.marks || []), ...hand.marks])], bases: [...new Set([...(c.own?.bases || []), ...hand.bases])] } }) };
  });
  // what was never in the code stays: a group with nothing in it yet, or nothing that code can name
  const some = (...maps) => maps.some(m => Object.keys(byName(m)).length);
  return [...next, ...own.filter(c => left.has(c) && !(some(built.get(c).marks) && some(built.get(c).bases, built.get(c).ligs)))];
};

/** The mark positions of a file that has them in its code and as anchors in its glyphs (`p.anchors`): the code's, and the others for what it doesn't place (marks on letters, or on marks). */
export const codeAnchors = (p, parsed) => { const code = anchorsFrom({ ...p, anchors: [] }, parsed.anchors); const on = (c) => c.kind === 'mark'; return [...code, ...(p.anchors || []).filter(c => !code.some(x => on(x) === on(c)))]; };

/** Put parsed code into the project: replaces its rules, kerning, classes, kerning groups and lookups of code, and its mark positions when the code has any. */
export const applyFea = (p, parsed) => {
  const src = sourceOf(p); const apart = leftOut(p);
  // rules that are written as the font gets them go back to what they were made as
  const here = ruleHere(p); const all = (p.rules || []).filter(r => !apart.rules.includes(r)); const old = all.map(here); const shaped = asShaped(p, old); const as = new Map(); shaped.forEach((r, i) => { if (r && (r !== all[i] || r.made)) as.set(sameRule(r), all[i]); }); // (or are known as made on a page: joined writing; or had letters that were deleted)
  const waits = all.filter((r, i) => !shaped[i]); const rules = parsed.rules.map(r => (['sub', 'ctx'].includes(r.kind) && as.get(sameRule(r))) || r);
  const groups = { ...(parsed.classes || Object.fromEntries(Object.entries(src.groups || {}).filter(([n]) => !isKernGroup(n)))), ...parsed.groups };
  // what code can't hold was never in it, and stays: glyphs it can't name, and what the Design page made
  Object.entries(apart.members).forEach(([n, m]) => { if (groups[n] || apart.dropped.has(n)) groups[n] = [...new Set([...(groups[n] || []), ...m])]; });
  const kerning = { ...Object.fromEntries(Object.entries(apart.kerning).filter(([k]) => k.split('|').every(n => !n.startsWith('@') || groups[n]))), ...parsed.kerning };
  const { lookups: _, kernIn: before, ...design } = src; void _;
  // (rooms of three glyphs are lookups in code; those of glyphs the font lacks, or that code can't name, were not in it and stay)
  const kept = { ...contextsAdrift(p), ...apart.kernIn };
  const lookups = withLost(p, parsed.lookups || []);
  return takeContexts(setKerning({ ...p, rules: [...rules, ...waits, ...apart.rules, ...(p.rules || []).filter(r => DESIGNED.includes(r.kind))], ...(parsed.anchors && { anchors: anchorsFrom(p, parsed.anchors) }), design: { ...design, groups, ...(lookups.length && { lookups }) } }, kerning), kept, before);
};

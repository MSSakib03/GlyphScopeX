// Feature code (AFDKO .fea) for the Features view: the project's own rules, kerning, marks and lookups
// of code (codeLookups.js) as code, and the font's own GSUB as code (read only). feaRead.js turns code back.

import { feaGlyph, gsubToFea } from './ufo';
import { withoutDamaged } from './project';
import { sourceOf } from './source';
import { rankOf } from './kerning';
import { ALL_PAIRS, readKerning } from './varLayout';
import { SCRIPT_BY_ID, scriptOf } from './scripts';
import { readLayout, tagsTaken } from './layoutMerge';
import { asShaped, featureRank, inCodeOrder, ruleHere, ruleScriptsOf } from './rules';
import { kernFlags } from './kernFlags';
import { asCode } from './contextKern';
import { inOrthographies } from './malayalam';
import { ANCHOR_FEATURES, groupPlaces } from './anchors';
import { actsIn, codeLookups, lookupsHere, namesInLookup, tableOf } from './codeLookups';
import { actApart } from './feaRead';
import { classNames, glyphSaid, kernValue, leftOut, markNames, rtlPairs } from './feaNames';

export { applyFea, codeAnchors, filesMissing, joinFiles, joinIncludes, parseFea, readingFea } from './feaRead';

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

/** Whether some rules of a font are left out in one language (the traditional joins of Malayalam, in text marked as reformed), and the script tags that needs. */
const apartIn = (rules) => (rules.some(r => r?.not) ? { not: rules.find(r => r?.not).not, beside: 'MAL', scripts: SCRIPT_BY_ID.Mlym.ot } : null);
/** Every script and language the project's rules act in: [['DFLT', 'dflt'], ['bng2', 'dflt'], ['latn', 'TRK'], …]. */
export const systemsOf = (p) => {
  const rules = p.rules || []; const scripts = tagsTaken(ownScripts(p), ruleScriptsOf(p)).map(t => t.trim()).filter(t => t !== 'DFLT'); const first = apartIn(inOrthographies(p, rules))?.scripts || []; const namedFor = scriptsFor(p);
  const code = codeLookups(p).flatMap(l => l.uses).concat((p.design?.lookups || []).filter(l => l.not)).flatMap(u => [...(u.in || []), ...(u.not || [])]).map(k => k.split(' ')).flatMap(([s, l]) => [[s, 'dflt'], ...(l ? [[s, l]] : [])]);
  const all = [['DFLT', 'dflt'], ...[...first.filter(t => scripts.includes(t)), ...scripts.filter(t => !first.includes(t))].map(s => [s, 'dflt']), ...rules.flatMap(r => ((r.lang || '').trim() ? namedFor(r).map(s => [s, r.lang.trim()]) : [])).concat(code).sort((x, y) => (x[1] !== 'dflt') - (y[1] !== 'dflt') || (x.join() < y.join() ? -1 : 1))];
  return all.filter((x, i) => all.findIndex(y => y.join() === x.join()) === i);
};
/**
 * The lines that name them before the features, or '' when the default does for all of it. An Indic script that is not
 * named goes by the default, where its conjuncts are not formed, and in a language that is named for one feature alone the others would stop.
 */
export const systemsFor = (p) => { const all = systemsOf(p); return (p.rules?.length || codeLookups(p).length) && (all.some(([s, l]) => l !== 'dflt' || (s !== 'DFLT' && s !== 'latn')) || codeLookups(p).some(l => l.uses.some(u => u.in || u.not))) ? `${all.map(([s, l]) => `languagesystem ${s} ${l};`).join('\n')}\n` : ''; };
const FLAG_NAMES = [[1, 'RightToLeft'], [2, 'IgnoreBaseGlyphs'], [4, 'IgnoreLigatures'], [8, 'IgnoreMarks']];
const flagLine = (f, more = '') => `lookupflag ${[...FLAG_NAMES.filter(([b]) => f & b).map(([, n]) => n), ...(more ? [more] : [])].join(' ') || '0'};`;
const anchorText = (at) => (at ? `<anchor ${at.join(' ')}>` : '<anchor NULL>');

/** The statements of a lookup of code. `set`: glyphs as code, `cls`: the name a class of marks has. */
const statementsOf = (l, set, cls) => {
  const upright = l.uses.some(u => ['vkrn', 'vpal', 'vhal', 'valt'].includes(u.feature)); const verb = l.table === 'GPOS' ? 'pos' : 'sub';
  const value = (v) => (!upright && !v[0] && !v[1] && !v[3] ? String(v[2]) : `<${v.join(' ')}>`); const list = (n) => `[${n.map(feaGlyph).join(' ')}]`;
  return l.items.map((i) => {
    if (i.k === 'break') return 'subtable;';
    if (i.k === 'sub') return `sub ${i.from.map(feaGlyph).join(' ')} by ${i.to.map(feaGlyph).join(' ') || 'NULL'};`;
    if (i.k === 'alt') return `sub ${feaGlyph(i.from)} from ${list(i.to)};`;
    if (i.k === 'one') return `pos ${set(i.glyphs)} ${value(i.value)};`;
    if (i.k === 'pair') { const [a, b] = [i.left, i.right].map(s => (i.classes && s.length === 1 ? list(s) : set(s))); return `${i.sure ? 'enum ' : ''}pos ${i.second ? `${a} ${value(i.value)} ${b} ${value(i.second)}` : `${a} ${b} ${value(i.value)}`};`; }
    if (i.k === 'curs') return `pos cursive ${set(i.glyphs)} ${anchorText(i.entry)} ${anchorText(i.exit)};`;
    if (i.k === 'mark') return `pos ${{ base: 'base', mark: 'mark', lig: 'ligature' }[i.to]} ${set(i.glyphs)} ${i.at.map(c => Object.entries(c).map(([n, at]) => `${anchorText(at)} mark ${cls(n)}`).join(' ') || '<anchor NULL>').join(' ligComponent ')};`;
    if (i.k === 'rev') return `rsub ${[...i.back.map(set), `${set(i.input)}'`, ...i.look.map(set)].join(' ')} by ${set(i.to)};`;
    const words = (doing) => [...i.back.map(set), ...i.input.map((s, k) => `${set(s)}'${doing(k)}`), ...i.look.map(set)].join(' ');
    if (i.ignore || !i.do?.some(c => c.length)) return `ignore ${verb} ${words(() => '')};`;
    const inline = i.do[0]?.[0]?.sub;
    if (!inline) return `${verb} ${words(k => (i.do[k] || []).map(c => (c.lookup ? ` lookup ${c.lookup}` : ` ${value(c.value)}`)).join(''))};`;
    if (inline[0].k === 'alt') return `sub ${words(() => '')} from ${list(inline[0].to)};`;
    const to = inline.length > 1 && i.input.length === 1 && inline.some(s => s.to[0] !== inline[0].to[0]) ? list(inline.map(s => s.to[0])) : inline[0].to.map(feaGlyph).join(' ');
    return `sub ${words(() => '')} by ${to || 'NULL'};`;
  });
};

/** Rules of a feature in lookups with names, for a feature that names them again in some languages: { lines, names, only: name → the one language that has it }. */
const inBlocks = (lines, tag, free) => {
  const out = []; const names = []; let open = null; let flag = ''; let inside = false; const only = new Map(); let [script, lang] = ['', '']; const close = () => { if (open) { out.push(`} ${open};`, ''); open = null; } };
  const named = (n) => { names.push(n); if (lang) only.set(n, `${script} ${lang}`); };
  let last = ''; const kindOf = (l) => (/'/.test(l) ? 'chain' : / from /.test(l) ? 'alt' : /^(enum )?pos /.test(l) ? 'pos' : /^sub (\S+) by \S+ \S/.test(l) ? 'multi' : 'sub');
  lines.forEach((l) => {
    if (/^lookup \S+ \{$/.test(l)) { close(); named(l.split(' ')[1]); inside = true; out.push(l); return; }
    if (inside) { out.push(l); if (l.startsWith('}')) { inside = false; out.push(''); } return; }
    // (the rules of one language stand behind the others)
    if (/^(script|language) \S+;$/.test(l)) { close(); flag = ''; if (l[0] === 's') { script = l.slice(7, -1); lang = ''; } else lang = l.slice(9, -1); return; }
    if (l.startsWith('lookupflag')) { close(); flag = l === 'lookupflag 0;' ? '' : l; return; }
    const kind = kindOf(l); if (open && kind !== last) close(); last = kind;
    if (!open) { open = free(`${tag}_rules`); named(open); out.push(`lookup ${open} {`, ...(flag ? [`  ${flag}`] : [])); }
    out.push(`  ${l}`);
  });
  close(); return { lines: out, names, only };
};

/** Who gets the lookups of code in one feature, behind the rules it has beside them (`own`: names of lookups they stand in, `ownNot`: languages without them, `only`: those of one language). */
const usesText = (tag, list, own, ownNot = [], only = new Map()) => {
  const uses = (l) => l.uses.filter(u => u.feature === tag); const on = (l, s, lang) => uses(l).some(u => actsIn(u, s, lang)); const call = (n) => `lookup ${n};`;
  const keys = [...new Set([...list.flatMap(l => uses(l).flatMap(u => [...(u.in || []), ...(u.not || [])])), ...ownNot, ...only.values()])].map(k => k.split(' ')); const scripts = [...new Set(keys.map(k => k[0]))].sort((a, b) => (b === 'DFLT') - (a === 'DFLT') || (a < b ? -1 : 1));
  const usual = list.filter(l => uses(l).some(u => !u.in)); const out = []; const bare = list.some(l => uses(l).some(u => u.not?.some(k => !k.includes(' ')))); const all = [...own, ...list.map(l => l.name)]; const wide = own.filter(n => !only.has(n));
  const at = (s, lang) => all.filter((n, i) => (i < own.length ? (only.has(n) ? only.get(n) === `${s} ${lang}` : !ownNot.includes(`${s} ${lang}`)) : on(list[i - own.length], s, lang)));
  if (!bare) out.push(...wide.map(call), ...usual.map(l => call(l.name)));
  return { out, bare, more: (systems) => {
    const named = bare ? [...new Set(systems.map(x => x[0]))] : scripts;
    return named.flatMap((s) => {
      const base = at(s, null); const have = bare ? [] : [...wide, ...usual.map(l => l.name)]; const adds = base.filter(n => !have.includes(n));
      // (what a script adds, its languages get only when they are named)
      const langs = [...new Set([...keys, ...(adds.length ? systems.filter(x => x[1] !== 'dflt') : [])].filter(k => k[0] === s && k[1]).map(k => k[1]))].sort();
      return [`script ${s};`, ...adds.map(call), ...langs.flatMap((l) => { const now = at(s, l); const whole = base.every(n => now.includes(n)) && !ownNot.includes(`${s} ${l}`); return [`language ${l}${whole ? '' : ' exclude_dflt'};`, ...now.filter(n => !whole || !base.includes(n)).map(call)]; })];
    });
  } };
};

/** The project's own rules, kerning, marks and lookups as feature code: the rules as the font gets them, so that code used elsewhere does the same. */
export const projectToFea = (p, { systems = true, marks = true } = {}) => {
  p = asCode(p); // (rooms of three glyphs are lookups in code)
  // (glyphs that were deleted are in no code, which a compiler would refuse: what was said of them stays with the project, see applyFea)
  const feaGlyph = glyphSaid(p); const whole = p; const ruled = ruleHere(p);
  p = { ...p, rules: (p.rules || []).map(ruled).filter(Boolean), ...(p.design?.lookups && { design: { ...p.design, lookups: lookupsHere(p) } }) };
  const lines = []; const head = systems && systemsFor(p); if (head) lines.push(head);
  const src = sourceOf(p);
  const groups = src.groups || {};
  const names = classNames(groups); const apart = leftOut(whole);
  const classLines = Object.keys(groups).filter(n => groups[n].length && !apart.dropped.has(n)).sort().map(n => `${names.get(n)} = [${groups[n].map(feaGlyph).filter(Boolean).join(' ')}];`);
  if (classLines.length) lines.push('# Glyph classes and kerning groups', ...classLines, '');

  const byFeature = new Map();
  const push = (tag, line) => (byFeature.get(tag) || byFeature.set(tag, []).get(tag)).push(line);
  const skipped = (whole.rules || []).filter(r => !ruled(r)).map(r => r.input.flat().join(' '));
  const lastFlag = new Map(); const rtl = rtlPairs(p, groups); const namedFor = scriptsFor(p);
  // kerning looks past marks between two letters, which code says where the font has any
  const kernPast = kernFlags(p); const gidOf = new Map(p.glyphs.map((g, i) => [g.name, i])); const pairFlag = (...sides) => (kernPast.any && sides.every(s => (groups[s] || [s]).every(n => gidOf.has(n) && kernPast.of(gidOf.get(n), gidOf.get(n)))) ? 8 : 0);
  const pushKern = (flag, line) => { if ((lastFlag.get('kern') || 0) !== flag) { push('kern', flagLine(flag)); lastFlag.set('kern', flag); } push('kern', line); };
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
      pushRule(r, { line: `sub ${parts.join(' ')} by ${out};`, ctx: r });
      return;
    }
    const input = r.input.map(feaGlyph);
    if (r.kind === 'kern') {
      if (input.some(x => !x)) { skipped.push(r.input.join(' ')); return; }
      pushKern(pairFlag(...r.input), `pos ${input.join(' ')} ${kernValue(r.value, rtl(...r.input))};`);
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
    .map(x => ({ ...x, flag: pairFlag(x.l, x.r) })).sort((a, b) => b.flag - a.flag || a.rank - b.rank || a.l.localeCompare(b.l) || a.r.localeCompare(b.r));
  kern.forEach(({ l, r, v, flag }) => {
    const a = ref(l); const b = ref(r);
    if (!a || !b) { skipped.push(`${l} ${r}`); return; }
    pushKern(flag, `${l.startsWith('@') !== r.startsWith('@') ? 'enum ' : ''}pos ${a} ${b} ${kernValue(v, rtl(l, r))};`);
  });
  // every feature is named again for that language, since a language that is named has only what is named for it
  if (apartNow) new Set([...byFeature.keys(), ...blocks.keys()]).forEach((tag) => {
    if (tag === 'kern') return; const l = blocks.get(tag) || []; const some = l.some(b => b.not); const name = (b) => `${tag}_${b.not ? 'traditional' : 'both'}`;
    const body = some ? l.flatMap(b => [`lookup ${name(b)} {`, ...b.lines.map(x => `  ${x.line || x}`), `} ${name(b)};`]) : l.flatMap(b => b.lines);
    const again = apartNow.scripts.flatMap(s => [`script ${s};`, `language ${apartNow.beside};`, `language ${apartNow.not}${some ? ' exclude_dflt' : ''};`, ...(some ? l.filter(b => !b.not).map(b => `lookup ${name(b)};`) : [])]);
    byFeature.set(tag, [...body, ...again, ...(byFeature.get(tag) || [])]);
  });
  // --- the lookups of code, between the features where they act ---------------------------------
  const code = codeLookups(p); const entries = p.design?.lookups || []; const used = new Set(code.map(l => l.name)); const free = (want) => { let n = want; for (let k = 2; used.has(n); k++) n = `${want}_${k}`; used.add(n); return n; };
  const nameless = new Set(code.filter(l => [...namesInLookup(l)].some(n => !feaGlyph(n)))); if (nameless.size) skipped.push(...[...nameless].map(l => `the lookup ${l.name}`));
  const byList = new Map(Object.keys(groups).filter(n => groups[n].length > 1 && !apart.dropped.has(n) && groups[n].every(feaGlyph)).map(n => [groups[n].join(' '), names.get(n)]));
  const set = (s) => byList.get(s.join(' ')) || (s.length === 1 ? feaGlyph(s[0]) : `[${s.map(feaGlyph).join(' ')}]`);
  const markLines = []; const markSets = new Map(); // name of a class of marks → its marks
  const putMarks = (want, map) => {
    const key = JSON.stringify(Object.entries(map).sort(([a], [b]) => (a < b ? -1 : 1))); let n = want; for (let k = 2; markSets.has(n) && markSets.get(n) !== key; k++) n = `${want}_${k}`; if (markSets.has(n)) return n; markSets.set(n, key);
    const by = new Map(); Object.entries(map).forEach(([g, at]) => { const k = at.join(' '); (by.get(k) || by.set(k, []).get(k)).push(g); }); by.forEach((l, at) => markLines.push(`markClass ${set(l)} <anchor ${at}> ${n};`)); return n;
  };
  const inList = (s) => (s.length === 1 ? `[${set(s)}]` : set(s));
  const codeText = (l) => { const cls = new Map(Object.entries(l.marks || {}).map(([n, m]) => [n, putMarks(n, m)])); const more = l.attach ? `MarkAttachmentType ${inList(l.attach)}` : l.filter ? `UseMarkFilteringSet ${inList(l.filter)}` : ''; return [`lookup ${l.name} {`, ...(l.flag || more ? [`  ${flagLine(l.flag || 0, more)}`] : []), ...statementsOf(l, set, n => cls.get(n)).map(s => `  ${s}`), `} ${l.name};`, '']; };
  const waiting = new Map(); // feature → its rules when they stand in lookups that are named again for some languages
  const uses = (tag) => code.filter(l => !nameless.has(l) && l.uses.some(u => u.feature === tag));
  const needsNames = (tag) => uses(tag).some(l => l.uses.some(u => u.feature === tag && u.not));
  // rules in context that would get in each other's way in one lookup stand in one each, as they do in the font
  const parts = (tag) => { const out = []; let run = []; const close = () => { if (run.length > 1 && !actApart(run.map(x => x.ctx))) run.forEach((x) => { const n = free(`${tag}_${1 + [...used].filter(u => u.startsWith(`${tag}_`)).length}`); out.push(`lookup ${n} {`, ...(x.ctx.flag ? [`  ${flagLine(x.ctx.flag)}`] : []), `  ${x.line}`, `} ${n};`); }); else out.push(...run.map(x => x.line)); run = []; }; byFeature.get(tag).forEach((l) => { if (l.ctx) run.push(l); else { close(); out.push(l); } }); close(); return out; };
  const feature = (tag, body) => [`feature ${tag} {`, ...body.map(l => `  ${l}`), `} ${tag};`, ''];
  const exceptIn = (not) => { const all = not.map(k => k.split(' ')); return [...new Set(all.map(k => k[0]))].flatMap(s => [`script ${s};`, ...all.filter(k => k[0] === s).map(k => `language ${k[1]} exclude_dflt;`)]); };
  const body = [];
  // (in the order they act in the font: a compiler numbers the lookups as they are written)
  const tags = [...byFeature.keys()].filter(t => t !== 'kern').sort((a, b) => featureRank(a) - featureRank(b) || a.localeCompare(b));
  const written = (list) => list.filter(e => !e.items || !nameless.has(e));
  const gsub = written(entries.filter(e => tableOf(e) === 'GSUB')); const subs = gsub.filter(e => e.items);
  inCodeOrder(tags.map(tag => ({ tag, rank: featureRank(tag) })), gsub, featureRank).forEach(({ own, code: k, use }) => {
    if (!own) { body.push(...codeText(subs[k])); return; }
    if (needsNames(own.tag)) { const all = inBlocks(parts(own.tag), own.tag, free); body.push(...all.lines); waiting.set(own.tag, { own: all.names, only: all.only, not: use?.not }); return; }
    body.push(...feature(own.tag, [...parts(own.tag), ...(use ? exceptIn(use.not) : [])]));
  });
  // kerning, marks and the positions of code
  const gpos = written(entries.filter(e => tableOf(e) === 'GPOS')); const poses = gpos.filter(e => e.items); const own = byFeature.has('kern') ? [{ tag: 'kern', rank: 0 }] : [];
  const groupsHere = marks ? p.anchors || [] : []; const markOf = markNames(groupsHere); const looks = [];
  if (groupsHere.length) groupPlaces(p, groupsHere).forEach(({ marks: m, bases, ligs }, c) => {
    const named = (map) => [...map].map(([g, at]) => [p.glyphs[g].name, at]).filter(([n]) => { const ok = !!feaGlyph(n); if (!ok) skipped.push(n); return ok; }); const ms = named(m); const [bs, ls] = [named(bases), named(ligs)]; if (!ms.length || !(bs.length || ls.length)) return;
    const cls = putMarks(markOf.get(c), Object.fromEntries(ms)); const by = (list, text) => { const same = new Map(); list.forEach(([n, at]) => { const t = text(at); (same.get(t) || same.set(t, []).get(t)).push(n); }); return [...same].map(([t, l]) => [set(l), t]); };
    const look = (tag, lines) => { const n = free(`${tag}_${cls.replace(/^@mark_/, '')}`.replace(/\./g, '_')); looks.push({ name: n, kind: c.kind === 'mark' ? 'mark' : 'base', lines: [`lookup ${n} {`, ...lines.map(l => `  ${l}`), `} ${n};`] }); };
    if (bs.length) look(c.kind === 'mark' ? 'mkmk' : 'mark', by(bs, at => `${anchorText(at)} mark ${cls}`).map(([s, t]) => `pos ${c.kind === 'mark' ? 'mark' : 'base'} ${s} ${t};`));
    if (ls.length) look('marklig', by(ls, l => l.map(at => (at ? `${anchorText(at)} mark ${cls}` : '<anchor NULL>')).join(' ligComponent ')).map(([s, t]) => `pos ligature ${s} ${t};`));
  });
  if (looks.length) own.push({ tag: 'mark', rank: 0 });
  const markTags = [...new Set(looks.flatMap(l => ANCHOR_FEATURES[l.kind]))];
  inCodeOrder(own, gpos, () => 1).forEach(({ own: o, code: k, use }) => {
    if (!o) { body.push(...codeText(poses[k])); return; }
    if (o.tag === 'kern') { if (needsNames('kern')) { const all = inBlocks(parts('kern'), 'kern', free); body.push(...all.lines); waiting.set('kern', { own: all.names, only: all.only, not: use?.not }); } else body.push(...feature('kern', [...parts('kern'), ...(use ? exceptIn(use.not) : [])])); return; }
    const told = new Set(); const beside = apartNow ? apartNow.scripts.flatMap(s => [`script ${s};`, `language ${apartNow.beside};`, `language ${apartNow.not};`]) : [];
    if (markTags.some(needsNames)) looks.forEach((l) => { told.add(l.name); body.push(...l.lines, ''); });
    markTags.forEach((tag) => { const mine = looks.filter(l => ANCHOR_FEATURES[l.kind].includes(tag)); if (needsNames(tag)) { waiting.set(tag, { own: mine.map(l => l.name) }); return; } body.push(...feature(tag, [...mine.flatMap((l) => { if (told.has(l.name)) return [`lookup ${l.name};`]; told.add(l.name); return l.lines; }), ...beside])); });
  });
  [...new Set(code.flatMap(l => (nameless.has(l) ? [] : l.uses.map(u => u.feature))))].sort((a, b) => featureRank(a) - featureRank(b) || (a < b ? -1 : 1)).forEach((tag) => {
    const w = waiting.get(tag); const { out, more } = usesText(tag, uses(tag), w?.own || [], w?.not, w?.only); body.push(...feature(tag, [...out, ...more(systemsOf(p))]));
  });
  if (markLines.length) lines.push('# Marks and the points they hang by', ...markLines, '');
  lines.push(...body);
  Object.values(apart.members).forEach(m => skipped.push(...m));
  if (skipped.length) lines.push(`# Not written, and kept as they are (glyphs that are not in the font, or names feature code can't hold): ${skipped.slice(0, 20).join(', ')}${skipped.length > 20 ? ' …' : ''}`);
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

// Kolmi (কলমি) put together with the Studio's own engine: glyphs, rules, anchors, names, kerning.
import * as opentype from 'opentype.js';
import { loadPathOps } from '../../src/fontlab/engine/pathops.js';
import { createFont } from '../../src/fontlab/engine/newFont.js';
import { addGlyph, setGlyphProps, setNames, setOS2, setVerticalMetrics, renameGlyph } from '../../src/fontlab/engine/edits.js';
import { nameFor } from '../../src/fontlab/engine/ligature.js';
import { markReach, newAnchorClass } from '../../src/fontlab/engine/anchors.js';
import { autoKernValues, applyAutoKern } from '../../src/fontlab/engine/autoKern.js';
import { inkSpans } from '../../src/fontlab/engine/stems.js';
import { exactBounds } from '../../src/fontlab/engine/outline.js';
import { setSource, sourceOf } from '../../src/fontlab/engine/source.js';
import { LETTERS, SIGNS, DIGITS, MARKS_AND_POINTS, LIGATURES } from './letters.mjs';
import { CONJUNCTS } from './conjuncts.mjs';
import { CAPS, SMALL, NUMBERS, POINTS, ACCENTED } from './latin.mjs';
import { drawGlyph } from './pen.mjs';

const V = '\u09CD';
const cp = (ch) => ch.codePointAt(0);
const otl = opentype.default || opentype;

// where below signs join (the foot) and where the above signs go
const FOOT = {
  অ: [552, 34], আ: [552, 34], ই: [380, 60], ঈ: [420, 60], উ: [300, 74], ঊ: [310, 74], ঋ: [390, 34], এ: [522, 34], ঐ: [522, 34], ও: [330, 78], ঔ: [330, 78],
  ক: [350, 34], খ: [446, 34], গ: [434, 34], ঘ: [438, 34], ঙ: [300, 76], চ: [170, 82], ছ: [410, 50], জ: [290, 124], ঝ: [360, 34], ঞ: [492, 34], ট: [258, 84], ঠ: [244, 68], ড: [292, 74], ঢ: [258, 84], ণ: [402, 34],
  ত: [326, 104], থ: [436, 34], দ: [396, 50], ধ: [388, 34], ন: [404, 34], প: [462, 34], ফ: [390, 34], ব: [374, 34], ভ: [320, 82], ম: [440, 34], য: [394, 34], র: [374, 34], ল: [474, 34], শ: [486, 34], ষ: [404, 34], স: [468, 34], হ: [384, 60],
  '\u09DC': [292, -128], '\u09DD': [250, -128], '\u09DF': [394, 34], '\u09F0': [374, 34], '\u09F1': [374, 34],
};
const FLAG = /[ইঈউঊঐঔটঠ]$/u; const TALL = /^[খগণথধপশ]/u;
const aboveOf = (key, w) => (FLAG.test(key) ? { candra: [w - 30, 20], reph: [w + 34, 0] } : { candra: [w / 2, 0], reph: [w - 78, TALL.test(key) ? 26 : 0] });

export const buildKolmi = async () => {
  await loadPathOps();
  const latin = { ...CAPS, ...SMALL, ...NUMBERS, ...POINTS, ...ACCENTED };
  const chars = { ...LETTERS, ...DIGITS, ...MARKS_AND_POINTS, ...latin };
  const signs = Object.fromEntries(Object.entries(SIGNS).filter(([k]) => [...k].length === 1));
  const bangla = [...Array.from({ length: 0x7F }, (_, i) => 0x0980 + i).filter(c => /\p{Script=Bengali}/u.test(String.fromCodePoint(c))), 0x0964, 0x0965];
  const cps = [...new Set([...bangla, ...[...Object.keys(chars), ...Object.keys(signs)].map(cp)])];
  let p = await createFont({ family: 'Kolmi', style: 'Regular', metrics: { ascender: 900, descender: -330, lineGap: 90, xHeight: 430, capHeight: 604, winAscent: 1100, winDescent: 450 }, cps, opentype: otl, parseCff: b => otl.parse(b) });
  const empty = new Set(bangla);
  const at = (ch) => p.glyphs.findIndex(g => g.unicodes.includes(cp(ch)));
  const nm = (ch) => p.glyphs[at(ch)].name;
  const put = (gid, g) => { const d = drawGlyph(g); p = setGlyphProps(p, gid, { contours: d.contours, components: [], advance: g.w, edited: true }); };
  Object.entries({ ...chars, ...signs }).forEach(([ch, g]) => { put(at(ch), g); empty.delete(cp(ch)); });
  p = setGlyphProps(p, at(' '), { advance: 240 }); p = setGlyphProps(p, at('\u00A0'), { advance: 240 });
  // ো and ৌ are typed as one character; shapers split them, but the letters exist on their own too
  const beside = (...parts) => { let x = 0; const s = { w: 0, contours: [] }; parts.forEach((ch) => { const g = p.glyphs[at(ch)]; s.contours.push(...g.contours.map(c => c.map(pt => ({ ...pt, x: pt.x + x })))); x += g.advance; }); s.w = x; return s; };
  [['\u09CB', '\u09C7', '\u09BE'], ['\u09CC', '\u09C7', '\u09D7']].forEach(([out, ...parts]) => { const s = beside(...parts); p = setGlyphProps(p, at(out), { contours: s.contours, advance: s.w, edited: true }); empty.delete(cp(out)); });
  if (empty.size) console.warn('Not drawn:', [...empty].map(c => `U+${c.toString(16)}`).join(' '));

  const rules = [];
  const extra = (name, g) => { p = addGlyph(p, { name, advance: g.w, contours: drawGlyph(g).contours }); return name; };
  const lig = (feature, text, output) => rules.push({ kind: 'sub', feature, input: [...text].map(nm), output });
  const bases = new Map(); // glyph name → { foot, candra, reph }
  Object.entries(LETTERS).forEach(([ch, g]) => bases.set(nm(ch), { key: ch, foot: FOOT[ch] || [g.w / 2, 34], ...aboveOf(ch, g.w) }));

  lig('nukt', 'ড\u09BC', nm('\u09DC')); lig('nukt', 'ঢ\u09BC', nm('\u09DD')); lig('nukt', 'য\u09BC', nm('\u09DF')); lig('nukt', 'ব\u09BC', nm('র'));
  const reph = extra('reph', SIGNS.reph); lig('rphf', `র${V}`, reph);
  const raphala = extra('raphala', SIGNS.raphala); lig('blwf', `${V}র`, raphala);
  const raBowl = extra('raphala.bowl', SIGNS.raphalaBowl);
  const yaphala = extra('yaphala', SIGNS.yaphala); lig('pstf', `${V}য`, yaphala);
  Object.entries(CONJUNCTS).forEach(([text, g]) => {
    const name = extra(nameFor(p, text), g); lig('akhn', text, name);
    const last = [...text].pop();
    bases.set(name, { key: text, foot: g.foot || [(g.at || 0) + (FOOT[last]?.[0] ?? g.w / 2), FOOT[last]?.[1] ?? 40], ...aboveOf(last, g.w), ...(/[খগণথধপশ]$/u.test(text) && { reph: [g.w - 60, 26] }) });
  });
  Object.entries(LIGATURES).forEach(([text, g]) => { const name = extra(nameFor(p, text), g); lig('pres', text, name); bases.set(name, { foot: [g.w / 2, 60], ...aboveOf('ক', g.w) }); });

  // reph and the long ii: the flag of ী would run through it, so it moves to the right of the flag
  const move = (l, dx, dy) => l.replace(/(-?[\d.]+),(-?[\d.]+)/g, (_, x, y) => `${+x + dx},${+y + dy}`);
  const iiReph = extra('iiSign_reph', { ...SIGNS['ী'], s: [...SIGNS['ী'].s, move(SIGNS.reph.s[0], 236, 6)] });
  rules.push({ kind: 'sub', feature: 'psts', input: [reph, nm('ী')], output: iiReph });
  const auReph = extra('auMark_reph', { ...SIGNS['ৗ'], s: [...SIGNS['ৗ'].s, move(SIGNS.reph.s[0], 250, 6)] });
  rules.push({ kind: 'sub', feature: 'psts', input: [reph, nm('ৗ')], output: auReph });
  // under the hood of ি the chandrabindu rides higher
  const high = extra('candrabindu.high', { ...SIGNS['ঁ'], s: SIGNS['ঁ'].s.map(l => move(l, 0, 176)) });
  p = { ...p, rules };
  const baseNames = [...bases.keys()];
  rules.push({ kind: 'ctx', feature: 'abvs', backtrack: [[nm('ি')], baseNames], input: [[nm('ঁ')]], lookahead: [], output: high });
  rules.push({ kind: 'ctx', feature: 'abvs', backtrack: [[nm('ি')], baseNames, [reph, raphala, raBowl]], input: [[nm('ঁ')]], lookahead: [], output: high });

  // signs on letters, and signs on signs
  const pick = (k) => Object.fromEntries([...bases].map(([n, b]) => [n, b[k].map(Math.round)]));
  const phala = newAnchorClass('ra-phala'); const below = newAnchorClass('below'); const above = newAnchorClass('chandrabindu'); const top = newAnchorClass('reph'); const stack = newAnchorClass('below ra-phala', 'mark'); const onReph = newAnchorClass('above reph', 'mark');
  const lows = ['ু', 'ূ', 'ৃ', 'ৄ', 'ৢ', 'ৣ', V, '\u09BC'].map(nm);
  below.marks = Object.fromEntries(lows.map(n => [n, [0, 34]])); below.bases = pick('foot');
  // under a stem the ra-phala hangs from its foot; under a bowl it starts further right, so it stays below its letter
  const LEG = { জ: 556, দ: 440, ছ: 452, হ: 404 }; // these end in a leg or a tail of their own: it goes on into the ra-phala
  const bowls = [];
  phala.marks = { [raphala]: [0, 34], [raBowl]: [0, 34] };
  phala.bases = Object.fromEntries([...bases].map(([n, { foot: [x, y], key }]) => {
    const g = p.glyphs.find(q => q.name === n); const last = [...(key || '')].pop();
    if (LEG[last] && y > 0) return [n, [Math.round(g.advance - LETTERS[last].w + LEG[last]), 34]];
    if (!(y > 40 || (y > 0 && y < 34))) return [n, [Math.round(x), Math.round(y)]];
    bowls.push(n);
    // the ink of the bowl where the stem leaves it, at its right side
    const spans = inkSpans(g.contours, 'x', 212); const right = spans.filter(([a, b]) => b - a < 260).pop() || spans.pop();
    return [n, [Math.round(right[1] - 40), 34]];
  }));
  rules.push({ kind: 'ctx', feature: 'blws', backtrack: [bowls], input: [[raphala]], lookahead: [], output: raBowl });
  above.marks = { [nm('ঁ')]: [0, 0], [high]: [0, 0], [nm('\u09FE')]: [0, 0] };
  above.bases = { ...pick('candra'), [nm('া')]: [-70, 24], [nm('ী')]: [-70, 200], [iiReph]: [-70, 200], [nm('ৗ')]: [-70, 200], [yaphala]: [60, 0], [nm('ে')]: [140, 20] };
  top.marks = { [reph]: [0, 0] }; top.bases = { ...pick('reph'), [yaphala]: [120, 0] };
  stack.marks = Object.fromEntries(lows.map(n => [n, [0, 34]])); stack.bases = { [raphala]: [0, -110], [raBowl]: [0, -110] };
  onReph.marks = { [nm('ঁ')]: [0, 0] }; onReph.bases = { [reph]: [-150, 60] };
  p = { ...p, rules, anchors: [below, phala, above, top, stack, onReph] };

  // after a ra-phala that hangs from a stem, u and uu stand at the stem's right side: প্রু, গ্রূ
  const own = Object.keys(CONJUNCTS).filter(k => /\u09CDর$/u.test(k)).map(k => nameFor(p, k)).filter(n => bases.has(n));
  const stemmed = (n) => { const g = p.glyphs.find(q => q.name === n); const [x, y] = bases.get(n).foot; const gap = g.advance - x; return y === 34 && gap > 70 && gap < 130; };
  const withRa = baseNames.filter(n => !own.includes(n) && stemmed(n) && !bowls.includes(n)); const drawnRa = own.filter(stemmed);
  [['ু', { w: 190, m: 'all', s: ['-100,316 -36,416 50,436 112,376 92,288 b36,280'] }], ['ূ', { w: 176, m: 'all', s: ['-100,300 -30,400 60,436 104,410! 84,300 86,160 112,34'] }]].forEach(([ch, g]) => {
    const side = extra(`${nm(ch)}.side`, g);
    rules.push({ kind: 'ctx', feature: 'blws', backtrack: [withRa, [raphala]], input: [[nm(ch)]], lookahead: [], output: side });
    rules.push({ kind: 'ctx', feature: 'blws', backtrack: [drawnRa], input: [[nm(ch)]], lookahead: [], output: side });
  });
  p = { ...p, rules };

  // the numbers and names of the font. The line is as tall as the glyphs by themselves. Signs hang from letters and from each other
  // and reach further (স্ক্রু, ঝাড়ু, টিঁকে), so the win limits, where Windows cuts, hold that too, and what no word has (ড়্রৢ, 32 units lower)
  let hi = 0; let lo = 0; p.glyphs.forEach((g) => { const b = g.contours?.length && exactBounds(g.contours); if (b) { hi = Math.max(hi, b.yMax); lo = Math.min(lo, b.yMin); } });
  const placed = markReach(p, i => (p.glyphs[i].contours?.length ? exactBounds(p.glyphs[i].contours) : null)); const winTop = Math.max(hi, ...placed.map(m => m.yMax)); const winFoot = Math.min(lo, ...placed.map(m => m.yMin));
  p = setOS2(p, { usWinAscent: Math.ceil(winTop) + 10, usWinDescent: Math.ceil(-winFoot) + 42, usWeightClass: 400, achVendID: 'GSX ', sTypoAscender: Math.ceil(hi), sTypoDescender: Math.floor(lo), sTypoLineGap: 0 });
  p = setVerticalMetrics(p, { ascender: Math.ceil(hi), descender: Math.floor(lo), lineGap: 0 });
  p = setSource(p, { settings: { ...sourceOf(p).settings, headline: 622 } });
  p = setNames(p, Object.fromEntries([[0, 'Copyright 2026 MSSakib03 (https://github.com/MSSakib03/GlyphScopeX)'], [13, 'This Font Software is licensed under the SIL Open Font License, Version 1.1. This license is available with a FAQ at: https://openfontlicense.org'], [14, 'https://openfontlicense.org'], [8, 'GlyphScopeX'], [9, 'MSSakib03'], [10, 'Kolmi (কলমি) is an original Bangla typeface drawn with one slanted pen, its curls ending in buds. Made in GlyphScopeX Studio.'], [11, 'https://glyphscopex.vercel.app'], [5, 'Version 1.000'], [19, 'কলমিলতা জলে ভাসে, শাপলা ফোটে শরতে']]));

  // kerning for the Latin letters, from the white between them
  const ids = [...Object.keys(CAPS), ...Object.keys(SMALL)].map(at); const marks = ['.', ',', '’', '-'].map(at);
  const pairs = []; ids.forEach(a => { ids.forEach(b => pairs.push([a, b])); marks.forEach(b => pairs.push([a, b])); });
  const kerns = autoKernValues(p, pairs, { resolve: (q, g) => q.glyphs[g].contours, bottom: 0, top: 600, reference: [at('n'), at('n')], strength: 0.6, min: 14, max: 70 }).filter(k => k.value < 0);
  p = applyAutoKern(p, kerns);
  return { project: p, bases, kerns: kerns.length };
};

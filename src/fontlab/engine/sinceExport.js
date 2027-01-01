// What changed in the font since a file was last made of it. At each download the project notes how the font was then, in `design.exported`: a short
// print of every letter that went in the file and of what else the font has, no drawing. So it can say what is different, though not show the letters as they
// were (that is what kept versions are for, fontVersions.js, whose parts are compared here too).
// The note: { v, at, file, letters: { name: 'drawing,width/left side,characters,colours' }, masters: { name: { letter: print } }, kern, rules: { feature: print }, line: [8 numbers], rest: { part: print } }

import { mastersOf, masterGlyph } from './masters';
import { needsDrawing } from './drawn';
import { sourceOf, setSource } from './source';
import { byName, colours, fontParts, kernRules, lineOf, outline, shownGlyph, steady } from './fontVersions';

const r = Math.round;
/** A text as a short print of it. */
const short = (s) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193); return (h >>> 0).toString(36); };
const REST = ['Marks', 'Names and licence', 'Settings', 'Colours', 'Masters'];
/** Prints of a map of lists: { name: [things] } → { name: print }. */
const prints = (lists) => Object.fromEntries(Object.entries(lists).map(([k, v]) => [k, short(v.sort().join('\n'))]));

const kernOf = (p) => {
  const s = sourceOf(p); const lists = {}; const put = (left, text) => { (Object.hasOwn(lists, left) ? lists[left] : (lists[left] = [])).push(text); };
  Object.entries(s.kerning || {}).forEach(([k, v]) => { if (v !== undefined) put(k.split('|')[0], `${k}=${v}`); });
  Object.entries(s.groups || {}).forEach(([k, v]) => { if (/^@kern[12]\./.test(k) && v) put(k, `=${[...v].sort().join(' ')}`); });
  Object.entries(s.kernIn || {}).forEach(([k, v]) => { if (v) put(k.split('|')[0], `${k}=${v.join()}`); });
  kernRules(p, true).forEach(x => put(String([].concat(x.input[0])[0]), steady(x)));
  return prints(lists);
};
// (a rule by itself has no order that matters; which of two for the same letters comes first does)
const rulesOf = (p) => {
  const lists = {}; kernRules(p, false).forEach((x) => { const tag = x.feature || x.kind; (Object.hasOwn(lists, tag) ? lists[tag] : (lists[tag] = [])).push(steady(x)); });
  const out = Object.fromEntries(Object.entries(lists).map(([k, v]) => [k, short(v.join('\n'))])); const own = sourceOf(p).lookups;
  return own?.length ? { ...out, '': short(steady(own)) } : out;
};
/** The letters that go in a file: those that are drawn (or empty on purpose) and not left out of downloads. */
const going = (p) => [...byName(p)].filter(([, i]) => !p.glyphs[i].meta?.noExport && !needsDrawing(p.glyphs[i], p));
// (a drawing is told by its shape, wherever it stands between its sides: a letter that was only spaced is not drawn otherwise)
const letterPrint = (p, i) => {
  const g = p.glyphs[i]; const c = colours(g); const cs = shownGlyph(p, i).contours; const xs = cs.filter(k => k.length > 1).flatMap(k => k.map(q => r(q.x))); const left = xs.reduce((a, x) => Math.min(a, x), Infinity);
  const shape = xs.length ? outline(cs.map(k => k.map(q => ({ ...q, x: r(q.x) - left })))) : ''; return [short(shape), `${r(g.advance)}${xs.length ? `/${left}` : ''}`, g.unicodes.length ? short([...g.unicodes].sort().join()) : '', c ? short(c) : ''].join().replace(/,+$/, '');
};
const masterPrint = (m) => short(`${r(m.advance)} ${outline(m.contours)} ${steady(m.parts?.map(c => [r(c.dx), r(c.dy)]))}`);

/** The note of the font as it is now, a piece at a time. */
export const exportNote = function* (p, { file = '', at = Date.now() } = {}) {
  const letters = {}; const own = Object.fromEntries(mastersOf(p).masters.filter(m => !m.adjust).map(m => [m.name, {}]));
  for (const [name, i] of going(p)) {
    letters[name] = letterPrint(p, i);
    for (const m of Object.keys(own)) { const there = masterGlyph(p, i, m); if (there.own) own[m][name] = masterPrint(there); }
    yield;
  }
  const parts = fontParts(p); const rest = {}; for (const k of REST) { rest[k] = short(steady(parts[k]())); yield; }
  return { v: 1, at, file, letters, ...(Object.keys(own).length && { masters: own }), kern: kernOf(p), rules: rulesOf(p), line: lineOf(p), rest };
};

/** The last note of a project, or null. */
export const lastExport = (p) => { const n = p.design?.exported; return n?.v === 1 && n.letters && typeof n.letters === 'object' ? n : null; };
export const withExportNote = (p, note) => setSource(p, { exported: note || undefined });
/** `next`, an older state of the same font put in the place of `now`: it was not exported any less for that. */
export const keepExportNote = (now, next) => (sourceOf(next).exported === sourceOf(now).exported ? next : withExportNote(next, sourceOf(now).exported));

const LINE = ['ascender', 'descender', 'line gap', 'ascender (OS/2)', 'descender (OS/2)', 'line gap (OS/2)', 'Windows ascent', 'Windows descent'];
const unlike = (a = {}, b = {}) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(k => a[k] !== b[k]);
const groupWord = (n) => n.replace(/^@kern[12]\./, '');

/**
 * What is different now from a note.
 * @returns {Generator<void, { letters: { name, kind: 'changed'|'new'|'gone', now: number|null, what: string[] }[], other: { part: string, what: string[] }[] }>}
 *   as compareFonts gives them; `other` with what of that part: the first letters of pairs, the tags of features ('' for lookups of code), the numbers of the line
 */
export const sinceExport = function* (p, note) {
  const letters = []; const seen = new Set(); const masters = mastersOf(p).masters.filter(m => !m.adjust && note.masters?.[m.name]).map(m => m.name);
  for (const [name, i] of going(p)) {
    seen.add(name); yield; const was = Object.hasOwn(note.letters, name) ? note.letters[name] : null;
    if (was === null) { letters.push({ name, kind: 'new', now: i, what: [] }); continue; }
    const [a, b] = [letterPrint(p, i).split(','), String(was).split(',')]; const what = ['drawing', 'width', 'code', 'colour'].filter((_, k) => (a[k] || '') !== (b[k] || ''));
    masters.forEach((m) => { const there = masterGlyph(p, i, m); if ((there.own ? masterPrint(there) : undefined) !== note.masters[m][name]) what.push(`in ${m}`); });
    if (what.length) letters.push({ name, kind: 'changed', now: i, what });
  }
  Object.keys(note.letters).forEach((name) => { if (!seen.has(name)) letters.push({ name, kind: 'gone', now: null, what: [] }); });
  yield; const other = []; const add = (part, what) => { if (what.length) other.push({ part, what }); };
  add('Kerning', [...new Set(unlike(kernOf(p), note.kern).map(groupWord))]); yield; add('Features', unlike(rulesOf(p), note.rules));
  const line = lineOf(p); add('Line spacing', LINE.flatMap((w, k) => (line[k] !== note.line?.[k] ? [`${w} ${note.line?.[k]} → ${line[k]}`] : [])));
  const parts = fontParts(p); for (const k of REST) { yield; if (short(steady(parts[k]())) !== note.rest?.[k]) other.push({ part: k, what: [] }); }
  return { letters, other };
};

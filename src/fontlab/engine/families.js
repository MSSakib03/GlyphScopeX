// Letters that share a shape. ب ت ث پ ٹ are one bowl with other dots; á à ä are one a. The shared
// shape and the dot are each drawn once, and the letters are put together from them, in every
// joining form: redraw the bowl or the dot and every letter follows. Where the marks sit is worked
// out from the ink, and can be moved by hand (meta.built keeps how a letter is made).

import { decompose, replaceGlyphs } from './edits';
import { resolveContours, inkBounds, hasInk, uniName } from './project';
import { metaOf, sourceOf, setSource } from './source';
import { lineHits } from './contourOps';
import { inkChanged, shippedContours } from './layerOps';
import { asLines, boundsOfContours, exactBounds, pointInPolygon, signedArea } from './outline';
import { formOf } from './ownForms';
import { addNamed, formsOf, joiningType, madeFrom, makeJoiningForms } from './joining';
import { scriptOf } from './scripts';
import { NUKTA, SPACING, drawnMark, letterOf, markStyle, placeOf, spotFor } from './accentSpots';
import { strokeWeight } from './stems';
import { leanOf } from './anchors';
import { GLYPH_NAME_RULE, validGlyphName } from './kerning';
import { masterDrawnOut, masterProjects, mastersOf, setMasterGlyph, withoutOwnDrawings } from './masters';
import { drawnInMasters } from './generators';
import { toolUnderDesigns } from './designs';

const r = Math.round;

/** Arabic, Persian, Urdu, Pashto and Sindhi: the shapes that letters share, each a character of its own. */
const SHAPES = {
  beh: 0x066E, noon: 0x06BA, yeh: 0x0649, hah: 0x062D, dal: 0x062F, reh: 0x0631, seen: 0x0633, sad: 0x0635, tah: 0x0637,
  ain: 0x0639, feh: 0x06A1, qaf: 0x066F, kaf: 0x06A9, alef: 0x0627, waw: 0x0648, heh: 0x0647, goal: 0x06C1, barree: 0x06D2, gaf: 0x06AF, lam: 0x0644, arabkaf: 0x0643, meem: 0x0645, knotted: 0x06BE,
};
/** The first and middle forms of these are written with another shape. */
const NARROW = { noon: 'beh', yeh: 'beh', qaf: 'feh' };
/**
 * letter → [shape, mark, how many, where] and, when its first and middle forms differ, [mark, how many, where, a second mark];
 * then how the marks are grouped (true: one over the other, 'down' and 'up': three with the point down or up, 'row': side by side, 'diamond': four)
 * and a second mark [mark, how many, where, grouped]; on the side of the first one it stands outside that
 */
const LETTERS = {
  0x0628: ['beh', 'dot', 1, 'below'], 0x062A: ['beh', 'dot', 2, 'above'], 0x062B: ['beh', 'dot', 3, 'above'], 0x067E: ['beh', 'dot', 3, 'below'], 0x0679: ['beh', 'tah', 1, 'above'],
  0x067A: ['beh', 'dot', 2, 'above', null, true], 0x067B: ['beh', 'dot', 2, 'below', null, true], 0x067F: ['beh', 'dot', 4, 'above'], 0x0680: ['beh', 'dot', 4, 'below'],
  0x0646: ['noon', 'dot', 1, 'above'], 0x06BB: ['noon', 'tah', 1, 'above'], 0x06BA: ['noon', null, 0, 'above'],
  0x064A: ['yeh', 'dot', 2, 'below'], 0x06CC: ['yeh', null, 0, 'below', ['dot', 2, 'below']], 0x0649: ['yeh', null, 0, 'below'], 0x0626: ['yeh', 'hamza', 1, 'above'], 0x06D0: ['yeh', 'dot', 2, 'below', null, true],
  0x062C: ['hah', 'dot', 1, 'in', ['dot', 1, 'below']], 0x062E: ['hah', 'dot', 1, 'above'], 0x0686: ['hah', 'dot', 3, 'in', ['dot', 3, 'below']], 0x0685: ['hah', 'dot', 3, 'above'], 0x0681: ['hah', 'hamza', 1, 'above'],
  0x0630: ['dal', 'dot', 1, 'above'], 0x0688: ['dal', 'tah', 1, 'above'],
  0x0632: ['reh', 'dot', 1, 'above'], 0x0698: ['reh', 'dot', 3, 'above'], 0x0691: ['reh', 'tah', 1, 'above'],
  0x0634: ['seen', 'dot', 3, 'above'], 0x0636: ['sad', 'dot', 1, 'above'], 0x0638: ['tah', 'dot', 1, 'above'], 0x063A: ['ain', 'dot', 1, 'above'],
  0x0641: ['feh', 'dot', 1, 'above'], 0x06A4: ['feh', 'dot', 3, 'above'], 0x0642: ['qaf', 'dot', 2, 'above'],
  0x06AF: ['kaf', 'bar', 1, 'on'], 0x06AD: ['kaf', 'dot', 3, 'above'],
  0x0623: ['alef', 'hamza', 1, 'above'], 0x0625: ['alef', 'hamzabelow', 1, 'below'], 0x0622: ['alef', 'madda', 1, 'above'],
  // Pashto and Sindhi
  0x067C: ['beh', 'dot', 2, 'above', null, false, ['ring', 1, 'touch']], 0x067D: ['beh', 'dot', 3, 'above', null, 'down'], 0x06BC: ['noon', 'dot', 1, 'above', null, false, ['ring', 1, 'touch']],
  0x0683: ['hah', 'dot', 2, 'in', ['dot', 2, 'below']], 0x0684: ['hah', 'dot', 2, 'in', ['dot', 2, 'below'], true], 0x0687: ['hah', 'dot', 4, 'in', ['dot', 4, 'below']],
  0x0689: ['dal', 'ring', 1, 'touch'], 0x068A: ['dal', 'dot', 1, 'below'], 0x068C: ['dal', 'dot', 2, 'above'], 0x068D: ['dal', 'dot', 2, 'below'], 0x068F: ['dal', 'dot', 3, 'above', null, 'down'],
  0x0693: ['reh', 'ring', 1, 'touch'], 0x0696: ['reh', 'dot', 1, 'above', null, false, ['dot', 1, 'below']], 0x0699: ['reh', 'dot', 4, 'above'], 0x069A: ['seen', 'dot', 1, 'above', null, false, ['dot', 1, 'below']],
  0x06A6: ['feh', 'dot', 4, 'above'], 0x06AB: ['kaf', 'ring', 1, 'arm'], 0x06B1: ['gaf', 'dot', 2, 'above'], 0x06B3: ['gaf', 'dot', 2, 'below', null, true],
  0x0624: ['waw', 'hamza', 1, 'above'], 0x0629: ['heh', 'dot', 2, 'above'], 0x06C0: ['heh', 'hamza', 1, 'above'], 0x06C2: ['goal', 'hamza', 1, 'above'], 0x06C3: ['goal', 'dot', 2, 'above'], 0x06D3: ['barree', 'hamza', 1, 'above'],
  // the other letters that Unicode's ArabicShaping.txt describes as one of these shapes with dots, a v, a ring, a small tah and so on
  0x063B: ['kaf', 'dot', 2, 'above'], 0x063C: ['kaf', 'dot', 3, 'below'], 0x0762: ['kaf', 'dot', 1, 'above'], 0x0763: ['kaf', 'dot', 3, 'above'], 0x0764: ['kaf', 'dot', 3, 'below', null, 'up'], 0x088D: ['kaf', 'dot', 2, 'below', null, true], 0x08C2: ['kaf', 'vee', 1, 'above'],
  0x063D: ['yeh', 'caret', 1, 'above', ['caret', 1, 'above', ['dot', 2, 'below']]], 0x063E: ['yeh', 'dot', 2, 'above', ['dot', 2, 'above', ['dot', 2, 'below']]], 0x063F: ['yeh', 'dot', 3, 'above', ['dot', 3, 'above', ['dot', 2, 'below']]], 0x06CE: ['yeh', 'vee', 1, 'above', ['vee', 1, 'above', ['dot', 2, 'below']]], 0x06D1: ['yeh', 'dot', 3, 'below'], 0x08A8: ['yeh', 'dot', 2, 'below', null, false, ['hamza', 1, 'above']], 0x08A9: ['yeh', 'dot', 2, 'below', null, false, ['dot', 1, 'above']], 0x10EC7: ['yeh', 'dot', 4, 'below'],
  0x0671: ['alef', 'wasla', 1, 'above'], 0x087A: ['alef', 'dot', 1, 'above'],
  0x0682: ['hah', 'dot', 2, 'above', null, true], 0x06BF: ['hah', 'dot', 3, 'in', ['dot', 3, 'below'], false, ['dot', 1, 'above']], 0x0757: ['hah', 'dot', 2, 'above'], 0x0758: ['hah', 'dot', 3, 'in', ['dot', 3, 'below'], 'up'], 0x076E: ['hah', 'tah', 1, 'in', ['tah', 1, 'below']], 0x076F: ['hah', 'dot', 2, 'in', ['dot', 2, 'below'], false, ['tah', 1, 'below']], 0x0772: ['hah', 'tah', 1, 'above'], 0x088A: ['hah', 'caret', 1, 'in', ['caret', 1, 'below']], 0x08A2: ['hah', 'dot', 1, 'in', ['dot', 1, 'below'], false, ['dot', 2, 'above']], 0x08C1: ['hah', 'dot', 3, 'in', ['dot', 3, 'below'], false, ['vee', 1, 'above']], 0x08C5: ['hah', 'dot', 1, 'in', ['dot', 1, 'below'], false, ['dot', 3, 'above']], 0x08C6: ['hah', 'dot', 4, 'in', ['dot', 4, 'below'], 'diamond'],
  0x068B: ['dal', 'dot', 1, 'below', null, false, ['tah', 1, 'above']], 0x068E: ['dal', 'dot', 3, 'above'], 0x0690: ['dal', 'dot', 4, 'above'], 0x06EE: ['dal', 'caret', 1, 'above'], 0x0759: ['dal', 'dot', 2, 'below', null, true, ['tah', 1, 'above']], 0x075A: ['dal', 'caret', 1, 'below'], 0x08AE: ['dal', 'dot', 3, 'below'], 0x10EC2: ['dal', 'dot', 2, 'below', null, true],
  0x0692: ['reh', 'vee', 1, 'above'], 0x0694: ['reh', 'dot', 1, 'below'], 0x0695: ['reh', 'vee', 1, 'below'], 0x0697: ['reh', 'dot', 2, 'above'], 0x06EF: ['reh', 'caret', 1, 'above'], 0x075B: ['reh', 'cross', 1, 'on'], 0x076B: ['reh', 'dot', 2, 'above', null, true], 0x076C: ['reh', 'hamza', 1, 'above'], 0x0771: ['reh', 'dot', 2, 'above', null, false, ['tah', 1, 'above']], 0x08B2: ['reh', 'dot', 1, 'above', null, false, ['caret', 1, 'above']],
  0x069B: ['seen', 'dot', 3, 'below'], 0x069C: ['seen', 'dot', 3, 'below', null, false, ['dot', 3, 'above']], 0x06FA: ['seen', 'dot', 1, 'below', null, false, ['dot', 3, 'above']], 0x075C: ['seen', 'dot', 4, 'above'], 0x076D: ['seen', 'dot', 2, 'above', null, true], 0x0770: ['seen', 'dot', 2, 'above', null, false, ['tah', 1, 'above']], 0x077E: ['seen', 'caret', 1, 'above'],
  0x069D: ['sad', 'dot', 2, 'below'], 0x069E: ['sad', 'dot', 3, 'above'], 0x06FB: ['sad', 'dot', 1, 'below', null, false, ['dot', 1, 'above']], 0x08AF: ['sad', 'dot', 3, 'below'],
  0x069F: ['tah', 'dot', 3, 'above'], 0x088B: ['tah', 'dot', 1, 'below'], 0x088C: ['tah', 'dot', 3, 'below'], 0x08A3: ['tah', 'dot', 2, 'above'], 0x10EC3: ['tah', 'dot', 2, 'below', null, true],
  0x06A0: ['ain', 'dot', 3, 'above'], 0x06FC: ['ain', 'dot', 1, 'below', null, false, ['dot', 1, 'above']], 0x075D: ['ain', 'dot', 2, 'above'], 0x075E: ['ain', 'dot', 3, 'above', null, 'down'], 0x075F: ['ain', 'dot', 2, 'above', null, true], 0x08B3: ['ain', 'dot', 3, 'below'], 0x08C3: ['ain', 'dot', 4, 'above', null, 'diamond'],
  0x06A2: ['feh', 'dot', 1, 'below'], 0x06A3: ['feh', 'dot', 1, 'above', null, false, ['dot', 1, 'below']], 0x06A5: ['feh', 'dot', 3, 'below'], 0x0760: ['feh', 'dot', 2, 'below'], 0x0761: ['feh', 'dot', 3, 'below', null, 'up'], 0x08A4: ['feh', 'dot', 1, 'below', null, false, ['dot', 3, 'above']], 0x08BB: ['feh', null, 0, 'below', ['dot', 1, 'below']],
  0x06A7: ['qaf', 'dot', 1, 'above'], 0x06A8: ['qaf', 'dot', 3, 'above'], 0x08A5: ['qaf', 'dot', 2, 'above', null, false, ['dot', 1, 'below']], 0x08B5: ['qaf', 'dot', 1, 'below'], 0x08BC: ['qaf', null, 0, 'above', ['dot', 1, 'above']], 0x08C4: ['qaf', 'dot', 3, 'above', ['dot', 1, 'above', ['dot', 3, 'above']]],
  0x06AC: ['arabkaf', 'dot', 1, 'above'], 0x06AE: ['arabkaf', 'dot', 3, 'below'], 0x077F: ['arabkaf', 'dot', 2, 'above'], 0x08B4: ['arabkaf', 'dot', 1, 'below'], 0x10EC4: ['arabkaf', 'dot', 2, 'below', null, true],
  0x06B0: ['gaf', 'ring', 1, 'arm'], 0x06B2: ['gaf', 'dot', 2, 'below'], 0x06B4: ['gaf', 'dot', 3, 'above'],
  0x06B5: ['lam', 'vee', 1, 'above'], 0x06B6: ['lam', 'dot', 1, 'above'], 0x06B7: ['lam', 'dot', 3, 'above'], 0x06B8: ['lam', 'dot', 3, 'below'], 0x076A: ['lam', 'cross', 1, 'on'], 0x08C7: ['lam', 'tah', 1, 'above'],
  0x06B9: ['noon', 'dot', 1, 'above', null, false, ['dot', 1, 'below']], 0x06BD: ['noon', 'dot', 3, 'above', ['dot', 3, 'below']], 0x0767: ['noon', 'dot', 1, 'above', null, false, ['dot', 2, 'below']], 0x0768: ['noon', 'dot', 1, 'above', null, false, ['tah', 1, 'above']], 0x0769: ['noon', 'dot', 1, 'above', null, false, ['vee', 1, 'above']], 0x0889: ['noon', 'caret', 1, 'above'], 0x08BD: ['noon', null, 0, 'above', ['dot', 1, 'above']],
  0x06C4: ['waw', 'ring', 1, 'touch'], 0x06C6: ['waw', 'vee', 1, 'above'], 0x06C7: ['waw', 'damma', 1, 'above'], 0x06C8: ['waw', 'alefabove', 1, 'above'], 0x06C9: ['waw', 'caret', 1, 'above'], 0x06CA: ['waw', 'dot', 2, 'above'], 0x06CB: ['waw', 'dot', 3, 'above'], 0x06CF: ['waw', 'dot', 1, 'above'], 0x08AB: ['waw', 'dot', 1, 'in'],
  0x06FF: ['knotted', 'caret', 1, 'above'],
  0x0750: ['beh', 'dot', 3, 'below', null, 'row'], 0x0751: ['beh', 'dot', 1, 'below', null, false, ['dot', 3, 'above']], 0x0752: ['beh', 'dot', 3, 'below', null, 'up'], 0x0753: ['beh', 'dot', 3, 'below', null, 'up', ['dot', 2, 'above']], 0x0754: ['beh', 'dot', 2, 'below', null, false, ['dot', 1, 'above']], 0x0755: ['beh', 'caret', 1, 'below'], 0x0756: ['beh', 'vee', 1, 'above'], 0x08A0: ['beh', 'vee', 1, 'below'], 0x08A1: ['beh', 'dot', 1, 'below', null, false, ['hamza', 1, 'above']], 0x08BE: ['beh', 'dot', 3, 'below', null, false, ['vee', 1, 'above']], 0x08BF: ['beh', 'dot', 2, 'above', null, false, ['vee', 1, 'above']], 0x08C0: ['beh', 'tah', 1, 'above', null, false, ['vee', 1, 'above']],
  0x0765: ['meem', 'dot', 1, 'above'], 0x0766: ['meem', 'dot', 1, 'below'], 0x08A7: ['meem', 'dot', 3, 'above'],
};
/** The marks: each one glyph, drawn once. `from` is the letter a missing mark can start from, small. */
export const MARKS = {
  dot: { name: 'dot.nuqta', label: 'Dot (nuqta)', char: '◆' }, tah: { name: 'smalltah.mark', label: 'Small tah', char: 'ط', from: 0x0637, size: 0.42 },
  hamza: { cp: 0x0654, label: 'Hamza', char: 'ء', from: 0x0621, size: 0.6 }, hamzabelow: { cp: 0x0655, label: 'Hamza below', char: 'ء', from: 0x0621, size: 0.6 },
  madda: { cp: 0x0653, label: 'Madda', char: '~' }, bar: { name: 'gafbar.mark', label: 'Stroke of گ', char: '⟋' },
  ring: { name: 'ring.mark', label: 'Ring', char: '○' }, vee: { name: 'vee.mark', label: 'Small v', char: '⌄' }, caret: { name: 'caret.mark', label: 'Small v turned over', char: '⌃' },
  damma: { cp: 0x064F, label: 'Damma', char: '\u064F' }, alefabove: { cp: 0x0670, label: 'Small alef', char: '\u0670' }, wasla: { name: 'wasla.mark', label: 'Wasla', char: 'ٱ' }, cross: { name: 'cross.mark', label: 'Stroke through a letter', char: '⁄' },
};
/** Letters built by setting a sign beside another letter, and those Unicode does not take apart. */
const BESIDE = {
  0x0986: [0x0985, 0x09BE, 'side'], 0x09B0: [0x09AC, 0x09BC, 'below'],
  0x0906: [0x0905, 0x093E, 'side'], 0x0913: [0x0905, 0x094B, 'side'], 0x0914: [0x0905, 0x094C, 'side'], 0x0911: [0x0905, 0x0949, 'side'],
  0x0A86: [0x0A85, 0x0ABE, 'side'], 0x0A93: [0x0A85, 0x0ACB, 'side'], 0x0A94: [0x0A85, 0x0ACC, 'side'], 0x0A91: [0x0A85, 0x0AC9, 'side'],
  0x0A06: [0x0A05, 0x0A3E, 'side'], 0x0B06: [0x0B05, 0x0B3E, 'side'],
};
// letters that lose their dot under a mark: i, j and the Ukrainian і
const DOTLESS = { 0x69: 0x131, 0x6A: 0x237, 0x456: 0x131 };

const index = (p) => { const name = new Map(); const cp = new Map(); p.glyphs.forEach((g, i) => { if (g.removed) return; if (!name.has(g.name)) name.set(g.name, i); g.unicodes.forEach(c => { if (!cp.has(c)) cp.set(c, i); }); }); return { name, cp }; };
const inked = (p, gid) => gid !== undefined && hasInk(p, p.glyphs[gid]);

const second = ([mark, n, at, stacked]) => ({ mark, n, at, ...(stacked && { stacked }) });
/** How a character is put together: { base, mark, n, at } in characters, or null for one that is a shape of its own. */
export const recipeOf = (cp) => {
  const a = LETTERS[cp];
  if (a) return { shape: a[0], base: SHAPES[a[0]], mark: a[1], n: a[2], at: a[3], stacked: a[5] || false, narrow: a[4] ? { mark: a[4][0], n: a[4][1], at: a[4][2], ...(a[4][3] && { also: second(a[4][3]) }) } : null, also: a[6] ? second(a[6]) : null };
  if (BESIDE[cp]) return { base: BESIDE[cp][0], markCp: BESIDE[cp][1], n: 1, at: BESIDE[cp][2] };
  const parts = [...String.fromCodePoint(cp).normalize('NFD')];
  if (parts.length < 2 || !/\p{L}/u.test(parts[0]) || (cp >= 0xAC00 && cp <= 0xD7A3)) return null;
  const rest = [...parts.slice(0, -1).join('').normalize('NFC')]; const mark = drawnMark(cp, parts[parts.length - 1].codePointAt(0));
  if (rest.length !== 1 || !/\p{M}/u.test(parts[parts.length - 1])) return null;
  const base = rest[0].codePointAt(0); const at = placeOf(base, mark);
  return { base: (at === 'above' && DOTLESS[base]) || base, markCp: mark, n: 1, at };
};

/**
 * The families of a script among the characters `want` (the font's own when left out): one row
 * for each shared shape, with the letters made from it.
 * @returns {{ base: number, gid: number|undefined, drawn: boolean, letters: { cp, gid, how }[] }[]}
 */
export const familiesOf = (p, script, want = null) => {
  const at = index(p); const rows = new Map();
  const list = want || [...at.cp.keys()];
  list.filter(cp => scriptOf(cp) === script).sort((a, b) => a - b).forEach((cp) => {
    const how = recipeOf(cp);
    if (!how || how.base === cp) return;
    if (!rows.has(how.base)) rows.set(how.base, []);
    rows.get(how.base).push({ cp, gid: at.cp.get(cp), how });
  });
  // the shape under other letters' first and middle forms is needed too
  [...rows.values()].flat().forEach(({ how }) => { const n = SHAPES[NARROW[how.shape]]; if (n && !rows.has(n)) rows.set(n, []); });
  const order = Object.values(SHAPES);
  return [...rows].map(([base, letters]) => ({ base, gid: at.cp.get(base), drawn: inked(p, at.cp.get(base)), letters }))
    .sort((a, b) => (order.indexOf(a.base) - order.indexOf(b.base)) || a.base - b.base);
};

/** Arabic letters of other languages that a font's shapes could give, not in the font yet. */
export const moreLetters = (p) => { const at = index(p).cp; return Object.keys(LETTERS).map(Number).filter(cp => !at.has(cp)); };

// ---------------------------------------------------------------------------
// The marks
// ---------------------------------------------------------------------------

const markKey = (how) => (how.mark ? MARKS[how.mark] : null);
const findMark = (at, how) => {
  const m = markKey(how);
  if (m) return m.name ? at.name.get(m.name) : at.cp.get(m.cp);
  return at.cp.get(how.markCp) ?? at.cp.get(SPACING[how.markCp]);
};
/** A mark's name for a sentence. */
export const markLabel = (how) => markKey(how)?.label || String.fromCodePoint(0x25CC, how.markCp);

const DOTS = ['diamond', 'round', 'square'];
/** A dot: a diamond as a pen makes it, a round or a square one. `size` is its height. */
export const dotShape = (shape, size) => {
  const h = r(size / 2); const pt = (x, y, on = true) => ({ x: r(x), y: r(y), on });
  if (shape === 'square') return [[pt(-h, -h), pt(-h, h), pt(h, h), pt(h, -h)]];
  if (shape === 'round') { const k = h * 0.4142; return [[pt(0, h), pt(k, h, false), pt(h * 0.7071, h * 0.7071), pt(h, k, false), pt(h, 0), pt(h, -k, false), pt(h * 0.7071, -h * 0.7071), pt(k, -h, false), pt(0, -h), pt(-k, -h, false), pt(-h * 0.7071, -h * 0.7071), pt(-h, -k, false), pt(-h, 0), pt(-h, k, false), pt(-h * 0.7071, h * 0.7071), pt(-k, h, false)]]; }
  return [[pt(0, h), pt(h, 0), pt(0, -h), pt(-h, 0)]];
};
/** Which of the three shapes the font's dot is, or null for one drawn by hand. */
export const dotKind = (contours) => {
  const b = exactBounds(contours); if (!b || contours.length !== 1) return null; const cx = (b.xMin + b.xMax) / 2; const cy = (b.yMin + b.yMax) / 2;
  return DOTS.find((id) => { const [want] = dotShape(id, b.yMax - b.yMin); return want.length === contours[0].length && want.every((q, i) => Math.abs(q.x + cx - contours[0][i].x) <= 1.5 && Math.abs(q.y + cy - contours[0][i].y) <= 1.5 && !q.on === !contours[0][i].on); }) || null;
};
export { markStyle };
/** About how heavy the font's strokes are, for a dot to go with them. */
const penOf = (p) => { const w = p.glyphs.filter(g => !g.removed && g.contours?.length && g.unicodes.some(cp => scriptOf(cp) === 'Arab' && /\p{L}/u.test(String.fromCodePoint(cp)))).slice(0, 12).map(g => strokeWeight(g.contours)).sort((a, b) => a - b); return w[w.length >> 1] || p.upm * 0.08; };

/** The glyph of a mark, made when the font has none. A new dot is drawn, a small tah or hamza starts from its letter. */
export const ensureMark = (p, key) => {
  const m = MARKS[key]; const at = index(p); let gid = m.name ? at.name.get(m.name) : at.cp.get(m.cp); let q = p;
  if (gid === undefined) ({ project: q, gid } = addNamed(p, { name: m.name || uniName(m.cp), unicodes: m.cp ? [m.cp] : [], advance: m.cp ? 0 : r(p.upm * 0.3) }));
  if (inked(q, gid)) return { project: q, gid };
  const drawn = (pen) => {
    if (key === 'dot') { const size = Math.max(p.upm * 0.07, pen * 1.35); return { contours: dotShape('diamond', size).map(c => c.map(pt => ({ ...pt, x: pt.x + r(p.upm * 0.15) }))), components: [] }; }
    if (key === 'ring') { const size = Math.max(p.upm * 0.12, pen * 2.2); const at15 = (cs) => cs.map(c => c.map(pt => ({ ...pt, x: pt.x + r(p.upm * 0.15) }))); return { contours: [...at15(dotShape('round', size)), ...at15(dotShape('round', size * 0.5)).map(c => [c[0], ...c.slice(1).reverse()])], components: [] }; }
    if (key === 'vee' || key === 'caret') { const t = Math.max(p.upm * 0.03, pen * 0.55); const w = Math.max(p.upm * 0.09, pen * 1.5); const h = w * 1.05; const c = p.upm * 0.15; const turn = key === 'vee' ? 1 : -1; const pts = [[-w, h], [-w + t * 1.2, h], [0, t * 1.1], [w - t * 1.2, h], [w, h], [t * 0.6, 0], [-t * 0.6, 0]].map(([x, y]) => ({ x: r(c + x), y: r(turn > 0 ? y : h - y), on: true })); return { contours: [turn > 0 ? pts : pts.reverse()], components: [] }; }
    return null;
  };
  let fresh = drawn(penOf(p));
  const from = m.from ? at.cp.get(m.from) : undefined;
  if (inked(p, from)) { const b = inkBounds(p, from); fresh = { contours: [], components: [{ glyph: from, a: m.size, b: 0, c: 0, d: m.size, dx: r(-((b.xMin + b.xMax) / 2) * m.size + (m.cp ? 0 : p.upm * 0.15)), dy: 0 }] }; }
  if (!fresh) return { project: q, gid };
  q = replaceGlyphs(q, new Map([[gid, { ...q.glyphs[gid], ...fresh, edited: true }]])); // (one that goes with the pen is as heavy in every master as the letters there)
  return { project: fresh.contours.length ? masterProjects(p).slice(1).reduce((acc, mp, i) => setMasterGlyph(acc, gid, mastersOf(p).masters[i].name, { contours: drawn(penOf(mp)).contours }), q) : q, gid };
};
/** Draw the dot again in another shape or size (without a shape the drawing it has is made larger or smaller); every letter follows. */
export const setDot = (p, o) => toolUnderDesigns(p, d => ({ project: dotSet(d, o) })).project;
const dotSet = (p, { shape, size }) => {
  const { project, gid } = ensureMark(p, 'dot'); const q = dotIn(project, gid, { shape, size }); const old = inkBounds(project, gid); if (!old) return q;
  // in a master with a dot of its own: the same one, as much larger or smaller as its dot was before
  return mastersOf(q).masters.reduce((acc, { name }) => {
    if (!metaOf(project.glyphs[gid]).masters?.[name]) return acc; const own = masterDrawnOut(project, gid, name); const b = own && exactBounds(own.contours); if (!b) return acc; const k = (b.yMax - b.yMin) / ((old.yMax - old.yMin) || 1);
    const there = { ...project, glyphs: project.glyphs.map((x, i) => (i === gid ? { ...x, contours: own.contours, components: [], advance: own.advance } : x)) }; return setMasterGlyph(acc, gid, name, { contours: dotIn(there, gid, { shape, size: size * k }).glyphs[gid].contours, advance: own.advance });
  }, q);
};
const dotIn = (project, gid, { shape, size }) => {
  const g = project.glyphs[gid];
  if (!shape) {
    const cs = resolveContours(project, gid); const b = exactBounds(cs); if (!b || b.yMax <= b.yMin) return project; const k = size / (b.yMax - b.yMin); const cx = (b.xMin + b.xMax) / 2; const cy = (b.yMin + b.yMax) / 2;
    return replaceGlyphs(project, new Map([[gid, { ...g, contours: cs.map(c => c.map(pt => ({ ...pt, x: r(cx + (pt.x - cx) * k), y: r(cy + (pt.y - cy) * k) }))), components: [], edited: true, instructions: null, vars: null }]]));
  }
  return replaceGlyphs(project, new Map([[gid, { ...g, contours: dotShape(shape, size).map(c => c.map(pt => ({ ...pt, x: pt.x + r(g.advance / 2) }))), components: [], edited: true }]]));
};

// ---------------------------------------------------------------------------
// Where the marks go
// ---------------------------------------------------------------------------

/** Heights at which the ink over a place begins and ends, lowest first. */
const crossings = (contours, x) => lineHits(contours, { x: x + 0.17, y: -1e4 }, { x: x + 0.17, y: 1e4 }).map(h => h.y).sort((a, b) => a - b);

/** Centres of n marks of size w × h, about (0, 0). Three make a triangle that points away from the letter (or down, with 'down'). */
const cluster = (n, w, h, gap, at, stacked) => {
  const s = (w + gap) / 2; const v = (h + gap) / 2; const away = stacked === 'up' || (at === 'above' && stacked !== 'down') ? 1 : -1;
  if (stacked === 'row') return Array.from({ length: n }, (_, i) => [(i - (n - 1) / 2) * s * 2, 0]); if (stacked === 'diamond' && n === 4) return [[0, v * 2], [-s, 0], [s, 0], [0, -v * 2]];
  if (n === 2) return stacked ? [[0, v], [0, -v]] : [[-s, 0], [s, 0]];
  if (n === 3) return [[-s, -v * away], [s, -v * away], [0, v * away]];
  if (n === 4) return [[-s, v], [s, v], [-s, -v], [s, -v]];
  return [[0, 0]];
};

/** The places with a rule of their own in Arabic and in projects from before accentSpots.js. */
const OLD_PLACES = new Set(['above', 'below', 'foot', 'touch', 'horn', 'arm']);
const MARK_NAMES = new Set(Object.values(MARKS).map(m => m.name).filter(Boolean));
/** Arabic letters carry their dots in the bowl or over it, and an Indic nukta fits in beside the foot; every other letter takes a mark as accentSpots.js says. */
const inBowl = (p, built, at) => p.glyphs[at.name.get(built.mark)]?.unicodes.some(cp => NUKTA.has(cp)) || [built.base, built.base.split('.')[0], built.mark].some(n => MARK_NAMES.has(n) || p.glyphs[at.name.get(n)]?.unicodes.some(cp => scriptOf(cp) === 'Arab'));
/** The marks after the first one, each a second mark of the one before it: { mark, n, at, also }. */
const laterMarks = (built) => { const out = []; for (let m = built.also; m; m = m.also) out.push(m); return out; };
const glyphsOf = (built) => [built.base, built.mark, built.ref, ...laterMarks(built).map(m => m.mark)];
/** A letter with three marks or more: the last one is set as a second one is, and clears each of those before it. */
const layoutMany = (p, built, at, marks) => {
  const last = marks[marks.length - 1]; const before = marks.slice(0, -1).reduceRight((also, m) => ({ ...m, also }), null);
  const one = layoutBuilt(p, { ...built, also: before }, at); const two = one && layoutBuilt(p, { ...built, ...last, also: null, stacked: last.stacked || false }, at); if (!two) return null;
  const inkOf = (cs) => exactBounds(cs.flatMap(c => resolveContours(p, c.glyph).map(l => l.map(q => ({ ...q, x: q.x + c.dx, y: q.y + c.dy }))))); const mine = two.components.slice(1); const z = inkOf(mine); const gap = p.upm * 0.1 * markStyle(p).gap * 0.6; let up = 0; let k = 1;
  const boxes = [built, ...marks.slice(0, -1)].map(({ n }) => { const b = inkOf(one.components.slice(k, k + n)); k += n; return b; }).filter(Boolean);
  if (z && ['above', 'below'].includes(last.at)) boxes.sort((a, b) => (last.at === 'above' ? a.yMin - b.yMin : b.yMax - a.yMax)).forEach((a) => { if (a.xMin < z.xMax && z.xMin < a.xMax && a.yMin < z.yMax + up + gap && z.yMin + up < a.yMax + gap) up = last.at === 'above' ? a.yMax + gap - z.yMin : a.yMin - gap - z.yMax; });
  const tan = up ? leanOf(p) : 0; return { ...one, components: [...one.components, ...mine.map(c => ({ ...c, dx: r(c.dx + tan * up), dy: r(c.dy + up) }))] };
};
/** How far two marks move, up or down, to stand one over the other in the opening of a bowl (the first under the second), or null where they don't fit. */
const bowlWith = (p, base, a, z, gap) => {
  const l = crossings(resolveContours(p, base), (a.xMin + a.xMax) / 2); const mid = (a.yMin + a.yMax) / 2; const i = l.findIndex((y, k) => k % 2 === 1 && y < mid && l[k + 1] > mid); if (i < 0) return null;
  const [lo, hi] = [l[i], l[i + 1]]; const tall = a.yMax - a.yMin + z.yMax - z.yMin; const free = (hi - lo - tall) / 3; if (free < gap) return null; return [lo + free - a.yMin, lo + free * 2 + (a.yMax - a.yMin) - z.yMin];
};
/**
 * The components of a letter from its base and mark.
 * @param {{ base, mark, n, at, stacked, over, also, dx, dy, ref, ink }} built glyph names and places; `also` is a second mark { mark, n, at }, which can have an `also` of its own;
 *   `ink`: placed by accentSpots.js. A mark moved by hand before there was that (dx, dy without ink) is still counted from where it stood then.
 * @returns {{ components, advance }|null}
 */
export const layoutBuilt = (p, built, at = index(p)) => {
  const b = at.name.get(built.base); if (b === undefined || !inked(p, b)) return null;
  const part = (glyph, dx = 0, dy = 0) => ({ glyph, a: 1, b: 0, c: 0, d: 1, dx: r(dx), dy: r(dy) });
  const advance = p.glyphs[b].advance; const base = [part(b)];
  if (!built.n || !built.mark) return { components: base, advance };
  if (built.also?.also) return layoutMany(p, built, at, laterMarks(built));
  if (built.also) {
    const one = layoutBuilt(p, { ...built, also: null }, at); const two = one && layoutBuilt(p, { ...built, ...built.also, also: null, stacked: built.also.stacked || false }, at); if (!two) return null;
    // on the side of the first mark it stands outside that (ݰ: two dots, and a small tah over them)
    const marks = two.components.slice(1); const inkOf = (cs) => exactBounds(cs.flatMap(c => resolveContours(p, c.glyph).map(l => l.map(q => ({ ...q, x: q.x + c.dx, y: q.y + c.dy }))))); const [a, z] = [inkOf(one.components.slice(1)), inkOf(marks)]; const gap = p.upm * 0.1 * markStyle(p).gap * 0.6; let up = 0;
    // (ݯ: a tah under two dots that stand in the bowl goes in with them where there is room)
    const inside = a && z && built.at === 'in' && built.also.at === 'below' && bowlWith(p, b, a, z, gap * 0.25); if (inside) return { ...one, components: [one.components[0], ...one.components.slice(1).map(c => ({ ...c, dy: r(c.dy + inside[0]) })), ...marks.map(c => ({ ...c, dy: r(c.dy + inside[1]) }))] };
    if (a && z && a.xMin < z.xMax && z.xMin < a.xMax && a.yMin < z.yMax + gap && z.yMin < a.yMax + gap) up = built.also.at === 'above' ? Math.max(0, a.yMax + gap - z.yMin) : built.also.at === 'below' ? Math.min(0, a.yMin - gap - z.yMax) : 0;
    // (ݨ, ݩ: the dot stands in the bowl of noon, and what is over it clears the rim)
    if (up && built.also.at === 'above' && built.at === 'above') { const rim = exactBounds(resolveContours(p, b)).yMax; if (z.yMin + up < rim + gap) up = rim + gap - z.yMin; } const tan = up ? leanOf(p) : 0;
    return { ...one, components: [...one.components, ...(up ? marks.map(c => ({ ...c, dx: r(c.dx + tan * up), dy: r(c.dy + up) })) : marks)] };
  }
  const m = at.name.get(built.mark); if (m === undefined || !inked(p, m)) return null;
  const nx = built.dx || 0; const ny = built.dy || 0; const bowl = inBowl(p, built, at);
  // in a font that leans the dots are set on the letter stood upright, and lean with it
  const tan = bowl ? leanOf(p) : 0; const upright = (cs) => (tan ? cs.map(c => c.map(q => ({ ...q, x: q.x - tan * q.y }))) : cs); const put = (dx, dy) => part(m, dx + tan * dy + nx, dy + ny);
  const cs = upright(resolveContours(p, b)); const bb = exactBounds(cs); const mb = tan ? exactBounds(upright(resolveContours(p, m))) : inkBounds(p, m);
  if (built.at === 'side') return { components: [...base, part(m, advance + nx, ny)], advance: advance + p.glyphs[m].advance + nx };
  // a stroke drawn over the shape itself keeps its place on it, from the shape's top left
  if (built.at === 'on') { const o = built.ref ? exactBounds(upright(resolveContours(p, at.name.get(built.ref) ?? b))) : bb; return { components: [...base, put(bb.xMin - (o || bb).xMin, bb.yMax - (o || bb).yMax)], advance }; }
  const old = ((nx || ny) && !built.ink) || bowl;
  if (built.n === 1 && built.at !== 'in' && !(old && OLD_PLACES.has(built.at))) {
    const s = spotFor(p, { whole: cs, letter: letterOf(p, b, cs, at.cp), advance, mark: resolveContours(p, m), at: built.at });
    return s && { components: [part(b, s.by), part(m, s.dx + nx, s.dy + ny)], advance: s.advance };
  }
  const w = mb.xMax - mb.xMin; const h = mb.yMax - mb.yMin; const style = markStyle(p);
  const clear = p.upm * 0.1 * style.gap; const lap = p.upm * 0.01; const at0 = (x, y) => put(x - (mb.xMin + mb.xMax) / 2, y - (mb.yMin + mb.yMax) / 2);
  const across = (y) => lineHits(cs, { x: -1e4, y: y + 0.17 }, { x: 1e4, y: y + 0.17 }).map(q => q.x);
  if (built.at === 'horn') return { components: [...base, at0(bb.xMax + w * 0.2, bb.yMax)], advance };
  if (built.at === 'foot') { // hangs from the right foot
    const xs = across(bb.yMin + (bb.yMax - bb.yMin) * 0.04); const right = xs.length ? Math.max(...xs) : bb.xMax; const low = crossings(cs, right - Math.min(w, right - bb.xMin) * 0.3)[0] ?? bb.yMin;
    return { components: [...base, at0(right - w / 2, low + lap - h / 2)], advance };
  }
  if (built.at === 'arm') { // ګ ڰ: hangs from the under side of the arm of kaf, near its end (under the bar of gaf, not on it)
    const top = cs.flat().reduce((m1, q) => (q.y > m1.y ? q : m1)); const x = top.x - w * 0.75; const low = crossings(cs, x).filter(y => y > bb.yMin + (bb.yMax - bb.yMin) * 0.5)[0]; if (low !== undefined) return { components: [...base, at0(x, low + lap - h / 2)], advance };
  }
  if (built.at === 'touch' || built.at === 'arm') { const x = (bb.xMin + bb.xMax) / 2; return { components: [...base, at0(x, (crossings(cs, x)[0] ?? bb.yMin) + lap - h / 2)], advance }; }
  const spots = cluster(built.n, w, h, w * style.between, built.at, built.stacked);
  const half = Math.max(...spots.map(s => Math.abs(s[0]))) + w / 2; const tall = Math.max(...spots.map(s => Math.abs(s[1]))) + h / 2;
  // over the head of the letter, or the middle of a bowl
  let cx = (bb.xMin + bb.xMax) / 2;
  if (built.over === 'head') { const line = bb.yMax - (bb.yMax - bb.yMin) * 0.25; const xs = lineHits(cs, { x: -1e4, y: line + 0.17 }, { x: 1e4, y: line + 0.17 }).map(q => q.x); if (xs.length) cx = (Math.min(...xs) + Math.max(...xs)) / 2; }
  // the dot of ظ stands beside the upright stroke, over the loop at its right
  if (built.over === 'loop') { const xs = across(bb.yMax - (bb.yMax - bb.yMin) * 0.25); const from = xs.length ? Math.max(...xs) : bb.xMin; if (bb.xMax - from > w) cx = Math.max((from + bb.xMax) / 2, from + clear * 0.6 + half); }
  const ys = !old ? [] : [-1, -0.5, 0, 0.5, 1].map(k => crossings(cs, cx + k * half * 0.98)).filter(l => l.length);
  let cy;
  if (built.at === 'above') {
    const floor = ys.length ? Math.max(...ys.map(l => l[l.length - 1])) : bb.yMax; cy = floor + clear + tall; const deep = bb.yMax - floor;
    // (ڻ: a tah that the deep bowl of noon would swallow stands over the rim; a dot stays in it)
    if (!built.over && built.n === 1 && built.mark !== MARKS.dot.name && tall * 2 > deep * 0.5 && tall * 2 < deep) cy = bb.yMax + clear * 0.6 + tall;
  }
  else if (built.at === 'below') cy = (ys.length ? Math.min(...ys.map(l => l[0])) : bb.yMin) - clear - tall;
  else { // inside: the widest opening over the middle
    const l = crossings(cs, cx); let best = null; for (let i = 1; i + 1 < l.length; i += 2) if (!best || l[i + 1] - l[i] > best[1] - best[0]) best = [l[i], l[i + 1]];
    // or under a roof with nothing below it (dalet)
    if (!(best && best[1] - best[0] > tall * 2) && l.length && l[0] - bb.yMin > tall * 2) best = [bb.yMin, l[0]];
    cy = best && best[1] - best[0] > tall * 2 ? (best[0] + best[1]) / 2 : bb.yMin - clear - tall;
  }
  const mx = (mb.xMin + mb.xMax) / 2; const my = (mb.yMin + mb.yMax) / 2;
  return { components: [...base, ...spots.map(([x, y]) => put(cx + x - mx, cy + y - my))], advance };
};

/**
 * What a letter has of its own, kept in meta.built: the marks' places (dx, dy), and its room: how far all of it stands to the
 * right of where it would (`shift`), and how much wider it is (`wider`). In a Bold or Italic made from a font, and in projects from before the
 * marks were placed as they are now, `off` is how far each mark is from where it would be put. All that is made again keeps it.
 */
const ownKept = ({ dx, dy, shift, wider, off }) => ({ ...(dx ? { dx } : {}), ...(dy ? { dy } : {}), ...(shift ? { shift } : {}), ...(wider ? { wider } : {}), ...(off ? { off } : {}) });
const placeBuilt = (p, built, at) => {
  const lay = layoutBuilt(p, built, at); if (!lay) return null; const { shift = 0, wider = 0 } = built; const off = built.off?.length === lay.components.length - 1 ? built.off : null;
  return { components: shift || off ? lay.components.map((c, i) => { const [x, y] = (i && off?.[i - 1]) || [0, 0]; return { ...c, dx: c.dx + shift + x, dy: c.dy + y }; }) : lay.components, advance: Math.max(0, lay.advance + wider) };
};
/** A glyph that was made of other parts until now: where they stood in the other masters says nothing of the new ones. */
const ownParts = (g) => { if (g.meta?.built || !g.components?.length || !g.meta?.masters) return g; const kept = Object.entries(g.meta.masters).filter(([, m]) => m.contours.length); const { masters: _, ...meta } = g.meta; return { ...g, meta: kept.length ? { ...meta, masters: Object.fromEntries(kept) } : meta }; };
const putBuilt = (p, gid, built, at) => {
  const lay = placeBuilt(p, built, at); if (!lay) return null;
  const g = withoutOwnDrawings(ownParts(p.glyphs[gid])); return { ...g, contours: [], components: lay.components, advance: lay.advance, edited: true, instructions: null, vars: null, meta: { ...(g.meta || {}), built: { ...built } } }; // (a new one each time: followBuilt tells a move by hand from this)
};
/** (made another way now, so "Rebuild from recipes" has nothing to do with it any more) */
const withoutRecipe = (g) => { if (g.meta?.recipe === undefined) return g; const { recipe: _, ...meta } = g.meta; return { ...g, meta }; };
const own = (p, g) => !!g.contours?.length || (!!g.components?.length && !g.meta?.built && !(g.components.length === 1 && g.components.every(c => c.a === 1 && c.d === 1 && !c.dx && !c.dy))); // a plain copy of its letter is only a placeholder

/**
 * Put letters together from their shapes and marks, in every joining form. Letters drawn by hand
 * stay as they are unless `redo` (true, or a set of the glyph names to make again); what is not
 * drawn yet is reported in `waits`.
 * @returns {{ project, built: number, kept: string[], waits: string[] }}
 */
export const buildLetters = (p, cps, { forms = true, redo = false } = {}) => {
  let q = p; const have = index(p).cp; const how = new Map();
  // a letter made from another made letter (ế from ê) comes after it, and brings it along when it is empty
  const want = (cp, asked) => { const h = recipeOf(cp); if (!h || how.has(cp) || (!asked && (h.base === cp || inked(p, have.get(cp))))) return; if (h.base !== cp) want(h.base, cps.includes(h.base)); how.set(cp, h); };
  cps.forEach(cp => want(cp, true));
  const add = (cp) => { if (!index(q).cp.has(cp)) q = addNamed(q, { name: uniName(cp), unicodes: [cp], advance: r(p.upm * 0.6) }).project; };
  const shapes = new Set(); how.forEach((h, cp) => { add(cp); shapes.add(h.base); if (h.shape && NARROW[h.shape] && joiningType(cp) === 'D') shapes.add(SHAPES[NARROW[h.shape]]); });
  shapes.forEach(add);
  const keys = new Set(); how.forEach((h) => { if (h.mark) keys.add(h.mark); if (h.narrow) { keys.add(h.narrow.mark); if (h.narrow.also) keys.add(h.narrow.also.mark); } if (h.also) keys.add(h.also.mark); }); keys.forEach((k) => { q = ensureMark(q, k).project; });
  if (forms) { const join = [...how.keys(), ...shapes].filter(cp => joiningType(cp) !== 'U'); if (join.length) q = makeJoiningForms(q, join).project; }
  const at = index(q); const formed = q; let then = null; const sidesOf = (i) => { const { shift, wider } = roomOf(p, i, then ||= index(p)); return { shift, wider }; }; let built = 0; const grown = q !== p; q = { ...q, glyphs: q.glyphs.slice() }; const kept = []; const waits = new Set();
  how.forEach((h, cp) => {
    const letter = q.glyphs[at.cp.get(cp)].name;
    ['', ...(forms ? formsOf(cp) : [])].forEach((form) => {
      const gid = form ? formOf(formed, at.cp.get(cp), form) : at.name.get(letter); if (gid === undefined) return;
      const slim = form === 'init' || form === 'medi'; const shape = slim && NARROW[h.shape] ? SHAPES[NARROW[h.shape]] : h.base; const use = slim && h.narrow ? { ...h, ...h.narrow } : h;
      const base = q.glyphs[at.cp.get(shape)].name; const baseName = form ? q.glyphs[formOf(formed, at.cp.get(shape), form)]?.name ?? `${base}.${form}` : base;
      if (baseName === q.glyphs[gid].name) return; // the shape itself
      if (own(q, q.glyphs[gid]) && !(redo === true || (redo && redo.has(q.glyphs[gid].name)))) { kept.push(q.glyphs[gid].name); return; }
      const mark = use.n ? findMark(at, use) : undefined; const was = q.glyphs[gid].meta?.built;
      const other = use.also ? findMark(at, use.also) : undefined; const second = use.also && { ...use.also, mark: other === undefined ? null : q.glyphs[other].name };
      const plan = { base: at.name.has(baseName) ? baseName : base, ...(use.n ? { mark: mark === undefined ? null : q.glyphs[mark].name, n: use.n } : {}), at: use.at, ...(use.stacked ? { stacked: use.stacked } : {}), ...(second ? { also: second } : {}), ...(h.shape && !['beh', 'noon', 'yeh'].includes(h.shape) ? { over: h.shape === 'tah' ? 'loop' : 'head' } : {}), ...(use.at === 'on' ? { ref: base } : {}), ...(was && was.at === use.at ? ownKept({ ...was, ...sidesOf(gid) }) : {}), ...(h.shape || (was && was.at === use.at && !was.ink && (was.dx || was.dy)) ? {} : { ink: true }) };
      if (!inked(q, at.name.get(plan.base))) { waits.add(String.fromCodePoint(shape)); return; }
      if (use.n && !inked(q, mark)) { waits.add(markLabel(use)); return; } if (use.also && !inked(q, other)) { waits.add(markLabel(use.also)); return; }
      // a shape that is drawn with this letter (a font often has ى as a copy of ی) takes the drawing over first, or the two would be made of each other
      [at.name.get(plan.base), mark].forEach((i) => { if (i !== undefined && madeFrom(q, i, gid)) q = decompose(q, i); });
      const g = putBuilt(q, gid, plan, at); if (g) { q.glyphs[gid] = withoutRecipe(g); built++; } // at once, for the letters made from this one
    });
  });
  return { project: built || grown ? q : p, built, kept, waits: [...waits] };
};

/** The places where only one mark goes. */
export const ONE_MARK = ['side', 'corner', 'on'];
/** Any letter from any two glyphs: `to` and `base` are characters or glyph names. For shapes no table knows. A letter drawn by hand is only replaced with `redo` (`drawn` says so). */
export const buildOwn = (p, { to, base, mark, n = 1, at: where = 'above', redo = false }) => {
  let q = p; let at = index(q); const find = (t) => at.name.get(t) ?? ([...t].length === 1 ? at.cp.get(t.codePointAt(0)) : undefined);
  const b = find(base); const m = find(mark); if (b === undefined || m === undefined) return { project: p, error: `Not in the font: ${b === undefined ? base : mark}` };
  if (find(to) === undefined) { const one = [...to].length === 1; if (!one && !validGlyphName(to)) return { project: p, error: GLYPH_NAME_RULE }; const made = addNamed(q, one ? { name: uniName(to.codePointAt(0)), unicodes: [to.codePointAt(0)] } : { name: to }); q = made.project; at = index(q); at.name.set(to, made.gid); }
  const gid = find(to); if (madeFrom(q, b, gid) || madeFrom(q, m, gid)) return { project: p, error: 'A letter can’t be built from itself.' };
  if (own(q, q.glyphs[gid]) && !redo) return { project: p, drawn: true, error: `${to} is drawn by hand.` };
  const g = putBuilt(q, gid, { base: q.glyphs[b].name, mark: q.glyphs[m].name, n: ONE_MARK.includes(where) ? 1 : n, at: where, ink: true }, at);
  return g ? { project: replaceGlyphs(q, new Map([[gid, withoutRecipe(g)]])), gid } : { project: p, error: 'Draw both parts first.' };
};

/** Move the marks of a letter by hand; `all` moves them on every letter with marks on the same side of the same shape. */
export const nudgeMarks = (p, gid, dx, dy, { all = false } = {}) => {
  const me = p.glyphs[gid]?.meta?.built; if (!me) return p;
  const at = index(p); const changes = new Map();
  p.glyphs.forEach((g, i) => { const b = g.meta?.built; if (!b || g.removed || !(i === gid || (all && b.base === me.base && b.at === me.at))) return;
    // (they go as far as is asked from where they stand, in a project from before too)
    const to = { ...withRoom(b, roomOf(p, i, at)), dx: r(dx) || undefined, dy: r(dy) || undefined }; const room = roomFor(p, to, g.components.map((c, k) => (k ? { ...c, dx: c.dx + r(dx) - (b.dx || 0), dy: c.dy + r(dy) - (b.dy || 0) } : c)), 0, at); const n = putBuilt(p, i, room ? { ...to, off: room.off } : to, at); if (n) changes.set(i, n); });
  return changes.size ? replaceGlyphs(p, changes) : p;
};
/** How far marks stand off the letters, and from each other, in the whole font. */
export const setMarkStyle = (p, patch) => rebuild(setSource(p, { settings: { ...sourceOf(p).settings, marks: { ...markStyle(p), ...patch } } }), () => true, p);

/** How parts that stand somewhere, and a width, differ from what `built` gives: { shift, wider, off }, as kept in meta.built; null when they are other parts. */
const roomFor = (p, built, components, advance, at) => {
  const lay = layoutBuilt(p, built, at); const parts = lay?.components; if (parts?.length !== components.length || components.some((c, i) => ['glyph', 'a', 'b', 'c', 'd'].some(k => c[k] !== parts[i][k]))) return null;
  const x = components[0].dx - parts[0].dx; const y = components[0].dy - parts[0].dy; const off = components.slice(1).map((c, i) => [c.dx - parts[i + 1].dx - x, c.dy - parts[i + 1].dy - y]);
  return { shift: x, wider: advance - lay.advance, off: off.some(o => o[0] || o[1]) ? off : undefined };
};
/** The room a letter has of its own ({ shift, wider, off }): what it stands off its parts' places. Projects from before that was kept don't tell of it, and there marks can stand elsewhere than they would be put now. */
const roomOf = (p, gid, at) => {
  const g = p.glyphs[gid]; const b = g?.meta?.built; const kept = { shift: b?.shift || 0, wider: b?.wider || 0, off: b?.off }; if (!b || g.contours?.length || !g.components?.length) return kept;
  const room = roomFor(p, b, g.components, g.advance, at); return room ? { ...room, wider: g.advance ? room.wider : kept.wider } : kept;
};
/** A font made from another in one go: its built letters stand as they are now, and from there they follow their parts. */
export const settleBuilt = (p) => {
  if (!p.glyphs.some(g => g.meta?.built && !g.removed)) return p; const at = index(p); let glyphs = null;
  p.glyphs.forEach((g, i) => {
    const b = g.meta?.built; if (!b || g.removed || g.contours?.length || !g.components?.length) return; const room = roomFor(p, b, g.components, g.advance, at); if (!room) return;
    glyphs ||= p.glyphs.slice(); glyphs[i] = { ...g, meta: { ...g.meta, built: { ...b, shift: room.shift || undefined, wider: room.wider || undefined, off: room.off } } };
  });
  return glyphs ? { ...p, glyphs } : p;
};
/** The font with letters made again. `was`: as it was before the change. */
const rebuild = (p, which, was) => {
  const at = index(p); let then = null; const q = { ...p, glyphs: p.glyphs.slice() }; const seen = new Set(); let changed = false;
  const redo = (i) => { // the letter it is made from first: its marks go on what that has become
    const g = q.glyphs[i]; const b = g?.meta?.built; if (!b || seen.has(i) || g.removed || g.contours?.length || !which(b)) return;
    seen.add(i); redo(at.name.get(b.base)); redo(at.name.get(b.mark));
    const n = putBuilt(q, i, was.glyphs[i]?.meta?.built === b ? withRoom(b, roomOf(was, i, then ||= index(was))) : b, at); if (n && (n.advance !== g.advance || JSON.stringify(n.components) !== JSON.stringify(g.components))) { q.glyphs[i] = n; changed = true; }
  };
  p.glyphs.forEach((_, i) => redo(i));
  return changed ? q : p;
};
/**
 * How a built letter whose parts were changed by hand is made from now on: marks that were all moved
 * by the same amount keep that as their place; anything else (a part added, turned, taken away)
 * leaves the letter on its own (null). The letter moved as a whole is no change of its marks.
 * `withRoom`: with what it stands off the places its parts give it, from now on.
 */
const withRoom = (built, { shift, wider, off }) => ((built.shift || 0) === shift && (built.wider || 0) === wider && String(built.off || '') === String(off || '') ? built : { ...built, shift: shift || undefined, wider: wider || undefined, off });
const partsMoved = (was, now, built) => {
  const same = was.length === now.length && now.length > 0 && now.every((c, i) => { const o = was[i]; return c.glyph === o.glyph && c.a === o.a && c.b === o.b && c.c === o.c && c.d === o.d; }); if (!same) return null;
  const by = now.map((c, i) => [c.dx - was[i].dx, c.dy - was[i].dy]); const [bx, by0] = by[0]; const marks = by.slice(1).map(([x, y]) => [x - bx, y - by0]); if (!marks.length) return built;
  const [x, y] = marks[0]; if (marks.some(m => m[0] !== x || m[1] !== y)) return null;
  return x || y ? { ...built, dx: r((built.dx || 0) + x) || undefined, dy: r((built.dy || 0) + y) || undefined } : built;
};
/** Whether the sides of a letter were set in the same step as those of its parts, and it did not only go along with its base (as setSpacing takes it). */
const spacedToo = (prev, next, was, g) => {
  const box = (p, i) => inkBounds(p, i); const by = g.components.map(({ glyph: i }) => { if (prev.glyphs[i] === next.glyphs[i]) return 0; const a = box(prev, i); const b = box(next, i); return a && b && Math.abs(b.xMax - b.xMin - a.xMax + a.xMin) < 0.01 && Math.abs(a.yMin - b.yMin) < 0.01 && Math.abs(a.yMax - b.yMax) < 0.01 ? r(b.xMin - a.xMin) : null; });
  if (by.includes(null) || was.components.length !== g.components.length) return false;
  const [d] = by; const i = g.components[0].glyph; const wide = prev.glyphs[i].advance;
  return g.advance !== (was.advance === wide ? next.glyphs[i].advance : was.advance + d) || g.components.some((c, k) => c.dx !== was.components[k].dx + (k ? d : 0));
};
/** After a change, in every master: letters whose shape or mark was redrawn get their marks set again; one redrawn by hand is on its own, and marks moved by hand stay where they were put, as do side bearings set by hand. */
export const followBuilt = (prev, next) => {
  if (!prev || prev.glyphs === next.glyphs || !next.glyphs.some(g => g.meta?.built && !g.removed)) return next;
  const q = followMain(prev, next); return mastersOf(q).masters.reduce((acc, { name }) => followThere(prev, acc, name), q);
};
const sameOutline = (a, b) => a === b || (a.length === b.length && a.every((c, i) => c.length === b[i].length && c.every((q, k) => { const o = b[i][k]; return q.x === o.x && q.y === o.y && !!q.on === !!o.on && !!q.cubic === !!o.cubic; })));
const samePlaces = (a = [], b = []) => a === b || (a.length === b.length && a.every((c, i) => c.glyph === b[i].glyph && c.dx === b[i].dx && c.dy === b[i].dy));
/**
 * The same in another master, from the drawings there: how a letter is made is told once for the whole font, but where its
 * marks stand and how wide it is are its own there. One that still has the main master's places there (nobody has
 * set it there) is put together anew; any other keeps what it stands off the places its parts gave it there.
 */
const followThere = (prev, next, name) => {
  const views = (p) => { const i = mastersOf(p).all.findIndex(m => m.name === name); return i < 0 ? null : masterProjects(p)[i]; };
  const then = views(prev); const now = views(next); const was = (i) => then?.glyphs[i]; const mine = { ...now, glyphs: now.glyphs.slice() }; const at = index(now); let old = null; let q = next;
  // what is drawn in another way than it was there
  const moved = new Set(); now.glyphs.forEach((g, i) => { const a = was(i); if (a !== g && !g.removed && !(a && a.advance === g.advance && sameOutline(shippedContours(a), shippedContours(g)) && samePlaces(a.components, g.components))) moved.add(i); });
  const asked = new Set(moved); for (let more = true; more;) { more = false; now.glyphs.forEach((g, i) => { if (!moved.has(i) && g.components?.some(c => moved.has(c.glyph))) { moved.add(i); more = true; } }); }
  const style = JSON.stringify(markStyle(prev)) !== JSON.stringify(markStyle(next)); const how = ({ shift, wider, off, ...b }) => JSON.stringify(b); // eslint-disable-line no-unused-vars
  const seen = new Set();
  const redo = (i) => {
    const g = now.glyphs[i]; const b = g?.meta?.built; if (!b || seen.has(i) || g.removed || g.contours?.length || !g.components?.length) return; seen.add(i);
    const parts = glyphsOf(b).map(n => at.name.get(n)).filter(n => n !== undefined); parts.forEach(redo);
    const own = next.glyphs[i].meta?.masters?.[name]; if (own?.other) return; const main = next.glyphs[i]; const before = prev.glyphs[i]; const had = before?.meta?.masters?.[name]; const b0 = before?.meta?.built;
    const bare = (o, x) => !o?.parts || (o.advance === x.advance && x.components?.length === o.parts.length && o.parts.every((c, k) => c.dx === x.components[k].dx && c.dy === x.components[k].dy));
    const touched = parts.some(n => moved.has(n)); const again = style || !b0 || how(b0) !== how(b);
    if (then && !touched && !again && !(!own?.parts && asked.has(i))) return;
    if (own?.parts && (!then || (own !== had && !(touched && !spacedToo(then, now, then.glyphs[i], g))))) return; // set there in this step, or as the font that came as this master has it
    let lay;
    if (!b0 || !then || bare(had, before)) lay = placeBuilt(mine, b, at);
    else { const room = roomFor(then, b0, then.glyphs[i].components, then.glyphs[i].advance, old ||= index(then)); if (!room) return; lay = placeBuilt(mine, { ...b, ...room }, at); }
    if (!lay || (lay.advance === g.advance && samePlaces(lay.components, g.components))) return;
    if (lay.components.length !== main.components?.length) return;
    mine.glyphs[i] = { ...g, components: lay.components, advance: lay.advance }; moved.add(i); q = setMasterGlyph(q, i, name, { contours: [], advance: lay.advance, parts: lay.components });
  };
  now.glyphs.forEach((_, i) => redo(i));
  return q;
};
const followMain = (prev, next) => {
  const changed = new Set(); let loose = null; const byHand = [];
  next.glyphs.forEach((g, i) => {
    const was = prev.glyphs[i]; if (was === g) return;
    if (!was || inkChanged(was, g) || was.components !== g.components || was.advance !== g.advance) changed.add(g.name);
    const free = () => { const { built: _b, ...meta } = g.meta; return { ...g, meta: Object.keys(meta).length ? meta : undefined }; };
    if (g.meta?.built && g.contours?.length) (loose = loose || new Map()).set(i, free());
    else if (g.meta?.built && was?.meta?.built === g.meta.built && (was.components !== g.components || was.advance !== g.advance) && !g.removed) byHand.push([i, was, g, free]);
  });
  // (a change to the whole font moves the parts too: then the marks are only set again)
  const [then, now] = byHand.length ? [index(prev), index(next)] : [];
  byHand.forEach(([i, was, g, free]) => {
    if (next.glyphs.length < prev.glyphs.length || !was.components?.length || !g.components?.length) return;
    const had = roomOf(prev, i, then); let built;
    if (g.components.some(c => changed.has(next.glyphs[c.glyph]?.name))) {
      if (!had.shift && !had.wider && !spacedToo(prev, next, was, g)) return; const lay = layoutBuilt(next, g.meta.built, now); if (!lay) return;
      built = withRoom(g.meta.built, { shift: g.components[0].dx - lay.components[0].dx, wider: g.advance - lay.advance, off: had.off }); if (built === g.meta.built && (had.shift || had.wider)) built = { ...built }; // (told now, so that rebuild doesn't look at how it was)
    } else {
      built = partsMoved(was.components, g.components, g.meta.built);
      built &&= withRoom(built, roomFor(next, built, g.components, g.advance, now) || { ...had, shift: had.shift + g.components[0].dx - was.components[0].dx, wider: had.wider + g.advance - was.advance });
    }
    if (built !== g.meta.built) (loose = loose || new Map()).set(i, built ? { ...g, meta: { ...g.meta, built } } : free());
  });
  let q = loose ? replaceGlyphs(next, loose) : next;
  if (!changed.size) return q;
  for (let i = 0, more = true; more && i < 6; i++) { more = false; q.glyphs.forEach((g) => { if (!changed.has(g.name) && g.components?.some(c => changed.has(q.glyphs[c.glyph]?.name))) { changed.add(g.name); more = true; } }); }
  return rebuild(q, b => glyphsOf(b).some(n => changed.has(n)), prev);
};

// ---------------------------------------------------------------------------
// Taking a drawn letter apart
// ---------------------------------------------------------------------------

/** Contours in groups that touch: those that cross, and those that lie in another's ink (a hole lies in its shape, a dot in the hole does not). */
export const touching = (contours) => {
  const lines = contours.map(asLines); const boxes = contours.map(c => boundsOfContours([c])); const area = contours.map(signedArea); const of = contours.map((_, i) => i);
  const apart = (a, b) => a.xMin > b.xMax || b.xMin > a.xMax || a.yMin > b.yMax || b.yMin > a.yMax;
  const side = (a, b, p) => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
  const cross = (A, B) => A.some((a, i) => { const b = A[(i + 1) % A.length]; return B.some((c, j) => { const d = B[(j + 1) % B.length]; return side(a, b, c) * side(a, b, d) <= 0 && side(c, d, a) * side(c, d, b) <= 0 && !apart(boundsOfContours([[a, b]]), boundsOfContours([[c, d]])); }); });
  const holds = (k, i) => pointInPolygon(lines[i][0].x, lines[i][0].y, lines[k]);
  const hole = contours.map((_, i) => contours.some((__, k) => k !== i && area[k] * area[i] < 0 && Math.abs(area[k]) > Math.abs(area[i]) && holds(k, i)));
  const lies = (i, k) => !hole[k] && holds(k, i) && !contours.some((_, h) => h !== i && h !== k && area[h] * area[k] < 0 && Math.abs(area[h]) < Math.abs(area[k]) && holds(h, i) && holds(k, h));
  contours.forEach((_, i) => contours.forEach((__, k) => {
    if (k <= i || of[i] === of[k] || apart(boxes[i], boxes[k]) || !(cross(lines[i], lines[k]) || lies(i, k) || lies(k, i))) return;
    const [to, from] = [of[i], of[k]]; of.forEach((o, x) => { if (o === from) of[x] = to; });
  }));
  return [...new Set(of)].map(o => contours.filter((_, i) => of[i] === o));
};
/**
 * The shape and the dots of a letter that is drawn already: the biggest piece (all contours that
 * touch, with its holes) is the shape, small loose pieces are its marks, each a list of contours.
 * null when it is one piece.
 */
export const splitLetter = (contours) => {
  const parts = touching(contours.filter(c => c.length > 2)); if (parts.length < 2) return null;
  const area = parts.map(cs => Math.abs(cs.reduce((sum, c) => sum + signedArea(c), 0))); const most = Math.max(...area);
  const marks = parts.filter((_, i) => area[i] < most * 0.35);
  return marks.length ? { shape: parts.filter((_, i) => area[i] >= most * 0.35).flat(), marks } : null;
};
/** Fill an undrawn shape (and the dot) from a letter of its family that is drawn, in every master from the letter there. */
export const shapeFromLetter = (p, cp) => toolUnderDesigns(p, d => shapeCut(d, cp));
const shapeCut = (p, cp) => {
  const how = recipeOf(cp); const at = index(p); const gid = at.cp.get(cp); if (!how || !inked(p, gid)) return { project: p, done: false };
  const cut = splitLetter(resolveContours(p, gid)); if (!cut) return { project: p, done: false };
  let q = p; let b = at.cp.get(how.base); if (b === undefined) ({ project: q, gid: b } = addNamed(q, { name: uniName(how.base), unicodes: [how.base] }));
  if (inked(q, b)) return { project: p, done: false };
  const inMasters = drawnInMasters(p); const cutThere = (mp) => splitLetter(resolveContours(mp, gid));
  q = replaceGlyphs(q, new Map([[b, { ...q.glyphs[b], contours: cut.shape, components: [], advance: p.glyphs[gid].advance, edited: true }]]));
  q = inMasters(q, b, gid, (mp) => { const there = cutThere(mp); return there && { contours: there.shape, advance: mp.glyphs[gid].advance }; });
  if (how.mark === 'dot' && cut.marks.length === how.n && !inked(p, at.name.get(MARKS.dot.name))) {
    const { project, gid: d } = ensureMark(q, 'dot'); const { advance } = project.glyphs[d];
    const centred = (m) => { const mb = exactBounds(m); const dx = r(advance / 2 - (mb.xMin + mb.xMax) / 2); const dy = -r((mb.yMin + mb.yMax) / 2); return m.map(c => c.map(pt => ({ ...pt, x: pt.x + dx, y: pt.y + dy }))); };
    q = replaceGlyphs(project, new Map([[d, { ...withoutOwnDrawings(project.glyphs[d]), contours: centred(cut.marks[0]), components: [] }]]));
    q = inMasters(q, d, gid, (mp) => { const there = cutThere(mp); return there && { contours: centred(there.marks[0]), advance }; });
  }
  return { project: q, done: true };
};

// Ready-made scripts for the Script window and sets of steps for the Actions window: each does one whole job as it stands, and is plain enough to be changed.
// What a script makes it makes only where nothing is drawn yet. They are run on a real font in tests/ready-scripts.test.js.

export const READY_SCRIPTS = [
  { name: 'Digits of one width', code: String.raw`// Every row of digits in the font (0–9, ০–৯, ०–९ …) gets the width of its widest one,
// each drawing in the middle, so that figures stand in columns.
const isDigit = (cp) => /\p{Nd}/u.test(String.fromCodePoint(cp));
const zeroOf = (cp) => { let first = cp; while (isDigit(first - 1)) first--; return cp - (cp - first) % 10; };
let rows = [];
for (const g of font.glyphs()) {
  const zeros = g.unicodes.filter(isDigit).map(zeroOf);
  if (!zeros.length || g.empty) continue;
  // a digit that stands in two rows (Arabic ٣ and Persian ۳) makes them one
  const same = rows.filter(row => row.zeros.some(z => zeros.includes(z)));
  rows = [...rows.filter(row => !same.includes(row)), { zeros: [...zeros, ...same.flatMap(row => row.zeros)], digits: [...same.flatMap(row => row.digits), g] }];
}
for (const { digits: row } of rows) {
  const width = Math.max(...row.map(g => g.width));
  for (const g of row) {
    const ink = Math.round(g.bounds.xMax - g.bounds.xMin);
    const left = Math.round((width - ink) / 2);
    font.setSidebearings(g.name, left, width - ink - left);
  }
  print(row.map(g => g.char).join(''), 'are', width, 'wide');
}` },
  { name: 'Side bearings in steps of 5', code: String.raw`// Rounds both side bearings of every drawn glyph to a multiple of the step. Marks without a width
// (accents, the signs above and below) stay as they are: with a width they would push the text apart.
const step = 5;
const near = (v) => Math.round(v / step) * step;
let n = 0;
for (const g of font.glyphs()) {
  if (g.lsb === null || !g.width || g.components.length) continue;   // glyphs built of parts follow their parts
  if (g.lsb === near(g.lsb) && g.rsb === near(g.rsb)) continue;
  font.setSidebearings(g.name, near(g.lsb), near(g.rsb));
  n++;
}
print(n, 'glyphs changed');` },
  { name: 'Raised figures ⁰–⁹ from the digits', code: String.raw`// Makes ⁰ ¹ ² … ⁹ from the digits, smaller and raised, where they are not drawn yet,
// with the "sups" feature that puts them in the text. Smaller figures have thinner strokes:
// open Actions › Bolder or lighter afterwards to give them some weight back.
const size = 0.6, codes = [0x2070, 0xB9, 0xB2, 0xB3, 0x2074, 0x2075, 0x2076, 0x2077, 0x2078, 0x2079];
let n = 0;
[...'0123456789'].forEach((digit, i) => {
  const from = font.glyph(digit), there = font.glyph(String.fromCodePoint(codes[i]));
  if (!from || from.empty || (there && !there.empty)) return;
  const name = there ? there.name : font.addGlyph(from.name + '.sups', { unicodes: [codes[i]] });
  const up = Math.round(from.bounds.yMax * (1 - size));
  font.setContours(name, font.outline(digit).map(c => c.map(p => ({ ...p, x: p.x * size, y: p.y * size + up }))));
  font.setWidth(name, Math.round(from.width * size));
  font.addRule('sups', [from.name], name);
  n++;
});
print(n, 'raised figures made');` },
  { name: 'Dashes – — − from the hyphen', code: String.raw`// The en dash, the em dash and the minus, as thick and as high as the hyphen, where they are not drawn yet.
const hyphen = font.glyph('-') || font.glyph('‐');
if (!hyphen || hyphen.empty) throw new Error('Draw the hyphen first');
const { yMin, yMax } = hyphen.bounds;
const side = Math.max(0, Math.round(font.upm * 0.04));
for (const [cp, name, width] of [[0x2013, 'endash', font.upm / 2], [0x2014, 'emdash', font.upm], [0x2212, 'minus', font.upm * 0.6]]) {
  const there = font.glyph(String.fromCodePoint(cp));
  if (there && !there.empty) { print(name, 'is drawn already'); continue; }
  const w = Math.round(width), a = side, b = w - side;
  const to = there ? there.name : font.addGlyph(name, { unicodes: [cp] });
  font.setContours(to, [[{ x: a, y: yMin }, { x: a, y: yMax }, { x: b, y: yMax }, { x: b, y: yMin }]]);
  font.setWidth(to, w);
  print(name, 'made,', w, 'wide');
}` },
  { name: 'Closing brackets from the opening ones', code: String.raw`// ) ] } › » as the mirror image of ( [ { ‹ «, where they are not drawn yet.
for (const [open, close] of ['()', '[]', '{}', '‹›', '«»']) {
  const from = font.glyph(open), there = font.glyph(close);
  if (!from || from.empty || (there && !there.empty)) continue;
  const to = there ? there.name : font.addGlyph(null, { unicodes: [close] });
  // turned round and read backwards, so that ink stays ink
  font.setContours(to, font.outline(open).map(c => c.map(p => ({ ...p, x: from.width - p.x })).reverse()));
  font.setWidth(to, from.width);
  print(close, 'made from', open);
}
print('done');` },
  { name: 'Spaces of every width', code: String.raw`// The fixed spaces of typesetting, where the font has none: em, en, thin, hair, a digit, a full stop.
const wide = (ch, other) => (font.glyph(ch) ? font.glyph(ch).width : other);
const em = font.upm;
const spaces = [
  [0x2002, 'enspace', em / 2], [0x2003, 'emspace', em], [0x2004, 'threeperemspace', em / 3],
  [0x2005, 'fourperemspace', em / 4], [0x2006, 'sixperemspace', em / 6], [0x2007, 'figurespace', wide('0', em / 2)],
  [0x2008, 'punctuationspace', wide('.', em / 4)], [0x2009, 'thinspace', em / 5], [0x200A, 'hairspace', em / 12], [0x202F, 'narrownbspace', em / 5],
];
for (const [cp, name, width] of spaces) {
  if (font.glyph(String.fromCodePoint(cp))) continue;
  font.addGlyph(name, { unicodes: [cp], width: Math.round(width) });
  print(name, Math.round(width));
}
print('done');` },
  { name: 'Plain names for glyphs called glyph12', code: String.raw`// Glyphs that came with a number for a name are called by their character: uni0995, u1F600.
let n = 0;
for (const g of font.glyphs()) {
  if (!g.unicodes.length || !/^(glyph|gid|cid|g)_?\d+$/i.test(g.name)) continue;
  const hex = g.unicodes[0].toString(16).toUpperCase();
  const name = hex.length > 4 ? 'u' + hex : 'uni' + hex.padStart(4, '0');
  if (font.names().includes(name)) continue;
  font.rename(g.name, name);
  n++;
}
print(n, 'glyphs renamed');` },
  { name: 'What a text needs that the font lacks', code: String.raw`// Put your own text between the marks. Nothing in the font is changed.
const text = ${'`'}আমার সোনার বাংলা, আমি তোমায় ভালোবাসি। The quick brown fox jumps over the lazy dog. 0123456789${'`'};
const lacks = [], blank = [];
// a letter with its signs counts as there in any of the ways it can be written (য় or য + ়)
for (const part of new Set(text.match(/\P{M}\p{M}*|\p{M}+/gu))) {
  const ways = [part, part.normalize('NFC'), part.normalize('NFD')];
  const way = ways.find(w => [...w].every(ch => font.glyph(ch))) || part;
  for (const ch of way) {
    if (/\p{C}/u.test(ch) || (/\s/.test(ch) && ch !== ' ')) continue;   // joiners and line breaks need no drawing
    const g = font.glyph(ch), list = !g ? lacks : g.empty && ch !== ' ' ? blank : null;
    if (list && !list.includes(ch)) list.push(ch);
  }
}
print('Not in the font:', lacks.join(' ') || 'none');
print('Not drawn yet:', blank.join(' ') || 'none');` },
  { name: 'Accented letters not as wide as their letter', code: String.raw`// Lists é, ü, ñ … whose width is not that of the letter without its accent. Nothing in the font is changed.
let n = 0;
for (const g of font.glyphs()) {
  if (!g.char || g.empty) continue;
  const parts = [...g.char.normalize('NFD')];
  if (parts.length < 2 || !/\p{L}/u.test(parts[0])) continue;
  const base = font.glyph(parts[0]);
  if (!base || base.width === g.width) continue;
  print(g.char, g.width, '–', parts[0], base.width);
  n++;
}
print(n, 'letters');` },
  { name: 'Spacing as a table', code: String.raw`// Name, character, width, left and right of the selected glyphs, or of all: copy it into a spreadsheet.
const names = selection.length ? selection : font.names();
print(['name', 'character', 'width', 'left', 'right'].join('\t'));
for (const name of names) {
  const g = font.glyph(name);
  print([g.name, g.char, g.width, g.lsb ?? '', g.rsb ?? ''].join('\t'));
}` },
];

export const READY_SETS = [
  { name: 'Tidy the outlines', steps: [{ id: 'directions' }, { id: 'extrema' }, { id: 'cleanup' }, { id: 'roundpts' }] },
  { name: 'A little bolder', steps: [{ id: 'weight', settings: { amount: 6, keepHeight: true } }, { id: 'extrema' }, { id: 'roundpts' }] },
  { name: 'Slanted, to begin an italic', steps: [{ id: 'slant', settings: { angle: 10 } }, { id: 'extrema' }, { id: 'roundpts' }] },
  { name: 'Hollow letters for titles', steps: [{ id: 'overlaps' }, { id: 'outline', settings: { width: 20 } }, { id: 'cleanup' }] },
  { name: 'Letters with a solid shadow', steps: [{ id: 'overlaps' }, { id: 'shadow', settings: { dx: 30, dy: 30, solid: true } }, { id: 'cleanup' }] },
];

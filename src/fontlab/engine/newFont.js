// A new, empty font to draw into: names, metrics and a set of empty glyphs for the characters
// picked, plus the few glyphs every font needs drawn for you (.notdef, spaces, joiners, ◌).

import { openProject, uniName } from './project';
import { setOS2, setHead, setVerticalMetrics, setGlyphProps, renameFamily } from './edits';
import { dottedCircle, notdefBox } from './shapes';
import { unicodeRangeWords, codePageWords } from './unicodeRanges';
import { FS } from './tables/os2';

const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const assigned = (cps, re) => cps.filter(cp => re.test(String.fromCodePoint(cp)));

/** Character sets to start from. */
export const CHARACTER_SETS = [
  { id: 'latin', label: 'English letters, digits and punctuation', cps: range(0x20, 0x7E) },
  { id: 'latin1', label: 'Western European accents and symbols', cps: assigned(range(0xA0, 0xFF), /\P{Cn}/u) },
  { id: 'bangla', label: 'Bangla letters, vowel signs and digits', cps: [...assigned(range(0x0980, 0x09FE), /\p{Script=Bengali}/u), 0x0964, 0x0965] },
  { id: 'punct', label: 'Quotes, dashes and the taka sign', cps: [0x2013, 0x2014, 0x2018, 0x2019, 0x201C, 0x201D, 0x2022, 0x2026, 0x20B9, 0x09F3] },
];

/** Starting metrics for a script (units per em of 1000; scaled for other sizes). */
export const METRIC_PRESETS = {
  latin: { ascender: 800, descender: -200, lineGap: 200, xHeight: 500, capHeight: 700, winAscent: 950, winDescent: 250 },
  bangla: { ascender: 850, descender: -300, lineGap: 200, xHeight: 520, capHeight: 650, winAscent: 1100, winDescent: 450 },
};

const ZERO_WIDTH = new Set([0x200B, 0x200C, 0x200D, 0x2060, 0xFEFF]);
const WEIGHTS = { thin: 100, extralight: 200, light: 300, regular: 400, medium: 500, semibold: 600, bold: 700, extrabold: 800, black: 900 };

/**
 * Make a new font project.
 * @param {object} opts
 * @param {string} opts.family
 * @param {string} [opts.style]
 * @param {number} [opts.upm]
 * @param {object} opts.metrics   at 1000 units per em (see METRIC_PRESETS)
 * @param {number[]} opts.cps     characters to make (empty) glyphs for
 * @param {object} opts.opentype  the opentype.js module (writes the first, empty font file)
 * @param {Function} [opts.parseCff]
 */
export const createFont = async ({ family, style = 'Regular', upm = 1000, metrics, cps, opentype, parseCff }) => {
  const k = upm / 1000;
  const m = Object.fromEntries(Object.entries(metrics).map(([key, v]) => [key, Math.round(v * k)]));
  const needs = new Set(cps);
  [0x20, 0xA0].forEach(cp => needs.add(cp));
  if (cps.some(cp => cp >= 0x0980 && cp <= 0x09FF)) [0x200C, 0x200D, 0x25CC, 0x0964, 0x0965].forEach(cp => needs.add(cp));
  const list = [...needs].sort((a, b) => a - b);

  const glyphs = [new opentype.Glyph({ name: '.notdef', advanceWidth: Math.round(upm * 0.5), path: new opentype.Path() })];
  list.forEach(cp => {
    const ch = String.fromCodePoint(cp);
    const mark = /\p{Mn}/u.test(ch) || ZERO_WIDTH.has(cp);
    const space = cp === 0x20 || cp === 0xA0;
    const name = cp === 0x20 ? 'space' : cp === 0xA0 ? 'nbspace' : cp === 0x25CC ? 'dottedcircle' : uniName(cp);
    glyphs.push(new opentype.Glyph({ name, unicode: cp, advanceWidth: mark ? 0 : space ? Math.round(upm * 0.25) : Math.round(upm * 0.55), path: new opentype.Path() }));
  });
  const font = new opentype.Font({ familyName: family, styleName: style, unitsPerEm: upm, ascender: m.ascender, descender: m.descender, glyphs });
  let p = await openProject(font.toArrayBuffer(), { parseCff });

  p = setVerticalMetrics(p, { ascender: m.ascender, descender: m.descender, lineGap: m.lineGap });
  p = setOS2(p, {
    version: 4,
    sTypoAscender: m.ascender, sTypoDescender: m.descender, sTypoLineGap: m.lineGap,
    usWinAscent: m.winAscent, usWinDescent: m.winDescent,
    sxHeight: m.xHeight, sCapHeight: m.capHeight,
    usWeightClass: WEIGHTS[style.toLowerCase().replace(/\s*italic$/, '').replace(/\s+/g, '')] || 400,
    fsSelection: FS.USE_TYPO_METRICS | FS.REGULAR,
    fsType: 0, achVendID: 'NONE',
  });
  p = setHead(p, { fontRevision: 1 });
  p = renameFamily(p, family, style);
  // the glyphs every font needs drawn
  const box = notdefBox(upm, m.capHeight);
  p = setGlyphProps(p, 0, { contours: box.contours, components: [], advance: box.advance, edited: true });
  const dc = p.glyphs.findIndex(g => g.unicodes.includes(0x25CC));
  if (dc > 0) { const d = dottedCircle(upm, m.xHeight); p = setGlyphProps(p, dc, { contours: d.contours, advance: d.advance, edited: true }); }
  const all = new Set(list);
  p = setOS2(p, { ulUnicodeRange: unicodeRangeWords(all), ulCodePageRange: codePageWords(all, [0, 0]) });
  return { ...p, rules: [] };
};

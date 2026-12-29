// A new, empty font to draw into: names, metrics and a set of empty glyphs for the characters
// picked, plus the few glyphs every font needs drawn for you (.notdef, spaces, joiners, ◌).

import { headlineBand } from './headline';
import { scriptOf, SCRIPT_BY_ID } from './scripts';
import { openProject, uniName, resolveContours, inkBounds } from './project';
import { transformContours } from './outline';
import { setOS2, setHead, setPost, setNames, setVerticalMetrics, setGlyphProps, renameFamily } from './edits';
import { dottedCircle, notdefBox } from './shapes';
import { unicodeRangeWords, codePageWords } from './unicodeRanges';
import { FS } from './tables/os2';
import { breath, breather } from './pieces';

/** Starting metrics for a script (units per em of 1000; scaled for other sizes). */
export const METRIC_PRESETS = {
  latin: { ascender: 800, descender: -200, lineGap: 200, xHeight: 500, capHeight: 700, winAscent: 950, winDescent: 250 },
  bangla: { ascender: 850, descender: -300, lineGap: 200, xHeight: 520, capHeight: 650, winAscent: 1100, winDescent: 450 },
};

// Format characters with a shape of their own: Arabic, Syriac and Kaithi number signs, the end of ayah
const DRAWN_FORMAT = new Set([0x600, 0x601, 0x602, 0x603, 0x604, 0x605, 0x6DD, 0x70F, 0x890, 0x891, 0x8E2, 0x110BD, 0x110CD]);
/** Invisible format characters (joiners, direction marks): no drawing and no width. */
export const isFormat = (cp) => /\p{Cf}/u.test(String.fromCodePoint(cp)) && !DRAWN_FORMAT.has(cp);
/** Characters that draw nothing: spaces, controls, joiners, variation selectors, the grapheme joiner, Hangul fillers, blank braille. */
const blanks = new Map(); // (asked of every glyph again and again)
export const isBlank = (cp) => { let is = blanks.get(cp); if (is === undefined) { is = findBlank(cp); blanks.set(cp, is); } return is; };
const findBlank = (cp) => isFormat(cp) || /[\p{Z}\p{Cc}\p{Variation_Selector}\u034F\u115F\u1160\u3164\uFFA0\u2800]/u.test(String.fromCodePoint(cp));
const WEIGHTS = { thin: 100, hairline: 100, extralight: 200, ultralight: 200, light: 300, book: 400, regular: 400, medium: 500, semibold: 600, demibold: 600, demi: 600, bold: 700, extrabold: 800, ultrabold: 800, black: 900, heavy: 900 };
const plainStyle = (s) => s.toLowerCase().replace(/[\s_-]+/g, '');
const weightOf = (style) => WEIGHTS[plainStyle(style).replace(/italic|oblique/, '')] || 400;
/** The four styles programs link by name (Word's B and I), however they were typed: "bold" → "Bold". */
const usualStyle = (style) => ['Regular', 'Italic', 'Bold', 'Bold Italic'].find(s => plainStyle(s) === plainStyle(style)) || style;

/**
 * Make a new font project.
 * @param {object} opts
 * @param {string} opts.family
 * @param {string} [opts.style]
 * @param {number} [opts.upm]
 * @param {object} opts.metrics   at 1000 units per em (see METRIC_PRESETS)
 * @param {number[]} opts.cps     characters to make (empty) glyphs for
 * @param {object} opts.opentype  the opentype.js module (writes the first, empty font file)
 * @param {Function} [opts.parseCff]  reads CFF outlines; `opentype` does it when left out
 */
export const createFont = async ({ family, style: typed = 'Regular', upm = 1000, metrics, cps, opentype, parseCff = (b) => opentype.parse(b) }) => {
  const style = usualStyle(typed);
  const k = upm / 1000;
  const m = Object.fromEntries(Object.entries(metrics).map(([key, v]) => [key, Math.round(v * k)]));
  const needs = new Set(cps);
  [0x20, 0xA0].forEach(cp => needs.add(cp));
  // What each script's text needs besides its letters: joiners, the dotted circle (shown under a
  // lone mark), dandas, Arabic punctuation and the kashida, Mongolian variation selectors
  const models = new Set(); const ids = new Set();
  cps.forEach(cp => { const id = scriptOf(cp); if (SCRIPT_BY_ID[id]) { ids.add(id); models.add(SCRIPT_BY_ID[id].model); } });
  if (['indic', 'use', 'arabic', 'mongolian', 'thai', 'hebrew'].some(x => models.has(x))) [0x200C, 0x200D, 0x25CC].forEach(cp => needs.add(cp));
  if (['Deva', 'Beng', 'Guru', 'Gujr', 'Orya'].some(x => ids.has(x))) [0x0964, 0x0965].forEach(cp => needs.add(cp));
  if (ids.has('Arab')) [0x060C, 0x061B, 0x061F, 0x0640].forEach(cp => needs.add(cp));
  if (ids.has('Mong')) [0x180B, 0x180C, 0x180D, 0x180E, 0x180F].forEach(cp => needs.add(cp));
  if (['Hebr', 'Arab', 'Syrc', 'Thaa', 'Nkoo'].some(x => ids.has(x))) [0x200E, 0x200F].forEach(cp => needs.add(cp));
  if (['Hani', 'Hira', 'Kana', 'Hang', 'Bopo'].some(x => ids.has(x))) [0x3000, 0x3001, 0x3002].forEach(cp => needs.add(cp));
  // scripts written without spaces between words mark line breaks with a zero width space
  if (['Thai', 'Laoo', 'Khmr', 'Mymr', 'Tibt', 'Bali', 'Java'].some(x => ids.has(x))) needs.add(0x200B);
  const list = [...needs].sort((a, b) => a - b);
  // Ideographs and kana fill the em; other letters start a little over half of it
  const FULL = new Set(['Hani', 'Hira', 'Kana', 'Hang', 'Bopo', 'Yiii']);
  const widthOf = (cp) => (FULL.has(scriptOf(cp)) || (cp >= 0x3000 && cp <= 0x303F) ? upm : Math.round(upm * 0.55));

  const glyphs = [new opentype.Glyph({ name: '.notdef', advanceWidth: Math.round(upm * 0.5), path: new opentype.Path() })];
  list.forEach(cp => {
    const ch = String.fromCodePoint(cp);
    const mark = /\p{Mn}/u.test(ch) || isFormat(cp);
    const space = cp === 0x20 || cp === 0xA0;
    const name = cp === 0x20 ? 'space' : cp === 0xA0 ? 'nbspace' : cp === 0x25CC ? 'dottedcircle' : uniName(cp);
    glyphs.push(new opentype.Glyph({ name, unicode: cp, advanceWidth: mark ? 0 : space ? Math.round(upm * 0.25) : widthOf(cp), path: new opentype.Path() }));
  });
  const font = new opentype.Font({ familyName: family, styleName: style, unitsPerEm: upm, ascender: m.ascender, descender: m.descender, glyphs });
  await breath(); const bytes = font.toArrayBuffer(); await breath();
  let p = await openProject(bytes, { parseCff, pause: breather() });

  // Windows clips at its own lines: start them a little outside the ascender and descender
  m.winAscent ??= Math.round(Math.max(m.ascender, (m.headline || 0) + 300 * k) + 50 * k);
  m.winDescent ??= Math.round(-m.descender + 50 * k);
  p = setVerticalMetrics(p, { ascender: m.ascender, descender: m.descender, lineGap: m.lineGap });
  p = setOS2(p, {
    version: 4,
    sTypoAscender: m.ascender, sTypoDescender: m.descender, sTypoLineGap: m.lineGap,
    usWinAscent: m.winAscent, usWinDescent: m.winDescent,
    sxHeight: m.xHeight, sCapHeight: m.capHeight,
    usWeightClass: weightOf(style),
    fsSelection: FS.USE_TYPO_METRICS | FS.REGULAR,
    fsType: 0, achVendID: 'NONE',
  });
  p = setHead(p, { fontRevision: 1 });
  // the first file has these for 1000 units, and no underline
  p = setOS2(p, Object.fromEntries(Object.keys(p.os2).filter(key => /^y(Sub|Super|Strike)/.test(key)).map(key => [key, Math.round(p.os2[key] * k)])));
  p = setPost(p, { underlinePosition: Math.round(-upm * 0.1), underlineThickness: Math.round(upm * 0.05) });
  // it also has records with nothing in them (copyright, designer, licence…)
  p = { ...p, names: p.names.filter(n => typeof n.value !== 'string' || n.value.trim()) };
  p = setNames(renameFamily(p, family, style), { 5: 'Version 1.000' });
  // the glyphs every font needs drawn
  const box = notdefBox(upm, m.capHeight);
  p = setGlyphProps(p, 0, { contours: box.contours, components: [], advance: box.advance, edited: true });
  const dc = p.glyphs.findIndex(g => g.unicodes.includes(0x25CC));
  if (dc > 0) { const d = dottedCircle(upm, m.xHeight); p = setGlyphProps(p, dc, { contours: d.contours, advance: d.advance, edited: true }); }
  const all = new Set(list);
  p = setOS2(p, { ulUnicodeRange: unicodeRangeWords(all), ulCodePageRange: codePageWords(all, [0, 0]) });
  return { ...p, rules: [] };
};

/** Give every character the same width (marks and invisible characters keep none), drawings in the middle, and mark the font as fixed pitch. */
export const makeMonospaced = (p, width) => {
  const glyphs = p.glyphs.map((g, i) => {
    if (g.removed || !g.unicodes.length || isFormat(g.unicodes[0]) || /\p{Mn}/u.test(String.fromCodePoint(g.unicodes[0]))) return g;
    const b = inkBounds(p, i);
    const dx = b && !g.components?.length ? Math.round((width - b.xMax - b.xMin) / 2) : 0;
    return { ...g, advance: width, contours: dx ? transformContours(g.contours, [1, 0, 0, 1, dx, 0]) : g.contours, edited: true };
  });
  const panose = [...(p.os2.panose || new Array(10).fill(0))]; if (!panose[0]) panose[0] = 2;
  if (panose[0] === 2) panose[3] = 9;
  return setOS2(setPost({ ...p, glyphs }, { isFixedPitch: 1 }), { panose });
};

/**
 * The grid of a font made for code, or null: its fixed pitch flag is on and most of its characters
 * have one width, `cell`. `fit` gives the width a glyph should have: its own when it takes whole
 * cells, or half ones in a font that has them (Latin letters beside ideographs), else the cell.
 * @returns {{ cell: number, fit: (advance: number) => number }|null}
 */
export const widthGrid = (p) => {
  if (!p.post?.isFixedPitch) return null;
  const n = new Map(); let all = 0;
  p.glyphs.forEach((g) => { if (g.removed || !g.unicodes.length || !g.advance) return; all++; n.set(g.advance, (n.get(g.advance) || 0) + 1); });
  const [width, count] = [...n].sort((a, b) => b[1] - a[1])[0] || [0, 0];
  if (count <= all * 0.6) return null;
  const half = [...n].filter(([w, c]) => Math.abs(w - width / 2) <= 1 && c >= Math.max(10, all * 0.002)).sort((a, b) => b[1] - a[1])[0]?.[0];
  return { cell: width, fit: (advance) => (advance > 0 && (advance % width === 0 || (half && advance % half === 0)) ? advance : width) };
};
/** The one width of a font made for code, or null. */
export const fixedWidth = (p) => widthGrid(p)?.cell ?? null;

/** Another font's vertical measures, at 1000 units per em (the form createFont takes). */
export const metricsOf = (src) => {
  const k = 1000 / src.upm;
  const r = (v) => Math.round((v || 0) * k);
  const typo = src.os2.sTypoAscender ? { a: src.os2.sTypoAscender, d: src.os2.sTypoDescender, g: src.os2.sTypoLineGap } : { a: src.hhea.ascender, d: src.hhea.descender, g: src.hhea.lineGap };
  const line = headlineBand(src)?.hi; // where its own letters have their headline, when they have one
  return {
    ...(line && { headline: r(line) }),
    ascender: r(typo.a), descender: r(typo.d), lineGap: r(typo.g),
    xHeight: r(src.os2.sxHeight) || 500, capHeight: r(src.os2.sCapHeight) || 700,
    winAscent: r(src.os2.usWinAscent) || r(typo.a), winDescent: r(src.os2.usWinDescent) || -r(typo.d),
  };
};

/** The characters a font has (without controls and the spaces every new font gets anyway). */
export const charactersOf = (src) => [...new Set(src.glyphs.flatMap(g => g.unicodes))].filter(cp => cp >= 0x20 && !(cp >= 0x7F && cp < 0xA0)).sort((a, b) => a - b);

/**
 * Copy another font's drawings and widths into a new font, character by character
 * (scaled to the new font's units per em). Glyphs the other font lacks stay empty.
 * @returns {{ project, copied: number }}
 */
export const copyDrawingsFrom = (p, src) => {
  const k = p.upm / src.upm;
  const byCp = new Map(); src.glyphs.forEach((g, i) => g.unicodes.forEach(cp => { if (!byCp.has(cp)) byCp.set(cp, i); }));
  const glyphs = p.glyphs.slice();
  let copied = 0;
  glyphs.forEach((g, i) => {
    if (i === 0) return;
    const sg = g.unicodes.map(cp => byCp.get(cp)).find(x => x !== undefined);
    if (sg === undefined) return;
    const contours = transformContours(resolveContours(src, sg), [k, 0, 0, k, 0, 0]).map(c => c.map(pt => ({ ...pt, x: Math.round(pt.x), y: Math.round(pt.y) })));
    glyphs[i] = { ...g, contours, components: [], advance: Math.round(src.glyphs[sg].advance * k), edited: true, instructions: null, vars: null };
    copied += 1;
  });
  return { project: { ...p, glyphs }, copied };
};

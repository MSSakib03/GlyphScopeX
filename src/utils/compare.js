// The facts the Compare page puts side by side: which characters, features and scripts each
// font has, its vertical metrics, how its glyphs are spaced, and the reports it can download.
// Everything here works on opentype.js fonts and plain data, so it can be tested without a page.
import { capAndXHeight, fontVersion, getFontName, getVariedGlyph } from './utils';
import { missingChars } from './typeTester';
import { SCRIPTS } from '../fontlab/engine/scripts';
import { findBlockIndex } from './fontLoader';
import { toCsv } from './csv';

/** Characters a font maps (glyph 0, the missing-glyph box, doesn't count). */
export const codepointsOf = (font) => {
  const set = new Set();
  if (!font?.glyphs) return set;
  for (let i = 1; i < font.glyphs.length; i++) {
    const g = font.glyphs.get(i);
    (g.unicodes?.length ? g.unicodes : g.unicode !== undefined ? [g.unicode] : []).forEach(u => set.add(u));
  }
  return set;
};

/** OpenType feature tags in the font's GSUB and GPOS tables. */
export const featuresOf = (font) => {
  const tags = new Set();
  ['gsub', 'gpos'].forEach(t => (font?.tables?.[t]?.features || []).forEach(f => tags.add(f.tag)));
  return tags;
};

/** Script tags the font's GSUB and GPOS tables name (e.g. latn, beng). */
export const scriptsOf = (font) => {
  const tags = new Set();
  ['gsub', 'gpos'].forEach(t => (font?.tables?.[t]?.scripts || []).forEach(s => tags.add(s.tag)));
  return tags;
};

const SCRIPT_NAMES = new Map(SCRIPTS.flatMap(sc => (sc.ot || []).map(tag => [tag, sc.name])));
/** The same as names ("Greek"), without DFLT, which stands for no particular script. */
export const scriptNamesOf = (font) => new Set([...scriptsOf(font)].filter(t => t.toUpperCase() !== 'DFLT').map(t => SCRIPT_NAMES.get(t) || t.trim()));

/** How far a ratio is from 1, in percent and with its sign: "+4.2%", "−30.0%", "0.0%". */
export const signedPercent = (ratio) => {
  const v = Math.abs((ratio - 1) * 100).toFixed(1);
  return `${Number(v) === 0 ? '' : ratio > 1 ? '+' : '−'}${v}%`;
};

/**
 * The characters of a line that a placed line (layoutLine) shows as the missing-glyph box. A sign is set together
 * with its letter, so where a box stands all that is set there is looked up (`hasChar`: whether the font has one).
 */
export const missingInLine = (line, layout, hasChar = () => true) => {
  const starts = [...new Set(layout.glyphs.map(g => g.cluster))].sort((a, b) => a - b);
  const boxes = new Set(layout.glyphs.filter(g => g.id === 0).map(g => g.cluster));
  const found = starts.flatMap((at, i) => {
    if (!boxes.has(at)) return [];
    const set = line.slice(at, starts[i + 1]); const lacks = missingChars(set, hasChar);
    return lacks.length ? lacks : [...set].slice(0, 1);
  });
  return [...new Set(found)].filter(ch => !/[\p{Cc}\p{Default_Ignorable_Code_Point}]/u.test(ch));
};

/**
 * The widest line of one set text against another's, over the lines both fonts have every character of.
 * @param {{ width: number, missing: string[] }[]} a, b  one row per line, in the same order
 * @returns {{ ratio: number, all: boolean } | null} `all`: no line was left out
 */
export const widestRatio = (a, b) => {
  const both = a.map((r, i) => i).filter(i => !a[i].missing.length && !b[i].missing.length);
  const wa = Math.max(0, ...both.map(i => a[i].width)); const wb = Math.max(0, ...both.map(i => b[i].width));
  return wa > 0 ? { ratio: wb / wa, all: both.length === a.length } : null;
};

/** A and B's tags split three ways, each sorted. */
export const splitSets = (a, b) => ({
  onlyA: [...a].filter(t => !b.has(t)).sort(),
  onlyB: [...b].filter(t => !a.has(t)).sort(),
  both: [...a].filter(t => b.has(t)).sort(),
});

/** The vertical metrics of a font, in its own units. */
export const verticalMetrics = (font) => {
  const os2 = font?.tables?.os2 || {};
  const hhea = font?.tables?.hhea || {};
  const post = font?.tables?.post || {};
  const { xHeight, capHeight } = capAndXHeight(font);
  return {
    upm: font?.unitsPerEm || 1000,
    ascender: font?.ascender ?? hhea.ascender,
    descender: font?.descender ?? hhea.descender,
    lineGap: hhea.lineGap ?? 0,
    typoAscender: os2.sTypoAscender,
    typoDescender: os2.sTypoDescender,
    typoLineGap: os2.sTypoLineGap,
    winAscent: os2.usWinAscent,
    winDescent: os2.usWinDescent,
    useTypoMetrics: os2.fsSelection !== undefined ? !!(os2.fsSelection & 0x80) : undefined,
    xHeight,
    capHeight,
    italicAngle: post.italicAngle,
    underlinePosition: post.underlinePosition,
    underlineThickness: post.underlineThickness,
    avgCharWidth: os2.xAvgCharWidth,
    weightClass: os2.usWeightClass,
    widthClass: os2.usWidthClass,
  };
};

/** The guide lines of a font set in a text, as [name, height above the baseline]; a height it doesn't give is left out. */
export const guideLines = ({ xHeight, capHeight, ascender, descender }) => [['baseline', 0], ['x-height', xHeight], ['cap height', capHeight], ['ascender', ascender], ['descender', descender]]
  .filter(([name, v]) => name === 'baseline' || v);

/** Room round a text that is `width` × `height`, as { left, right, top, bottom }: `pad`, and more where the outline (path data) reaches out of it. */
export const roomFor = (items, height, pad = 12) => {
  const room = { left: pad, right: pad, top: pad, bottom: pad }; const spare = 2;
  items.forEach(({ d, width }) => {
    let isX = true;
    for (const [n] of d.matchAll(/-?\d+(?:\.\d+)?/g)) {
      const v = Number(n);
      if (isX) { if (v < 0) room.left = Math.max(room.left, Math.ceil(spare - v)); else if (v > width) room.right = Math.max(room.right, Math.ceil(v - width + spare)); }
      else if (v < 0) room.top = Math.max(room.top, Math.ceil(spare - v)); else if (v > height) room.bottom = Math.max(room.bottom, Math.ceil(v - height + spare));
      isX = !isX;
    }
  });
  return room;
};

/**
 * How much bigger to set each font so a chosen measure matches the first font's:
 * 'em' sets every font at the same size, 'x' matches the x-heights, 'cap' the cap heights.
 * A font that lacks the measure keeps the same size.
 */
export const matchScales = (fonts, mode = 'em') => {
  if (mode === 'em' || !fonts.length) return fonts.map(() => 1);
  const key = mode === 'x' ? 'xHeight' : 'capHeight';
  const ratio = (f) => {
    const m = verticalMetrics(f);
    return m[key] > 0 ? m[key] / m.upm : null;
  };
  const ref = ratio(fonts[0]);
  return fonts.map(f => {
    const r = ratio(f);
    return ref && r ? ref / r : 1;
  });
};

/** A glyph's measurements, scaled to a 1000-unit em so fonts of any size can be compared. */
export const glyphMeasures = (font, glyph) => {
  if (!glyph) return null;
  const k = 1000 / (font.unitsPerEm || 1000);
  let box = null;
  try { box = glyph.getBoundingBox(); } catch { box = null; }
  const hasInk = box && Number.isFinite(box.x1) && (box.x2 - box.x1 > 0 || box.y2 - box.y1 > 0);
  let contours = 0;
  let points = 0;
  try {
    const cmds = glyph.path?.commands || glyph.getPath(0, 0, font.unitsPerEm).commands;
    cmds.forEach(c => { if (c.type === 'M') contours += 1; if (c.type !== 'Z') points += 1; });
  } catch { /* outline can't be read */ }
  const r = (v) => Math.round(v * k);
  return {
    advance: r(glyph.advanceWidth || 0),
    lsb: hasInk ? r(box.x1) : null,
    rsb: hasInk ? r((glyph.advanceWidth || 0) - box.x2) : null,
    width: hasInk ? r(box.x2 - box.x1) : 0,
    height: hasInk ? r(box.y2 - box.y1) : 0,
    top: hasInk ? r(box.y2) : null,
    bottom: hasInk ? r(box.y1) : null,
    contours,
    points,
  };
};

/** The glyph a font draws for a character, or null when it has none. */
export const glyphForCodepoint = (font, cp) => {
  try {
    const idx = font.charToGlyphIndex(String.fromCodePoint(cp));
    return idx ? font.glyphs.get(idx) : null;
  } catch { return null; }
};

/**
 * Advance widths of the characters both fonts have, per 1000 units of em, and how far apart
 * they are (B minus A). Sorted by code point. `coords`: the axis values each font is set to.
 */
export const widthDifferences = (a, b, cps, coords = [null, null]) => cps.map(cp => {
  const glyphIn = (f, at) => { const g = glyphForCodepoint(f, cp); return g && getVariedGlyph(f, g, at); };
  const ga = glyphIn(a, coords[0]);
  const gb = glyphIn(b, coords[1]);
  const wa = ga ? Math.round((ga.advanceWidth || 0) * 1000 / a.unitsPerEm) : null;
  const wb = gb ? Math.round((gb.advanceWidth || 0) * 1000 / b.unitsPerEm) : null;
  return { cp, a: wa, b: wb, diff: wa !== null && wb !== null ? wb - wa : null };
});

/** Average of B's advance widths against A's over shared letters (1 = the same, 1.05 = 5% wider). */
export const averageWidthRatio = (rows) => {
  const usable = rows.filter(r => r.a > 0 && r.b > 0);
  if (!usable.length) return null;
  const sumA = usable.reduce((s, r) => s + r.a, 0);
  const sumB = usable.reduce((s, r) => s + r.b, 0);
  return sumB / sumA;
};

/**
 * Characters of each font grouped by Unicode block: counts, and what each lacks of the other.
 * `blocks` is the sorted list of { name, start, end }.
 */
export const coverageByBlock = (ca, cb, blocks) => {
  if (!blocks?.length) return [];
  const byBlock = new Map();
  const bump = (cp, key) => {
    const bl = blocks[findBlockIndex(blocks, cp)];
    const name = bl ? bl.name : 'Other';
    if (!byBlock.has(name)) byBlock.set(name, { name, start: bl ? bl.start : Infinity, end: bl ? bl.end : Infinity, size: bl ? bl.end - bl.start + 1 : 0, a: 0, b: 0, onlyA: [], onlyB: [] });
    const r = byBlock.get(name);
    r[key] += 1;
    return r;
  };
  ca.forEach(cp => { const r = bump(cp, 'a'); if (!cb.has(cp)) r.onlyA.push(cp); });
  cb.forEach(cp => { const r = bump(cp, 'b'); if (!ca.has(cp)) r.onlyB.push(cp); });
  const rows = [...byBlock.values()].sort((x, y) => x.start - y.start);
  rows.forEach(r => { r.onlyA.sort((x, y) => x - y); r.onlyB.sort((x, y) => x - y); });
  return rows;
};

/** The characters of `cps` in one row of coverageByBlock; "Other" holds those of no named block. */
export const inBlock = (cps, row, blocks) => (row.start === Infinity
  ? cps.filter(cp => findBlockIndex(blocks, cp) < 0)
  : cps.filter(cp => cp >= row.start && cp <= row.end));

/** For any number of fonts: how many characters of each block every font has, and which only it has. */
const coverageOfAll = (sets, blocks) => {
  if (!blocks?.length) return [];
  const rows = new Map();
  sets.forEach((set, i) => [...set].sort((x, y) => x - y).forEach((cp) => {
    const at = findBlockIndex(blocks, cp); const name = at < 0 ? 'Other' : blocks[at].name;
    if (!rows.has(name)) rows.set(name, { name, start: at < 0 ? Infinity : blocks[at].start, counts: sets.map(() => 0), only: sets.map(() => []) });
    const r = rows.get(name); r.counts[i] += 1;
    if (sets.every((s, k) => k === i || !s.has(cp))) r.only[i].push(cp);
  }));
  return [...rows.values()].sort((x, y) => x.start - y.start);
};

/** Name-table facts for the Overview. */
export const fontFacts = (entry) => {
  const f = entry.fontObj;
  const name = (key) => getFontName(f, key) || '';
  const fvar = f.tables?.fvar;
  return {
    family: name('preferredFamily') || name('fontFamily') || entry.name,
    style: name('preferredSubfamily') || name('fontSubfamily'),
    version: fontVersion(f),
    designer: name('designer'),
    manufacturer: name('manufacturer'),
    license: name('license'),
    format: (entry.sourceFormat || '').toUpperCase() || (f.outlinesFormat === 'cff' ? 'OTF' : 'TTF'),
    outlines: f.outlinesFormat === 'cff' ? 'CFF' : 'TrueType',
    fileSize: entry.fileSize,
    glyphs: f.glyphs?.length || 0,
    axes: (fvar?.axes || []).map(x => x.tag),
    instances: (fvar?.instances || []).length,
  };
};

export { toCsv };

/** The rows of the metrics table: [label, value for each font]. */
export const metricRows = (entries) => {
  const m = entries.map(e => verticalMetrics(e.fontObj));
  const facts = entries.map(fontFacts);
  const cps = entries.map(e => codepointsOf(e.fontObj).size);
  const row = (label, pick) => [label, ...entries.map((_, i) => pick(i))];
  const yesNo = (v) => (v === undefined ? '' : v ? 'Yes' : 'No');
  return [
    row('Family', i => facts[i].family),
    row('Style', i => facts[i].style),
    row('Version', i => facts[i].version),
    row('Format', i => `${facts[i].format} (${facts[i].outlines})`),
    row('Glyphs', i => facts[i].glyphs),
    row('Characters', i => cps[i]),
    row('Units per em', i => m[i].upm),
    row('Ascender', i => m[i].ascender),
    row('Descender', i => m[i].descender),
    row('Line gap', i => m[i].lineGap),
    row('Typo ascender', i => m[i].typoAscender),
    row('Typo descender', i => m[i].typoDescender),
    row('Typo line gap', i => m[i].typoLineGap),
    row('Win ascent', i => m[i].winAscent),
    row('Win descent', i => m[i].winDescent),
    row('Use typo metrics', i => yesNo(m[i].useTypoMetrics)),
    row('x-height', i => m[i].xHeight),
    row('Cap height', i => m[i].capHeight),
    row('Italic angle', i => m[i].italicAngle),
    row('Underline position', i => m[i].underlinePosition),
    row('Underline thickness', i => m[i].underlineThickness),
    row('Average width', i => m[i].avgCharWidth),
    row('Weight class', i => m[i].weightClass),
    row('Width class', i => m[i].widthClass),
    row('Variable axes', i => facts[i].axes.join(' ')),
    row('Named instances', i => facts[i].instances || ''),
  ];
};

const hex = (cp) => `U+${cp.toString(16).toUpperCase().padStart(4, '0')}`;

/** The comparison as CSV: the metrics, then coverage by Unicode block. */
export const compareReportCsv = (entries, blocks) => {
  const head = ['', ...entries.map(e => e.name)];
  const metrics = metricRows(entries);
  const out = [['Metrics'], head, ...metrics, []];
  if (entries.length > 1) {
    out.push(['Coverage by Unicode block'], ['Block', ...entries.map(e => `${e.name} characters`), ...entries.map(e => `Only in ${e.name}`)]);
    coverageOfAll(entries.map(e => codepointsOf(e.fontObj)), blocks).forEach(r => out.push([r.name, ...r.counts, ...r.only.map(cps => cps.map(hex).join(' '))]));
  }
  return toCsv(out);
};

/**
 * The comparison as JSON, for scripts and other tools. The characters, features, scripts and
 * blocks compare the first two fonts; with more fonts, `compared` names those two and
 * `blocksOfAll` counts every font.
 */
export const compareReportJson = (entries, blocks) => {
  const [a, b] = entries;
  const ca = codepointsOf(a.fontObj);
  const cb = b ? codepointsOf(b.fontObj) : new Set();
  const fa = featuresOf(a.fontObj);
  const fb = b ? featuresOf(b.fontObj) : new Set();
  return JSON.stringify({
    fonts: entries.map(e => ({ name: e.name, file: e.fileName, ...fontFacts(e), metrics: verticalMetrics(e.fontObj) })),
    ...(entries.length > 2 ? {
      compared: [a.name, b.name],
      blocksOfAll: coverageOfAll(entries.map(e => codepointsOf(e.fontObj)), blocks).map(r => ({ name: r.name, counts: r.counts, only: r.only.map(cps => cps.map(hex)) })),
    } : {}),
    ...(b ? {
      characters: { both: [...ca].filter(c => cb.has(c)).length, onlyA: [...ca].filter(c => !cb.has(c)).sort((x, y) => x - y).map(hex), onlyB: [...cb].filter(c => !ca.has(c)).sort((x, y) => x - y).map(hex) },
      features: splitSets(fa, fb),
      scripts: splitSets(scriptsOf(a.fontObj), scriptsOf(b.fontObj)),
      blocks: coverageByBlock(ca, cb, blocks).map(r => ({ name: r.name, a: r.a, b: r.b, onlyA: r.onlyA.map(hex), onlyB: r.onlyB.map(hex) })),
    } : {}),
  }, null, 2);
};

// ---------------------------------------------------------------------------
// Settings kept between visits
// ---------------------------------------------------------------------------

export const COMPARE_PREFS_KEY = 'glyphscopex-compare';
export const COMPARE_DEFAULTS = Object.freeze({
  mode: 'overview',
  text: 'Hamburgefonstiv 0123456789\nThe quick brown fox jumps over the lazy dog',
  size: 48,
  lineHeight: 1.3,
  layout: 'stacked',
  match: 'em',
  guides: true,
  opacity: 0.6,
  allFonts: false,
  glyphView: 'overlay',
  cellSize: 96,
  glyphFilter: 'all',
  onlyDiffBlocks: true,
  blockOrder: 'unicode',
  fit: true,
});
const CHOICES = {
  mode: ['overview', 'text', 'glyphs', 'coverage', 'metrics'],
  layout: ['side', 'stacked', 'overlay'],
  match: ['em', 'x', 'cap'],
  glyphView: ['overlay', 'side'],
  glyphFilter: ['all', 'both', 'different', 'onlyA', 'onlyB'],
  blockOrder: ['unicode', 'gap'],
};
const RANGES = { size: [12, 240], lineHeight: [0.8, 3], opacity: [0.1, 1], cellSize: [64, 200] };

/** Saved settings, checked: anything damaged or unknown falls back to its default. */
export const cleanComparePrefs = (saved) => {
  const out = { ...COMPARE_DEFAULTS };
  if (!saved || typeof saved !== 'object') return out;
  Object.entries(CHOICES).forEach(([k, list]) => { if (list.includes(saved[k])) out[k] = saved[k]; });
  Object.entries(RANGES).forEach(([k, [lo, hi]]) => {
    if (typeof saved[k] === 'number' && Number.isFinite(saved[k])) out[k] = Math.min(hi, Math.max(lo, saved[k]));
  });
  ['guides', 'allFonts', 'onlyDiffBlocks', 'fit'].forEach(k => { if (typeof saved[k] === 'boolean') out[k] = saved[k]; });
  if (typeof saved.text === 'string') out.text = saved.text.slice(0, 2000);
  return out;
};
export const loadComparePrefs = () => {
  try { return cleanComparePrefs(JSON.parse(localStorage.getItem(COMPARE_PREFS_KEY) || 'null')); } catch { return { ...COMPARE_DEFAULTS }; }
};
export const saveComparePrefs = (prefs) => {
  try { localStorage.setItem(COMPARE_PREFS_KEY, JSON.stringify(prefs)); } catch { /* storage unavailable */ }
};

/** Ready-made sample texts. */
export const COMPARE_SAMPLES = [
  { label: 'Hamburgefonstiv', text: 'Hamburgefonstiv HAMBURGEFONSTIV' },
  { label: 'Pangram', text: 'The quick brown fox jumps over the lazy dog' },
  { label: 'Figures', text: '0123456789 $€£¥ ½ ¼ %‰ +−×÷=' },
  { label: 'Punctuation', text: '“Quotes,” (brackets) [and] {braces} — dashes – & ! ? @ # *' },
  { label: 'Spacing', text: 'nnonnoonnnoooHHOHHOOHHHOOO' },
  { label: 'Bangla', text: 'বাংলা যুক্তাক্ষর: ক্ষ জ্ঞ ন্ত্র স্ত্র' },
];

const pct = (r) => `${Math.abs((r - 1) * 100).toFixed(1)}%`;
const list = (tags, n = 4) => (tags.length > n ? `${tags.slice(0, n).join(', ')} and ${tags.length - n} more` : tags.join(', '));

/**
 * The few differences worth reading first, as plain sentences, biggest news first.
 * Each item says which view shows it (`mode`, plus `filter` for the Glyphs view) and which
 * font it is about (`side`: 0 for A, 1 for B, null for both). One shown on the Summary itself says
 * where (`at`: a row of Details, or 'features' and 'scripts' for the lists).
 */
export const keyDifferences = ({ names, onlyA = 0, onlyB = 0, widthRatio = null, metrics = [], features = [new Set(), new Set()], scripts = [new Set(), new Set()], axes = [[], []] }) => {
  const [na, nb] = names;
  const out = [];
  if (onlyB) out.push({ id: 'onlyB', side: 1, mode: 'glyphs', filter: 'onlyB', text: `${nb} has ${onlyB.toLocaleString()} character${onlyB === 1 ? '' : 's'} that ${na} lacks.` });
  if (onlyA) out.push({ id: 'onlyA', side: 0, mode: 'glyphs', filter: 'onlyA', text: `${na} has ${onlyA.toLocaleString()} character${onlyA === 1 ? '' : 's'} that ${nb} lacks.` });
  if (!onlyA && !onlyB) out.push({ id: 'sameChars', side: null, mode: 'coverage', text: 'Both fonts cover exactly the same characters.' });
  if (widthRatio && Math.abs(widthRatio - 1) >= 0.01) {
    out.push({ id: 'width', side: 1, mode: 'glyphs', filter: 'different', text: `${nb} sets ${pct(widthRatio)} ${widthRatio > 1 ? 'wider' : 'narrower'} than ${na} in shared Latin letters.` });
  }
  const [ma, mb] = metrics;
  const ratioOf = (key) => (ma?.[key] && mb?.[key] ? (mb[key] / mb.upm) / (ma[key] / ma.upm) : null);
  [['xHeight', 'x-height'], ['capHeight', 'cap height']].forEach(([key, label]) => {
    const r = ratioOf(key);
    if (r && Math.abs(r - 1) >= 0.02) out.push({ id: key, side: 1, mode: 'metrics', text: `${nb}'s ${label} is ${pct(r)} ${r > 1 ? 'taller' : 'shorter'} than ${na}'s, at the same font size.` });
  });
  if (ma?.weightClass && mb?.weightClass && ma.weightClass !== mb.weightClass) {
    out.push({ id: 'weight', side: null, mode: 'overview', at: 'Weight class', text: `Weight classes differ: ${na} is ${ma.weightClass}, ${nb} is ${mb.weightClass}.` });
  }
  const fa = splitSets(features[0], features[1]);
  if (fa.onlyA.length) out.push({ id: 'featA', side: 0, mode: 'overview', at: 'features', text: `Features only in ${na}: ${list(fa.onlyA)}.` });
  if (fa.onlyB.length) out.push({ id: 'featB', side: 1, mode: 'overview', at: 'features', text: `Features only in ${nb}: ${list(fa.onlyB)}.` });
  const sc = splitSets(scripts[0], scripts[1]);
  if (sc.onlyA.length) out.push({ id: 'scrA', side: 0, mode: 'overview', at: 'scripts', text: `Scripts only ${na} has shaping rules for: ${list(sc.onlyA)}.` });
  if (sc.onlyB.length) out.push({ id: 'scrB', side: 1, mode: 'overview', at: 'scripts', text: `Scripts only ${nb} has shaping rules for: ${list(sc.onlyB)}.` });
  const [xa, xb] = axes;
  if ((xa?.length > 0) !== (xb?.length > 0)) {
    const [v, s] = xa?.length ? [na, nb] : [nb, na];
    out.push({ id: 'variable', side: xa?.length ? 0 : 1, mode: 'overview', at: 'Variable axes', text: `${v} is a variable font (${(xa?.length ? xa : xb).join(', ')}); ${s} is static.` });
  }
  return out;
};

/**
 * A short word both fonts can draw, for a side-by-side look: the Latin sample when both have
 * it, otherwise up to `max` letters the two fonts share.
 */
export const sharedSample = (both, max = 14) => {
  const latin = 'Hamburgefonstiv';
  const has = new Set(both);
  if (Array.from(latin).every(ch => has.has(ch.codePointAt(0)))) return latin;
  const letters = both.filter(cp => /\p{L}/u.test(String.fromCodePoint(cp)) && !/\p{M}/u.test(String.fromCodePoint(cp)));
  return letters.slice(0, max).map(cp => String.fromCodePoint(cp)).join('');
};

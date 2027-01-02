import { clsx } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';
import * as opentype from 'opentype.js';
import { readGlyfTables, glyfShift, glyfVariator } from './glyfOutlines';
import { readSfnt, writeSfnt } from '../fontlab/engine/sfnt';
import { plainLetters } from '../fontlab/engine/tables/name';
import { readCmap, writeCmap } from '../fontlab/engine/tables/cmap';
import { hasSymbolMap } from './codepoints';

// (the sizes of writing of our own, tailwind.config.js: else they are taken for colours)
const twMerge = extendTailwindMerge({ extend: { classGroups: { 'font-size': [{ text: ['fine', 'note', 'row', 'title'] }] } } });
export function cn(...inputs) { return twMerge(clsx(inputs)); }

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

export const PANGRAMS = {
    english: "The quick brown fox jumps over the lazy dog.",
    bengali: "উনিশে কার্তিক রাত্র সাড়ে আট ঘটিকায় ভৈরবনিবাসী ব্যাংকের ক্ষুদ্র ঋণগ্রস্ত অভাবী দুঃস্থ প্রৌঢ় কৃষক এজাজ মিঞা হাতের কাছে ঔষধ থাকিতেও ঐ ঋণের ডরেই চোখে ঝাপসা দেখিয়া বুকের যন্ত্রণায় ঈষৎ কাঁপিয়া উঠিয়া উঠানে বিছানো ধূসর রঙের ফরাশের উপর ঢলিয়া পড়িলেন।",
    bengali_complex: "রজনীগন্ধা, কুজ্ঝটিকা, ক্ষণস্থায়ী, অতঃপর, জ্ঞানবাপী, উর্ধ্বগামী, বিজ্ঞান, লবডঙ্কা, হ্রস্বই, দীর্ঘঊ।",
    numbers: "0123456789 ০১২৩৪৫৬৭৮৯",
    symbols: "!@#$%^&*()_+-=[]{}|;':\",./<>?"
};

export const PRESETS = {
  custom: { label: 'Custom size', w: 100, h: 100 },
  android: { label: 'Android (24x24)', w: 24, h: 24 },
  favicon: { label: 'Favicon (32x32)', w: 32, h: 32 },
  ios: { label: 'iOS (60x60)', w: 60, h: 60 },
  large: { label: 'Large (512x512)', w: 512, h: 512 },
};

export const DEFAULT_SETTINGS = {
  scale: 0.85, padding: 10, translateX: 0, translateY: 0, rotate: 0, flipH: false, flipV: false,
  positioning: 'metrics', canvasWidth: 100, canvasHeight: 100, color: '#000000',
  strokeWidth: 1,
  backgroundColor: 'transparent',
  colorLayers: true, // colour fonts: draw COLR layers in their palette colours
  palette: 0,
  renderMode: 'fill',
  comparisonColor: '#FF0000',
  comparisonOpacity: 0.4
};

export const LARGE_BLOCK_THRESHOLD = 1500;
export const LARGE_BLOCK_PAGE_SIZE = 1000;
export const ERROR_VIEW_PAGE_SIZE = 1000;
export const SUPPORTED_FONT_EXTENSIONS = ['ttf', 'otf', 'woff', 'woff2', 'ttc', 'otc'];

const tagAt = (view, offset) => String.fromCharCode(view.getUint8(offset), view.getUint8(offset + 1), view.getUint8(offset + 2), view.getUint8(offset + 3));

export const isFontCollection = (buffer) => buffer.byteLength >= 12 && tagAt(new DataView(buffer), 0) === 'ttcf';

/** Throws a readable error when a part of a font file lies outside the file (damaged or truncated). */
const assertInFile = (buffer, offset, length, what) => {
  if (offset < 0 || length < 0 || offset + length > buffer.byteLength) throw new Error(`The font file is damaged (${what} lies outside the file).`);
};

const SFNT_VERSIONS = new Set([0x00010000, 0x4F54544F /* OTTO */, 0x74727565 /* true */]);

/**
 * Check that a buffer is a whole TrueType/OpenType font before parsing it, so an empty,
 * cut-off or wrong file gets a readable message instead of a low-level parser error.
 */
export const checkSfntStructure = (buffer) => {
  if (!buffer || buffer.byteLength < 12) throw new Error('The file is empty or too short to be a font.');
  const view = new DataView(buffer);
  if (!SFNT_VERSIONS.has(view.getUint32(0))) throw new Error('This file is not a TrueType or OpenType font.');
  const numTables = view.getUint16(4);
  if (numTables === 0) throw new Error('The font file is damaged (it lists no tables).');
  assertInFile(buffer, 12, numTables * 16, 'the table list');
  for (let t = 0; t < numTables; t++) {
    const r = 12 + t * 16;
    // A last table missing only its padding bytes is harmless, so allow up to 3 bytes over
    assertInFile(buffer, view.getUint32(r + 8), Math.max(0, view.getUint32(r + 12) - 3), `table '${tagAt(view, r)}'`);
  }
};

/** Split a TrueType/OpenType collection (.ttc/.otc) into standalone sfnt files. */
export const extractCollectionFaces = (buffer) => {
  const view = new DataView(buffer);
  const numFonts = view.getUint32(8);
  assertInFile(buffer, 12, numFonts * 4, 'the collection header');
  const faces = [];
  for (let f = 0; f < numFonts; f++) {
    const off = view.getUint32(12 + f * 4);
    assertInFile(buffer, off, 12, `face ${f + 1}`);
    const numTables = view.getUint16(off + 4);
    assertInFile(buffer, off + 12, numTables * 16, `the table list of face ${f + 1}`);
    const records = [];
    for (let t = 0; t < numTables; t++) {
      const r = off + 12 + t * 16;
      const rec = { tag: tagAt(view, r), offset: view.getUint32(r + 8), length: view.getUint32(r + 12) };
      assertInFile(buffer, rec.offset, rec.length, `table '${rec.tag}'`);
      records.push(rec);
    }
    faces.push(standalone(view.getUint32(off), records.map(r => [r.tag, new Uint8Array(buffer, r.offset, r.length)])));
  }
  return faces;
};

/** Tables laid out as a file of their own, with its own checksums. A signature was made for the old layout: it is left out. */
const standalone = (flavor, tables) => writeSfnt(new Map(tables.filter(([tag, data]) => tag !== 'DSIG' && !(tag === 'head' && data.length < 12))), flavor);

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

export const hasUnicode = (g) => g.unicode !== undefined && g.unicode !== null;

/** Every code point that maps to a glyph entry: its main one first, then the others (fi: U+FB01, U+F001) */
export const codesOf = (g) => (hasUnicode(g) ? [g.unicode, ...(g.alts || [])] : []);

export const toHex = (n) => n.toString(16).toUpperCase().padStart(4, '0');

export const formatRange = (start, end) => {
  if (start === null || start === undefined || end === null || end === undefined) return 'Ligatures / Others';
  return `U+${toHex(start)} – U+${toHex(end)}`;
};

export const isHexColor = (c) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);

/** True for light colours (relative luminance > 0.6). Non-hex values count as dark. */
export const isLightColor = (color) => {
  if (!isHexColor(color)) return false;
  const hex = color.slice(1);
  const [r, g, b] = [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.6;
};

// Control characters are not allowed in XML at all, not even escaped: one would break the whole file
export const escapeXml = (s) => String(s)
  // eslint-disable-next-line no-control-regex
  .replace(/[\0-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]/g, '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&apos;');

const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\..*)?$/i;

/**
 * Make a string safe as a file name on Windows, macOS and Linux:
 * replaces invalid characters, strips trailing dots/spaces, avoids reserved
 * Windows device names and limits the length.
 */
export const sanitizeFileName = (s, maxLength = 120) => {
  let out = Array.from(String(s), ch => (ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127 || '/\\?%*:|"<>'.includes(ch) ? '-' : ch)).join('');
  // A leading dot hides the file on macOS and Linux (glyph names such as .null)
  out = out.replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '').replace(/^\.+/, '');
  // Cut, then strip again: Windows drops a trailing dot or space, which could merge two names
  if (Array.from(out).length > maxLength) out = Array.from(out).slice(0, maxLength).join('').replace(/[. ]+$/, '');
  if (WINDOWS_RESERVED.test(out)) out = `_${out}`;
  return out || 'file';
};

/** A safe file name that always keeps its end (" (2).ttf"): a long base is cut, never the extension. */
export const fileNameWithEnd = (base, end) => sanitizeFileName(base, 120 - end.length) + end;

// ---------------------------------------------------------------------------
// Export file naming
// ---------------------------------------------------------------------------

export const FILENAME_TOKENS = [
  { token: '{hex}', help: 'Code point, e.g. 0041' },
  { token: '{char}', help: 'The character itself (A), or the characters of a ligature (ক্ষ)' },
  { token: '{dec}', help: 'Decimal code point, e.g. 65' },
  { token: '{uniname}', help: 'Unicode name, e.g. Latin Capital Letter A' },
  { token: '{glyph}', help: 'Glyph name from the font, e.g. A, uni0995' },
  { token: '{name}', help: 'Unicode name, or the glyph name' },
  { token: '{index}', help: 'Glyph index in the font' },
  { token: '{block}', help: 'Unicode block, e.g. Basic Latin' },
  { token: '{fontName}', help: 'Font (and instance) name' },
];

// `other` names the glyphs without a character: a conjunct by the text that makes it, unless the preset is about glyph names
export const FILENAME_PRESETS = [
  { label: 'U+0041', unicode: 'U+{hex}', other: '{char}' }, // the default
  { label: 'uni0041', unicode: 'uni{hex}', other: '{glyph}' },
  { label: 'A (character)', unicode: '{char}', other: '{char}' },
  { label: 'Glyph name', unicode: '{glyph}', other: '{glyph}' },
  { label: 'U+0041 Latin Capital Letter A', unicode: 'U+{hex} {uniname}', other: '{char}' },
  { label: 'U+0041 Latin Capital Letter A in XYZ font', unicode: 'U+{hex} {uniname} in {fontName} font', other: '{char} in {fontName} font' },
  { label: '0065_U+0041 (sortable)', unicode: '{index}_U+{hex}', other: '{index}_{char}' },
];

/** Characters that make poor file names (controls, spaces, marks on their own). */
const safeCharToken = (cp) => {
  if (cp === undefined || cp === null) return '';
  const ch = String.fromCodePoint(cp);
  // Controls, spaces, and a dot (a name ending in "." loses it on Windows, "." alone is no name)
  if (/[\p{C}\p{Z}]/u.test(ch) || ch === '.') return `U+${toHex(cp)}`;
  // A lone combining mark is hard to read: put it on a dotted circle
  if (/\p{M}/u.test(ch)) return `\u25CC${ch}`;
  return ch;
};

/** Build an export file name (without extension) for one glyph. */
// A glyph moved on its own (dragged, or a move typed for a selection) keeps `dragFrom`: its own
// move before that (undefined where it had none), so Reset Position can put back exactly that.
const MOVE_KEYS = ['translateX', 'translateY'];

/** A glyph's own settings after a drag to (tx, ty). */
export const dragGlyphPatch = (own = {}, tx, ty) => ({
  ...own, translateX: tx, translateY: ty,
  dragFrom: own.dragFrom || { translateX: own.translateX, translateY: own.translateY },
});

/** A glyph's own settings with its drag undone. */
export const resetGlyphPatch = (own = {}) => {
  const patch = { ...own };
  const from = own.dragFrom || {};
  MOVE_KEYS.forEach(k => { if (from[k] === undefined) delete patch[k]; else patch[k] = from[k]; });
  delete patch.dragFrom;
  return patch;
};

/** Whether a glyph sits somewhere else than before it was dragged (its card then offers Reset Position). */
export const isMovedOnItsOwn = (own, global) => !!own?.dragFrom
  && MOVE_KEYS.some(k => (own[k] ?? global[k]) !== (own.dragFrom[k] ?? global[k]));

/** Digits for {index} in file names: 4, or more when the font has 10,000 glyphs or more (so names still sort). */
export const fileIndexWidth = (font) => Math.max(4, String(Math.max(0, (font?.numGlyphs || 1) - 1)).length);

export const buildGlyphFileName = (pattern, g, { fontName = 'font', blockName = '', indexWidth = 4 } = {}) => {
  const uni = g.unicode !== undefined && g.unicode !== null;
  // Fonts without glyph names (post table v3): use the AGL-style uniXXXX / uXXXXX names
  const glyphName = g.name && g.name !== '.notdef'
    ? g.name
    : (uni ? (g.unicode > 0xFFFF ? `u${toHex(g.unicode)}` : `uni${toHex(g.unicode)}`) : `glyph${g.index}`);
  // Ligatures / conjuncts: the characters that produce them ("ক্ষ")
  const seqToken = g.seq ? (g.seqKind === 'ligature' ? g.seq : `${g.seq} ${g.seqKind} ${g.index}`) : null;
  const values = {
    '{hex}': uni ? toHex(g.unicode) : 'NONE',
    '{char}': uni ? safeCharToken(g.unicode) : (seqToken || glyphName),
    '{dec}': uni ? String(g.unicode) : 'NONE',
    '{uniname}': uni ? (g.unicodeName || 'Unnamed') : (seqToken || glyphName),
    '{glyph}': glyphName,
    '{name}': g.unicodeName || glyphName,
    // Fonts with 10,000+ glyphs need more digits, or 10000 would sort before 9999
    '{index}': String(g.index).padStart(indexWidth, '0'),
    '{block}': blockName || 'Other',
    '{fontName}': fontName,
  };
  let out = pattern || '{index}';
  for (const [token, value] of Object.entries(values)) out = out.split(token).join(value);
  // Case-insensitive file systems (Windows/macOS) would merge "a" and "A"
  return sanitizeFileName(out);
};

// ---------------------------------------------------------------------------
// Glyph information (inspector)
// ---------------------------------------------------------------------------

export const getGlyphInfo = (g) => {
  const uni = g.unicode !== undefined && g.unicode !== null;
  const ch = uni ? String.fromCodePoint(g.unicode) : '';
  // A colour glyph is what its layers draw: its own outline is often empty
  const bbox = g.colorLayers?.length ? glyphBoundingBox(g) : g.glyph?.path?.commands?.length ? g.glyph.getBoundingBox() : null;
  const utf8 = uni ? Array.from(new TextEncoder().encode(ch)).map(b => b.toString(16).toUpperCase().padStart(2, '0')).join(' ') : '';
  const utf16 = uni ? Array.from({ length: ch.length }, (_, i) => ch.charCodeAt(i).toString(16).toUpperCase().padStart(4, '0')).join(' ') : '';
  return {
    char: ch || g.seq || '',
    rows: [
      ['Character', ch, uni],
      ['Code point', uni ? `U+${toHex(g.unicode)}` : '—', uni],
      ...(g.alts?.length ? [['Also mapped from', g.alts.map(c => `U+${toHex(c)}`).join(' '), true]] : []),
      ['Decimal', uni ? String(g.unicode) : '—', uni],
      ['Unicode name', uni ? g.unicodeName : '—', uni],
      ...(g.seq ? [
        ['Produced by', g.seq, true],
        ['Sequence', Array.from(g.seq).map(c => `U+${toHex(c.codePointAt(0))}`).join(' '), true],
        ['How', `${g.seqKind}${g.seqFeature ? ` · ${g.seqFeature}` : ''}`, false],
      ] : []),
      ['Glyph name', g.name || '— (not in font)', !!g.name],
      ['Glyph index', String(g.index), true],
      ['HTML entity', uni ? `&#x${toHex(g.unicode)};` : '—', uni],
      ['CSS escape', uni ? `\\${toHex(g.unicode)}` : '—', uni],
      ['JS escape', uni ? (g.unicode > 0xFFFF ? `\\u{${toHex(g.unicode)}}` : `\\u${toHex(g.unicode)}`) : '—', uni],
      ['UTF-8 bytes', utf8 || '—', uni],
      ['UTF-16', utf16 || '—', uni],
    ],
    metrics: [
      ['Advance width', g.glyph?.advanceWidth ?? '—'],
      ['Left side bearing', g.glyph?.leftSideBearing ?? (bbox ? Math.round(bbox.x1) : '—')],
      ['Bounding box', bbox ? `${Math.round(bbox.x1)}, ${Math.round(bbox.y1)} → ${Math.round(bbox.x2)}, ${Math.round(bbox.y2)}` : 'empty'],
      ['Ink size', bbox ? `${Math.round(bbox.x2 - bbox.x1)} × ${Math.round(bbox.y2 - bbox.y1)}` : '—'],
      ['Contours', outlineGlyphs(g).reduce((n, gl) => n + (gl?.path?.commands || []).filter(c => c.type === 'M').length, 0)],
      ['Units per em', g.fontMetrics?.unitsPerEm ?? '—'],
    ],
  };
};

// ---------------------------------------------------------------------------
// Persisted preferences
// ---------------------------------------------------------------------------

const PREFS_KEY = 'glyphscopex-prefs-v1';

export const loadPrefs = () => {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
};

/**
 * Saved values over defaults, keeping only saved values of the same type as the default
 * (one level deep), so a damaged or outdated saved preference can't break the app.
 */
export const mergeSaved = (defaults, saved) => {
  const out = { ...defaults };
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return out;
  for (const [key, def] of Object.entries(defaults)) {
    const v = saved[key];
    if (v === undefined || v === null || def === null || typeof v !== typeof def) continue;
    if (typeof v === 'number' && !Number.isFinite(v)) continue;
    if (typeof def === 'object') { if (!Array.isArray(def) && !Array.isArray(v)) out[key] = mergeSaved(def, v); continue; }
    out[key] = v;
  }
  return out;
};

export const savePrefs = (prefs) => {
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch { /* storage unavailable or full */ }
};

export const arrayBufferToBase64 = (buffer) => {
  const bytes = new Uint8Array(buffer);
  const CHUNK = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
  }
  return window.btoa(binary);
};

/** Format of font data (WOFF2 and collections are converted to plain sfnt on load). */
export const fontFormatFromBuffer = (buffer) => {
  const tag = buffer && buffer.byteLength >= 4 ? new DataView(buffer).getUint32(0) : 0;
  if (tag === 0x774F4646) return { mime: 'font/woff', css: 'woff' }; // "wOFF"
  if (tag === 0x4F54544F) return { mime: 'font/otf', css: 'opentype' }; // "OTTO"
  return { mime: 'font/ttf', css: 'truetype' };
};

/**
 * Read an entry of the font's name table (English, any platform).
 * opentype.js 2 groups names by platform (names.windows / names.macintosh / names.unicode).
 */
export const getFontName = (font, key) => {
  const names = font?.names;
  if (!names) return '';
  // A name of only spaces is no name
  const pick = (rec) => (rec ? [rec.en, ...Object.values(rec)].map(s => (typeof s === 'string' ? s.trim() : '')).find(Boolean) || '' : '');
  return pick(names.windows?.[key]) || pick(names.macintosh?.[key]) || pick(names.unicode?.[key]) || pick(names[key]);
};

/** The version of a font without the word most fonts begin it with: "Version 7.07" → "7.07". */
export const fontVersion = (font) => getFontName(font, 'version').replace(/^Version\s*/i, '');

export const getFontFamilyName = (font, fallback = 'Font') =>
  getFontName(font, 'preferredFamily') || getFontName(font, 'fontFamily') || getFontName(font, 'fullName') || fallback;

// ---------------------------------------------------------------------------
// Glyph layout & rendering (shared by cards, exports and the clipping scan)
// ---------------------------------------------------------------------------

/** The Move Y a positioning rests at: 10 for Base (taken off again in the layout), 0 for the others. */
export const positionOffset = (mode) => (mode === 'baseline' ? 10 : 0);

/**
 * Switch the positioning of the shared settings (indices = null) or of some glyphs, keeping every move:
 * a glyph's Move Y, and where it was before its drag, shift by the difference between the two modes'
 * resting values, so a glyph 5 px below the baseline ends up 5 px below the centre.
 * @returns {{ global: object, overrides: object }} new objects only where something changed
 */
export const applyPositioning = ({ global, overrides, indices = null, mode }) => {
  const shift = (o, d) => {
    if (!d) return o;
    const next = { ...o };
    if (typeof o.translateY === 'number') next.translateY = o.translateY + d;
    if (o.dragFrom && typeof o.dragFrom.translateY === 'number') next.dragFrom = { ...o.dragFrom, translateY: o.dragFrom.translateY + d };
    return next;
  };
  if (indices === null) {
    const d = positionOffset(mode) - positionOffset(global.positioning);
    const nextGlobal = { ...global, positioning: mode, translateY: global.translateY + d };
    let nextOverrides = overrides;
    // Glyphs that follow the shared positioning but hold a Move Y of their own move with it
    Object.entries(overrides).forEach(([i, o]) => {
      if (!o || 'positioning' in o) return;
      const moved = shift(o, d);
      if (moved !== o) { if (nextOverrides === overrides) nextOverrides = { ...overrides }; nextOverrides[i] = moved; }
    });
    return { global: nextGlobal, overrides: nextOverrides };
  }
  const nextOverrides = { ...overrides };
  indices.forEach(i => {
    const prev = overrides[i] || {};
    const d = positionOffset(mode) - positionOffset(prev.positioning ?? global.positioning);
    // With a positioning of its own, the glyph no longer follows the shared Move Y: write it in, also
    // where it was before its drag, so Reset Position brings it back to the same spot
    const own = {
      ...prev,
      translateY: prev.translateY ?? global.translateY,
      ...(prev.dragFrom ? { dragFrom: { ...prev.dragFrom, translateY: prev.dragFrom.translateY ?? global.translateY } } : {}),
    };
    const moved = shift(own, d);
    nextOverrides[i] = { ...moved, positioning: mode };
  });
  return { global, overrides: nextOverrides };
};

const getFontSize = (settings) => {
  const padFactor = 1 - (settings.padding / 100);
  const baseSize = Math.min(settings.canvasWidth, settings.canvasHeight) * padFactor;
  return { padFactor, fontSize: baseSize * settings.scale };
};

const getBaselineY = (g, settings, padFactor, bboxY1, bboxY2) => {
  if (settings.positioning === 'center') {
    // bboxY1/bboxY2 are in screen space (y grows downwards) for a glyph drawn at baseline 0
    return (settings.canvasHeight / 2) + settings.translateY + (bboxY2 - bboxY1) / 2 - bboxY2;
  }
  if (settings.positioning === 'metrics' && g.fontMetrics) {
    const totalHeight = g.fontMetrics.ascender - g.fontMetrics.descender;
    const baselineRatio = totalHeight ? g.fontMetrics.ascender / totalHeight : 0.8;
    const availableHeight = settings.canvasHeight * padFactor;
    return (settings.canvasHeight - availableHeight) / 2 + (availableHeight * baselineRatio) + settings.translateY;
  }
  // Base: the baseline at three quarters of the canvas height with the mode's own offset, at any canvas size
  // (a fixed 10 px drop would push the glyphs off a 24 or 32 px canvas)
  return (settings.canvasHeight * 0.75) + settings.translateY - positionOffset('baseline');
};

/** A glyph whose outline in the file can't be read, so it is shown empty. Known once its outline has been asked for. */
export const isDamagedGlyph = (g) => !!g?.glyph?.damaged;

const hasPath = (g) => {
  if (g?.colorLayers?.length) return true;
  const p = g?.glyph?.path;
  return !!(p && p.commands && p.commands.length > 0);
};

// ---------------------------------------------------------------------------
// Colour fonts (COLR v0 layers + CPAL palettes)
// ---------------------------------------------------------------------------

/** CPAL reader (opentype.js reads the counts as signed and fails on large palettes). */
const readCpal = (buffer, offset) => {
  const v = new DataView(buffer, offset);
  const numPaletteEntries = v.getUint16(2);
  const numPalettes = v.getUint16(4);
  const numColorRecords = v.getUint16(6);
  const recordsOffset = v.getUint32(8);
  const colorRecordIndices = [];
  for (let i = 0; i < numPalettes; i++) colorRecordIndices.push(v.getUint16(12 + i * 2));
  const colorRecords = [];
  for (let i = 0; i < numColorRecords; i++) colorRecords.push(v.getUint32(recordsOffset + i * 4));
  return { version: v.getUint16(0), numPaletteEntries, colorRecords, colorRecordIndices };
};

/**
 * opentype.parse with a fallback for fonts whose CPAL table opentype.js cannot read
 * (e.g. Segoe UI Emoji): parse with CPAL hidden, then read CPAL ourselves.
 */
const validCodePoint = (u) => Number.isInteger(u) && u >= 0 && u <= 0x10FFFF;

/** opentype.js divides the fraction of a 16.16 number by 65535: 10.5 comes out as 10.5000076. */
const fixedValue = (v) => (Number.isFinite(v) ? Math.round((Math.floor(v) + Math.round((v - Math.floor(v)) * 65535) / 65536) * 10000) / 10000 : v);
const exactFixed = (font) => {
  const { fvar, post } = font.tables || {};
  fvar?.axes?.forEach((a) => { ['minValue', 'defaultValue', 'maxValue'].forEach((k) => { a[k] = fixedValue(a[k]); }); });
  fvar?.instances?.forEach((i) => { Object.keys(i.coordinates || {}).forEach((t) => { i.coordinates[t] = fixedValue(i.coordinates[t]); }); });
  if (post && post.italicAngle !== undefined) post.italicAngle = fixedValue(post.italicAngle);
};

/** Move an outline by its left side bearing − xMin (nothing for most fonts, where the two are the same). */
const shiftPath = (path, glyf, index) => {
  let by = 0;
  try { by = glyfShift(glyf, index); } catch { /* as it stands */ }
  if (by) path.commands.forEach((c) => { ['x', 'x1', 'x2'].forEach((k) => { if (c[k] !== undefined) c[k] += by; }); });
};

/**
 * Make a parsed font safe to show when parts of it are damaged:
 * - a character map entry past U+10FFFF (String.fromCodePoint would throw) is dropped;
 * - a glyph whose outline can't be read (bad offset, a component that doesn't exist) is
 *   shown as an empty glyph instead of stopping the app. opentype.js reads outlines only
 *   when they are first used, so this has to be done for each glyph as it is handed out.
 *   Such a glyph is marked `damaged`.
 * and to draw it as browsers do: TrueType outlines start at their left side bearing.
 */
const glyfOf = new WeakMap(); // font → its outline tables, for glyphs of a variable font
const hardenFont = (font, buffer) => {
  exactFixed(font);
  if (hasSymbolMap(buffer)) font.symbolMap = true; // see glyphIdOf
  let glyf = null;
  try { glyf = font.outlinesFormat === 'truetype' ? readGlyfTables(buffer) : null; } catch { /* damaged tables: outlines as opentype.js reads them */ }
  if (glyf) glyfOf.set(font, glyf);
  const map = font.tables?.cmap?.glyphIndexMap;
  if (map) Object.keys(map).forEach(k => { if (!validCodePoint(Number(k))) delete map[k]; });
  const glyphs = font.glyphs;
  if (!glyphs?.get) return font;
  const get = glyphs.get.bind(glyphs);
  const done = new WeakSet();
  glyphs.get = (index) => {
    const glyph = get(index);
    if (!glyph || done.has(glyph)) return glyph;
    done.add(glyph);
    if (Array.isArray(glyph.unicodes) && !glyph.unicodes.every(validCodePoint)) glyph.unicodes = glyph.unicodes.filter(validCodePoint);
    if (glyph.unicode !== undefined && !validCodePoint(glyph.unicode)) glyph.unicode = glyph.unicodes?.[0];
    // opentype.js names the glyphs of some CID-keyed fonts with a bare number: written out as in the others (and in the Studio)
    if (typeof glyph.name === 'number') glyph.name = `cid${String(glyph.name).padStart(5, '0')}`;
    const desc = Object.getOwnPropertyDescriptor(glyph, 'path');
    if (desc?.get && desc.configurable) {
      let shift = !!glyf; // still to be done, once, on the outline read from the file
      Object.defineProperty(glyph, 'path', {
        configurable: true,
        get() {
          try {
            const path = desc.get.call(this);
            if (shift) { shift = false; shiftPath(path, glyf, index); }
            return path;
          } catch (e) {
            console.warn(`Glyph ${index} has a damaged outline and is shown empty:`, e?.message);
            const empty = new opentype.Path();
            empty.unitsPerEm = font.unitsPerEm;
            shift = false;
            glyph.damaged = true;
            desc.set?.call(this, empty);
            return empty;
          }
        },
        set(p) { shift = false; desc.set?.call(this, p); },
      });
    }
    return glyph;
  };
  return font;
};

const MOST_ENTRIES = 100000; // (the largest fonts have some 4,000)
/** Whether the lists of a layout table (scripts, their languages and features, lookups) are of a length that can be: opentype.js reads whatever a damaged one says, for minutes or until the memory is full. */
const layoutFits = (v, at) => {
  let left = MOST_ENTRIES; const count = (o) => { const n = v.getUint16(o); left -= n; if (left < 0) throw new RangeError('too many'); return n; };
  const each = (list, size, last, fn) => { const n = count(list); for (let i = 0; i < n; i++) fn(list + v.getUint16(list + 2 + i * size + last)); };
  try {
    each(at + v.getUint16(at + 4), 6, 4, (script) => {
      if (v.getUint16(script)) count(script + v.getUint16(script) + 4);
      const n = count(script + 2); for (let i = 0; i < n; i++) count(script + v.getUint16(script + 8 + i * 6) + 4);
    });
    each(at + v.getUint16(at + 6), 6, 4, (feature) => { count(feature + 2); });
    each(at + v.getUint16(at + 8), 2, 0, (lookup) => { count(lookup + 4); });
    return true;
  } catch { return false; }
};
/** The font without the layout tables that can't be read (their names are blotted out). */
const withoutBrokenLayout = (buffer) => {
  let out = buffer; const v = new DataView(buffer);
  for (let i = 0, n = v.getUint16(4); i < n; i++) {
    const r = 12 + i * 16; const tag = tagAt(v, r);
    if ((tag !== 'GSUB' && tag !== 'GPOS') || layoutFits(v, v.getUint32(r + 8))) continue;
    console.warn(`The ${tag} table is damaged and is left out`);
    if (out === buffer) out = buffer.slice(0);
    new Uint8Array(out)[r] = 0x78; // 'xSUB': ignored by opentype.js
  }
  return out;
};

/** Whether the long character maps (formats 12 and 13) name characters that can be: opentype.js writes down every one a damaged map says, up to four thousand million. */
const cmapFits = (buffer) => {
  const v = new DataView(buffer);
  for (let i = 0, n = v.getUint16(4); i < n; i++) {
    if (tagAt(v, 12 + i * 16) !== 'cmap') continue;
    const at = v.getUint32(12 + i * 16 + 8);
    for (let k = 0, subs = v.getUint16(at + 2); k < subs; k++) {
      const sub = at + v.getUint32(at + 4 + k * 8 + 4); if (sub + 16 > buffer.byteLength || ![12, 13].includes(v.getUint16(sub))) continue;
      let left = 0x110000; const groups = v.getUint32(sub + 12); if (sub + 16 + groups * 12 > buffer.byteLength) return false;
      for (let g = 0; g < groups; g++) { const from = v.getUint32(sub + 16 + g * 12); const to = v.getUint32(sub + 20 + g * 12); left -= Math.max(0, to - from + 1); if (to > 0x10FFFF || left < 0) return false; }
    }
  }
  return true;
};

/** opentype.js looks for variations and private values that a static CFF2 font can do without (as fillCff2 in fontlab/engine/project.js). */
const parseSfnt = (buffer) => {
  if (!cmapFits(buffer)) throw new RangeError('the character map is damaged');
  const font = opentype.parse(withoutBrokenLayout(buffer)); const top = font.tables?.cff2?.topDict;
  if (top) {
    top._vstore ||= {};
    (top._fdArray || []).forEach((fd) => { fd._privateDict ||= {}; fd._subrs ||= []; fd._subrsBias ||= 0; });
  }
  return font;
};

/** The font with its character map written the usual way, or null when it can't be read: opentype.js knows formats 0 (Macintosh), 4, 12 and 14 only. What it says of glyphs the font does not have is left out. */
const withUsualCmap = (buffer) => {
  try {
    const { tables, flavor } = readSfnt(buffer); const { map, symbol, uvs } = readCmap(tables.get('cmap')); const maxp = tables.get('maxp'); const glyphs = (maxp[4] << 8) | maxp[5]; map.forEach((g, c) => { if (g >= glyphs) map.delete(c); }); if (!map.size) return null;
    tables.set('cmap', writeCmap(map, { symbol, uvs })); return writeSfnt(tables, flavor);
  } catch { return null; }
};

export const parseFontBuffer = (buffer) => {
  try {
    return hardenFont(parseSfnt(buffer), buffer);
  } catch (err) {
    const plain = withUsualCmap(buffer);
    if (plain) try { return hardenFont(parseSfnt(plain), plain); } catch { /* something else is wrong */ }
    const view = new DataView(buffer);
    const numTables = view.getUint16(4);
    for (let i = 0; i < numTables; i++) {
      const r = 12 + i * 16;
      if (String.fromCharCode(...new Uint8Array(buffer, r, 4)) !== 'CPAL') continue;
      const copy = buffer.slice(0);
      new Uint8Array(copy).set([0x78, 0x50, 0x41, 0x4C], r); // 'xPAL': ignored by opentype.js
      const font = hardenFont(parseSfnt(copy), buffer);
      try { font.tables.cpal = readCpal(buffer, view.getUint32(r + 8)); } catch { /* no colours */ }
      return font;
    }
    // Bitmap-only colour fonts (Noto Color Emoji: CBDT, Apple: sbix) have no outlines to show
    const tags = new Set(Array.from({ length: numTables }, (_, i) => String.fromCharCode(...new Uint8Array(buffer, 12 + i * 16, 4))));
    if (!tags.has('glyf') && !tags.has('CFF ') && !tags.has('CFF2') && (tags.has('CBDT') || tags.has('sbix'))) {
      throw new Error('this is a bitmap colour font (CBDT/sbix) without outlines, which GlyphScopeX cannot show');
    }
    throw err;
  }
};

/** { palettes: string[][] (#rrggbbaa), layers: Map<glyphIndex, {glyph, paletteIndex}[]> } or null */
export const readColorFont = (font) => {
  const colr = font.tables.colr;
  if (!colr?.baseGlyphRecords?.length || !font.tables.cpal) return null;
  let palettes = [];
  try { palettes = font.palettes.getAll('hexa'); } catch { return null; }
  const layers = new Map();
  colr.baseGlyphRecords.forEach(rec => {
    const list = [];
    for (let l = 0; l < rec.numLayers; l++) {
      const layer = colr.layerRecords[rec.firstLayerIndex + l];
      // A layer pointing past the last glyph (a broken font) is skipped, not drawn as .notdef
      if (layer && layer.glyphID < font.glyphs.length) list.push({ glyph: font.glyphs.get(layer.glyphID), paletteIndex: layer.paletteIndex });
    }
    if (list.length) layers.set(rec.glyphID, list);
  });
  return layers.size ? { palettes, layers } : null;
};

/** Whether this glyph is drawn with its colour layers under these settings. */
export const usesColor = (g, settings) => !!(g?.colorLayers?.length && settings?.colorLayers !== false && (settings?.renderMode || 'fill') === 'fill');

/** The outline(s) that make up the glyph: its colour layers or the glyph itself. */
const outlineGlyphs = (g) => (g.colorLayers?.length ? g.colorLayers.map(l => l.glyph) : [g.glyph]);

/** opentype.js Path of the whole glyph (all colour layers merged). */
export const glyphPathAt = (g, x, y, size) => {
  const [first, ...rest] = outlineGlyphs(g);
  const path = first.getPath(x, y, size);
  rest.forEach(gl => path.extend(gl.getPath(x, y, size)));
  return path;
};

/** Bounding box in font units (y up), across colour layers. */
// Kept per glyph entry, so the clipping check doesn't rebuild the outline after every settings change
const bboxCache = new WeakMap();
export const glyphBoundingBox = (g) => {
  let box = bboxCache.get(g);
  if (!box) {
    const b = glyphPathAt(g, 0, 0, g.fontMetrics.unitsPerEm).getBoundingBox(); // y down
    box = { x1: b.x1, x2: b.x2, y1: -b.y2, y2: -b.y1 };
    bboxCache.set(g, box);
  }
  return { ...box };
};

/** Width and height of a glyph in font units as it stands on the canvas, turned; `spread` is how much a margin round it grows by the turn. */
export const turnedSize = (g, settings) => {
  const b = glyphBoundingBox(g);
  const angle = ((settings.rotate || 0) * Math.PI) / 180;
  const c = Math.abs(Math.cos(angle)), s = Math.abs(Math.sin(angle));
  const w = b.x2 - b.x1, h = b.y2 - b.y1;
  return w > 0 && h > 0 ? { w: w * c + h * s, h: w * s + h * c, spread: c + s } : { w: 0, h: 0, spread: 1 };
};

/**
 * Old glyph index → index of the same glyph in a newer version of the font: by name, else by
 * character. Glyphs with neither keep their number while the number of glyphs is the same.
 */
export const matchGlyphs = (before, after) => {
  const byName = new Map(), byCode = new Map();
  after.forEach(g => {
    if (g.name && !byName.has(g.name)) byName.set(g.name, g.index);
    codesOf(g).forEach(c => { if (!byCode.has(c)) byCode.set(c, g.index); });
  });
  const out = new Map();
  before.forEach(g => {
    const to = (g.name ? byName.get(g.name) : undefined) ?? (hasUnicode(g) ? byCode.get(g.unicode) : undefined)
      ?? (!g.name && !hasUnicode(g) && before.length === after.length ? g.index : undefined);
    if (to !== undefined) out.set(g.index, to);
  });
  return out;
};

/** Split "#rrggbbaa" into a 6-digit colour and an opacity (for SVG tools that lack hex8). */
export const splitHexAlpha = (c) => {
  const m = /^#([0-9a-f]{6})([0-9a-f]{2})$/i.exec(c || '');
  if (!m) return { color: c, opacity: 1 };
  return { color: `#${m[1]}`, opacity: Math.round((parseInt(m[2], 16) / 255) * 1000) / 1000 };
};

/** Colour of one layer in the chosen palette, or null where it takes the text colour (index 0xFFFF). */
const paletteColor = (g, layer, settings) => {
  if (layer.paletteIndex === 0xFFFF) return null;
  const pal = g.palettes?.[settings.palette || 0] || g.palettes?.[0];
  return pal?.[layer.paletteIndex] || null;
};

/**
 * Serialise an opentype.js Path to SVG path data.
 * (opentype.js 2's own toPathData() rounds tiny floats such as 7e-15 to NaN.)
 */
export const pathToD = (path, decimals = 2) => {
  const f = 10 ** decimals;
  const n = (v) => {
    const r = Math.round((Number.isFinite(v) ? v : 0) * f) / f;
    return Object.is(r, -0) ? '0' : String(r);
  };
  let d = '';
  for (const c of path?.commands || []) {
    if (c.type === 'M' || c.type === 'L') d += `${c.type}${n(c.x)} ${n(c.y)}`;
    else if (c.type === 'Q') d += `Q${n(c.x1)} ${n(c.y1)} ${n(c.x)} ${n(c.y)}`;
    else if (c.type === 'C') d += `C${n(c.x1)} ${n(c.y1)} ${n(c.x2)} ${n(c.y2)} ${n(c.x)} ${n(c.y)}`;
    else if (c.type === 'Z') d += 'Z';
  }
  return d;
};

/** Compute the SVG path of a glyph inside its canvas. Returns null for empty glyphs. */
export const computeGlyphLayout = (g, settings, decimals = 2) => {
  if (!hasPath(g)) return null;
  const { padFactor, fontSize } = getFontSize(settings);

  const measure = glyphPathAt(g, 0, 0, fontSize).getBoundingBox();
  const xPos = (settings.canvasWidth / 2) + settings.translateX - ((measure.x2 - measure.x1) / 2) - measure.x1;
  const yPos = getBaselineY(g, settings, padFactor, measure.y1, measure.y2);

  const finalPath = glyphPathAt(g, xPos, yPos, fontSize);
  const bb = finalPath.getBoundingBox();
  return {
    d: pathToD(finalPath, decimals),
    layers: usesColor(g, settings)
      ? g.colorLayers.map(l => {
        const own = paletteColor(g, l, settings);
        return { d: pathToD(l.glyph.getPath(xPos, yPos, fontSize), decimals), ...splitHexAlpha(own || settings.color), textColor: !own };
      })
      : null,
    bbox: { x1: bb.x1, y1: bb.y1, x2: bb.x2, y2: bb.y2 },
    yPos,
    fontScale: fontSize / g.fontMetrics.unitsPerEm,
    centerX: xPos + (measure.x1 + measure.x2) / 2,
    centerY: yPos + (measure.y1 + measure.y2) / 2,
  };
};

/** SVG transform for rotation & flipping, always around the canvas centre. */
export const getGlyphTransform = (settings) => {
  const cx = settings.canvasWidth / 2;
  const cy = settings.canvasHeight / 2;
  const sx = settings.flipH ? -1 : 1;
  const sy = settings.flipV ? -1 : 1;
  let t = `rotate(${settings.rotate || 0} ${cx} ${cy})`;
  if (sx !== 1 || sy !== 1) t += ` translate(${cx} ${cy}) scale(${sx} ${sy}) translate(${-cx} ${-cy})`;
  return t;
};

/**
 * Paint parameters for a glyph.
 * strokeWidth semantics: 1 = original weight, > 1 = bolder, < 1 = thinner
 * (thinning needs an opaque background, because it is done by painting a
 * background-coloured stroke over the glyph edges).
 */
export const getGlyphPaint = (settings) => {
  const sw = Number(settings.strokeWidth) || 0;
  const transparentBg = settings.backgroundColor === 'transparent';
  const none = { stroke: 'none', strokeWidth: 0, paintOrder: 'normal' };

  if (settings.renderMode === 'outline') {
    return { background: transparentBg ? null : settings.backgroundColor, fill: 'none', stroke: settings.color, strokeWidth: Math.max(sw, 0.25), paintOrder: 'normal' };
  }

  // In negative mode the canvas is painted with the glyph colour and the glyph with the background colour.
  const negative = settings.renderMode === 'negative';
  const glyphColor = negative ? (transparentBg ? '#ffffff' : settings.backgroundColor) : settings.color;
  const surroundColor = negative ? settings.color : (transparentBg ? null : settings.backgroundColor);

  let edge = none;
  if (sw > 1) edge = { stroke: glyphColor, strokeWidth: (sw - 1) * 2, paintOrder: 'stroke' };
  else if (sw < 1 && surroundColor) edge = { stroke: surroundColor, strokeWidth: (1 - sw) * 2, paintOrder: 'normal' };

  return { background: surroundColor, fill: glyphColor, ...edge };
};

/** How far a visible stroke reaches past the outline, in px (half the stroke width). */
export const strokeReach = (settings) => {
  const paint = getGlyphPaint(settings);
  return paint.stroke !== 'none' && paint.strokeWidth > 0 && paint.stroke !== paint.background ? paint.strokeWidth / 2 : 0;
};

/** Export options (separate from the per-glyph canvas settings). */
export const DEFAULT_EXPORT_OPTIONS = {
  trim: false,        // canvas = ink bounds (+ trimPadding) instead of the fixed canvas
  trimPadding: 0,     // px around the ink when trimming
  precision: 2,       // decimals in path data
  optimize: false,    // drop default attributes and identity transforms
  currentColor: false // fill="currentColor": the colour follows CSS (icons)
};

const round = (n) => Math.round(n * 100) / 100;

/**
 * Standalone SVG for one glyph plus its pixel size. Without options it is exactly what
 * the card shows; options trim the canvas to the ink, set precision and tidy the markup.
 */
export const buildGlyphExport = (g, settings, opts = {}) => {
  const o = { ...DEFAULT_EXPORT_OPTIONS, ...opts };
  const decimals = Math.max(0, Math.min(4, Number(o.precision) || 0));
  const layout = computeGlyphLayout(g, settings, decimals);
  const paint = getGlyphPaint(settings);
  const transform = getGlyphTransform(settings);
  const identity = !settings.rotate && !settings.flipH && !settings.flipV;

  let w = settings.canvasWidth;
  let h = settings.canvasHeight;
  let viewBox = `0 0 ${w} ${h}`;
  if (o.trim && layout) {
    // Ink bounds after rotation / flipping (both happen around the canvas centre)
    const cx = settings.canvasWidth / 2;
    const cy = settings.canvasHeight / 2;
    const rad = ((settings.rotate || 0) * Math.PI) / 180;
    const cos = Math.cos(rad), sin = Math.sin(rad);
    // A bolder weight or an outline is drawn with a stroke that reaches past the outline
    const reach = layout.layers ? 0 : strokeReach(settings);
    const x1 = layout.bbox.x1 - reach, y1 = layout.bbox.y1 - reach;
    const x2 = layout.bbox.x2 + reach, y2 = layout.bbox.y2 + reach;
    const pts = [[x1, y1], [x2, y1], [x1, y2], [x2, y2]].map(([x, y]) => {
      let dx = x - cx, dy = y - cy;
      if (settings.flipH) dx = -dx;
      if (settings.flipV) dy = -dy;
      return [cx + dx * cos - dy * sin, cy + dx * sin + dy * cos];
    });
    const pad = Math.max(0, Number(o.trimPadding) || 0);
    const minX = Math.floor(Math.min(...pts.map(p => p[0])) - pad);
    const minY = Math.floor(Math.min(...pts.map(p => p[1])) - pad);
    w = Math.max(1, Math.ceil(Math.max(...pts.map(p => p[0])) + pad) - minX);
    h = Math.max(1, Math.ceil(Math.max(...pts.map(p => p[1])) + pad) - minY);
    viewBox = `${minX} ${minY} ${w} ${h}`;
  }

  const recolor = (c) => (o.currentColor && c && c !== 'none' && c === settings.color ? 'currentColor' : c);
  const fill = recolor(paint.fill);
  const stroke = recolor(paint.stroke);
  let path = '';
  if (layout?.layers) {
    path = layout.layers.map(l => {
      // Only a layer that takes the text colour follows it: a black part of the drawing stays black
      const c = o.currentColor && l.textColor ? 'currentColor' : l.color;
      return `<path d="${l.d}" fill="${escapeXml(c)}"${l.opacity < 1 ? ` fill-opacity="${l.opacity}"` : ''}/>`;
    }).join('');
  } else if (layout) {
    if (o.optimize) {
      const strokeAttrs = stroke !== 'none' && paint.strokeWidth > 0
        ? ` stroke="${escapeXml(stroke)}" stroke-width="${round(paint.strokeWidth)}" stroke-linejoin="round"${paint.paintOrder === 'stroke' ? ' paint-order="stroke"' : ''}`
        : '';
      path = `<path d="${layout.d}"${fill === 'black' || fill === '#000000' ? '' : ` fill="${escapeXml(fill)}"`}${strokeAttrs}/>`;
    } else {
      path = `<path d="${layout.d}" fill="${escapeXml(fill)}" stroke="${escapeXml(stroke)}" stroke-width="${paint.strokeWidth}" stroke-linejoin="round" paint-order="${paint.paintOrder}"/>`;
    }
  }
  const bgBox = o.trim ? viewBox.split(' ') : ['0', '0', '100%', '100%'];
  const bg = paint.background ? `<rect x="${bgBox[0]}" y="${bgBox[1]}" width="${bgBox[2]}" height="${bgBox[3]}" fill="${escapeXml(recolor(paint.background))}"/>` : '';
  const body = o.optimize && identity ? path : `<g transform="${transform}">${path}</g>`;
  const svg = `<svg width="${w}" height="${h}" viewBox="${viewBox}" xmlns="http://www.w3.org/2000/svg">${bg}${body}</svg>`;
  // An <img> or a canvas has no CSS colour, so currentColor would draw black there:
  // PNGs and previews use the same SVG with the chosen colours written out.
  const rasterSvg = o.currentColor ? buildGlyphExport(g, settings, { ...o, currentColor: false }).svg : svg;
  return { svg, rasterSvg, width: w, height: h };
};

/** Full standalone SVG for one glyph (see buildGlyphExport for the options). */
export const generateGlyphSVG = (g, settings, opts) => buildGlyphExport(g, settings, opts).svg;

/**
 * How far a glyph reaches past each edge of its canvas, in canvas pixels (0 where it stays inside).
 * Takes translation, positioning, rotation and flipping into account. null for a glyph with no outline.
 */
export const glyphOverflow = (g, settings) => {
  if (!hasPath(g)) return null;
  const { padFactor, fontSize } = getFontSize(settings);
  const s = fontSize / g.fontMetrics.unitsPerEm;
  const raw = glyphBoundingBox(g); // font units, y up

  // Same bounding box as computeGlyphLayout measures (screen space, y down)
  const bx1 = raw.x1 * s, bx2 = raw.x2 * s;
  const by1 = -raw.y2 * s, by2 = -raw.y1 * s;
  const xPos = (settings.canvasWidth / 2) + settings.translateX - ((bx2 - bx1) / 2) - bx1;
  const yPos = getBaselineY(g, settings, padFactor, by1, by2);

  const cx = settings.canvasWidth / 2;
  const cy = settings.canvasHeight / 2;
  const angle = ((settings.rotate || 0) * Math.PI) / 180;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const reach = usesColor(g, settings) ? 0 : strokeReach(settings);
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of [[bx1 - reach, by1 - reach], [bx2 + reach, by1 - reach], [bx1 - reach, by2 + reach], [bx2 + reach, by2 + reach]]) {
    let px = x + xPos, py = y + yPos;
    if (settings.flipH) px = 2 * cx - px;
    if (settings.flipV) py = 2 * cy - py;
    const dx = px - cx, dy = py - cy;
    const rx = cx + dx * cos - dy * sin, ry = cy + dx * sin + dy * cos;
    if (rx < minX) minX = rx;
    if (rx > maxX) maxX = rx;
    if (ry < minY) minY = ry;
    if (ry > maxY) maxY = ry;
  }
  return {
    left: Math.max(0, -minX),
    top: Math.max(0, -minY),
    right: Math.max(0, maxX - settings.canvasWidth),
    bottom: Math.max(0, maxY - settings.canvasHeight),
  };
};

// Less than this past an edge doesn't count as cut off (antialiasing, rounding)
const CLIP_TOLERANCE = 1.5;
const CLIP_SIDES = ['top', 'right', 'bottom', 'left'];

/** The edges a glyph is cut off at, in the order top, right, bottom, left. */
export const clippedSides = (g, settings) => {
  const o = glyphOverflow(g, settings);
  return o ? CLIP_SIDES.filter(k => o[k] > CLIP_TOLERANCE) : [];
};

/** Fast analytic check whether a glyph is cut off by its canvas. */
export const isGlyphClipping = (g, settings) => clippedSides(g, settings).length > 0;

/**
 * The largest scale, no larger than the glyph's own, at which it is no longer cut off. Its position,
 * rotation and the rest stay as they are. The glyph's own scale when it already fits; null when it
 * would still be cut off at minScale (it sits too far out, or the canvas is too small for it).
 */
export const fitScale = (g, settings, minScale = 0.01) => {
  const at = (scale) => isGlyphClipping(g, { ...settings, scale });
  const current = settings.scale;
  if (!at(current)) return current;
  if (!(current > minScale) || at(minScale)) return null;
  let lo = minScale, hi = current; // lo fits, hi doesn't
  for (let i = 0; i < 24 && hi - lo > 1e-4; i++) {
    const mid = (lo + hi) / 2;
    if (at(mid)) hi = mid; else lo = mid;
  }
  // A tidy value for the scale field when it still fits
  const tidy = Math.floor(lo * 1000) / 1000;
  return tidy >= minScale && !at(tidy) ? tidy : lo;
};

/** The scale at which a glyph, turned and stroked as its settings say, fills the canvas inside its padding; null for no outline. */
export const fillScale = (g, settings) => {
  const { w, h, spread } = turnedSize(g, settings);
  if (!(w > 0 && h > 0)) return null;
  const room = getFontSize({ ...settings, scale: 1 }).fontSize;
  const stroke = usesColor(g, settings) ? 0 : 2 * strokeReach(settings) * spread;
  const scale = (g.fontMetrics.unitsPerEm / Math.max(w, h)) * Math.max(0, 1 - stroke / room);
  return Math.min(50, Math.max(0.01, Math.floor(scale * 100 + 1e-6) / 100));
};

/**
 * These settings on a canvas of another size. The glyph size follows the shorter side: when that
 * grows, the scale is made smaller to match, so the glyph itself stays the size it was.
 */
export const onCanvas = (settings, canvasWidth, canvasHeight) => {
  const by = Math.min(canvasWidth, canvasHeight) / Math.min(settings.canvasWidth, settings.canvasHeight);
  return { ...settings, canvasWidth, canvasHeight, scale: by > 1 ? Math.max(0.01, Math.floor((settings.scale / by) * 1000) / 1000) : settings.scale };
};

/** The canvas size, at least width × height and at most `max` a side, on which none of these glyphs ({ g, settings }) is cut off. */
export const roomyCanvas = (items, width, height, max = 4096) => {
  let w = width, h = height;
  let left = items;
  // A glyph takes its share of the new room on each side, so the size is reached in a few steps
  for (let pass = 0; pass < 40 && left.length; pass++) {
    let x = 0, y = 0;
    left = left.filter(({ g, settings }) => {
      const o = glyphOverflow(g, onCanvas(settings, w, h));
      if (!o || Math.max(o.left, o.right, o.top, o.bottom) <= CLIP_TOLERANCE) return false;
      x = Math.max(x, o.left, o.right);
      y = Math.max(y, o.top, o.bottom);
      return true;
    });
    const nw = x > CLIP_TOLERANCE ? Math.min(max, w + Math.ceil(x)) : w;
    const nh = y > CLIP_TOLERANCE ? Math.min(max, h + Math.ceil(y)) : h;
    if (nw === w && nh === h) break;
    w = nw; h = nh;
  }
  return { width: w, height: h };
};

/**
 * Turn a shift seen on the canvas into a change of the Move X / Move Y values.
 * The move is applied before the flips and the rotation, so those are undone here.
 */
export const screenToMove = (sx, sy, settings) => {
  const angle = ((settings.rotate || 0) * Math.PI) / 180;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  let dx = sx * cos + sy * sin;
  let dy = -sx * sin + sy * cos;
  if (settings.flipH) dx = -dx;
  if (settings.flipV) dy = -dy;
  return { dx, dy };
};

/**
 * The move (translateX / translateY) that brings a cut-off glyph just inside its canvas, at its
 * current size. The glyph's own move when it already fits; null when it is too big for the canvas
 * on some side, so no move can make it fit.
 */
export const moveInside = (g, settings) => {
  const current = { translateX: settings.translateX, translateY: settings.translateY };
  const o = glyphOverflow(g, settings);
  if (!o || !isGlyphClipping(g, settings)) return current;
  const cut = (v) => v > CLIP_TOLERANCE;
  if ((cut(o.left) && cut(o.right)) || (cut(o.top) && cut(o.bottom))) return null;
  // Wanted shift on screen: away from the edge it passes; past both edges, share what is over between them
  const away = (a, b) => (a > 0 && b > 0 ? (a - b) / 2 : a - b);
  const sx = away(o.left, o.right);
  const sy = away(o.top, o.bottom);
  const { dx: tx, dy: ty } = screenToMove(sx, sy, settings);
  const exact = { translateX: settings.translateX + tx, translateY: settings.translateY + ty };
  // Tidy numbers for the Move fields, as long as the glyph still fits with them
  for (const digits of [0, 1, 3]) {
    const f = 10 ** digits;
    const tidy = { translateX: Math.round(exact.translateX * f) / f, translateY: Math.round(exact.translateY * f) / f };
    if (!isGlyphClipping(g, { ...settings, ...tidy })) return tidy;
  }
  return isGlyphClipping(g, { ...settings, ...exact }) ? null : exact;
};

// ---------------------------------------------------------------------------
// Raster export
// ---------------------------------------------------------------------------

// Browsers refuse bigger canvases (Safari on phones stops at about 16.7 million pixels)
export const PNG_MAX_SIDE = 16384;
export const PNG_MAX_AREA = 16777216;

/** The PNG scale actually used: the one asked for, made smaller when the image would be too big to draw. */
export const pngScaleFor = (width, height, wanted) => {
  const W = Math.max(1, width), H = Math.max(1, height);
  return Math.max(0.01, Math.min(wanted, PNG_MAX_SIDE / W, PNG_MAX_SIDE / H, Math.sqrt(PNG_MAX_AREA / (W * H))));
};

export const svgToPng = (svgString, width, height, wantedScale = 1) => {
  const scaleFactor = pngScaleFor(width, height, wantedScale);
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' }));

    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(width * scaleFactor));
        canvas.height = Math.max(1, Math.round(height * scaleFactor));
        const ctx = canvas.getContext('2d');
        ctx.scale(scaleFactor, scaleFactor);
        ctx.drawImage(img, 0, 0, width, height);
        canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('PNG encoding failed'))), 'image/png');
      } catch (err) {
        reject(err);
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    img.onerror = (e) => { URL.revokeObjectURL(url); reject(e); };
    img.src = url;
  });
};

// ---------------------------------------------------------------------------
// Sprite sheet
// ---------------------------------------------------------------------------

const SPRITE_MAX_DIM = 16000;

export const computeSpriteLayout = (count, preferredCell = 90) => {
  let cell = Math.max(16, Math.min(512, Math.round(preferredCell) || 90));
  let fontSize = Math.round(cell * 0.56);
  let cols;
  if (count < 1000) cols = Math.ceil(Math.sqrt(count * 0.6));
  else if (count <= 1500) cols = Math.ceil(Math.sqrt(count * 0.75));
  else cols = Math.ceil(Math.sqrt(count));
  cols = Math.max(1, cols);
  let rows = Math.ceil(count / cols);

  const maxSide = Math.max(cols, rows) * cell;
  if (maxSide > SPRITE_MAX_DIM) {
    const ratio = SPRITE_MAX_DIM / maxSide;
    cell = Math.max(16, Math.floor(cell * ratio));
    fontSize = Math.max(9, Math.floor(fontSize * ratio));
    // Re-balance into a square-ish grid that fits the limit
    cols = Math.min(Math.floor(SPRITE_MAX_DIM / cell), Math.max(1, Math.ceil(Math.sqrt(count))));
    rows = Math.ceil(count / cols);
  }
  return { cell, fontSize, cols, rows, width: cols * cell, height: rows * cell };
};

/**
 * Position of each glyph centred inside its sprite cell. A glyph drawn in colours by its settings also
 * gives `layers`: { path, color, opacity }, with no colour where a layer takes the colour of the sheet.
 */
export const getSpriteCells = (targets, layout, getSettings = () => null) => targets.map((g, i) => {
  const x = (i % layout.cols) * layout.cell;
  const y = Math.floor(i / layout.cols) * layout.cell;
  if (!hasPath(g)) return { g, x, y, path: null };
  let size = layout.fontSize;
  let bbox = glyphPathAt(g, 0, 0, size).getBoundingBox();
  // A wide or tall glyph (a long dash, a ligature, a big icon) shrinks to fit its cell
  const largest = Math.max(bbox.x2 - bbox.x1, bbox.y2 - bbox.y1);
  if (largest > layout.cell * 0.9) {
    size *= (layout.cell * 0.9) / largest;
    bbox = glyphPathAt(g, 0, 0, size).getBoundingBox();
  }
  const px = x + (layout.cell - (bbox.x2 - bbox.x1)) / 2 - bbox.x1;
  const py = y + (layout.cell - (bbox.y2 - bbox.y1)) / 2 - bbox.y1;
  const settings = getSettings(g);
  const layers = settings && usesColor(g, settings)
    ? g.colorLayers.map((l) => { const own = paletteColor(g, l, settings); return { path: l.glyph.getPath(px, py, size), ...(own ? splitHexAlpha(own) : { color: null, opacity: 1 }) }; })
    : null;
  return { g, x, y, path: glyphPathAt(g, px, py, size), ...(layers ? { layers } : {}) };
});

export const spriteKey = (g) => (hasUnicode(g) ? `U+${toHex(g.unicode)}` : (g.name || `glyph_${g.index}`));

// ---------------------------------------------------------------------------
// Font subsetting & WOFF
// ---------------------------------------------------------------------------

/**
 * Create a new font containing only the given glyph indices (+ .notdef).
 * `getGlyph(index)` lets the caller supply glyphs of a variable-font instance.
 * Note: opentype.js always writes CFF-flavoured OpenType (.otf) data, so the
 * result is always a static font.
 */
export const createSubset = (originalFont, glyphIndices, { getGlyph, styleName, familySuffix = ' Subset' } = {}) => {
  const fetchGlyph = getGlyph || ((i) => originalFont.glyphs.get(i));
  const indices = Array.from(glyphIndices).filter(i => i !== 0).sort((a, b) => a - b);

  const glyphs = [0, ...indices].map((index, i) => {
    const src = fetchGlyph(index);
    if (!src) return null;
    const isNotdef = i === 0;
    // U+0000 is reserved for the ".null" glyph by opentype.js
    const codePoints = isNotdef ? [] : (src.unicodes?.length ? src.unicodes : (src.unicode !== undefined ? [src.unicode] : [])).filter(cp => cp !== 0);
    const copy = new opentype.Glyph({
      name: isNotdef ? '.notdef' : (src.name && src.name !== '.notdef' && src.name !== '.null' ? src.name : `glyph${index}`),
      unicode: codePoints[0],
      advanceWidth: src.advanceWidth || 0,
      path: src.path,
    });
    copy.unicodes = [...codePoints];
    return copy;
  }).filter(Boolean);

  const family = getFontFamilyName(originalFont, 'Font');
  return new opentype.Font({
    familyName: `${family}${familySuffix}`,
    styleName: styleName || getFontName(originalFont, 'fontSubfamily') || 'Regular',
    unitsPerEm: originalFont.unitsPerEm,
    ascender: originalFont.ascender,
    descender: originalFont.descender,
    glyphs,
  });
};

// ---------------------------------------------------------------------------
// Variable fonts
// ---------------------------------------------------------------------------

export const isVariableFont = (font) => !!(font?.tables?.fvar?.axes?.length && font.variation);

export const getVariationAxes = (font) => (isVariableFont(font) ? font.tables.fvar.axes : []);

export const getDefaultCoords = (font) =>
  Object.fromEntries(getVariationAxes(font).map(a => [a.tag, a.defaultValue]));

/** Stable string form of a coordinates object (used as cache / memo key). */
export const coordsToKey = (coords) => (coords ? Object.keys(coords).sort().map(k => `${k}=${coords[k]}`).join(',') : '');

export const keyToCoords = (key) => (key ? Object.fromEntries(key.split(',').map(p => { const [k, v] = p.split('='); return [k, Number(v)]; })) : null);

const sameCoords = (a, b) => coordsToKey(a) === coordsToKey(b);

export const getNamedInstances = (font) => {
  if (!isVariableFont(font)) return [];
  const defaults = getDefaultCoords(font);
  return (font.tables.fvar.instances || []).map((inst, i) => ({
    index: i,
    name: inst.name?.en || Object.values(inst.name || {})[0] || `Instance ${i + 1}`,
    coordinates: { ...defaults, ...inst.coordinates },
  }));
};

/** Name of the named instance matching `coords`, or null for custom values. */
export const getInstanceName = (font, coords) => {
  if (!isVariableFont(font) || !coords) return null;
  return getNamedInstances(font).find(inst => sameCoords(inst.coordinates, coords))?.name || null;
};

export const isDefaultCoords = (font, coords) => !coords || sameCoords(coords, getDefaultCoords(font));

/** A name for a position no named instance has: "wdth90 wght650". */
export const positionLabel = (coords) => coordsToKey(coords).replace(/=/g, '').replace(/,/g, ' ');
const POSITION_LABEL = /^[ -~]{4}-?\d+(\.\d+)?( [ -~]{4}-?\d+(\.\d+)?)*$/;

/** Slider step of an axis: whole numbers on a wide one, finer where its default or end lies between them (width 62.5 to 125, default 100). */
export const axisStep = ({ minValue, maxValue, defaultValue, min = minValue, max = maxValue, default: def = defaultValue }) => {
  const range = max - min;
  let step = range > 50 ? 1 : range > 5 ? 0.1 : 0.01;
  const reached = (v) => Math.abs((v - min) / step - Math.round((v - min) / step)) < 1e-3;
  while (step > 0.01 && !(reached(def) && reached(max))) step /= 10;
  return Number(step.toFixed(2));
};

/** A slider's or typed value for an axis: inside its range, and at its end when the last step stops just short of it. */
export const axisValue = ({ minValue, maxValue, min = minValue, max = maxValue }, v) => (max - v < 0.01 ? max : Math.max(min, v));

/**
 * opentype.js' getTransform() also writes the varied advance width / LSB back onto
 * the *source* glyph (when the font has an HVAR table). Restore them so the default
 * instance stays untouched.
 */
const variators = new WeakMap(); // font → its glyfVariator, or null
const variatorOf = (font) => {
  if (!variators.has(font)) {
    let vary = null;
    try { vary = glyfVariator(glyfOf.get(font), font.tables.fvar.axes); } catch (e) { console.warn('The variation data could not be read', e); }
    variators.set(font, vary);
  }
  return variators.get(font);
};
/** The width HVAR gives a glyph at a position; undefined where the font has none that can be read. */
const hvarWidth = (font, glyph, coords) => {
  if (!font.tables.hvar) return undefined;
  try { return Math.round(glyph.advanceWidth + font.variation.process.getVariableAdjustment(glyph.index, 'hvar', 'advanceWidth', coords)); } catch { return undefined; }
};
const transformGlyph = (font, glyph, coords) => {
  if (!font?.variation) return glyph; // a static font: nothing to vary
  const vary = variatorOf(font);
  if (vary) {
    try {
      const { commands, advanceWidth, leftSideBearing } = vary(glyph.index, coords);
      const path = new opentype.Path();
      path.commands = commands;
      path.unitsPerEm = font.unitsPerEm;
      // Widths come from HVAR where the font has it, as browsers take them
      const width = hvarWidth(font, glyph, coords) ?? advanceWidth;
      const varied = new opentype.Glyph({ index: glyph.index, name: glyph.name, advanceWidth: width, leftSideBearing, path });
      varied.unicode = glyph.unicode; // set afterwards: the constructor refuses U+0000
      varied.unicodes = [...(glyph.unicodes || [])];
      if (glyph.damaged) varied.damaged = true;
      return varied;
    } catch (e) {
      console.warn(`Glyph ${glyph.index} could not be varied; showing its default shape`, e);
      return glyph;
    }
  }
  // opentype.js can vary a CFF2 outline only once it has read the default one
  if (font.tables.cff2) try { void glyph.path; } catch { /* said when it is drawn */ }
  const { advanceWidth, leftSideBearing } = glyph;
  let varied;
  try {
    varied = font.variation.getTransform(glyph, coords);
  } catch (e) {
    // Damaged variation data (a missing component, bad deltas): show the default outline
    console.warn(`Glyph ${glyph.index} could not be varied; showing its default shape`, e);
    glyph.advanceWidth = advanceWidth;
    glyph.leftSideBearing = leftSideBearing;
    varied = glyph;
  }
  if (varied !== glyph) {
    glyph.advanceWidth = advanceWidth;
    glyph.leftSideBearing = leftSideBearing;
    varied.path.unitsPerEm = font.unitsPerEm; // or it is drawn as if the font had 1,000 units
  }
  return varied;
};

/** The glyph of a variable font at the given axis coordinates. */
export const getVariedGlyph = (font, glyph, coords) => (isVariableFont(font) && coords ? transformGlyph(font, glyph, coords) : glyph);
/** Only its width there: most fonts give that without the outline, which for all the letters of a Chinese font takes seconds. */
export const variedWidth = (font, glyph, coords) => (isVariableFont(font) && coords ? hvarWidth(font, glyph, coords) ?? transformGlyph(font, glyph, coords).advanceWidth : glyph.advanceWidth) || 0;

const colourLayers = new WeakMap(); // font → glyph id → its colour layers
/** The glyphs that draw this one (an id): itself, or its colour layers in a font that gives it no outline of its own. */
export const drawnBy = (font, id) => {
  if (!font?.tables?.colr) return [id];
  if (!colourLayers.has(font)) colourLayers.set(font, readColorFont(font)?.layers || new Map());
  const layers = colourLayers.get(font).get(id);
  return layers && !font.glyphs.get(id).path?.commands?.length ? layers.map(l => l.glyph.index) : [id];
};
/** The glyph at the given axis coordinates with everything that draws it in one outline. */
export const wholeGlyph = (font, glyph, coords) => {
  const own = getVariedGlyph(font, glyph, coords); const ids = drawnBy(font, glyph.index);
  if (ids[0] === glyph.index) return own;
  const path = new opentype.Path(); path.unitsPerEm = font.unitsPerEm;
  ids.forEach(id => path.extend(getVariedGlyph(font, font.glyphs.get(id), coords).path));
  return new opentype.Glyph({ index: glyph.index, name: glyph.name, advanceWidth: own.advanceWidth, path });
};

/**
 * Wrap the app's glyph entries so that `entry.glyph` returns the outline at the
 * given instance. The varied glyph is computed lazily and cached per entry, so
 * only glyphs that are actually rendered or scanned pay the cost.
 */
export const createInstanceEntries = (entries, font, coords) => entries.map(base => {
  let varied = null;
  const entry = { ...base };
  // the layers of a colour glyph vary as the glyph does
  if (base.colorLayers) {
    let layers = null;
    Object.defineProperty(entry, 'colorLayers', { enumerable: true, get() { layers ||= base.colorLayers.map(l => ({ ...l, glyph: transformGlyph(font, l.glyph, coords) })); return layers; } });
  }
  Object.defineProperty(entry, 'glyph', {
    enumerable: true,
    get() {
      if (!varied) varied = transformGlyph(font, base.glyph, coords);
      return varied;
    },
  });
  return entry;
});

const zlibCompress = async (bytes) => {
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
};

const inflate = async (bytes) => {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
};

export const isWoff = (buffer) => buffer.byteLength > 44 && new DataView(buffer).getUint32(0) === 0x774F4646; // "wOFF"

/** WOFF 1.0 → sfnt (TTF/OTF), so every loaded font has plain sfnt data. */
export const woffToSfnt = async (buffer) => {
  const view = new DataView(buffer);
  const flavor = view.getUint32(4);
  const numTables = view.getUint16(12);
  assertInFile(buffer, 44, numTables * 20, 'the WOFF table directory');
  const tables = [];
  for (let i = 0; i < numTables; i++) {
    const r = 44 + i * 20;
    const t = { tag: tagAt(view, r), offset: view.getUint32(r + 4), compLength: view.getUint32(r + 8), origLength: view.getUint32(r + 12) };
    assertInFile(buffer, t.offset, t.compLength, `WOFF table ${i + 1}`);
    tables.push(t);
  }
  const datas = await Promise.all(tables.map(t => {
    const raw = new Uint8Array(buffer, t.offset, t.compLength);
    return t.compLength < t.origLength ? inflate(raw) : Promise.resolve(raw);
  }));
  return standalone(flavor, tables.map((t, i) => [t.tag, datas[i]]));
};

// ---------------------------------------------------------------------------
// sfnt editing: name table & table replacement
// ---------------------------------------------------------------------------

const tableChecksum = (bytes) => {
  const padded = new Uint8Array((bytes.length + 3) & ~3);
  padded.set(bytes);
  const v = new DataView(padded.buffer);
  let sum = 0;
  for (let i = 0; i < padded.length; i += 4) sum = (sum + v.getUint32(i)) >>> 0;
  return sum;
};

/** Rebuild an sfnt with some tables replaced (Map tag → Uint8Array); fixes checksums. */
export const replaceSfntTables = (buffer, replacements) => {
  const view = new DataView(buffer);
  const numTables = view.getUint16(4);
  const tables = [];
  for (let i = 0; i < numTables; i++) {
    const r = 12 + i * 16;
    const tag = String.fromCharCode(...new Uint8Array(buffer, r, 4));
    const data = replacements.get(tag) || new Uint8Array(buffer, view.getUint32(r + 8), view.getUint32(r + 12));
    tables.push({ tag, data: new Uint8Array(data) });
  }
  const headerSize = 12 + numTables * 16;
  const total = tables.reduce((sum, t) => sum + ((t.data.length + 3) & ~3), headerSize);
  const out = new Uint8Array(total);
  const o = new DataView(out.buffer);
  out.set(new Uint8Array(buffer, 0, 12), 0);
  let cursor = headerSize;
  let headOffset = -1;
  tables.forEach((t, i) => {
    if (t.tag === 'head') {
      headOffset = cursor;
      new DataView(t.data.buffer, t.data.byteOffset, t.data.byteLength).setUint32(8, 0); // checkSumAdjustment
    }
    const rec = 12 + i * 16;
    for (let k = 0; k < 4; k++) o.setUint8(rec + k, t.tag.charCodeAt(k));
    o.setUint32(rec + 4, tableChecksum(t.data));
    o.setUint32(rec + 8, cursor);
    o.setUint32(rec + 12, t.data.length);
    out.set(t.data, cursor);
    cursor += (t.data.length + 3) & ~3;
  });
  if (headOffset >= 0) o.setUint32(headOffset + 8, (0xB1B0AFBA - tableChecksum(out)) >>> 0);
  return out.buffer;
};

const RIBBI = ['regular', 'bold', 'italic', 'bold italic'];

/**
 * Give a font its own family/style names (e.g. a static instance cut from a variable
 * font), so several instances can be installed side by side. A style that only names a position
 * ("wght550") says nothing of the slope, so an italic font keeps its Italic there.
 */
export const renameSfnt = (buffer, family, style) => {
  const view = new DataView(buffer);
  const numTables = view.getUint16(4);
  let nameOff = -1;
  for (let i = 0; i < numTables; i++) {
    const r = 12 + i * 16;
    if (String.fromCharCode(...new Uint8Array(buffer, r, 4)) === 'name') nameOff = view.getUint32(r + 8);
  }
  if (nameOff < 0) return buffer;
  const tableRange = (tag) => {
    for (let i = 0; i < numTables; i++) {
      const r = 12 + i * 16;
      if (String.fromCharCode(...new Uint8Array(buffer, r, 4)) === tag) return { offset: view.getUint32(r + 8), length: view.getUint32(r + 12) };
    }
    return null;
  };

  if (POSITION_LABEL.test(style)) {
    const at = (tag, o) => { const t = tableRange(tag); return t && t.length >= o + 2 ? view.getInt16(t.offset + o) : 0; };
    const ital = /(?:^| )ital(\S+)/.exec(style);
    if (ital ? Number(ital[1]) > 0 : at('OS/2', 62) & 1 || at('post', 4) || at('post', 6)) style = `${style} Italic`;
  }

  const count = view.getUint16(nameOff + 2);
  const storage = nameOff + view.getUint16(nameOff + 4);
  const keep = [];
  const replaced = new Set([1, 2, 3, 4, 6, 16, 17]);
  for (let i = 0; i < count; i++) {
    const r = nameOff + 6 + i * 12;
    const rec = { platformID: view.getUint16(r), encodingID: view.getUint16(r + 2), languageID: view.getUint16(r + 4), nameID: view.getUint16(r + 6) };
    if (replaced.has(rec.nameID) || rec.languageID >= 0x8000) continue; // (lang-tag records are dropped: format 0)
    rec.bytes = new Uint8Array(buffer, storage + view.getUint16(r + 10), view.getUint16(r + 8));
    keep.push(rec);
  }

  const isRibbi = RIBBI.includes(style.toLowerCase());
  const isItalic = /\bitalic\b/i.test(style);
  // "Oblique" keeps its own style-linked family, so an Oblique and an Italic instance don't clash
  const isOblique = !isItalic && /\boblique\b/i.test(style);
  const isBold = isRibbi && /\bbold\b/i.test(style);
  // Outside the four basic styles, the style-linked family keeps the weight ("Family Light")
  // and the subfamily says only Regular or Italic
  const legacyFamily = isRibbi ? family : `${family} ${style.replace(/\s*\bitalic\b\s*/gi, ' ').trim()}`.trim();
  const legacyStyle = isRibbi ? (isBold && isItalic ? 'Bold Italic' : isBold ? 'Bold' : isItalic ? 'Italic' : 'Regular') : (isItalic ? 'Italic' : 'Regular');
  // PostScript names allow printable ASCII only: never let a non-Latin name leave it empty
  const psPart = (s, fallback) => plainLetters(s).replace(/[^A-Za-z0-9]/g, '') || fallback;
  const ps = `${psPart(family, 'Font')}-${psPart(style, 'Regular')}`.slice(0, 63);
  const values = {
    1: legacyFamily,
    2: legacyStyle,
    3: `GlyphScopeX: ${ps}`,
    4: `${family} ${style}`,
    6: ps,
    ...(isRibbi ? {} : { 16: family, 17: style }),
  };
  const utf16 = (str) => {
    const b = new Uint8Array(str.length * 2);
    for (let i = 0; i < str.length; i++) { b[i * 2] = str.charCodeAt(i) >> 8; b[i * 2 + 1] = str.charCodeAt(i) & 0xFF; }
    return b;
  };
  const ascii = (str) => Uint8Array.from(Array.from(str).map(c => (c.charCodeAt(0) < 128 ? c.charCodeAt(0) : 63)));
  Object.entries(values).forEach(([id, value]) => {
    keep.push({ platformID: 3, encodingID: 1, languageID: 0x409, nameID: Number(id), bytes: utf16(value), own: true });
    keep.push({ platformID: 1, encodingID: 0, languageID: 0, nameID: Number(id), bytes: ascii(value), own: true });
  });
  // String offsets are 16-bit: drop the largest kept records until the strings fit in 64 KB
  let storageSize = keep.reduce((sum, r) => sum + r.bytes.length, 0);
  while (storageSize > 0xFFFF) {
    let largest = -1;
    keep.forEach((r, i) => { if (!r.own && (largest < 0 || r.bytes.length > keep[largest].bytes.length)) largest = i; });
    if (largest < 0) break;
    storageSize -= keep[largest].bytes.length;
    keep.splice(largest, 1);
  }
  keep.sort((a, b) => a.platformID - b.platformID || a.encodingID - b.encodingID || a.languageID - b.languageID || a.nameID - b.nameID);

  const header = 6 + keep.length * 12;
  const total = header + keep.reduce((sum, r) => sum + r.bytes.length, 0);
  const table = new Uint8Array(total);
  const t = new DataView(table.buffer);
  t.setUint16(0, 0);
  t.setUint16(2, keep.length);
  t.setUint16(4, header);
  let strOff = 0;
  keep.forEach((r, i) => {
    const o = 6 + i * 12;
    t.setUint16(o, r.platformID);
    t.setUint16(o + 2, r.encodingID);
    t.setUint16(o + 4, r.languageID);
    t.setUint16(o + 6, r.nameID);
    t.setUint16(o + 8, r.bytes.length);
    t.setUint16(o + 10, strOff);
    table.set(r.bytes, header + strOff);
    strOff += r.bytes.length;
  });
  const replacements = new Map([['name', table]]);
  // Style bits must match the names, or apps group the instance with the wrong style:
  // OS/2 fsSelection (italic 0x01, bold 0x20, regular 0x40) and head macStyle (bold 1, italic 2)
  const os2 = tableRange('OS/2');
  if (os2 && os2.length >= 64) {
    const data = new Uint8Array(buffer.slice(os2.offset, os2.offset + os2.length));
    const d = new DataView(data.buffer);
    let fs = d.getUint16(62) & ~(0x01 | 0x20 | 0x40 | 0x200);
    if (isItalic) fs |= 0x01;
    if (isOblique && d.getUint16(0) >= 4) fs |= 0x200;
    if (isBold) fs |= 0x20;
    if (!isItalic && !isBold) fs |= 0x40;
    d.setUint16(62, fs);
    replacements.set('OS/2', data);
  }
  const head = tableRange('head');
  if (head && head.length >= 46) {
    const data = new Uint8Array(buffer.slice(head.offset, head.offset + head.length));
    const d = new DataView(data.buffer);
    d.setUint16(44, (d.getUint16(44) & ~0x03) | (isBold ? 0x01 : 0) | (isItalic ? 0x02 : 0));
    replacements.set('head', data);
  }
  return replaceSfntTables(buffer, replacements);
};

/** The embedding right a font gives (OS/2 fsType). Where an older font sets several, the most liberal one counts. */
export const embeddingLabel = (font) => {
  const fsType = font?.tables?.os2?.fsType ?? 0;
  return fsType & 0x0008 ? 'Editable' : fsType & 0x0004 ? 'Preview & print' : fsType & 0x0002 ? 'Restricted' : 'Installable';
};

/** OS/2 fsType: what the font licence allows (embedding / subsetting). */
export const getEmbeddingPermissions = (font) => {
  const fsType = font?.tables?.os2?.fsType ?? 0;
  return {
    restricted: (fsType & 0x000F) === 0x0002,
    noSubsetting: !!(fsType & 0x0100),
    bitmapOnly: !!(fsType & 0x0200),
  };
};

/** Wrap an sfnt (TTF/OTF) binary into a WOFF 1.0 container. */
export const sfntToWoff = async (sfntBuffer) => {
  const sfnt = new DataView(sfntBuffer);
  const numTables = sfnt.getUint16(4);
  const tables = [];
  for (let i = 0; i < numTables; i++) {
    const rec = 12 + i * 16;
    tables.push({
      tag: sfnt.getUint32(rec),
      checksum: sfnt.getUint32(rec + 4),
      offset: sfnt.getUint32(rec + 8),
      length: sfnt.getUint32(rec + 12),
    });
  }
  tables.sort((a, b) => a.tag - b.tag);

  const align4 = (n) => (n + 3) & ~3;
  let totalSfntSize = 12 + 16 * numTables;
  for (const t of tables) {
    const orig = new Uint8Array(sfntBuffer, t.offset, t.length);
    const comp = await zlibCompress(orig);
    t.data = comp.length < orig.length ? comp : orig;
    totalSfntSize += align4(t.length);
  }

  const headerSize = 44 + 20 * numTables;
  let size = headerSize;
  for (const t of tables) { t.woffOffset = size; size += align4(t.data.length); }

  const out = new ArrayBuffer(size);
  const view = new DataView(out);
  const bytes = new Uint8Array(out);
  view.setUint32(0, 0x774F4646); // 'wOFF'
  view.setUint32(4, sfnt.getUint32(0)); // flavor
  view.setUint32(8, size);
  view.setUint16(12, numTables);
  view.setUint16(14, 0);
  view.setUint32(16, totalSfntSize);
  view.setUint16(20, 1); // major version
  view.setUint16(22, 0);
  // meta & private blocks (24..43) stay zero
  tables.forEach((t, i) => {
    const rec = 44 + i * 20;
    view.setUint32(rec, t.tag);
    view.setUint32(rec + 4, t.woffOffset);
    view.setUint32(rec + 8, t.data.length);
    view.setUint32(rec + 12, t.length);
    view.setUint32(rec + 16, t.checksum);
    bytes.set(t.data, t.woffOffset);
  });
  return out;
};

// ---------------------------------------------------------------------------
// CSS generator
// ---------------------------------------------------------------------------

/** File extension and CSS format() of a font's plain sfnt data. */
export const sfntFileType = (font) => (font?.outlinesFormat === 'cff'
  ? { ext: 'otf', css: 'opentype' }
  : { ext: 'ttf', css: 'truetype' });

/** Base name for the webfont files of a font: "MyFamily" (safe as a file name). */
export const webfontFileBase = (font) => {
  const family = getFontFamilyName(font, 'font').replace(/\s+/g, '');
  // The style keeps Regular and Bold kits of one family from overwriting each other
  const style = (getFontName(font, 'preferredSubfamily') || getFontName(font, 'fontSubfamily') || '').replace(/\s+/g, '');
  return sanitizeFileName(style && !/^regular$/i.test(style) ? `${family}-${style}` : family);
};

/** Text for a single-quoted CSS string (quotes and backslashes escaped, no line breaks) */
export const cssQuoted = (str) => String(str).replace(/[\\'\n\r<]/g, ch => (ch === '\n' || ch === '\r' ? ' ' : ch === '<' ? '\\3c ' : `\\${ch}`)); // (a < as its number: </style> in a name would end the page's style sheet)

export const generateCSS = (font, fileName, coords = null) => {
  if (!font || !font.names) return '';
  const sfnt = sfntFileType(font);
  // encodeURIComponent: a # or ? in the name would otherwise end the file name ("C#Mono.woff2")
  const url = (ext) => `url('${encodeURIComponent(`${fileName}.${ext}`).replace(/'/g, '%27')}')`;

  const fontFamily = getFontFamilyName(font, 'CustomFont');
  const subFamily = getFontName(font, 'preferredSubfamily') || getFontName(font, 'fontSubfamily') || 'Regular';
  // The class carries the style it sets, also a chosen instance of a variable font
  const chosen = coords && isVariableFont(font) && !isDefaultCoords(font, coords) ? getInstanceName(font, coords) || positionLabel(coords) : subFamily;
  const className = plainLetters(fontFamily + '-' + chosen)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '') || 'custom'; // a non-Latin name leaves nothing for a class name

  // Prefer the real values from the OS/2 table, fall back to the style name.
  const os2 = font.tables?.os2;
  const lowerSub = subFamily.toLowerCase();
  let fontWeight = os2?.usWeightClass || 400;
  if (!os2?.usWeightClass) {
    if (lowerSub.includes('thin')) fontWeight = 100;
    else if (lowerSub.includes('light')) fontWeight = 300;
    else if (lowerSub.includes('medium')) fontWeight = 500;
    else if (lowerSub.includes('semibold')) fontWeight = 600;
    else if (lowerSub.includes('bold')) fontWeight = 700;
    else if (lowerSub.includes('black')) fontWeight = 900;
  }
  const isItalic = os2 ? (os2.fsSelection & 1) === 1 : /italic|oblique/.test(lowerSub);

  // Variable fonts: declare the supported ranges and expose the selected instance
  const axes = getVariationAxes(font);
  const wght = axes.find(a => a.tag === 'wght');
  const wdth = axes.find(a => a.tag === 'wdth');
  const weightDecl = wght ? `${Math.max(1, wght.minValue)} ${Math.min(1000, wght.maxValue)}` : fontWeight;
  const stretchDecl = wdth ? `\n  font-stretch: ${wdth.minValue}% ${wdth.maxValue}%;` : '';
  // The class asks for this face's own weight and style, so Bold and Italic classes of one family pick the right file
  const classWeight = wght ? (coords ? Math.round((coords.wght ?? wght.defaultValue) * 100) / 100 : null) : fontWeight;
  const classFace = `${classWeight !== null ? `\n  font-weight: ${classWeight};` : ''}\n  font-style: ${isItalic ? 'italic' : 'normal'};`;
  const instanceRules = axes.length && coords
    ? `\n  font-variation-settings: ${axes.map(a => `'${cssQuoted(a.tag)}' ${Math.round((coords[a.tag] ?? a.defaultValue) * 100) / 100}`).join(', ')};`
    : '';

  return `/* 1. Register the font */
@font-face {
  font-family: '${cssQuoted(fontFamily)}';
  src: ${url('woff2')} format('woff2'),
       ${url('woff')} format('woff'),
       ${url(sfnt.ext)} format('${sfnt.css}');
  font-weight: ${weightDecl};${stretchDecl}
  font-style: ${isItalic ? 'italic' : 'normal'};
  font-display: swap;
}

/* 2. Utility class to use the font */
.font-${className} {
  font-family: '${cssQuoted(fontFamily)}', sans-serif;${classFace}${instanceRules}
}`;
};

/** The modifier key's name for shortcut hints: ⌘ on Apple devices, Ctrl elsewhere. */
export const MOD_KEY = typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/i.test(navigator.userAgentData?.platform || navigator.platform || navigator.userAgent || '') ? '⌘' : 'Ctrl';

const vMetricsCache = new WeakMap();
/**
 * Cap height and x-height in font units. They come from OS/2; older fonts leave them out
 * (or at 0), so then they are measured from the tops of "H" and "x". `measured` says which.
 */
export const capAndXHeight = (font) => {
  if (!font) return { capHeight: undefined, xHeight: undefined, measured: { cap: false, x: false } };
  if (vMetricsCache.has(font)) return vMetricsCache.get(font);
  const os2 = font.tables?.os2;
  const measure = (ch) => {
    try {
      const idx = font.charToGlyphIndex(ch);
      if (!idx) return undefined;
      const box = font.glyphs.get(idx).getBoundingBox();
      return box.y2 > 0 ? Math.round(box.y2) : undefined;
    } catch { return undefined; }
  };
  const capOs2 = os2?.sCapHeight > 0 ? os2.sCapHeight : undefined;
  const xOs2 = os2?.sxHeight > 0 ? os2.sxHeight : undefined;
  const capHeight = capOs2 ?? measure('H');
  const xHeight = xOs2 ?? measure('x');
  const result = { capHeight, xHeight, measured: { cap: capOs2 === undefined && capHeight !== undefined, x: xOs2 === undefined && xHeight !== undefined } };
  vMetricsCache.set(font, result);
  return result;
};

/** A file size as people read it: "812 bytes", "48 KB", "12.05 MB". */
export const formatBytes = (n) => (n ? (n > 1048576 ? `${(n / 1048576).toFixed(2)} MB` : n < 1024 ? plural(n, 'byte') : `${Math.round(n / 1024)} KB`) : '—');

/**
 * True when loading a part of the app failed because the site was updated while this page was open:
 * the files this page asks for belong to the old version and are gone. Reloading fixes it.
 */
export const isStaleChunkError = (err) => /dynamically imported module|Importing a module script failed|error loading dynamically imported|Unable to preload CSS/i.test(String(err?.message || err || ''));

// A negative number shown with a true minus sign, as type is set
export const withMinus = (v) => String(v).replace(/(^|[^\w])-(?=\d)/g, '$1\u2212');

/** "1 glyph", "2,048 glyphs": a count with its word in the right number. */
export const plural = (n, word, many = `${word}s`) => `${Number(n).toLocaleString()} ${n === 1 ? word : many}`;

/** Arrow keys, Home and End move between the tabs of a role="tablist" row and pick the tab. */
export const tabKeys = (e) => {
  const tabs = [...e.currentTarget.querySelectorAll('[role="tab"]:not([disabled])')];
  const at = tabs.indexOf(document.activeElement);
  if (at < 0) return;
  const next = { ArrowRight: at + 1, ArrowDown: at + 1, ArrowLeft: at - 1, ArrowUp: at - 1, Home: 0, End: tabs.length - 1 }[e.key];
  if (next === undefined) return;
  e.preventDefault();
  const tab = tabs[(next + tabs.length) % tabs.length];
  tab.focus();
  tab.click();
};

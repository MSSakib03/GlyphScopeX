import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';
import * as opentype from 'opentype.js';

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
  custom: { label: 'Custom Dimensions', w: 100, h: 100 },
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
  renderMode: 'fill',
  comparisonColor: '#FF0000',
  comparisonOpacity: 0.4
};

export const LARGE_BLOCK_THRESHOLD = 1500;
export const LARGE_BLOCK_PAGE_SIZE = 1000;
export const ERROR_VIEW_PAGE_SIZE = 1000;
export const SUPPORTED_FONT_EXTENSIONS = ['ttf', 'otf', 'woff', 'woff2', 'ttc', 'otc'];

const tagAt = (view, offset) => String.fromCharCode(view.getUint8(offset), view.getUint8(offset + 1), view.getUint8(offset + 2), view.getUint8(offset + 3));

export const isFontCollection = (buffer) => buffer.byteLength > 12 && tagAt(new DataView(buffer), 0) === 'ttcf';

/** Split a TrueType/OpenType collection (.ttc/.otc) into standalone sfnt files. */
export const extractCollectionFaces = (buffer) => {
  const view = new DataView(buffer);
  const numFonts = view.getUint32(8);
  const faces = [];
  for (let f = 0; f < numFonts; f++) {
    const off = view.getUint32(12 + f * 4);
    const numTables = view.getUint16(off + 4);
    const records = [];
    for (let t = 0; t < numTables; t++) {
      const r = off + 12 + t * 16;
      records.push({ tag: tagAt(view, r), checksum: view.getUint32(r + 4), offset: view.getUint32(r + 8), length: view.getUint32(r + 12) });
    }
    const headerSize = 12 + numTables * 16;
    const total = records.reduce((sum, r) => sum + ((r.length + 3) & ~3), headerSize);
    const out = new Uint8Array(total);
    const outView = new DataView(out.buffer);
    out.set(new Uint8Array(buffer, off, 12), 0); // sfnt version + search params
    let cursor = headerSize;
    records.forEach((r, t) => {
      const rec = 12 + t * 16;
      for (let i = 0; i < 4; i++) outView.setUint8(rec + i, r.tag.charCodeAt(i));
      outView.setUint32(rec + 4, r.checksum);
      outView.setUint32(rec + 8, cursor);
      outView.setUint32(rec + 12, r.length);
      out.set(new Uint8Array(buffer, r.offset, r.length), cursor);
      cursor += (r.length + 3) & ~3;
    });
    faces.push(out.buffer);
  }
  return faces;
};

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

export const hasUnicode = (g) => g.unicode !== undefined && g.unicode !== null;

export const toHex = (n) => n.toString(16).toUpperCase().padStart(4, '0');

export const formatRange = (start, end) => {
  if (start === null || start === undefined || end === null || end === undefined) return 'Ligatures / Others';
  return `U+${toHex(start)} – U+${toHex(end)}`;
};

export const isHexColor = (c) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);

/** True for light colours (relative luminance > 0.6). Non-hex values count as dark. */
export const isLightColor = (color) => {
  if (!isHexColor(color)) return false;
  let hex = color.slice(1);
  if (hex.length === 3) hex = hex.split('').map(c => c + c).join('');
  const [r, g, b] = [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.6;
};

export const escapeXml = (s) => String(s)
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
  out = out.replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '');
  if (Array.from(out).length > maxLength) out = Array.from(out).slice(0, maxLength).join('').trim();
  if (WINDOWS_RESERVED.test(out)) out = `_${out}`;
  return out || 'file';
};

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

export const FILENAME_PRESETS = [
  { label: 'U+0041', unicode: 'U+{hex}', other: '{glyph}' },
  { label: 'uni0041', unicode: 'uni{hex}', other: '{glyph}' },
  { label: 'A (character)', unicode: '{char}', other: '{glyph}' },
  { label: 'Glyph name', unicode: '{glyph}', other: '{glyph}' },
  { label: 'U+0041 Latin Capital Letter A', unicode: 'U+{hex} {uniname}', other: '{glyph}' },
  { label: '0065_U+0041 (sortable)', unicode: '{index}_U+{hex}', other: '{index}_{glyph}' },
];

/** Characters that make poor file names (controls, spaces, marks on their own). */
const safeCharToken = (cp) => {
  if (cp === undefined || cp === null) return '';
  const ch = String.fromCodePoint(cp);
  if (/[\p{C}\p{Z}]/u.test(ch)) return `U+${toHex(cp)}`;
  // A lone combining mark is hard to read: put it on a dotted circle
  if (/\p{M}/u.test(ch)) return `\u25CC${ch}`;
  return ch;
};

/** Build an export file name (without extension) for one glyph. */
export const buildGlyphFileName = (pattern, g, { fontName = 'font', blockName = '' } = {}) => {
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
    '{index}': String(g.index).padStart(4, '0'),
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
  const bbox = g.glyph?.path?.commands?.length ? g.glyph.getBoundingBox() : null;
  const utf8 = uni ? Array.from(new TextEncoder().encode(ch)).map(b => b.toString(16).toUpperCase().padStart(2, '0')).join(' ') : '';
  const utf16 = uni ? Array.from({ length: ch.length }, (_, i) => ch.charCodeAt(i).toString(16).toUpperCase().padStart(4, '0')).join(' ') : '';
  return {
    char: ch || g.seq || '',
    rows: [
      ['Character', ch, uni],
      ['Code point', uni ? `U+${toHex(g.unicode)}` : '—', uni],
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
      ['Contours', g.glyph?.path?.commands ? g.glyph.path.commands.filter(c => c.type === 'M').length : 0],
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
  const pick = (rec) => (rec ? rec.en || Object.values(rec)[0] || '' : '');
  return pick(names.windows?.[key]) || pick(names.macintosh?.[key]) || pick(names.unicode?.[key]) || pick(names[key]);
};

export const getFontFamilyName = (font, fallback = 'Font') =>
  getFontName(font, 'preferredFamily') || getFontName(font, 'fontFamily') || getFontName(font, 'fullName') || fallback;

// ---------------------------------------------------------------------------
// Glyph layout & rendering (shared by cards, exports and the clipping scan)
// ---------------------------------------------------------------------------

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
  return (settings.canvasHeight * 0.65) + settings.translateY;
};

const hasPath = (g) => {
  const p = g?.glyph?.path;
  return !!(p && p.commands && p.commands.length > 0);
};

/** Compute the SVG path of a glyph inside its canvas. Returns null for empty glyphs. */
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

export const computeGlyphLayout = (g, settings) => {
  if (!hasPath(g)) return null;
  const { padFactor, fontSize } = getFontSize(settings);

  const measure = g.glyph.getPath(0, 0, fontSize).getBoundingBox();
  const xPos = (settings.canvasWidth / 2) + settings.translateX - ((measure.x2 - measure.x1) / 2) - measure.x1;
  const yPos = getBaselineY(g, settings, padFactor, measure.y1, measure.y2);

  const finalPath = g.glyph.getPath(xPos, yPos, fontSize);
  return {
    d: pathToD(finalPath),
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

/** Full standalone SVG for one glyph, exactly as it is shown on its card. */
export const generateGlyphSVG = (g, settings) => {
  const layout = computeGlyphLayout(g, settings);
  const paint = getGlyphPaint(settings);
  const w = settings.canvasWidth;
  const h = settings.canvasHeight;
  const bg = paint.background ? `<rect width="100%" height="100%" fill="${escapeXml(paint.background)}"/>` : '';
  const path = layout
    ? `<path d="${layout.d}" fill="${escapeXml(paint.fill)}" stroke="${escapeXml(paint.stroke)}" stroke-width="${paint.strokeWidth}" stroke-linejoin="round" paint-order="${paint.paintOrder}"/>`
    : '';
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg">${bg}<g transform="${getGlyphTransform(settings)}">${path}</g></svg>`;
};

/**
 * Fast analytic check whether a glyph is cut off by its canvas.
 * Takes translation, positioning, rotation and flipping into account.
 */
export const isGlyphClipping = (g, settings) => {
  if (!hasPath(g)) return false;
  const { padFactor, fontSize } = getFontSize(settings);
  const s = fontSize / g.fontMetrics.unitsPerEm;
  const raw = g.glyph.getBoundingBox(); // font units, y up

  // Same bounding box as computeGlyphLayout measures (screen space, y down)
  const bx1 = raw.x1 * s, bx2 = raw.x2 * s;
  const by1 = -raw.y2 * s, by2 = -raw.y1 * s;
  const xPos = (settings.canvasWidth / 2) + settings.translateX - ((bx2 - bx1) / 2) - bx1;
  const yPos = getBaselineY(g, settings, padFactor, by1, by2);

  const cx = settings.canvasWidth / 2;
  const cy = settings.canvasHeight / 2;
  const angle = ((settings.rotate || 0) * Math.PI) / 180;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const corners = [[bx1, by1], [bx2, by1], [bx1, by2], [bx2, by2]].map(([x, y]) => {
    let px = x + xPos, py = y + yPos;
    if (settings.flipH) px = 2 * cx - px;
    if (settings.flipV) py = 2 * cy - py;
    const dx = px - cx, dy = py - cy;
    return [cx + dx * cos - dy * sin, cy + dx * sin + dy * cos];
  });

  const T = 1.5;
  return corners.some(([x, y]) => x < -T || y < -T || x > settings.canvasWidth + T || y > settings.canvasHeight + T);
};

// ---------------------------------------------------------------------------
// Raster export
// ---------------------------------------------------------------------------

export const svgToPng = (svgString, width, height, scaleFactor = 1) => {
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

/** Position of each glyph centred inside its sprite cell. */
export const getSpriteCells = (targets, layout) => targets.map((g, i) => {
  const x = (i % layout.cols) * layout.cell;
  const y = Math.floor(i / layout.cols) * layout.cell;
  if (!hasPath(g)) return { g, x, y, path: null };
  const bbox = g.glyph.getPath(0, 0, layout.fontSize).getBoundingBox();
  const px = x + (layout.cell - (bbox.x2 - bbox.x1)) / 2 - bbox.x1;
  const py = y + (layout.cell - (bbox.y2 - bbox.y1)) / 2 - bbox.y1;
  return { g, x, y, path: g.glyph.getPath(px, py, layout.fontSize) };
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

/**
 * opentype.js' getTransform() also writes the varied advance width / LSB back onto
 * the *source* glyph (when the font has an HVAR table). Restore them so the default
 * instance stays untouched.
 */
const transformGlyph = (font, glyph, coords) => {
  const { advanceWidth, leftSideBearing } = glyph;
  const varied = font.variation.getTransform(glyph, coords);
  if (varied !== glyph) {
    glyph.advanceWidth = advanceWidth;
    glyph.leftSideBearing = leftSideBearing;
  }
  return varied;
};

/** The glyph of a variable font at the given axis coordinates. */
export const getVariedGlyph = (font, glyph, coords) => (isVariableFont(font) && coords ? transformGlyph(font, glyph, coords) : glyph);

/**
 * Wrap the app's glyph entries so that `entry.glyph` returns the outline at the
 * given instance. The varied glyph is computed lazily and cached per entry, so
 * only glyphs that are actually rendered or scanned pay the cost.
 */
export const createInstanceEntries = (entries, font, coords) => entries.map(base => {
  let varied = null;
  const entry = { ...base };
  Object.defineProperty(entry, 'glyph', {
    enumerable: true,
    get() {
      if (!varied) varied = transformGlyph(font, base.glyph, coords);
      return varied;
    },
  });
  return entry;
});

/** Human readable coordinates, e.g. "wght 700 · wdth 85". */
export const formatCoords = (coords) => Object.entries(coords || {}).map(([k, v]) => `${k} ${Math.round(v * 100) / 100}`).join(' · ');

const zlibCompress = async (bytes) => {
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
};

/** Wrap an sfnt (TTF/OTF) binary into a WOFF 1.0 container. */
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
  const tables = [];
  for (let i = 0; i < numTables; i++) {
    const r = 44 + i * 20;
    tables.push({ tag: view.getUint32(r), offset: view.getUint32(r + 4), compLength: view.getUint32(r + 8), origLength: view.getUint32(r + 12), checksum: view.getUint32(r + 16) });
  }
  const datas = await Promise.all(tables.map(t => {
    const raw = new Uint8Array(buffer, t.offset, t.compLength);
    return t.compLength < t.origLength ? inflate(raw) : Promise.resolve(raw);
  }));
  const headerSize = 12 + numTables * 16;
  const total = datas.reduce((sum, d) => sum + ((d.byteLength + 3) & ~3), headerSize);
  const out = new Uint8Array(total);
  const o = new DataView(out.buffer);
  const maxPow2 = 2 ** Math.floor(Math.log2(numTables));
  o.setUint32(0, flavor);
  o.setUint16(4, numTables);
  o.setUint16(6, maxPow2 * 16);
  o.setUint16(8, Math.log2(maxPow2));
  o.setUint16(10, numTables * 16 - maxPow2 * 16);
  let cursor = headerSize;
  tables.forEach((t, i) => {
    const rec = 12 + i * 16;
    o.setUint32(rec, t.tag);
    o.setUint32(rec + 4, t.checksum);
    o.setUint32(rec + 8, cursor);
    o.setUint32(rec + 12, datas[i].byteLength);
    out.set(datas[i], cursor);
    cursor += (datas[i].byteLength + 3) & ~3;
  });
  return out.buffer;
};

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

export const generateCSS = (font, fileName, coords = null) => {
  if (!font || !font.names) return '';

  const fontFamily = getFontFamilyName(font, 'CustomFont');
  const subFamily = getFontName(font, 'preferredSubfamily') || getFontName(font, 'fontSubfamily') || 'Regular';
  const className = (fontFamily + '-' + subFamily)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');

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
  const weightDecl = wght ? `${wght.minValue} ${wght.maxValue}` : fontWeight;
  const stretchDecl = wdth ? `\n  font-stretch: ${wdth.minValue}% ${wdth.maxValue}%;` : '';
  const instanceRules = axes.length && coords
    ? `\n  font-variation-settings: ${axes.map(a => `'${a.tag}' ${Math.round((coords[a.tag] ?? a.defaultValue) * 100) / 100}`).join(', ')};`
    : '';

  return `/* 1. Register the font */
@font-face {
  font-family: '${fontFamily.replace(/'/g, "\\'")}';
  src: url('${fileName}.woff2') format('woff2'),
       url('${fileName}.woff') format('woff'),
       url('${fileName}.ttf') format('truetype');
  font-weight: ${weightDecl};${stretchDecl}
  font-style: ${isItalic ? 'italic' : 'normal'};
  font-display: swap;
}

/* 2. Utility class to use the font */
.font-${className} {
  font-family: '${fontFamily.replace(/'/g, "\\'")}', sans-serif;${instanceRules}
}`;
};

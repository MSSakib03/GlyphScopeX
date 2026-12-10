import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';
import opentype from 'opentype.js';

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
export const SUPPORTED_FONT_EXTENSIONS = ['ttf', 'otf', 'woff'];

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

export const escapeXml = (s) => String(s)
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&apos;');

/** Remove characters that are invalid in file names on Windows/macOS/Linux. */
export const sanitizeFileName = (s) => Array.from(String(s), ch => (ch.charCodeAt(0) < 32 || '/\\?%*:|"<>'.includes(ch) ? '-' : ch)).join('').trim() || 'file';

export const arrayBufferToBase64 = (buffer) => {
  const bytes = new Uint8Array(buffer);
  const CHUNK = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
  }
  return window.btoa(binary);
};

export const fontFormatFromFileName = (fileName = '') => {
  const ext = fileName.split('.').pop().toLowerCase();
  if (ext === 'woff') return { mime: 'font/woff', css: 'woff' };
  if (ext === 'otf') return { mime: 'font/otf', css: 'opentype' };
  return { mime: 'font/ttf', css: 'truetype' };
};

export const getFontFamilyName = (font, fallback = 'Font') =>
  font?.names?.fontFamily?.en || font?.names?.fullName?.en || fallback;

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
export const computeGlyphLayout = (g, settings) => {
  if (!hasPath(g)) return null;
  const { padFactor, fontSize } = getFontSize(settings);

  const measure = g.glyph.getPath(0, 0, fontSize).getBoundingBox();
  const xPos = (settings.canvasWidth / 2) + settings.translateX - ((measure.x2 - measure.x1) / 2) - measure.x1;
  const yPos = getBaselineY(g, settings, padFactor, measure.y1, measure.y2);

  const finalPath = g.glyph.getPath(xPos, yPos, fontSize);
  return {
    d: finalPath.toPathData(2),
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

export const computeSpriteLayout = (count) => {
  let cell = 90;
  let fontSize = 50;
  let cols;
  if (count < 1000) cols = Math.ceil(Math.sqrt(count * 0.6));
  else if (count <= 1500) cols = Math.ceil(Math.sqrt(count * 0.75));
  else cols = Math.ceil(Math.sqrt(count));
  cols = Math.max(1, cols);
  let rows = Math.ceil(count / cols);

  const maxSide = Math.max(cols, rows) * cell;
  if (maxSide > SPRITE_MAX_DIM) {
    const ratio = SPRITE_MAX_DIM / maxSide;
    cell = Math.max(20, Math.floor(cell * ratio));
    fontSize = Math.max(12, Math.floor(fontSize * ratio));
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
 * Note: opentype.js always writes CFF-flavoured OpenType (.otf) data.
 */
export const createSubset = (originalFont, glyphIndices) => {
  const indices = Array.from(glyphIndices).filter(i => i !== 0).sort((a, b) => a - b);
  const sourceGlyphs = [originalFont.glyphs.get(0), ...indices.map(i => originalFont.glyphs.get(i))].filter(Boolean);

  const glyphs = sourceGlyphs.map((src, i) => {
    const copy = new opentype.Glyph({
      name: i === 0 ? '.notdef' : (src.name || `glyph${src.index}`),
      unicode: i === 0 ? undefined : src.unicode,
      advanceWidth: src.advanceWidth || 0,
      path: src.path,
    });
    // opentype.js' Glyph constructor drops extra code points, so copy them explicitly.
    copy.unicodes = i === 0 ? [] : [...(src.unicodes || (src.unicode !== undefined ? [src.unicode] : []))];
    return copy;
  });

  const family = getFontFamilyName(originalFont, 'Subset');
  return new opentype.Font({
    familyName: `${family} Subset`,
    styleName: originalFont.names?.fontSubfamily?.en || 'Regular',
    unitsPerEm: originalFont.unitsPerEm,
    ascender: originalFont.ascender,
    descender: originalFont.descender,
    glyphs,
  });
};

const zlibCompress = async (bytes) => {
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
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

export const generateCSS = (font, fileName) => {
  if (!font || !font.names) return '';

  const fontFamily = getFontFamilyName(font, 'CustomFont');
  const subFamily = font.names.fontSubfamily?.en || 'Regular';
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

  return `/* 1. Register the font */
@font-face {
  font-family: '${fontFamily.replace(/'/g, "\\'")}';
  src: url('${fileName}.woff2') format('woff2'),
       url('${fileName}.woff') format('woff'),
       url('${fileName}.ttf') format('truetype');
  font-weight: ${fontWeight};
  font-style: ${isItalic ? 'italic' : 'normal'};
  font-display: swap;
}

/* 2. Utility class to use the font */
.font-${className} {
  font-family: '${fontFamily.replace(/'/g, "\\'")}', sans-serif;
}`;
};

// Helpers for the Type Tester that don't need the page (tested in tests/typeTester.test.js)

// Largest canvas browsers draw reliably: iPhone and iPad Safari give a blank canvas above
// 16,777,216 pixels in all, and no browser goes past 16,384 pixels on a side everywhere.
export const MAX_CANVAS_AREA = 16777216;
export const MAX_CANVAS_SIDE = 16384;

/** The largest pixel scale up to `wanted` at which a w × h canvas stays within those limits. */
export const safeCanvasScale = (w, h, wanted) => {
  const W = Math.max(1, w);
  const H = Math.max(1, h);
  const s = Math.min(wanted, MAX_CANVAS_SIDE / W, MAX_CANVAS_SIDE / H, Math.sqrt(MAX_CANVAS_AREA / (W * H)));
  return Math.max(0.01, s);
};

/** Split a text into its user-perceived characters (keeps Bengali conjuncts and marks together). */
const graphemes = (s) => {
  if (typeof Intl !== 'undefined' && Intl.Segmenter) {
    return Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(s), x => x.segment);
  }
  return Array.from(s);
};

/**
 * Word-wrap each line of `text` so that no line is wider than `maxWidth`, as measured by
 * `measure(string) → width`. A word wider than a whole line is broken between characters.
 * Line breaks typed by the user are kept.
 */
export const wrapLines = (text, maxWidth, measure) => {
  const out = [];
  String(text).split(/\r?\n/).forEach((para) => {
    if (!(maxWidth > 0) || measure(para) <= maxWidth) { out.push(para); return; }
    // Words with the spaces after them, so that spacing is kept as typed
    const words = para.match(/\S+\s*|\s+/g) || [''];
    let line = '';
    words.forEach((word) => {
      const candidate = line + word;
      if (!line || measure(candidate.trimEnd()) <= maxWidth) {
        line = candidate;
      } else {
        out.push(line.trimEnd());
        line = word;
      }
      // A single word that is too wide on its own: break it between characters
      if (measure(line.trimEnd()) > maxWidth) {
        let piece = '';
        graphemes(line).forEach((g) => {
          if (piece && measure((piece + g).trimEnd()) > maxWidth) { out.push(piece.trimEnd()); piece = ''; }
          piece += g;
        });
        line = piece;
      }
    });
    out.push(line.trimEnd());
  });
  return out;
};

// Settings kept between visits
export const TESTER_PREFS_KEY = 'glyphscopex-tester';

export const TESTER_DEFAULTS = Object.freeze({
  text: 'The quick brown fox jumps over the lazy dog.',
  pangramKey: 'english',
  fontSize: 48,
  lineHeight: 1.3,
  align: 'center',
  padH: 20,
  padV: 20,
  fitMode: 'together',
  manualCanvasW: 1000,
  manualCanvasH: 200,
  textColor: null,
  viewMode: 'list',
  exportTransparent: true,
  svgExportType: 'text',
  pngScale: 2,
});

const ALLOWED = {
  align: ['left', 'center', 'right'],
  fitMode: ['none', 'together', 'separate', 'wrap'],
  viewMode: ['list', 'overlay'],
  svgExportType: ['text', 'outline'],
  pngScale: [1, 2, 3, 4],
};
const RANGES = {
  fontSize: [1, 2000], lineHeight: [0.1, 10], padH: [0, 2000], padV: [0, 2000],
  manualCanvasW: [1, 16000], manualCanvasH: [1, 16000],
};

/** Keep only saved values of the right type and range; everything else falls back to the default. */
export const cleanTesterPrefs = (saved) => {
  const out = { ...TESTER_DEFAULTS };
  if (!saved || typeof saved !== 'object') return out;
  Object.keys(TESTER_DEFAULTS).forEach((key) => {
    const v = saved[key];
    if (v === undefined) return;
    if (key === 'textColor') { if (v === null || (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v))) out[key] = v; return; }
    if (key === 'text') { if (typeof v === 'string' && v.length <= 20000) out[key] = v; return; }
    if (key === 'pangramKey') { if (typeof v === 'string') out[key] = v; return; }
    if (ALLOWED[key]) { if (ALLOWED[key].includes(v)) out[key] = v; return; }
    if (RANGES[key]) { if (typeof v === 'number' && Number.isFinite(v) && v >= RANGES[key][0] && v <= RANGES[key][1]) out[key] = v; return; }
    if (typeof v === typeof TESTER_DEFAULTS[key]) out[key] = v;
  });
  return out;
};

export const loadTesterPrefs = () => {
  try { return cleanTesterPrefs(JSON.parse(localStorage.getItem(TESTER_PREFS_KEY) || 'null')); } catch { return { ...TESTER_DEFAULTS }; }
};

export const saveTesterPrefs = (prefs) => {
  try { localStorage.setItem(TESTER_PREFS_KEY, JSON.stringify(prefs)); } catch { /* storage full or unavailable */ }
};

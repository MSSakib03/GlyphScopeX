// Helpers for the Type Tester that don't need the page (tested in tests/typeTester.test.js)

import { escapeXml, getDefaultCoords, isVariableFont } from './utils';
import { splitScriptRuns, visualRunOrder } from './scriptRuns';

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

// Where a line may break: spaces, but not the no-break ones (U+00A0, U+2007, U+202F, U+FEFF),
// and the zero-width space that Khmer, Thai or Lao text puts between words
const BREAKS = '\\t\\n\\v\\f\\r \\u1680\\u2000-\\u2006\\u2008-\\u200B\\u2028\\u2029\\u205F\\u3000';
const WORDS = new RegExp(`[^${BREAKS}]+[${BREAKS}]*|[${BREAKS}]+`, 'g');
const IS_BREAK = new RegExp(`[${BREAKS}]`);
const trimBreaks = (s) => { let n = s.length; while (n && IS_BREAK.test(s[n - 1])) n--; return s.slice(0, n); };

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
    const words = para.match(WORDS) || [''];
    let line = '';
    words.forEach((word) => {
      const candidate = line + word;
      if (!line || measure(trimBreaks(candidate)) <= maxWidth) {
        line = candidate;
      } else if (!trimBreaks(line)) {
        // only the spaces at the start so far: no empty line for them
        line = measure(trimBreaks(word)) <= maxWidth ? word : candidate;
      } else {
        out.push(trimBreaks(line));
        line = word;
      }
      // A single word that is too wide on its own: break it between characters
      if (measure(trimBreaks(line)) > maxWidth) {
        let piece = '';
        graphemes(line).forEach((g) => {
          // (spaces stay with what they follow, also after a character wider than the line, and make no line of their own)
          if (piece && trimBreaks(g) && measure(trimBreaks(piece + g)) > maxWidth) { if (trimBreaks(piece)) out.push(trimBreaks(piece)); piece = ''; }
          piece += g;
        });
        line = piece;
      }
    });
    out.push(trimBreaks(line));
  });
  return out;
};

// ---------------------------------------------------------------------------
// OpenType features
// ---------------------------------------------------------------------------

/** Features that HarfBuzz (like browsers) applies unless told otherwise. */
export const DEFAULT_ON_FEATURES = new Set([
  'abvf', 'abvm', 'abvs', 'akhn', 'blwf', 'blwm', 'blws', 'calt', 'ccmp', 'cfar', 'cjct', 'clig', 'curs', 'dist',
  'fin2', 'fin3', 'fina', 'half', 'haln', 'init', 'isol', 'kern', 'liga', 'ljmo', 'locl', 'ltra', 'ltrm', 'mark',
  'med2', 'medi', 'mkmk', 'mset', 'nukt', 'pref', 'pres', 'pstf', 'psts', 'rand', 'rclt', 'rkrf', 'rlig', 'rphf', 'rtla',
  'rtlm', 'rvrn', 'stch', 'tjmo', 'vatu', 'vjmo',
]);

// Features that a script's shaping needs (conjuncts, joining, mark placement). Turning one off
// is for checking a font, not for setting text, so the tester lists them apart.
const SHAPING_FEATURES = new Set([
  'abvf', 'abvm', 'abvs', 'akhn', 'blwf', 'blwm', 'blws', 'ccmp', 'cfar', 'cjct', 'curs', 'dist', 'fin2', 'fin3',
  'fina', 'half', 'haln', 'init', 'isol', 'ljmo', 'locl', 'ltra', 'ltrm', 'mark', 'med2', 'medi', 'mkmk', 'mset',
  'nukt', 'pref', 'pres', 'pstf', 'psts', 'rclt', 'rkrf', 'rlig', 'rphf', 'rtla', 'rtlm', 'tjmo', 'vatu', 'vjmo',
  'vert', 'vrt2', 'vkrn', 'vpal', 'valt', 'vhal', 'aalt', 'size', 'rvrn', 'stch',
]);
export const isShapingFeature = (tag) => SHAPING_FEATURES.has(tag);

/**
 * Whether a feature tag can be turned on or off here: a four-letter tag of letters and digits.
 * Some fonts carry private tags with spaces (DejaVu's "RQD "), which can't be passed on.
 */
export const isToggleableFeature = (tag) => /^[A-Za-z0-9]{4}$/.test(tag);

const FEATURE_NAMES = {
  liga: 'Standard ligatures', dlig: 'Discretionary ligatures', hlig: 'Historical ligatures', clig: 'Contextual ligatures',
  calt: 'Contextual alternates', kern: 'Kerning', smcp: 'Small capitals', c2sc: 'Capitals to small capitals',
  pcap: 'Petite capitals', c2pc: 'Capitals to petite capitals', unic: 'Unicase', cpsp: 'Capital spacing',
  case: 'Case-sensitive forms', onum: 'Oldstyle figures', lnum: 'Lining figures', pnum: 'Proportional figures',
  tnum: 'Tabular figures', frac: 'Fractions', afrc: 'Alternative fractions', zero: 'Slashed zero',
  sups: 'Superscript', subs: 'Subscript', sinf: 'Scientific inferiors', ordn: 'Ordinals', numr: 'Numerators',
  dnom: 'Denominators', salt: 'Stylistic alternates', swsh: 'Swash', cswh: 'Contextual swash', hist: 'Historical forms',
  titl: 'Titling', ornm: 'Ornaments', nalt: 'Alternate annotation forms', jalt: 'Justification alternates',
  rand: 'Randomize', locl: 'Localized forms', ccmp: 'Glyph composition', mark: 'Mark positioning',
  mkmk: 'Mark-to-mark positioning', rlig: 'Required ligatures', akhn: 'Akhand', nukt: 'Nukta forms',
  rphf: 'Reph form', blwf: 'Below-base forms', half: 'Half forms', pstf: 'Post-base forms', pres: 'Pre-base substitutions',
  abvs: 'Above-base substitutions', blws: 'Below-base substitutions', psts: 'Post-base substitutions',
  haln: 'Halant forms', init: 'Initial forms', medi: 'Medial forms', fina: 'Terminal forms', isol: 'Isolated forms',
  curs: 'Cursive positioning', abvm: 'Above-base mark positioning', blwm: 'Below-base mark positioning',
  dist: 'Distances', cjct: 'Conjunct forms', vatu: 'Vattu variants', rkrf: 'Rakar forms', pref: 'Pre-base forms',
  rvrn: 'Required variation alternates', cfar: 'Conjunct form after ro', aalt: 'Access all alternates', size: 'Optical size', stch: 'Stretching marks',
};

/** A readable name for a feature tag; `fontName` is the name the font itself gives (stylistic sets). */
export const featureLabel = (tag, fontName = null) => {
  if (fontName) return fontName;
  if (FEATURE_NAMES[tag]) return FEATURE_NAMES[tag];
  const ss = /^ss(\d\d)$/.exec(tag);
  if (ss) return `Stylistic set ${Number(ss[1])}`;
  const cv = /^cv(\d\d)$/.exec(tag);
  if (cv) return `Character variant ${Number(cv[1])}`;
  return tag;
};

/** Whether a feature is on, given the user's choices ({ tag: 0 | 1 }) and the default. */
export const featureOn = (tag, choices) => (choices && choices[tag] !== undefined ? !!choices[tag] : DEFAULT_ON_FEATURES.has(tag));

/**
 * The user's choices as a HarfBuzz feature string ("liga=0 ss01=1"), only for features that
 * differ from the default and that `available` (when given) contains.
 */
export const featureString = (choices, available = null) => Object.keys(choices || {})
  .filter(tag => isToggleableFeature(tag) && (!available || available.has(tag)) && featureOn(tag, choices) !== DEFAULT_ON_FEATURES.has(tag))
  .sort()
  .map(tag => `${tag}=${choices[tag] ? 1 : 0}`)
  .join(' ');

/** The feature string for spaced-out text: like CSS letter spacing, it turns the common ligatures off. */
export const spacedFeatures = (feats, spacing) => (spacing ? ['liga=0', 'clig=0', feats].filter(Boolean).join(' ') : feats);

/**
 * The same choices for CSS (SVG text export): "'liga' 0, 'ss01' 1". Chrome takes spaced-out text (`spaced`) as a reason to
 * leave out the contextual alternates too, which the tester does not: they are asked for by name then.
 */
export const featureCss = (choices, available = null, spaced = false) => [
  ...(spaced && featureOn('calt', choices) && (!available || available.has('calt')) ? ['calt=1'] : []), ...featureString(choices, available).split(' ').filter(Boolean)]
  .map(f => { const [tag, v] = f.split('='); return `'${tag}' ${v}`; })
  .join(', ');

/**
 * Whether an sfnt font draws in colour (COLR layers, bitmap or SVG glyphs). The tester's
 * outline drawing would show such glyphs without their colours, so the browser draws them.
 */
export const isColorFont = (buffer) => {
  try {
    const view = new DataView(buffer);
    const count = view.getUint16(4);
    for (let i = 0; i < count && 12 + i * 16 + 4 <= buffer.byteLength; i++) {
      const tag = String.fromCharCode(view.getUint8(12 + i * 16), view.getUint8(13 + i * 16), view.getUint8(14 + i * 16), view.getUint8(15 + i * 16));
      if (tag === 'COLR' || tag === 'CBDT' || tag === 'sbix' || tag === 'SVG ') return true;
    }
  } catch { /* not an sfnt */ }
  return false;
};

/** Whether an open font has colours that only the browser draws: gradients (COLR version 1), SVG drawings or bitmaps. */
export const colorsUnseen = (f) => !!f?.buffer && !f.color && isColorFont(f.buffer);
export const COLORS_UNSEEN = 'This font has colours of its own (gradients, SVG drawings or bitmaps) that are not drawn on the glyph pages: its glyphs show, and download, in one colour. The Type Tester shows them in colour.';
const COLORS_FLAT = 'This font has its coloured glyphs twice: shaded (gradients) and flat. The glyph pages show, and download, the flat ones; the Type Tester shows the shaded ones.';
/** Whether a font with plain colour layers (`color`) has shaded drawings (COLR version 1) as well, which the browser prefers. */
export const hasFlatColors = (f) => {
  if (!f?.buffer || !f.color) return false;
  try {
    const v = new DataView(f.buffer);
    for (let i = 0, n = v.getUint16(4); i < n; i++) {
      if (v.getUint32(12 + i * 16) !== 0x434F4C52 /* COLR */) continue;
      const at = v.getUint32(12 + i * 16 + 8); const list = v.getUint16(at) >= 1 ? v.getUint32(at + 14) : 0;
      return list > 0 && v.getUint32(at + list) > 0;
    }
  } catch { /* damaged */ }
  return false;
};
/** What to say on the glyph pages about colours that are not drawn there, or ''. */
export const colorNote = (f) => (colorsUnseen(f) ? COLORS_UNSEEN : hasFlatColors(f) ? COLORS_FLAT : '');

/** The axis values to name in CSS, which else asks for weight 400, whatever the font's own default is; null for a static font. */
export const cssCoords = (font, chosen) => chosen || (isVariableFont(font) ? getDefaultCoords(font) : null);

/**
 * Where text with CSS letter spacing `ls` is anchored between `left` and `right`. The spacing follows the last character
 * too, and stands on the right of each, also in right-to-left text (Chrome, Safari): the text moves by it, so that its ink lines up.
 */
export const spacedTextX = (align, left, right, ls) => (align === 'center' ? (left + right + ls) / 2 : align === 'right' ? right + ls : left);

/**
 * A line for the browser's own text drawing, in pieces from left to right with the letter spacing of each: none for
 * writing whose letters join, whatever the browser does by itself. One piece where the whole line is spaced alike.
 * @returns {{ text: string, rtl?: boolean, ls: number }[]}
 */
export const spacedPieces = (text, rtl, ls) => {
  const runs = ls ? splitScriptRuns(text, rtl) : [];
  if (!runs.some(r => r.joined)) return [{ text, rtl, ls }];
  if (runs.every(r => r.joined)) return [{ text, rtl, ls: 0 }];
  return visualRunOrder(runs).map(r => ({ text: r.text, rtl: r.rtl, ls: r.joined ? 0 : ls }));
};

/**
 * The same for the text of an SVG: the spacing of the whole line, what stands in its <text>, with the writing that
 * joins in a <tspan> without spacing, and the spacing left after the last letter on the right.
 * @returns {{ ls: number, body: string, after: number }}
 */
export const spacedMarkup = (text, rtl, ls) => {
  const pieces = spacedPieces(text, rtl, ls);
  if (pieces.length === 1) return { ls: pieces[0].ls, body: escapeXml(text), after: pieces[0].ls };
  let body = ''; let open = false;
  splitScriptRuns(text, rtl).forEach((r) => { if (r.joined !== open) { body += r.joined ? '<tspan style="letter-spacing:0">' : '</tspan>'; open = r.joined; } body += escapeXml(r.text); });
  return { ls, body: open ? `${body}</tspan>` : body, after: pieces.at(-1).ls };
};

// ---------------------------------------------------------------------------
// Text
// ---------------------------------------------------------------------------

/** The characters a font needs to set these texts, with the dotted circle that shapers put under a sign standing on its own. */
export const charactersSet = (texts) => new Set([0x25CC, ...texts.flatMap(t => Array.from(t, ch => ch.codePointAt(0)))]);

/**
 * Text without control characters, which fonts have no glyph for and SVG files may not hold:
 * the line breaks of other apps (Word's U+000B, U+2028) become new lines, tabs and the rest a space.
 */
// eslint-disable-next-line no-control-regex
export const plainText = (text) => String(text).replace(/\r\n?|[\v\f\u0085\u2028\u2029]/g, '\n').replace(/[\0-\x09\x0E-\x1F\x7F-\x9F]/g, ' ');

// Letters whose capital at the start of a word is not their capital in all-capital text
const TITLE_FORMS = { 'ǆ': 'ǅ', 'ǉ': 'ǈ', 'ǌ': 'ǋ', 'ǳ': 'ǲ', 'ŉ': 'ʼN' };

/** The text in the case chosen: 'none' (as typed), 'upper', 'lower' or 'title'. */
export const applyCase = (text, mode, language = '') => {
  const t = String(text);
  // The chosen language's rules, so Turkish i becomes İ, not I
  let lang;
  try { lang = language ? Intl.getCanonicalLocales(language)[0] : undefined; } catch { lang = undefined; }
  const up = (x) => x.toLocaleUpperCase(lang);
  const low = (x) => x.toLocaleLowerCase(lang);
  // a ligature or ß grows into several letters, of which only the first is a capital: ﬁne → Fine
  const first = (ch) => { if (TITLE_FORMS[ch]) return TITLE_FORMS[ch]; const [head, ...rest] = up(ch); return head + low(rest.join('')); };
  if (mode === 'upper') return up(t);
  if (mode === 'lower') return low(t);
  // An apostrophe between letters is inside the word; one before it is a quote. Georgian has no capitals
  // inside running text (Mtavruli is for whole words only).
  if (mode === 'title') return low(t).replace(/[\p{L}\p{M}\p{N}]+(?:['’][\p{L}\p{M}\p{N}]+)*/gu, (word) => { const [ch] = word; return /\p{L}/u.test(ch) && !/\p{Script=Georgian}/u.test(ch) ? first(ch) + word.slice(ch.length) : word; });
  return t;
};

/** Characters of `text` that the font has no glyph for (spaces and invisible format characters aside). */
export const missingChars = (text, hasChar) => {
  const out = [];
  const seen = new Set();
  for (const ch of String(text)) {
    if (seen.has(ch) || /[\s\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}]/u.test(ch)) continue;
    seen.add(ch);
    if (!hasChar(ch)) out.push(ch);
  }
  return out;
};

const sizeWords = (input) => String(input).split(/[\s,;]+/).filter(w => w && !/^px$/i.test(w));
/** "12, 16px 24" → [12, 16, 24]: sizes from 1 to 2000 px, at most 20, in the order typed. */
export const parseSizes = (input) => sizeWords(input)
  .map(w => (/^[\d.]+(px)?$/i.test(w) ? parseFloat(w) : NaN))
  .filter(n => Number.isFinite(n) && n >= 1 && n <= 2000)
  .map(n => Math.round(n * 10) / 10)
  .slice(0, 20);
/** How many of the sizes typed are not used. */
export const unusedSizes = (input) => sizeWords(input).length - parseSizes(input).length;

/**
 * Baselines of rows of text that may differ in size, from the top of the block.
 * Rows of one size are `lineHeight × size` apart, as in a paragraph; where the size changes
 * (waterfall), rows keep at least the descent of the row above plus the ascent of the next.
 * @param {number[]} sizes   font size of each row (px)
 * @param {{ascent:number, descent:number}} metrics  in em (descent positive)
 * @returns {{ baselines: number[], height: number }}
 */
export const rowBaselines = (sizes, lineHeight, { ascent, descent }) => {
  if (!sizes.length) return { baselines: [], height: 0 };
  const baselines = [sizes[0] * ascent];
  for (let i = 1; i < sizes.length; i++) {
    const a = sizes[i - 1];
    const b = sizes[i];
    const pitch = a === b ? lineHeight * a : Math.max(lineHeight * (a + b) / 2, a * descent + b * ascent);
    baselines.push(baselines[i - 1] + pitch);
  }
  return { baselines, height: baselines[baselines.length - 1] + sizes[sizes.length - 1] * descent };
};

/**
 * Languages the text can be set in: the font's language forms (locl) follow the choice, e.g.
 * Serbian and Macedonian Cyrillic, Turkish dotted i, Bengali or Assamese, Polish kreska accents.
 * '' leaves it to the script of the text.
 */
export const TESTER_LANGUAGES = Object.freeze([
  ['', 'From the text'],
  ['bn', 'Bangla (Bengali)'], ['as', 'Assamese'], ['hi', 'Hindi'], ['mr', 'Marathi'], ['ne', 'Nepali'], ['sa', 'Sanskrit'],
  ['ar', 'Arabic'], ['fa', 'Persian'], ['ur', 'Urdu'], ['sd', 'Sindhi'],
  ['en', 'English'], ['ca', 'Catalan'], ['nl', 'Dutch'], ['pl', 'Polish'], ['ro', 'Romanian'], ['tr', 'Turkish'], ['az', 'Azerbaijani'],
  ['ru', 'Russian'], ['uk', 'Ukrainian'], ['bg', 'Bulgarian'], ['sr', 'Serbian'], ['mk', 'Macedonian'], ['el', 'Greek'], ['vi', 'Vietnamese'],
  ['zh-Hans', 'Chinese (Simplified)'], ['zh-Hant', 'Chinese (Traditional)'], ['ja', 'Japanese'], ['ko', 'Korean'],
]);

// Settings kept between visits
export const TESTER_PREFS_KEY = 'glyphscopex-tester';
const TESTER_PREFS_VERSION = 2;

export const TESTER_DEFAULTS = Object.freeze({
  text: 'The quick brown fox jumps over the lazy dog.',
  pangramKey: 'english',
  fontSize: 48,
  lineHeight: 1.3,
  align: 'center',
  padH: 20,
  padV: 20,
  fitMode: 'page',
  manualCanvasW: 1000,
  manualCanvasH: 200,
  textColor: null,
  viewMode: 'list',
  exportTransparent: true,
  svgExportType: 'text',
  pngScale: 2,
  letterSpacing: 0,
  wordSpacing: 0,
  language: '',
  bgColor: null,
  features: {},
  textCase: 'none',
  waterfallSizes: '12, 16, 24, 32, 48, 72',
  waterfallLabels: true,
  showGuides: false,
  fitPreview: false,
});

const ALLOWED = {
  align: ['left', 'center', 'right'],
  fitMode: ['none', 'together', 'separate', 'wrap', 'page'],
  viewMode: ['list', 'overlay', 'waterfall'],
  textCase: ['none', 'upper', 'lower', 'title'],
  svgExportType: ['text', 'outline'],
  pngScale: [1, 2, 3, 4, 8],
  language: TESTER_LANGUAGES.map(([tag]) => tag),
};
const RANGES = {
  fontSize: [1, 2000], lineHeight: [0.1, 10], padH: [0, 2000], padV: [0, 2000],
  manualCanvasW: [1, 16000], manualCanvasH: [1, 16000], letterSpacing: [-100, 500], wordSpacing: [-100, 1000],
};

/** Keep only saved values of the right type and range; everything else falls back to the default. */
export const cleanTesterPrefs = (saved) => {
  const out = { ...TESTER_DEFAULTS };
  if (!saved || typeof saved !== 'object') return out;
  // Before version 2 every canvas fitted the largest font by default; a saved default moves to the new one
  if (saved.v !== TESTER_PREFS_VERSION && saved.fitMode === 'together') saved = { ...saved, fitMode: TESTER_DEFAULTS.fitMode };
  Object.keys(TESTER_DEFAULTS).forEach((key) => {
    const v = saved[key];
    if (v === undefined) return;
    if (key === 'textColor' || key === 'bgColor') { if (v === null || (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v))) out[key] = v; return; }
    if (key === 'text') { if (typeof v === 'string' && v.length <= 20000) out[key] = v; return; }
    if (key === 'pangramKey') { if (typeof v === 'string') out[key] = v; return; }
    if (key === 'waterfallSizes') { if (typeof v === 'string' && v.length <= 200) out[key] = v; return; }
    if (key === 'features') {
      if (v && typeof v === 'object' && !Array.isArray(v)) {
        out[key] = Object.fromEntries(Object.entries(v).filter(([tag, on]) => /^[A-Za-z0-9]{4}$/.test(tag) && (on === 0 || on === 1)).slice(0, 200));
      }
      return;
    }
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
  try { localStorage.setItem(TESTER_PREFS_KEY, JSON.stringify({ ...prefs, v: TESTER_PREFS_VERSION })); } catch { /* storage full or unavailable */ }
};

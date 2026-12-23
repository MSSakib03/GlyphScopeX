// HarfBuzz (WebAssembly): correct OpenType shaping (Bengali, Devanagari, Arabic…)
// and real subsetting that keeps GSUB/GPOS, kerning, hinting and names.
//
// The .wasm files are embedded as base64 (see vite.config.js) so that they load without fetch():
// that keeps the app working offline and from file:// in the Electron build.
// This module is only imported on demand (dynamic import), so the ~1.5 MB of
// WASM does not slow down the first load.

import hbWasmBase64 from 'harfbuzzjs/dist/harfbuzz.wasm?base64';
import subsetWasmBase64 from 'harfbuzzjs/dist/harfbuzz-subset.wasm?base64';
import { splitScriptRuns, visualRunOrder } from './scriptRuns';
import { kernAsGposFile, dropLostVariations } from '../fontlab/engine/layoutMerge';
import { readSfnt, writeSfnt } from '../fontlab/engine/sfnt';
import { readCmap, writeCmap } from '../fontlab/engine/tables/cmap';
import { colorParts, subsetColr } from '../fontlab/engine/colorGradients';

const base64ToBytes = (b64) => {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

// ---------------------------------------------------------------------------
// Shaping
// ---------------------------------------------------------------------------

let hbPromise = null;
/** The harfbuzzjs API, initialised with the embedded WASM binary (see vite.config.js). */
const loadHarfBuzz = () => {
  if (!hbPromise) {
    globalThis.__glyphscopexHarfBuzz = { wasmBinary: base64ToBytes(hbWasmBase64) };
    // A failed load is not cached, so the next call can try again
    hbPromise = import('harfbuzzjs').catch((err) => { hbPromise = null; throw err; });
  }
  return hbPromise;
};

/** The harfbuzzjs API, loaded on first use. Once it has resolved, the functions below that take `hb` run synchronously. */
export const getHarfBuzz = loadHarfBuzz;

const fontCache = new WeakMap(); // ArrayBuffer -> hb.Font

const fontFor = (hb, buffer) => {
  let font = fontCache.get(buffer);
  if (!font) {
    // this build of HarfBuzz doesn't read the old 'kern' table, as browsers do
    let kerned = buffer; try { kerned = kernAsGposFile(buffer); } catch { /* a table it can't read: shaped as it is */ }
    font = new hb.Font(new hb.Face(new hb.Blob(kerned)));
    fontCache.set(buffer, font);
  }
  return font;
};

const setCoords = (hb, font, coords) => {
  font.setVariations(coords ? Object.entries(coords).map(([tag, value]) => new hb.Variation(tag, value)) : []);
};

let drawFuncs = null;
const getDrawFuncs = (hb) => {
  if (drawFuncs) return drawFuncs;
  drawFuncs = new hb.DrawFuncs();
  const X = (d, x) => +(d.ox + x * d.s).toFixed(2);
  const Y = (d, y) => +(d.oy - y * d.s).toFixed(2);
  drawFuncs.setMoveToFunc((x, y, d) => d.parts.push(`M${X(d, x)} ${Y(d, y)}`));
  drawFuncs.setLineToFunc((x, y, d) => d.parts.push(`L${X(d, x)} ${Y(d, y)}`));
  drawFuncs.setQuadraticToFunc((cx, cy, x, y, d) => d.parts.push(`Q${X(d, cx)} ${Y(d, cy)} ${X(d, x)} ${Y(d, y)}`));
  drawFuncs.setCubicToFunc((c1x, c1y, c2x, c2y, x, y, d) => d.parts.push(`C${X(d, c1x)} ${Y(d, c1y)} ${X(d, c2x)} ${Y(d, c2y)} ${X(d, x)} ${Y(d, y)}`));
  drawFuncs.setClosePathFunc((d) => d.parts.push('Z'));
  return drawFuncs;
};

/** "liga=0 ss01" → HarfBuzz features (invalid entries are left out). */
const parseFeatures = (hb, features) => (features
  ? features.split(/[\s,]+/).filter(Boolean).map(f => hb.Feature.fromString(f)).filter(Boolean)
  : undefined);

/**
 * Place the glyphs of one line of text (synchronous: `hb` comes from getHarfBuzz()).
 * Positions are in pixels from the start of the line, on the baseline, y pointing down.
 * `letterSpacing` (px) is added between characters (between clusters, so a conjunct or a
 * base with its marks stays together), not after the last one.
 * @returns {{ width: number, glyphs: {id:number, x:number, y:number, cluster:number}[] }}
 */
// Characters that take word spacing (as in CSS: the space, the no-break space and a few others)
const WORD_SEPARATORS = new Set([' ', '\u00A0', '\u1361', '\u3000']);

/**
 * Lay out one line. `letterSpacing` and `wordSpacing` are in px; `language` is a BCP 47 tag
 * (e.g. "bn", "tr", "sr") that picks the font's language forms (locl), or '' to leave it to the text.
 */
export const layoutLine = (hb, buffer, text, { fontSize, coords = null, features = '', letterSpacing = 0, wordSpacing = 0, language = '', rtl }) => {
  const font = fontFor(hb, buffer);
  setCoords(hb, font, coords);
  const feats = parseFeatures(hb, features);
  // Each script gets its own run and shaper: "A বাংলা" as one Latin run would leave the Bengali unshaped
  const runs = splitScriptRuns(text, rtl).map((run) => {
    const hbBuffer = new hb.Buffer();
    hbBuffer.addText(run.text);
    if (language) hbBuffer.setLanguage(language);
    hbBuffer.guessSegmentProperties();
    // The direction comes from the bidi split, not from guessing: a run of only spaces and
    // punctuation inside right-to-left text must be shaped right to left, so that brackets are mirrored
    hbBuffer.setDirection(run.rtl ? hb.Direction.RTL : hb.Direction.LTR);
    hb.shape(font, hbBuffer, feats);
    return { ...run, infos: hbBuffer.getGlyphInfos(), positions: hbBuffer.getGlyphPositions() };
  });

  const s = fontSize / font.face.upem;
  // HarfBuzz returns each run's glyphs left to right; put the runs themselves in drawing order
  const flat = [];
  visualRunOrder(runs).forEach(({ infos, positions, start }) => {
    infos.forEach((info, i) => flat.push({ info, p: positions[i], cluster: start + info.cluster }));
  });
  let penX = 0;
  let penY = 0;
  const glyphs = flat.map(({ info, p, cluster }, i) => {
    const g = { id: info.codepoint, x: penX + p.xOffset * s, y: penY - p.yOffset * s, cluster };
    penX += p.xAdvance * s;
    penY -= p.yAdvance * s;
    if (i < flat.length - 1 && flat[i + 1].cluster !== cluster) {
      penX += letterSpacing;
      if (wordSpacing && WORD_SEPARATORS.has(text[cluster])) penX += wordSpacing;
    }
    return g;
  });
  return { width: penX, glyphs };
};

/**
 * Lay out a column of vertical text (Chinese, Japanese, Korean, Mongolian…): HarfBuzz shapes it
 * top to bottom, so the font's vert/vrt2 forms and its vertical metrics (vhea, vmtx, VORG) apply.
 * Positions are in px: x from the column's centre line, y down from the top.
 * @returns {{ height: number, glyphs: { id: number, x: number, y: number, cluster: number }[] }}
 */
export const layoutColumn = (hb, buffer, text, { fontSize, features = '', language = '' }) => {
  const font = fontFor(hb, buffer);
  setCoords(hb, font, null);
  const b = new hb.Buffer();
  b.addText(text);
  if (language) b.setLanguage(language);
  b.guessSegmentProperties();
  b.setDirection(hb.Direction.TTB);
  hb.shape(font, b, parseFeatures(hb, features));
  const s = fontSize / font.face.upem;
  const infos = b.getGlyphInfos(); const pos = b.getGlyphPositions();
  let penY = 0;
  const glyphs = infos.map((info, i) => {
    const p = pos[i];
    const g = { id: info.codepoint, x: p.xOffset * s, y: -(penY + p.yOffset) * s, cluster: info.cluster };
    penY += p.yAdvance;
    return g;
  });
  return { height: -penY * s, glyphs };
};

/** SVG path data of one glyph at `fontSize`, with its origin at (ox, oy). */
export const glyphPathData = (hb, buffer, id, { fontSize, coords = null, ox = 0, oy = 0 }) => {
  const font = fontFor(hb, buffer);
  setCoords(hb, font, coords);
  const parts = [];
  font.drawGlyph(id, getDrawFuncs(hb), { parts, ox, oy, s: fontSize / font.face.upem });
  return parts.join('');
};

/** Path data of a line placed by layoutLine, starting at (x, baselineY). */
export const linePathData = (hb, buffer, layout, { fontSize, coords = null, x = 0, baselineY = 0 }) => {
  const font = fontFor(hb, buffer);
  setCoords(hb, font, coords);
  const funcs = getDrawFuncs(hb);
  const parts = [];
  const s = fontSize / font.face.upem;
  layout.glyphs.forEach(g => font.drawGlyph(g.id, funcs, { parts, ox: x + g.x, oy: baselineY + g.y, s }));
  return parts.join('');
};

/**
 * The OpenType feature tags in the font's GSUB and GPOS tables, with the name the font gives a
 * stylistic set or character variant (e.g. ss01 "Single-storey a"), when it gives one.
 * @returns {{ tag: string, name: string|null }[]}
 */
export const fontFeatures = (hb, buffer) => {
  const face = fontFor(hb, buffer).face;
  const found = new Map();
  ['GSUB', 'GPOS'].forEach((table) => {
    let tags = [];
    try { tags = face.getTableFeatureTags(table) || []; } catch { tags = []; }
    tags.forEach((tag, index) => {
      if (found.get(tag)) return;
      let name = null;
      if (/^(ss\d\d|cv\d\d)$/.test(tag)) {
        try {
          const ids = face.getFeatureNameIds(table, index);
          const id = ids?.uiLabelNameId;
          if (id) name = face.getName(id, 'en') || null;
        } catch { name = null; }
      }
      found.set(tag, name);
    });
  });
  return [...found].map(([tag, name]) => ({ tag, name }));
};

/**
 * Shape a line of text and return its outline as SVG path data.
 * @param {ArrayBuffer} buffer   original font file
 * @param {object|null} coords   variation coordinates, e.g. { wght: 700 }
 * @returns {{ d: string, width: number, glyphs: {id:number, cluster:number}[] }}
 */
export const shapeToPath = async (buffer, text, { fontSize, x = 0, baselineY = 0, align = 'left', coords = null, features = '', letterSpacing = 0, wordSpacing = 0, language = '' }) => {
  const hb = await loadHarfBuzz();
  const layout = layoutLine(hb, buffer, text, { fontSize, coords, features, letterSpacing, wordSpacing, language });
  const startX = align === 'center' ? x - layout.width / 2 : align === 'right' ? x - layout.width : x;
  const d = linePathData(hb, buffer, layout, { fontSize, coords, x: startX, baselineY });
  return { d, width: layout.width, glyphs: layout.glyphs.map(g => ({ id: g.id, cluster: g.cluster })) };
};

// ---------------------------------------------------------------------------
// Subsetting (hb-subset)
// ---------------------------------------------------------------------------

let subsetPromise = null;
const loadSubsetter = () => {
  if (!subsetPromise) {
    subsetPromise = WebAssembly.instantiate(base64ToBytes(subsetWasmBase64), {}).then(({ instance }) => {
      instance.exports._initialize?.();
      return instance.exports;
    }).catch((err) => { subsetPromise = null; throw err; });
  }
  return subsetPromise;
};

const hbTag = (s) => ((s.charCodeAt(0) << 24) | (s.charCodeAt(1) << 16) | (s.charCodeAt(2) << 8) | s.charCodeAt(3)) >>> 0;

// hb_subset_sets_t
const SET_NO_SUBSET_TABLE_TAG = 2;
const SET_DROP_TABLE_TAG = 3;
const SET_NAME_ID = 4;
const SET_NAME_LANG_ID = 5;
const SET_LAYOUT_FEATURE_TAG = 6;
// tables without glyph ids that HarfBuzz would leave out: the font's languages
const AS_THEY_ARE = ['meta', 'ltag'];
// hb_subset_flags_t
const FLAG_NO_LAYOUT_CLOSURE = 0x200;
const FLAG_NO_HINTING = 0x1;
const FLAG_RETAIN_GIDS = 0x2;
const FLAG_NOTDEF_OUTLINE = 0x40;
const FLAG_GLYPH_NAMES = 0x80;

/**
 * Create a font subset with HarfBuzz. All OpenType layout features (shaping, kerning,
 * ligatures) are kept for the retained glyphs; glyphs reachable through GSUB from the
 * kept characters are added automatically.
 *
 * @param {ArrayBuffer} buffer   original font file
 * @param {object} opts
 * @param {Iterable<number>} [opts.unicodes]  code points to keep
 * @param {Iterable<number>} [opts.glyphIds]  glyph ids to keep (e.g. ligatures)
 * @param {object|null} [opts.pin]            pin variation axes: { wght: 700 } → static instance
 * @param {object|null} [opts.ranges]         limit axes and keep them: { wght: [300, 700] }
 * @param {boolean} [opts.all]                keep every glyph, table and name
 * @param {boolean} [opts.dropHinting]
 * @param {boolean} [opts.closure]            also keep what features make from the kept glyphs (default)
 * @param {boolean} [opts.keepIds]            glyphs keep their numbers; those left out are empty
 * @param {boolean} [opts.split]              also keep the characters that shaping puts in place of the kept ones (default)
 * @returns {Promise<ArrayBuffer>} sfnt (TTF/OTF) data
 */
/** Table tags of an sfnt font (TrueType/OpenType), or an empty set when it isn't one. */
const sfntTables = (bytes) => {
  const tags = new Set();
  if (bytes.byteLength < 12) return tags;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = view.getUint16(4);
  for (let i = 0; i < count && 12 + i * 16 + 4 <= bytes.byteLength; i++) {
    tags.add(String.fromCharCode(...bytes.subarray(12 + i * 16, 12 + i * 16 + 4)));
  }
  return tags;
};

// Vowel signs that shapers take apart, where Unicode gives no canonical decomposition
const SPLIT = new Map([[0x0E33, [0x0E4D, 0x0E32]], [0x0EB3, [0x0ECD, 0x0EB2]], ...[0x17BE, 0x17BF, 0x17C0, 0x17C4, 0x17C5].map(c => [c, [0x17C1]])]);
const codes = (s) => Array.from(s, ch => ch.codePointAt(0));
/**
 * The characters a text needs in its font: the ones asked for, those they are shaped as (ো is set
 * as ে + া), and the font's single characters for letters and marks asked for apart (ড + ় → ড়).
 */
const shapedAs = (unicodes, inFont) => {
  const asked = new Set(unicodes); const all = new Set(asked);
  asked.forEach((cp) => {
    if ((cp >= 0xD800 && cp <= 0xDFFF) || cp > 0x10FFFF || (cp >= 0xAC00 && cp <= 0xD7A3 && inFont.has(cp))) return; // a Hangul syllable the font has is set whole
    [...codes(String.fromCodePoint(cp).normalize('NFD')), ...(SPLIT.get(cp) || [])].forEach((c) => { if (inFont.has(c)) all.add(c); });
  });
  inFont.forEach((_, cp) => {
    if (all.has(cp) || cp < 0xC0 || (cp >= 0xD800 && cp <= 0xDFFF)) return;
    const parts = codes(String.fromCodePoint(cp).normalize('NFD'));
    if (parts.length > 1 && parts.every(c => asked.has(c))) all.add(cp);
  });
  return all;
};

export const subsetFont = async (buffer, { split = true, ...opts } = {}) => {
  const tables = sfntTables(new Uint8Array(buffer));
  // kerning in an old 'kern' table beside a GPOS without any would be dropped: it goes into the GPOS
  let source = buffer;
  if (tables.has('kern') && tables.has('GPOS')) try { source = kernAsGposFile(buffer); } catch { /* unreadable: as it is */ }
  const { tables: own, flavor: kind } = readSfnt(source);
  // anchors that point outside the font's variation data don't vary; HarfBuzz would drop them whole
  if (tables.has('fvar') && tables.has('GPOS')) try { const mended = dropLostVariations(own.get('GPOS'), own.get('GDEF')); if (mended) { own.set('GPOS', mended); source = writeSfnt(own, kind); } } catch { /* unreadable: as it is */ }
  const cmap = own.has('cmap') ? readCmap(own.get('cmap')) : null;
  if (split && cmap && !opts.all && opts.unicodes) opts = { ...opts, unicodes: shapedAs(opts.unicodes, cmap.map) };
  if (!tables.has('COLR') || !tables.has('CPAL')) {
    const result = await runSubset(source, opts);
    if (!cmap?.map.size || sfntTables(new Uint8Array(result)).has('cmap')) return result;
    const { tables: made, flavor } = readSfnt(result);
    made.set('cmap', keptCmap(cmap, opts.all ? null : await keptGlyphs(source, opts)));
    return writeSfnt(made, flavor);
  }

  // This build leaves the colour tables out, so they are made again for the glyphs that are kept
  const colr = own.get('COLR');
  let ids = null; let glyphIds = new Set(opts.glyphIds || []);
  if (opts.all) ids = new Map(Array.from({ length: glyphCount(own) }, (_, i) => [i, i]));
  else for (;;) { // the kept glyphs can bring colour layers, and those (by the font's rules) more glyphs
    ids = await keptGlyphs(source, { ...opts, glyphIds });
    const missing = [...colorParts(colr, ids.keys())].filter(g => !ids.has(g) && !glyphIds.has(g));
    if (!missing.length) break;
    glyphIds = new Set([...glyphIds, ...missing]);
  }
  const { tables: out, flavor } = readSfnt(await runSubset(source, { ...opts, glyphIds }));
  const made = subsetColr(colr, ids);
  if (made) { out.set('COLR', made); out.set('CPAL', own.get('CPAL')); }
  if (cmap?.map.size && !out.has('cmap')) out.set('cmap', keptCmap(cmap, ids));
  return writeSfnt(out, flavor);
};

/** The character map of a symbol or old Macintosh font, which HarfBuzz leaves out, for the kept glyphs (`ids`: old → new, null when all are). */
const keptCmap = ({ map, symbol }, ids) => writeCmap(new Map([...map].map(([cp, g]) => [cp, ids ? ids.get(g) : g]).filter(([, g]) => g)), { symbol });

const u16At = (b, at) => (b[at] << 8) | b[at + 1];
const glyphCount = (tables) => u16At(tables.get('maxp'), 4);
/** Which glyphs a subset keeps: old glyph id → new one. Read from a trial font whose widths are the glyph ids. */
const keptGlyphs = async (buffer, opts) => {
  const { tables, flavor } = readSfnt(buffer); const n = glyphCount(tables);
  if (tables.has('kern') && !tables.has('GPOS')) { const ids = await keptGlyphs(writeSfnt(new Map([...tables].filter(([t]) => t !== 'kern')), flavor), opts); return new Map([...ids.keys()].map(g => [g, g])); } // numbers stay (see runSubset)
  const hmtx = new Uint8Array(n * 4); for (let i = 0; i < n; i++) { hmtx[i * 4] = i >> 8; hmtx[i * 4 + 1] = i & 255; }
  const hhea = tables.get('hhea').slice(); hhea[34] = n >> 8; hhea[35] = n & 255;
  ['HVAR', 'gvar', 'avar', 'MVAR', 'cvar', 'COLR', 'CPAL'].forEach(t => tables.delete(t));
  tables.set('hmtx', hmtx); tables.set('hhea', hhea);
  const { tables: out } = readSfnt(await runSubset(writeSfnt(tables, flavor), opts));
  const count = glyphCount(out); const m = u16At(out.get('hhea'), 34); const w = out.get('hmtx');
  return new Map(Array.from({ length: count }, (_, i) => [u16At(w, Math.min(i, m - 1) * 4), i]));
};

const runSubset = async (buffer, { unicodes = [], glyphIds = [], pin = null, ranges = null, all = false, dropHinting = false, closure = true, keepIds = false } = {}) => {
  const ex = await loadSubsetter();
  const bytes = new Uint8Array(buffer);
  const ptr = ex.malloc(bytes.byteLength);
  if (!ptr) throw new Error('Not enough memory to subset this font.');
  new Uint8Array(ex.memory.buffer).set(bytes, ptr);
  const blob = ex.hb_blob_create(ptr, bytes.byteLength, 2 /* HB_MEMORY_MODE_WRITABLE */, 0, 0);
  const face = ex.hb_face_create(blob, 0);
  ex.hb_blob_destroy(blob);

  const input = ex.hb_subset_input_create_or_fail();
  if (!input) {
    ex.hb_face_destroy(face);
    ex.free(ptr);
    throw new Error('HarfBuzz could not create a subset input.');
  }
  try {
    // every glyph, table and name, as when making instances of a whole font
    if (all) ex.hb_subset_input_keep_everything(input);
    const uset = ex.hb_subset_input_unicode_set(input);
    for (const cp of unicodes) ex.hb_set_add(uset, cp);
    const gset = ex.hb_subset_input_glyph_set(input);
    for (const gid of glyphIds) ex.hb_set_add(gset, gid);

    // Keep every layout feature, name record and name language (default keeps only a few)
    [SET_LAYOUT_FEATURE_TAG, SET_NAME_ID, SET_NAME_LANG_ID].forEach(which => {
      const s = ex.hb_subset_input_set(input, which);
      ex.hb_set_clear(s);
      ex.hb_set_invert(s);
    });

    let flags = ex.hb_subset_input_get_flags(input) | FLAG_NOTDEF_OUTLINE | FLAG_GLYPH_NAMES;
    if (dropHinting) flags |= FLAG_NO_HINTING;
    if (!closure) flags |= FLAG_NO_LAYOUT_CLOSURE;
    if (keepIds) flags |= FLAG_RETAIN_GIDS;
    // HarfBuzz drops the old 'kern' table and can't renumber its glyphs. A font whose only
    // kerning is there keeps the table as it is, with its glyph numbers unchanged.
    const tables = sfntTables(bytes);
    if (tables.has('kern') && !tables.has('GPOS')) {
      ex.hb_set_del(ex.hb_subset_input_set(input, SET_DROP_TABLE_TAG), hbTag('kern'));
      ex.hb_set_add(ex.hb_subset_input_set(input, SET_NO_SUBSET_TABLE_TAG), hbTag('kern'));
      flags |= FLAG_RETAIN_GIDS;
    }
    AS_THEY_ARE.filter(t => tables.has(t)).forEach((t) => {
      ex.hb_set_del(ex.hb_subset_input_set(input, SET_DROP_TABLE_TAG), hbTag(t));
      ex.hb_set_add(ex.hb_subset_input_set(input, SET_NO_SUBSET_TABLE_TAG), hbTag(t));
    });
    ex.hb_subset_input_set_flags(input, flags);

    if (pin) {
      for (const [tag, value] of Object.entries(pin)) {
        if (tag.length === 4) ex.hb_subset_input_pin_axis_location(input, face, hbTag(tag), value);
      }
    }
    // narrow an axis and keep it variable: { wght: [300, 700] } or [min, max, default]
    if (ranges) {
      for (const [tag, [min, max, def = NaN]] of Object.entries(ranges)) {
        if (tag.length === 4) ex.hb_subset_input_set_axis_range(input, face, hbTag(tag), min, max, def);
      }
    }

    const sub = ex.hb_subset_or_fail(face, input);
    if (!sub) throw new Error('HarfBuzz could not subset this font.');
    const outBlob = ex.hb_face_reference_blob(sub);
    const dataPtr = ex.hb_blob_get_data(outBlob, 0);
    const len = ex.hb_blob_get_length(outBlob);
    const result = new Uint8Array(ex.memory.buffer, dataPtr, len).slice();
    ex.hb_blob_destroy(outBlob);
    ex.hb_face_destroy(sub);
    if (len === 0) throw new Error('The subset is empty.');
    return result.buffer;
  } finally {
    ex.hb_subset_input_destroy(input);
    ex.hb_face_destroy(face);
    ex.free(ptr);
  }
};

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

const fontCache = new WeakMap(); // ArrayBuffer -> hb.Font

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

/**
 * Shape a line of text and return its outline as SVG path data.
 * @param {ArrayBuffer} buffer   original font file
 * @param {object|null} coords   variation coordinates, e.g. { wght: 700 }
 * @returns {{ d: string, width: number, glyphs: {id:number, cluster:number}[] }}
 */
export const shapeToPath = async (buffer, text, { fontSize, x = 0, baselineY = 0, align = 'left', coords = null, features = '' }) => {
  const hb = await loadHarfBuzz();
  let font = fontCache.get(buffer);
  if (!font) {
    font = new hb.Font(new hb.Face(new hb.Blob(buffer)));
    fontCache.set(buffer, font);
  }
  font.setVariations(coords ? Object.entries(coords).map(([tag, value]) => new hb.Variation(tag, value)) : []);

  const feats = features ? features.split(/[\s,]+/).filter(Boolean).map(f => hb.Feature.fromString(f)).filter(Boolean) : undefined;
  // Each script gets its own run and shaper: "A বাংলা" as one Latin run would leave the Bengali unshaped
  const runs = splitScriptRuns(text).map((run) => {
    const hbBuffer = new hb.Buffer();
    hbBuffer.addText(run.text);
    hbBuffer.guessSegmentProperties();
    // The direction comes from the bidi split, not from guessing: a run of only spaces and
    // punctuation inside right-to-left text must be shaped right to left, so that brackets are mirrored
    hbBuffer.setDirection(run.rtl ? hb.Direction.RTL : hb.Direction.LTR);
    hb.shape(font, hbBuffer, feats);
    const infos = hbBuffer.getGlyphInfos();
    const positions = hbBuffer.getGlyphPositions();
    return { ...run, infos, positions, advance: positions.reduce((sum, p) => sum + p.xAdvance, 0) };
  });

  const upem = font.face.upem;
  const s = fontSize / upem;
  const width = runs.reduce((sum, r) => sum + r.advance, 0) * s;
  let penX = align === 'center' ? x - width / 2 : align === 'right' ? x - width : x;
  let penY = baselineY;

  const funcs = getDrawFuncs(hb);
  const parts = [];
  const glyphs = [];
  // HarfBuzz returns each run's glyphs left to right; put the runs themselves in drawing order
  const visual = visualRunOrder(runs);
  visual.forEach(({ infos, positions, start }) => {
    infos.forEach((info, i) => {
      const p = positions[i];
      font.drawGlyph(info.codepoint, funcs, { parts, ox: penX + p.xOffset * s, oy: penY - p.yOffset * s, s });
      penX += p.xAdvance * s;
      penY -= p.yAdvance * s;
      glyphs.push({ id: info.codepoint, cluster: start + info.cluster });
    });
  });
  return { d: parts.join(''), width, glyphs };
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
// hb_subset_flags_t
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
 * @param {boolean} [opts.dropHinting]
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

export const subsetFont = async (buffer, { unicodes = [], glyphIds = [], pin = null, dropHinting = false } = {}) => {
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
    // HarfBuzz drops the old 'kern' table and can't renumber its glyphs. A font whose only
    // kerning is there keeps the table as it is, with its glyph numbers unchanged.
    const tables = sfntTables(bytes);
    if (tables.has('kern') && !tables.has('GPOS')) {
      ex.hb_set_del(ex.hb_subset_input_set(input, SET_DROP_TABLE_TAG), hbTag('kern'));
      ex.hb_set_add(ex.hb_subset_input_set(input, SET_NO_SUBSET_TABLE_TAG), hbTag('kern'));
      flags |= FLAG_RETAIN_GIDS;
    }
    ex.hb_subset_input_set_flags(input, flags);

    if (pin) {
      for (const [tag, value] of Object.entries(pin)) {
        if (tag.length === 4) ex.hb_subset_input_pin_axis_location(input, face, hbTag(tag), value);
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

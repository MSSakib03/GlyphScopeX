// The tracing work by name, so that it can be asked of a worker (traceWorker.js) or done on the
// page (traceClient.js falls back to that): every job takes one plain object and gives one back,
// with typed arrays and no functions in either, so both pass between the page and a worker.
import { preparePicture, toMask, despeckle, scanQuality, toGrey, findSkew } from './tracePrep';
import { traceOutline } from './traceOutline';
import { traceCentre } from './traceCentre';
import { sheetFrom, traceSheet } from './traceSheet';
import { segmentSheet } from './imageTrace';

/** The place of a picture when none is given: its own pixels as units, y up from its bottom edge. */
const own = (w, h) => ({ x: 0, y: 0, width: w, height: h });

export const traceJobs = {
  /** { image, options } → the picture made ready (see preparePicture). */
  prepare: ({ image, options = {} }) => preparePicture(image, options),

  /** { image } → how good the scan is, and how far it is turned: { quality, angle, sure }. Quick: for a word of advice before any work. */
  look: ({ image, invert = false }) => {
    const grey = toGrey(image, { invert }); const quality = scanQuality(grey, image.width, image.height);
    const skew = findSkew(toMask(grey, image.width, image.height).mask, image.width, image.height);
    return { quality, angle: skew.angle, sure: skew.sure };
  },

  /** { grey, width, height, level, weight, despeckle } → { mask, level }: ink and paper again, for a slider that is being moved. */
  mask: ({ grey, width, height, level = 'auto', weight = 0, despeckle: clean = true }) => {
    const made = toMask(grey, width, height, { level, weight });
    return { mask: clean ? despeckle(made.mask, width, height) : made.mask, level: made.level };
  },

  /** { mask, grey, width, height, level, place, smooth, edge, minArea } → { contours }. */
  outline: ({ mask, grey = null, width, height, level = 128, place = null, smooth = 1, edge = false, minArea }) => ({ contours: traceOutline(mask, width, height, place || own(width, height), { grey, level, smooth, edge, ...(minArea == null ? {} : { minArea }) }) }),

  /** { mask, width, height, place, spur, straight, calm, detail, minLength } → { strokes }. */
  centre: ({ mask, width, height, place = null, ...o }) => ({ strokes: traceCentre(mask, width, height, { place: place || own(width, height), ...o }) }),

  /**
   * One picture of one letter, from the picture as it came to its outline (or its strokes):
   * { image, prepare, place, trace: 'outline' | 'centre', smooth, edge } → { contours | strokes, width,
   * height, box, level, angle, quality, mask }. `place`: where the prepared picture stands in the
   * glyph (font units, y up); without it, its own pixels. `edge`: every corner of the pixels is kept (pixel art).
   */
  letter: ({ image, prepare = {}, place = null, trace = 'outline', smooth = 1, edge = false, keep = false }) => {
    const p = preparePicture(image, prepare); const at = place || own(p.width, p.height);
    const out = { width: p.width, height: p.height, box: p.box, level: p.level, angle: p.angle, sure: p.sure, quality: p.quality, back: p.back, x: p.x, y: p.y, mask: p.mask, grey: keep ? p.grey : null };
    if (trace === 'centre') out.strokes = traceCentre(p.mask, p.width, p.height, { place: at }); else out.contours = traceOutline(p.mask, p.width, p.height, at, { grey: p.grey, level: p.level, smooth, edge, ...(edge ? { minArea: 4 } : {}) });
    return out;
  },

  /** { image, text, rtl, prepare, trace, ... } → a whole page (see traceSheet). Tells its progress. */
  sheet: ({ image, ...o }, onProgress) => traceSheet(image, { ...o, onProgress }),

  /** { prep: { mask, grey, width, height, level }, text, rtl, trace, ... } → the letters of a picture that is ready (see sheetFrom). Tells its progress. */
  letters: ({ prep, ...o }, onProgress) => sheetFrom(prep, { ...o, onProgress }),

  /** { mask, width, height, direction } → a page of columns, or of square characters, cut into boxes (see segmentSheet). */
  columns: ({ mask, width, height, direction }) => segmentSheet(mask, width, height, { direction, square: true }),
};

/** The buffers of every typed array in an answer, to hand them to the page without copying. */
export const transferOf = (value) => {
  const seen = new Set(); const out = [];
  const walk = (v, depth) => {
    if (!v || typeof v !== 'object' || depth > 6) return;
    if (ArrayBuffer.isView(v)) { if (!seen.has(v.buffer)) { seen.add(v.buffer); out.push(v.buffer); } return; }
    if (v instanceof ArrayBuffer) { if (!seen.has(v)) { seen.add(v); out.push(v); } return; }
    if (Array.isArray(v)) { if (v.length && typeof v[0] === 'object') v.forEach(e => walk(e, depth + 1)); return; }
    if (v instanceof Map) return;
    Object.keys(v).forEach(k => walk(v[k], depth + 1));
  };
  walk(value, 0);
  return out;
};

/** Do a job here and now: `(name, args, onProgress)`. Throws for a name that is not a job. */
export const runJob = (name, args, onProgress) => {
  const job = Object.prototype.hasOwnProperty.call(traceJobs, name) ? traceJobs[name] : null;
  if (!job) throw new Error(`No tracing job is called "${name}".`);
  return job(args || {}, onProgress);
};

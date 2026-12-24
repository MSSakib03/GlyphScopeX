// A picture behind a glyph, to trace (FontLab's image layer, Glyphs' background image): reading
// a file into a small data URL kept with the glyph, and tracing it into contours.

import { traceImage, inkMask } from '../fontlab/engine/imageTrace';
import { fitPicture } from '../fontlab/engine/pictureFit';

const MAX_SIDE = 1600; // px kept with the glyph (enough to trace from, small enough to save)

const SVG_SIDE = 1200; // px an SVG is drawn at: it has no pixels of its own
/** An SVG drawn on paper; createImageBitmap does not take one. */
const decodeSvg = async (blob) => {
  const url = URL.createObjectURL(blob);
  try {
    const im = new Image(); im.src = url;
    try { await im.decode(); } catch { throw new Error('This SVG picture could not be read.'); }
    const w = im.naturalWidth || 1; const h = im.naturalHeight || 1; const k = SVG_SIDE / Math.max(w, h);
    return draw(im, Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))).c;
  } finally { URL.revokeObjectURL(url); }
};
const decode = async (blobOrUrl) => {
  const blob = typeof blobOrUrl === 'string' ? await (await fetch(blobOrUrl)).blob() : blobOrUrl;
  return /^image\/svg/i.test(blob.type) ? decodeSvg(blob) : createImageBitmap(blob);
};

const draw = (bmp, w, h) => {
  const c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h });
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); // transparent parts count as paper
  ctx.drawImage(bmp, 0, 0, w, h);
  return { c, ctx };
};

const toDataUrl = async (c) => {
  if (c.convertToBlob) {
    const blob = await c.convertToBlob({ type: 'image/png' });
    return new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(blob); });
  }
  return c.toDataURL('image/png');
};

/** A picture file → { src (data URL), width, height }, made smaller when it is large. */
export const readImageFile = async (file) => {
  if (!/^image\//.test(file.type || '')) throw new Error('That is not a picture.');
  const bmp = await decode(file);
  const k = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * k)); const h = Math.max(1, Math.round(bmp.height * k));
  const { c } = draw(bmp, w, h);
  bmp.close?.();
  return { src: await toDataUrl(c), width: w, height: h };
};

/**
 * Trace a glyph's picture ({ src, x, y, w, h } in font units, top-left at x, y) into contours.
 * @param opts { threshold: 'smart' (scans and photos) | 'auto' | 0–255, invert, smooth, edge: keep the rough edge of the ink }
 */
export const tracePicture = async (img, { threshold = 'smart', invert = false, smooth = 2, edge = false } = {}) => {
  const bmp = await decode(img.src);
  const { ctx } = draw(bmp, bmp.width, bmp.height);
  const data = ctx.getImageData(0, 0, bmp.width, bmp.height);
  const scale = img.w / bmp.width;
  bmp.close?.();
  const contours = traceImage(data, { x: img.x, y: img.y, scale, threshold, invert, smooth: 0.6 + smooth * 0.5, minArea: edge ? 4 : 12, edge });
  return contours.map(c => c.map(p => ({ ...p, x: Math.round(p.x), y: Math.round(p.y) })));
};

/** A picture's pixels, for finding its ink. */
const pixelsOf = async (src) => {
  const bmp = await decode(src);
  const { ctx } = draw(bmp, bmp.width, bmp.height);
  const data = ctx.getImageData(0, 0, bmp.width, bmp.height);
  bmp.close?.();
  return data;
};

/**
 * A picture file placed for a character: its ink sits on the baseline, as tall as that letter
 * usually is. The whole picture stands ascender to descender when it holds no ink.
 */
export const placeForLetter = async (file, project, cp, { invert = false } = {}) => {
  const im = await readImageFile(file);
  const data = await pixelsOf(im.src);
  const { box } = inkMask(data, { invert });
  const at = fitPicture(project, cp, im, box);
  return { ...im, at };
};
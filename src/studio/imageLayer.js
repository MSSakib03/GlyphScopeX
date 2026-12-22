// A picture behind a glyph, to trace (FontLab's image layer, Glyphs' background image): reading
// a file into a small data URL kept with the glyph, and tracing it into contours.

import { traceImage } from '../fontlab/engine/imageTrace';

const MAX_SIDE = 1600; // px kept with the glyph (enough to trace from, small enough to save)

const decode = async (blobOrUrl) => {
  const blob = typeof blobOrUrl === 'string' ? await (await fetch(blobOrUrl)).blob() : blobOrUrl;
  return createImageBitmap(blob);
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
 * @param opts { threshold: 'auto' | 0–255, invert, smooth }
 */
export const tracePicture = async (img, { threshold = 'auto', invert = false, smooth = 2 } = {}) => {
  const bmp = await decode(img.src);
  const { ctx } = draw(bmp, bmp.width, bmp.height);
  const data = ctx.getImageData(0, 0, bmp.width, bmp.height);
  const scale = img.w / bmp.width;
  bmp.close?.();
  const contours = traceImage(data, { x: img.x, y: img.y, scale, threshold, invert, smooth: 0.6 + smooth * 0.5, minArea: 12 });
  return contours.map(c => c.map(p => ({ ...p, x: Math.round(p.x), y: Math.round(p.y) })));
};

// What the tracing dialogs do with the page itself: painting a picture on a canvas without stopping the page,
// a picture as a PNG, and a drag that tells how far it went in the picture's own pixels.

/**
 * Paint a picture (grey, one byte a pixel, or RGBA) on a canvas, a strip at a time, so the page goes on
 * answering while a large scan is drawn. `alive()` says whether it is still wanted.
 */
export const paintPicture = async (canvas, pic, alive = () => true) => {
  const { data, width: w, height: h } = pic; const rgba = data.length >= w * h * 4;
  const off = document.createElement('canvas'); off.width = w; off.height = h; const ctx = off.getContext('2d');
  const rows = Math.max(1, Math.floor(140000 / w));
  for (let y0 = 0; y0 < h; y0 += rows) {
    const n = Math.min(rows, h - y0); const img = ctx.createImageData(w, n);
    if (rgba) img.data.set(data.subarray(y0 * w * 4, (y0 + n) * w * 4));
    else { const out = new Uint32Array(img.data.buffer); for (let i = 0, j = y0 * w; i < w * n; i++, j++) { const v = data[j]; out[i] = 0xFF000000 | (v << 16) | (v << 8) | v; } }
    ctx.putImageData(img, 0, y0);
    if (y0 + rows < h) { await new Promise((go) => { setTimeout(go, 0); }); if (!alive()) return false; }
  }
  if (!alive()) return false;
  canvas.width = w; canvas.height = h; canvas.getContext('2d').drawImage(off, 0, 0);
  return true;
};

/** A grey picture (or a cut of it) as a PNG data URL, made off the page's own time where the browser can. */
export const greyToPng = async (grey, w, h, box = { x0: 0, y0: 0, x1: w, y1: h }) => {
  const cw = box.x1 - box.x0; const ch = box.y1 - box.y0;
  const c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(cw, ch) : Object.assign(document.createElement('canvas'), { width: cw, height: ch });
  const ctx = c.getContext('2d'); const img = ctx.createImageData(cw, ch); const out = new Uint32Array(img.data.buffer);
  for (let y = 0; y < ch; y++) { let j = (y + box.y0) * w + box.x0; for (let i = y * cw; i < (y + 1) * cw; i++, j++) { const v = grey[j]; out[i] = 0xFF000000 | (v << 16) | (v << 8) | v; } }
  ctx.putImageData(img, 0, 0);
  if (!c.convertToBlob) return c.toDataURL('image/png');
  const blob = await c.convertToBlob({ type: 'image/png' });
  return new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(blob); });
};

/** A drag on the picture's drawing: `onMove(dx, dy, e)` in the picture's pixels from where it began, `onEnd(moved, e)`. */
export const dragOn = (e, { onMove, onEnd = null, s }) => {
  if (e.button > 0) return;
  e.preventDefault(); e.stopPropagation();
  const el = e.currentTarget; const x0 = e.clientX; const y0 = e.clientY; const id = e.pointerId; let moved = false;
  try { el.setPointerCapture(id); } catch { /* a pointer that is gone already */ }
  const move = (ev) => { if (ev.pointerId !== id) return; const dx = ev.clientX - x0; const dy = ev.clientY - y0; if (!moved && Math.hypot(dx, dy) < 4) return; moved = true; onMove(dx / s, dy / s, ev); };
  const up = (ev) => { if (ev.pointerId !== id) return; el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); try { el.releasePointerCapture(id); } catch { /* gone */ } onEnd?.(moved && ev.type !== 'pointercancel', ev); };
  el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
};

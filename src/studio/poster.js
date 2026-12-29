// A picture that shows the font: posters set in the font itself, drawn on a canvas.

import { mainScriptOf, scriptOf } from '../fontlab/engine/scripts';
import { hasInk } from '../fontlab/engine/project';
import { letterOrder } from './glyphSets';

export const SIZES = [{ id: 'post', name: 'Post 4:5', w: 1080, h: 1350 }, { id: 'square', name: 'Square', w: 1080, h: 1080 }, { id: 'wide', name: 'Wide 16:9', w: 1600, h: 900 }, { id: 'a4', name: 'Page (A4)', w: 1240, h: 1754 }];
export const LAYOUTS = [{ id: 'letter', name: 'One big letter' }, { id: 'words', name: 'Words' }, { id: 'grid', name: 'All letters' }, { id: 'text', name: 'Text in sizes' }];
export const COLOURS = [['#F6F1E7', '#1C1917', '#B4532A'], ['#12263F', '#F4F1EA', '#E9B949'], ['#FFFFFF', '#111827', '#2563EB'], ['#173F35', '#F2F5EC', '#E8A87C'], ['#F2C14E', '#1F1A17', '#A3320B'], ['#1B1B1E', '#F5F5F5', '#EF476F']];

const segs = (text) => (typeof Intl !== 'undefined' && Intl.Segmenter ? [...new Intl.Segmenter().segment(text)].map(s => s.segment) : [...text]);
const fit = (ctx, font, text, width, height, most) => { let lo = 8; let hi = most; for (let i = 0; i < 14; i++) { const m = (lo + hi) / 2; ctx.font = font(m); const b = ctx.measureText(text); if (Math.max(b.width, b.actualBoundingBoxRight + b.actualBoundingBoxLeft) <= width && b.actualBoundingBoxAscent + b.actualBoundingBoxDescent <= height) lo = m; else hi = m; } return lo; };
/** Text broken into lines of a width. */
export const wrapText = (measure, text, width) => { const out = []; text.split('\n').forEach((para) => { let line = ''; para.split(/\s+/).filter(Boolean).forEach((w) => { const next = line ? `${line} ${w}` : w; if (line && measure(next) > width) { out.push(line); line = w; } else line = next; }); out.push(line); }); return out; };
const centred = (ctx, text, x, y0, h) => { const b = ctx.measureText(text); ctx.fillText(text, x - (b.actualBoundingBoxRight - b.actualBoundingBoxLeft) / 2, y0 + h / 2 + (b.actualBoundingBoxAscent - b.actualBoundingBoxDescent) / 2); };

/**
 * Draw a poster. `family`: the CSS family the font is loaded as; `title`, `note` and `credit` are lines of text.
 */
export const drawPoster = (canvas, { family, layout, size, colours: [paper, ink, accent], text, title, note = '', credit = '', letters = [], rtl = false, scale = 1 }) => {
  const { w, h } = size; canvas.width = w * scale; canvas.height = h * scale; const ctx = canvas.getContext('2d'); ctx.setTransform(scale, 0, 0, scale, 0, 0);
  const font = (px) => `${px}px "${family}", sans-serif`; const small = (px) => `500 ${px}px "IBM Plex Sans", system-ui, sans-serif`; const m = Math.round(Math.min(w, h) * 0.075); const u = Math.min(w, h) / 1080;
  ctx.fillStyle = paper; ctx.fillRect(0, 0, w, h); ctx.fillStyle = ink; ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left'; ctx.direction = 'ltr';
  const foot = h - m; ctx.font = small(24 * u); ctx.fillText(title, m, m + 20 * u); ctx.textAlign = 'right'; if (note) ctx.fillText(note, w - m, m + 20 * u); ctx.textAlign = 'left'; if (credit) ctx.fillText(credit, m, foot);
  ctx.fillStyle = accent; ctx.fillRect(m, m + 42 * u, w - m * 2, 3 * u); ctx.fillStyle = ink; ctx.direction = rtl ? 'rtl' : 'ltr'; if (rtl) ctx.textAlign = 'left';
  const top = m + 80 * u; const room = foot - top - (credit ? 50 * u : 0); const width = w - m * 2; ctx.direction = rtl ? 'rtl' : 'ltr'; ctx.textAlign = 'left'; const start = () => { ctx.textAlign = rtl ? 'right' : 'left'; return rtl ? w - m : m; };
  if (layout === 'letter') {
    const one = segs(text.trim())[0] || segs(title.trim())[0] || ''; const big = room * (letters.length ? 0.74 : 1); ctx.fillStyle = accent; ctx.font = font(fit(ctx, font, one, width, big * 0.96, h * 2)); ctx.direction = 'ltr'; centred(ctx, one, w / 2, top, big);
    if (letters.length) { ctx.fillStyle = ink; const n = Math.min(letters.length, 18); const cell = width / Math.ceil(n / 2); ctx.font = font(Math.min(cell * 0.6, room * 0.09)); letters.slice(0, n).forEach((c, i) => centred(ctx, c, m + cell * ((i % Math.ceil(n / 2)) + 0.5), top + big + room * 0.02 + Math.floor(i / Math.ceil(n / 2)) * room * 0.12, room * 0.12)); }
  } else if (layout === 'words') {
    const words = text.trim().split(/\s+/).slice(0, 6); const row = room / words.length; words.forEach((word, i) => { ctx.fillStyle = i % 2 ? accent : ink; ctx.font = font(fit(ctx, font, word, width, row * 0.8, h)); const b = ctx.measureText(word); const x = start(); ctx.fillText(word, x, top + row * i + row / 2 + (b.actualBoundingBoxAscent - b.actualBoundingBoxDescent) / 2); });
  } else if (layout === 'grid') {
    const n = letters.length || 1; let cols = 1; while (Math.ceil(n / cols) * (width / cols) * 1.12 > room) cols++; const cw = width / cols; const ch = room / Math.ceil(n / cols); ctx.font = font(Math.min(cw, ch) * 0.62); ctx.direction = 'ltr'; ctx.textAlign = 'left';
    letters.forEach((c, i) => { ctx.fillStyle = i % 7 === 3 ? accent : ink; const col = rtl ? cols - 1 - (i % cols) : i % cols; const b = ctx.measureText(c); ctx.fillText(c, m + cw * (col + 0.5) - b.width / 2, top + ch * (Math.floor(i / cols) + 0.66)); });
  } else {
    let y = top; const x = start(); const share = [0.105, 0.062, 0.038, 0.026].map(k => k * Math.min(w, h) * 1.05); const end = top + room;
    share.forEach((px, i) => { ctx.fillStyle = i === 0 ? accent : ink; ctx.font = font(px); const lines = wrapText(s => ctx.measureText(s).width, text, width); const step = px * 1.5; const stop = i === share.length - 1 ? end : y + room * [0.4, 0.27, 0.18][i]; for (const l of lines) { if (y + step > stop) break; ctx.fillText(l, x, y + px * 1.1); y += step; } y += px * 0.35; });
  }
  return canvas;
};

const MOST = 220;
/** The letters a poster shows, the font's own script first; when they are too many, that script alone. */
export const posterLetters = (p) => {
  const all = letterOrder(p).map(i => p.glyphs[i]).filter(g => hasInk(p, g) && g.unicodes.some(cp => /[\p{Lo}\p{Lu}\p{Ll}]/u.test(String.fromCodePoint(cp))));
  const main = mainScriptOf(p); const own = all.filter(g => scriptOf(g.unicodes[0]) === main);
  return (all.length <= MOST ? [...own, ...all.filter(g => !own.includes(g))] : own.length ? own : all).slice(0, MOST).map(g => String.fromCodePoint(g.unicodes[0]));
};

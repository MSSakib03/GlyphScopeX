// The letters as SVG files, as they are seen: with their layers, designs, holes and colours, right way up, in a frame that
// ends where the ink ends. Numbers are font units; plain letters are one path without a fill of its own (black, or the colour of the page).

import { resolveContours } from '../fontlab/engine/project';
import { contoursToPath, exactBounds } from '../fontlab/engine/outline';
import { colorDrawing } from '../fontlab/engine/color';
import { breather } from '../fontlab/engine/pieces';
import { forFontAt, readyForFont } from '../fontlab/engine/layerOps';
import { parseSvgName } from '../fontlab/engine/ligature';
import { zipFiles } from '../fontlab/labExport';
import { freeName } from '../utils/zipParts';

const xmlText = (s) => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const n2 = (v) => { const r = Math.round(v * 100) / 100; return Object.is(r, -0) ? 0 : r; };
const TEXT = 'black'; // the colour of the text, where a layer has it

/** The parts a letter is painted with, back to front: [{ contours, fill, paint }]; one part without a fill when it has no colours. */
const partsOf = (p, gid) => {
  const outline = (i) => resolveContours(forFontAt(p, i), i).filter(c => c.length > 1);
  const colours = colorDrawing(p, gid, { fg: TEXT });
  return (colours ? colours.map(c => ({ contours: outline(c.gid), fill: c.fill, paint: c.paint })) : [{ contours: outline(gid), fill: null }]).filter(x => x.contours.length);
};
/** A CSS colour as the attributes older drawing programs know. */
const attrs = (css, name = 'fill') => { const m = /^rgba\((\d+),(\d+),(\d+),([\d.]+)\)$/.exec(css); return m ? `${name}="#${[m[1], m[2], m[3]].map(v => (+v).toString(16).padStart(2, '0')).join('').toUpperCase()}" ${name === 'fill' ? 'fill' : 'stop'}-opacity="${m[4]}"` : `${name}="${css}"`; };

/** What the file of a letter is called: the letter itself, where the Studio reads such a name back as that letter, else the name of its glyph. */
const fileWord = (g) => { const cp = g.unicodes?.[0]; const ch = cp === undefined ? '' : String.fromCodePoint(cp); return /^[\p{L}\p{N}]$/u.test(ch) && parseSvgName(`${ch}.svg`).cp === cp ? ch : g.name; };

/**
 * Letters as one SVG: one alone, or several side by side on one line, each a group with its name.
 * @param stands  (gid) => whether the letter is read upright, though its outline lies in the font (Mongolian)
 * @returns {string|null} null when none of them has a drawing
 */
export const lettersSvg = (p, gids, { stands = () => false } = {}) => {
  const defs = []; const groups = []; let at = 0; const box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  gids.forEach((gid, k) => {
    const parts = partsOf(p, gid); if (!parts.length) return; const up = stands(gid);
    const turn = up ? (q) => ({ ...q, x: q.y, y: q.x }) : (q) => ({ ...q, y: -q.y }); // (from the font's y up to the picture's y down)
    const drawn = parts.map(x => ({ ...x, contours: x.contours.map(c => c.map(turn)) })); const b = exactBounds(drawn.flatMap(x => x.contours));
    // beside the letter before: by its width, or by its ink where that reaches further (a mark has no width of its own)
    const left = groups.length ? at - Math.min(0, b.xMin) : 0; const move = (cs) => (left ? cs.map(c => c.map(q => ({ ...q, x: q.x + left }))) : cs); at = left + Math.max(up ? 0 : p.glyphs[gid].advance || 0, b.xMax);
    if (up) at += p.upm * 0.1;
    box.x0 = Math.min(box.x0, b.xMin + left); box.x1 = Math.max(box.x1, b.xMax + left); box.y0 = Math.min(box.y0, b.yMin); box.y1 = Math.max(box.y1, b.yMax);
    const paths = drawn.map((x, i) => {
      let fill = x.fill ? ` ${attrs(x.fill)}` : ''; const q = x.paint?.line;
      if (q) {
        const id = `paint-${k + 1}-${i + 1}`; const spot = (px, py) => { const t = turn({ x: px, y: py }); return [n2(t.x + left), n2(t.y)]; };
        const radial = x.paint.type === 'radial'; const [a, c] = radial ? [spot(q.cx, q.cy)] : [spot(q.x0, q.y0), spot(q.x1, q.y1)];
        const kind = radial ? 'radialGradient' : 'linearGradient'; const place = radial ? `cx="${a[0]}" cy="${a[1]}" r="${n2(q.r)}"` : `x1="${a[0]}" y1="${a[1]}" x2="${c[0]}" y2="${c[1]}"`;
        defs.push(`<${kind} id="${id}" gradientUnits="userSpaceOnUse" ${place}><stop offset="0" ${attrs(x.paint.from, 'stop-color')}/><stop offset="1" ${attrs(x.paint.toCss, 'stop-color')}/></${kind}>`); fill = ` fill="url(#${id})"`;
      }
      return `<path${fill} d="${contoursToPath(move(x.contours), 2)}"/>`;
    });
    groups.push({ name: fileWord(p.glyphs[gid]), paths });
  });
  if (!groups.length) return null;
  const [x, y, w, h] = [box.x0, box.y0, box.x1 - box.x0, box.y1 - box.y0].map(n2);
  const body = groups.length > 1 ? groups.map(g => `<g><title>${xmlText(g.name)}</title>${g.paths.join('')}</g>`) : groups[0].paths;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${x} ${y} ${w} ${h}">\n${defs.length ? `<defs>${defs.join('')}</defs>\n` : ''}${body.join('\n')}\n</svg>\n`;
};

/** The same once the shape tools are there, if a layer needs them. */
export const makeSvg = async (p, gids, opts) => { await readyForFont(p); return lettersSvg(p, gids, opts); };

/** What "Download as SVG" gives: the SVG of one letter, or a ZIP with a file for each. Null when none has a drawing. */
export const svgDownload = async (p, gids, { stem = 'letters', ...opts } = {}) => {
  await readyForFont(p); const files = []; const taken = new Set(); const pause = breather();
  for (const gid of gids) { await pause(); const svg = lettersSvg(p, [gid], opts); if (svg) files.push({ fileName: freeName(fileWord(p.glyphs[gid]), taken, '.svg'), buffer: svg }); }
  if (!files.length) return null;
  return files.length === 1 ? { blob: new Blob([files[0].buffer], { type: 'image/svg+xml;charset=utf-8' }), fileName: files[0].fileName, count: 1 } : { blob: await zipFiles(files), fileName: `${stem}-svg.zip`, count: files.length };
};

/** Put an SVG that is still being made on the clipboard: as text, and as a picture where the browser knows how. */
export const copySvg = async (making) => {
  const made = making.then((s) => { if (!s) throw Object.assign(new Error('nothing is drawn yet'), { code: 'empty' }); return s; }); made.catch(() => {});
  if (typeof ClipboardItem === 'function' && navigator.clipboard?.write) {
    const types = ['text/plain', ...(ClipboardItem.supports?.('image/svg+xml') ? ['image/svg+xml'] : [])];
    // (a promise is handed over, so that the press still counts when the shape tools have to come first)
    try { await navigator.clipboard.write([new ClipboardItem(Object.fromEntries(types.map(type => [type, made.then(s => new Blob([s], { type }))])))]); return; } catch { await made; }
  }
  await navigator.clipboard.writeText(await made);
};

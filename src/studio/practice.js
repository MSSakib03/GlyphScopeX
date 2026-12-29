// Practice: sheets to print with letters of one's own font to write over, and warm-up strokes to draw over on the screen.
//
// A sheet is plain SVG in millimetres on A4: a row for each letter or word, first dark, then pale or dotted to write over,
// then the ruled lines alone. A letter that was drawn with strokes is dotted along the middle of each stroke, with its number
// at the start; any other one, and what stands beside the strokes in a letter, along its outline.

import { contoursToPath } from '../fontlab/engine/outline';
import { livePieces, pieceNow } from '../fontlab/engine/live';
import { resolveContours } from '../fontlab/engine/project';
import { profileOf } from '../fontlab/engine/scriptProfiles';

const n1 = (v) => Math.round(v * 100) / 100;
/** The strokes of a glyph in the order they were drawn, as lines of [x, y]; [] when it was not drawn with strokes. */
export const strokesOf = (g) => livePieces(g).map(pieceNow).filter(it => it.kind === 'stroke' && it.line.length > 1).map(it => ({ line: it.line.map(([x, y]) => [x, y]), size: it.size }));

/** What of a glyph's outline no such stroke made (a shape beside them, a stroke changed by its points since): it is dotted round its edge. */
const besideStrokes = (g, contours) => { const made = new Set(livePieces(g).filter(({ item }) => item.kind === 'stroke' && item.line.length > 1).flatMap(x => x.idx.map(i => g.contours[i]))); return made.size ? contours.filter(c => g.contours.includes(c) && !made.has(c)) : contours; };

export const PAPER = { w: 210, h: 297, margin: 13 };
export const SHEET_KINDS = [{ id: 'pale', name: 'Pale letters' }, { id: 'dots', name: 'Dotted letters' }, { id: 'lines', name: 'Ruled lines only' }];

/** The ruled lines of a sheet: heights in font units, the strong one last. */
export const ruleLines = (p) => { const head = p.design?.settings?.headline; const top = Math.max(p.hhea.ascender, p.os2.sTypoAscender || 0); const bottom = Math.min(p.hhea.descender, p.os2.sTypoDescender || 0); return { top, bottom, body: head || p.os2.sxHeight || Math.round(p.upm * 0.5), cap: head ? null : p.os2.sCapHeight || null }; };

/**
 * Pages of a practice sheet.
 * @param {{ glyphs: { gid, x, y }[], advance: number, text: string }[]} words  what stands in the rows, set already
 * @param {{ kind: 'pale'|'dots'|'lines', body: number, empty: boolean, title?: string }} o  body: how tall the letters' body is, in mm; empty: a ruled row to write by oneself after each
 * @returns {string[]}  one SVG for each page
 */
export const sheetPages = (p, words, { kind = 'pale', body = 12, empty = true, title = '' } = {}) => {
  const L = ruleLines(p); const k = body / L.body; const rowH = (L.top - L.bottom) * k; const gap = rowH * 0.18; const { w, h, margin } = PAPER; const wide = w - margin * 2; const head = title ? 9 : 0;
  const per = Math.max(1, Math.floor((h - margin * 2 - head + gap) / (rowH + gap))); const defs = new Map(); const id = (gid) => `g${gid}`;
  const rule = (y0) => { const at = (u) => n1(y0 + (L.top - u) * k); const line = (u, extra) => `<line x1="${margin}" x2="${w - margin}" y1="${at(u)}" y2="${at(u)}" ${extra}/>`; return [line(L.top, 'stroke="#d5d5d5" stroke-width=".15"'), line(L.bottom, 'stroke="#d5d5d5" stroke-width=".15"'), L.cap ? line(L.cap, 'stroke="#c4c4c4" stroke-width=".15" stroke-dasharray="1 1"') : '', line(L.body, 'stroke="#8aa0c0" stroke-width=".22"'), line(0, 'stroke="#4a648c" stroke-width=".32"')].join(''); };
  const glyph = (gid) => {
    if (defs.has(gid)) return; const g = p.glyphs[gid]; const cs = resolveContours(p, gid); const strokes = strokesOf(g); const d = cs.length ? contoursToPath(cs, 1) : ''; const beside = besideStrokes(g, cs); const edge = beside.length ? `<path d="${contoursToPath(beside, 1)}" fill="none" stroke="#777" stroke-width="${n1(0.28 / k)}" stroke-dasharray="${n1(0.28 / k)} ${n1(0.75 / k)}" stroke-linecap="round"/>` : '';
    const dotted = edge + strokes.map(({ line }, i) => `<path d="M${line.map(([x, y]) => `${n1(x)} ${n1(y)}`).join('L')}" fill="none" stroke="#666" stroke-width="${n1(0.45 / k)}" stroke-linecap="round" stroke-dasharray="0 ${n1(1.1 / k)}"/><circle cx="${n1(line[0][0])}" cy="${n1(line[0][1])}" r="${n1(0.55 / k)}" fill="#c2410c"/><text transform="translate(${n1(line[0][0])} ${n1(line[0][1])}) scale(1 -1)" x="${n1(0.9 / k)}" y="${n1(-0.4 / k)}" font-size="${n1(2.3 / k)}" fill="#c2410c" font-family="sans-serif">${i + 1}</text>`).join('');
    defs.set(gid, `<path id="${id(gid)}" d="${d}"/><g id="${id(gid)}d">${dotted}</g>`);
  };
  const put = (word, x, y0, how) => word.glyphs.map((g) => { if (!p.glyphs[g.gid]) return ''; glyph(g.gid); return `<use href="#${id(g.gid)}${how === 'dots' ? 'd' : ''}" transform="translate(${n1(x + g.x * k)} ${n1(y0 + (L.top - g.y) * k)}) scale(${(k).toFixed(5)} ${(-k).toFixed(5)})"${how === 'dots' ? '' : ` fill="${how === 'dark' ? '#111' : '#cfcfcf'}"`}/>`; }).join('');
  const rows = [];
  if (kind === 'lines') rows.push(...Array.from({ length: per }, () => rule)); else words.filter(x => x.glyphs.length && x.advance > 0).forEach((word) => {
    const step = word.advance * k + Math.max(4, body * 0.45); const count = Math.max(1, Math.floor((wide + Math.max(4, body * 0.45)) / step));
    rows.push(y0 => rule(y0) + Array.from({ length: count }, (_, i) => put(word, margin + i * step, y0, i === 0 && count > 1 ? 'dark' : kind)).join('')); if (empty) rows.push(rule);
  });
  const pages = []; for (let i = 0; i < Math.max(1, rows.length); i += per) {
    defs.clear(); const inside = rows.slice(i, i + per).map((row, j) => row(margin + head + j * (rowH + gap))).join('\n');
    const esc = (s) => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
    pages.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}mm" height="${h}mm"><defs>${[...defs.values()].join('')}</defs><rect width="${w}" height="${h}" fill="#fff"/>${title ? `<text x="${margin}" y="${margin + 2}" font-size="3.4" fill="#666" font-family="sans-serif">${esc(title)}${rows.length > per ? ` · ${pages.length + 1}` : ''}</text>` : ''}${inside}</svg>`);
  }
  return pages;
};
/** The pages as one file to open and print. (Two pages use the same names for different letters: each is a picture of its own.) */
export const sheetFile = (pages, title) => `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><title>${title.replace(/[&<>]/g, '')}</title><style>@page{size:A4;margin:0}body{margin:0;background:#eee}img{display:block;width:210mm;height:297mm;margin:0 auto 8mm;background:#fff}@media print{body{background:none}img{margin:0;break-after:page}}</style></head><body>${pages.map(s => `<img alt="" src="data:image/svg+xml;charset=utf-8,${encodeURIComponent(s)}">`).join('\n')}</body></html>`;

// --- warm-up strokes -------------------------------------------------------------------------------------

const arc = (cx, cy, rx, ry, from, to, steps = 20) => Array.from({ length: steps + 1 }, (_, i) => { const a = ((from + ((to - from) * i) / steps) * Math.PI) / 180; return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)]; });
const bez = (a, b, c, d) => Array.from({ length: 21 }, (_, i) => { const t = i / 20; const u = 1 - t; return [0, 1].map(k => u ** 3 * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t ** 3 * d[k]); });
const again = (count, step, make) => Array.from({ length: count }, (_, i) => make(i * step));
// (one body height is 1; the pad is 6 wide)
const DRILLS = [
  { id: 'stems', name: 'Upright strokes', about: 'From the top down, evenly, without stopping at the foot.', lines: () => again(9, 0.65, x => [[x + 0.3, 1], [x + 0.3, 0]]) },
  { id: 'slants', name: 'Leaning strokes', about: 'All at one slope: look at the space between, not at the stroke.', lines: () => again(9, 0.62, x => [[x + 0.6, 1], [x + 0.3, 0]]) },
  { id: 'level', name: 'Long level strokes', about: 'The headline: one breath from end to end, from the shoulder and not from the wrist.', for: ['headline'], lines: () => [[[0.2, 1], [2.8, 1]], [[3.2, 1], [5.8, 1]], [[0.2, 0.5], [5.8, 0.5]]] },
  { id: 'hang', name: 'Strokes from the headline', about: 'The line first, then each stem down from it.', for: ['headline'], lines: () => [[[0.2, 1], [5.8, 1]], ...again(7, 0.8, x => [[x + 0.6, 1], [x + 0.6, 0]])] },
  { id: 'wedge', name: 'The triangle of ব', about: 'Out to the left and back to the stem, in one go.', for: ['headline'], lines: () => again(5, 1.15, x => [[x + 1, 0.95], [x + 0.25, 0.5], [x + 1, 0.05]]) },
  { id: 'arches', name: 'Arches', about: 'Up out of the stem, over, and down as straight as the first.', lines: () => again(5, 1.1, x => [[x + 0.3, 0], ...arc(x + 0.65, 0.65, 0.35, 0.33, 180, 0), [x + 1, 0]]) },
  { id: 'ovals', name: 'Ovals', about: 'Begin at the top right and go against the clock.', lines: () => again(6, 0.95, x => arc(x + 0.55, 0.5, 0.35, 0.5, 60, 420, 36)) },
  { id: 'waves', name: 'Waves', about: 'A steady swing; the tops and the hollows stay on their lines.', lines: () => [Array.from({ length: 121 }, (_, i) => [0.2 + (i / 120) * 5.6, 0.5 + 0.45 * Math.sin((i / 120) * Math.PI * 9)])] },
  { id: 'loops', name: 'Loops', about: 'Round and on, each as large as the last.', lines: () => [Array.from({ length: 241 }, (_, i) => { const t = (i / 240) * Math.PI * 2 * 6; return [0.5 + (i / 240) * 4.8 - 0.32 * Math.sin(t), 0.5 - 0.45 * Math.cos(t)]; })] },
  { id: 'bowls', name: 'Bowls', about: 'Down, along the bottom and up again: the bowl of ن and س.', for: ['joined'], lines: () => again(4, 1.45, x => bez([x + 1.3, 0.8], [x + 1.3, -0.25], [x + 0.2, -0.25], [x + 0.2, 0.6])) },
  { id: 'teeth', name: 'Teeth', about: 'Small and even, along one line.', for: ['joined'], lines: () => [Array.from({ length: 13 }, (_, i) => [5.8 - i * 0.45, i % 2 ? 0.55 : 0.1])] },
];
/** The warm-up strokes for a script: its own first. */
export const drillsFor = (script) => { const family = profileOf(script).family; return DRILLS.filter(d => !d.for || d.for.includes(family)).sort((a, b) => (b.for ? 1 : 0) - (a.for ? 1 : 0)).map(d => ({ ...d, lines: d.lines() })); };

const toLine = (x, y, line) => { let best = Infinity; for (let i = 1; i < line.length; i++) { const [ax, ay] = line[i - 1]; const [bx, by] = line[i]; const dx = bx - ax; const dy = by - ay; const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1))); best = Math.min(best, Math.hypot(ax + dx * t - x, ay + dy * t - y)); } return best; };
/**
 * How near a stroke came to the nearest of the lines to follow.
 * @param {[number, number][]} drawn  @param {[number, number][][]} lines  both with the body height as 1
 * @returns {{ line: number, off: number, covered: number, said: string }|null}  off: the mean distance as a share of the body; covered: how much of that line was written
 */
export const howNear = (drawn, lines) => {
  if (drawn.length < 2 || !lines.length) return null; const each = lines.map(l => drawn.reduce((s, [x, y]) => s + toLine(x, y, l), 0) / drawn.length); const line = each.indexOf(Math.min(...each)); const off = each[line];
  const dense = lines[line].flatMap(([x, y], i, l) => (i ? Array.from({ length: 6 }, (_, k) => [l[i - 1][0] + ((x - l[i - 1][0]) * (k + 1)) / 6, l[i - 1][1] + ((y - l[i - 1][1]) * (k + 1)) / 6]) : [[x, y]])); const covered = dense.filter(([x, y]) => toLine(x, y, drawn) < 0.12).length / dense.length;
  return { line, off, covered, said: covered < 0.6 ? 'Follow the whole line' : off < 0.035 ? 'Right on the line' : off < 0.075 ? 'Close to the line' : 'A little off: slower' };
};

/** The lines of a drill on a page only `wide` body heights wide (a phone): those that fit, long ones cut where the page ends. */
export const linesWithin = (lines, wide) => lines.flatMap((l) => { const cut = l.filter(([x]) => x <= wide - 0.15); return cut.length === l.length ? [l] : cut.length > 12 ? [cut] : l.length === 2 && l[0][0] < wide * 0.4 && l[0][1] === l[1][1] ? [[l[0], [wide - 0.2, l[1][1]]]] : []; });

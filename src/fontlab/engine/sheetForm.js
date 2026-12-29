// A form to write a font on (T29): A4 pages with a cell for every letter, pale lines and a pale letter in each, and in the
// corners the marks by which a photo of the page is read back (formRead.js). What letters are on it, and in which order, is kept
// with the project under the number printed on the page as a row of squares, so the photo says by itself which form it is.
// All measures are millimetres on the paper.

export const PAGE = { w: 210, h: 297 };
export const MARK = 11; // a corner mark: a square ring, with a square in it at three of the corners
export const CORNERS = [[15, 15], [195, 15], [195, 282], [15, 282]]; // their middles: top left, top right, bottom right (the ring alone), bottom left
export const GRID = { x: 23, y: 27, cols: 5, rows: 6, cw: 32.8, ch: 40.4, head: 5.4 };
export const PER_PAGE = GRID.cols * GRID.rows;
export const CODE = { x: 55, y: 279, n: 24, s: 4 }; // the row of squares: 15 bits of the form, 5 of the page, 4 to check
const n1 = (v) => Math.round(v * 100) / 100;

/** The squares of a page: true is black. */
export const codeOf = (form, page) => { const v = ((form & 0x7FFF) << 5) | (page & 31); const sum = checkOf(v); return Array.from({ length: CODE.n }, (_, i) => (i < 20 ? (v >> (19 - i)) & 1 : (sum >> (23 - i)) & 1) === 1); };
const checkOf = (v) => { let s = 5; for (let i = 0; i < 20; i += 4) s = (s * 3 + ((v >> i) & 15) + (i >> 2)) & 15; return s; };
/** What the squares say: { form, page } or null when they were read wrongly. */
export const readCode = (bits) => { if (bits.length !== CODE.n) return null; let v = 0; for (let i = 0; i < 20; i++) v = (v << 1) | (bits[i] ? 1 : 0); let c = 0; for (let i = 20; i < 24; i++) c = (c << 1) | (bits[i] ? 1 : 0); return c === checkOf(v) ? { form: v >> 5, page: v & 31 } : null; };
/** The writing room of cell `i` of a page: { x, y, w, h }. */
export const cellAt = (i) => ({ x: GRID.x + (i % GRID.cols) * GRID.cw + 1, y: GRID.y + Math.floor(i / GRID.cols) * GRID.ch + GRID.head, w: GRID.cw - 2, h: GRID.ch - GRID.head - 1.4 });
/** How a font stands in a cell: `k` mm for a unit, the height of the baseline and the left edge in it. */
export const cellFrame = ({ top, bottom }) => { const { h } = cellAt(0); const k = (h - 1) / (top - bottom); return { k, base: 0.5 + top * k, left: 4 }; };
/** A form of a project: { id, chars, top, bottom }. The number says what is on it, so the same letters give the same form; `known`: the project's forms by number, so that another one never takes a number that is given away. */
export const newForm = (chars, { top, bottom }, known = {}) => { let h = 2166136261; const s = chars.join('') + top + bottom; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); const form = { chars, top: Math.round(top), bottom: Math.round(bottom) }; const other = (f) => !!f && (f.top !== form.top || f.bottom !== form.bottom || f.chars.join() !== chars.join()); let id = ((h >>> 0) % 0x7FFE) + 1; for (let k = 0; k < 0x7FFE && other(known[id]); k++) id = (id % 0x7FFE) + 1; return { id, ...form }; };
const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/**
 * The pages of a form as SVG.
 * @param {{ lines: { y: number, strong?: boolean }[], pale: (ch: string) => ({ d: string }|{ font: string, size: number }|null), title?: string }} o  heights in font units; the pale letter as an outline or in a font
 */
export const formPages = (form, { lines, pale, title = '', foot = '' }) => {
  const f = cellFrame(form); const pages = Math.ceil(form.chars.length / PER_PAGE); const sq = (x, y, s, c) => `<rect x="${n1(x)}" y="${n1(y)}" width="${n1(s)}" height="${n1(s)}" fill="${c}"/>`;
  const marks = CORNERS.map(([x, y], i) => `${sq(x - MARK / 2, y - MARK / 2, MARK, '#000')}${sq(x - (MARK * 5) / 14, y - (MARK * 5) / 14, (MARK * 5) / 7, '#fff')}${i === 2 ? '' : sq(x - (MARK * 3) / 14, y - (MARK * 3) / 14, (MARK * 3) / 7, '#000')}`).join('');
  return Array.from({ length: pages }, (_, p) => {
    const cells = form.chars.slice(p * PER_PAGE, (p + 1) * PER_PAGE).map((ch, i) => {
      const c = cellAt(i); const base = c.y + f.base; const x = c.x + f.left; const g = pale(ch); const rule = lines.map(l => `<line x1="${n1(c.x)}" x2="${n1(c.x + c.w)}" y1="${n1(base - l.y * f.k)}" y2="${n1(base - l.y * f.k)}" stroke="#bfe0f5" stroke-width="${l.strong ? 0.35 : 0.18}"/>`).join('');
      const ghost = !g ? '' : g.d ? `<path d="${g.d}" transform="translate(${n1(x)} ${n1(base)}) scale(${f.k.toFixed(5)} ${(-f.k).toFixed(5)})" fill="#ededed"/>` : `<text x="${n1(x)}" y="${n1(base)}" style="font-family:${esc(g.font).replace(/&quot;/g, "'")}"${g.rtl ? ' direction="rtl" text-anchor="end"' : ''} font-size="${n1(g.size * f.k)}" fill="#ededed">${esc(ch)}</text>`;
      return `<rect x="${n1(c.x)}" y="${n1(c.y)}" width="${n1(c.w)}" height="${n1(c.h)}" fill="none" stroke="#d9d9d9" stroke-width=".2"/><text x="${n1(c.x + 0.5)}" y="${n1(c.y - 1.1)}" font-family="sans-serif" font-size="3.6" fill="#777">${esc(/\p{M}/u.test(ch) ? `◌${ch}` : ch)}</text>${ghost}${rule}`;
    }).join('');
    const code = codeOf(form.id, p).map((on, i) => (on ? sq(CODE.x + i * CODE.s, CODE.y, CODE.s, '#000') : '')).join('');
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${PAGE.w} ${PAGE.h}" width="${PAGE.w}mm" height="${PAGE.h}mm"><rect width="${PAGE.w}" height="${PAGE.h}" fill="#fff"/>${marks}<text x="${PAGE.w / 2}" y="16" text-anchor="middle" font-family="sans-serif" font-size="4" fill="#555">${esc(title)}</text><text x="${PAGE.w / 2}" y="21" text-anchor="middle" font-family="sans-serif" font-size="3" fill="#888">Write with a dark pen over the pale letters. Then photograph the page with all four corners in the picture. Page ${p + 1} of ${pages}</text>${cells}<rect x="${CODE.x - 0.6}" y="${CODE.y - 0.6}" width="${CODE.n * CODE.s + 1.2}" height="${CODE.s + 1.2}" fill="none" stroke="#ddd" stroke-width=".15"/>${code}${foot ? `<text x="${PAGE.w / 2}" y="${PAGE.h - 5}" text-anchor="middle" font-family="sans-serif" font-size="2.6" fill="#999">${esc(foot)}</text>` : ''}</svg>`;
  });
};

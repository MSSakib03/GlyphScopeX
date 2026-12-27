// The form of a font: the squares that name it, and a photo of it found, squared and read: straight, turned, in perspective, with a shadow.
import { describe, it, expect } from 'vitest';
import { CORNERS, CODE, MARK, PAGE, cellAt, cellFrame, codeOf, formPages, newForm, readCode } from '../src/fontlab/engine/sheetForm.js';
import { cellPicture, cellPlace, findForm, mapBy } from '../src/fontlab/engine/formRead.js';
import { traceOutline } from '../src/fontlab/engine/traceOutline.js';
import { exactBounds } from '../src/fontlab/engine/outline.js';

/** A picture of a page as a camera sees it: `to`: where its four corner marks come to stand. A bar is written in cell 7. */
const photo = (form, page, W, H, to, { shade = () => 1 } = {}) => {
  const back = mapBy(to, CORNERS); const bits = codeOf(form, page); const c = cellAt(7); const dark = (x, y) => {
    for (let i = 0; i < 4; i++) { const d = Math.max(Math.abs(x - CORNERS[i][0]), Math.abs(y - CORNERS[i][1])); if (d < MARK / 2) return d > (MARK * 5) / 14 || (i !== 2 && d < (MARK * 3) / 14) ? 20 : 250; }
    if (y > CODE.y && y < CODE.y + CODE.s && x > CODE.x && x < CODE.x + CODE.n * CODE.s) return bits[Math.floor((x - CODE.x) / CODE.s)] ? 20 : 250;
    if (x > c.x + 8 && x < c.x + 11 && y > c.y + 6 && y < c.y + 26) return 30; if (x > c.x && x < c.x + c.w && Math.abs(y - c.y - 26) < 0.2) return 225; return x < 0 || y < 0 || x > PAGE.w || y > PAGE.h ? 120 : 250; };
  const grey = new Uint8Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s = 0; for (const [a, b] of [[0.25, 0.25], [0.75, 0.75]]) { const [u, v] = back(x + a, y + b); s += dark(u, v); } grey[y * W + x] = Math.min(255, (s / 2) * shade(x / W, y / H)); } return { grey, width: W, height: H };
};
const bar = (pic, found) => { const f = cellFrame({ top: 800, bottom: -200 }); const cell = cellPicture(pic, found.at, 7); const mask = Uint8Array.from(cell.grey, v => (v < cell.level ? 1 : 0)); return exactBounds(traceOutline(mask, cell.width, cell.height, cellPlace(cell, f), { grey: cell.grey, level: cell.level, smooth: 1 })); };
const f = cellFrame({ top: 800, bottom: -200 }); const want = { xMin: (8 - f.left) / f.k, xMax: (11 - f.left) / f.k, yMax: (f.base - 6) / f.k, yMin: (f.base - 26) / f.k };
const near = (b) => { ['xMin', 'xMax', 'yMin', 'yMax'].forEach(k => expect(Math.abs(b[k] - want[k])).toBeLessThan(16)); };

describe('the squares', () => { it('say the form and the page, and one read wrongly is noticed', () => { for (const [a, b] of [[1, 0], [32766, 30], [12345, 7]]) expect(readCode(codeOf(a, b))).toEqual({ form: a, page: b }); let caught = 0; for (let i = 0; i < 24; i++) { const c = codeOf(777, 2); c[i] = !c[i]; if (!readCode(c)) caught++; } expect(caught).toBeGreaterThanOrEqual(22); }); });
describe('a photo of a form', () => {
  it('straight', () => { const p = photo(4321, 3, 840, 1188, CORNERS.map(([x, y]) => [x * 4, y * 4])); const got = findForm(p); expect(got).toMatchObject({ form: 4321, page: 3 }); near(bar(p, got)); expect(cellPicture(p, got.at, 8).inked).toBe(false); expect(cellPicture(p, got.at, 7).inked).toBe(true); });
  it('taken at an angle, with a shadow over half of it', () => { const p = photo(99, 1, 1500, 1900, [[190, 160], [1290, 260], [1380, 1720], [110, 1640]], { shade: (x) => (x < 0.45 ? 0.55 : 1) }); const got = findForm(p); expect(got).toMatchObject({ form: 99, page: 1 }); near(bar(p, got)); });
  it('lying on its side or upside down', () => { const up = [[1100, 1500], [100, 1480], [120, 130], [1080, 110]]; expect(findForm(photo(5, 0, 1200, 1600, up))).toMatchObject({ form: 5, page: 0 }); const side = [[1500, 90], [1520, 1060], [100, 1080], [130, 100]]; expect(findForm(photo(5, 2, 1600, 1200, side))).toMatchObject({ form: 5, page: 2 }); });
  it('any other picture is none', () => { const grey = new Uint8Array(400 * 400).fill(240); for (let y = 100; y < 300; y++) for (let x = 100; x < 140; x++) grey[y * 400 + x] = 20; expect(findForm({ grey, width: 400, height: 400 })).toBe(null); });
});
describe('the pages', () => { it('hold every letter once, thirty to a page', () => { const form = newForm(Array.from({ length: 34 }, (_, i) => String.fromCodePoint(0x995 + i)), { top: 900, bottom: -300 }); const pages = formPages(form, { lines: [{ y: 0, strong: true }], pale: () => ({ font: 'x', size: 700 }), title: 'A & B' }); expect(pages).toHaveLength(2); expect(pages[0]).toContain('A &amp; B'); expect(pages[0].match(/font-size="3.6"/g)).toHaveLength(30); expect(newForm(form.chars, form).id).toBe(form.id); }); });

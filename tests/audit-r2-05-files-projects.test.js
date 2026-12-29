// Files and projects, second round. A drawing brought in shows what the drawing program showed; what is opened is the file that was chosen.
import { beforeAll, describe, it, expect } from 'vitest';
import * as opentype from 'opentype.js';
import { makeTestFontBuffer } from './fixture.js';
import { openProject } from '../src/fontlab/engine/project.js';
import { svgToContours } from '../src/fontlab/engine/svgImport.js';
import { importDrawing } from '../src/fontlab/engine/edits.js';
import { readPdf } from '../src/fontlab/engine/pdfRead.js';
import { asLines, pointInPolygon, signedArea } from '../src/fontlab/engine/outline.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { fitSvgToFont } from '../src/studio/toolHelpers.js';

const parseCff = (b) => opentype.parse(b);
const font = () => openProject(makeTestFontBuffer(), { parseCff });
/** Whether there is ink at a place of outlines as a font fills them (non-zero). */
const inkAt = (contours, x, y) => contours.reduce((n, c) => n + (pointInPolygon(x, y, asLines(c)) ? Math.sign(signedArea(c)) : 0), 0) !== 0;

describe('shapes painted one over another (05-26)', () => {
  beforeAll(() => loadPathOps());
  const svg = (body) => svgToContours(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${body}</svg>`).contours;
  /** The ink of a drawing once it is in the font, asked at places of the drawing. */
  const inked = async (body, ...places) => {
    const p = await font(); const mark = '<path d="M0 0h1v1h-1zM99 99h1v1h-1z"/>'; const g = fitSvgToFont(p, svg(body + mark), { left: 0 }); const ys = g.flat().map(q => q.y); const k = (Math.max(...ys) - Math.min(...ys)) / 100;
    return places.map(([x, y]) => inkAt(g, x * k, (100 - y) * k));
  };
  it('two shapes of one colour are one, however they lie', async () => {
    const square = '<rect x="10" y="10" width="60" height="60"/>';
    expect(await inked(`${square}<rect x="30" y="30" width="20" height="20"/>`, [40, 40], [20, 20], [80, 80])).toEqual([true, true, false]);
    expect(await inked(`${square}<rect x="30" y="30" width="20" height="20" fill="#000"/><circle cx="40" cy="40" r="5" style="fill:rgb(0,0,0)"/>`, [40, 40], [32, 32])).toEqual([true, true]);
    expect(await inked(`<rect x="30" y="30" width="20" height="20"/>${square}`, [40, 40])).toEqual([true]); // the small one first
    expect(svg(`${square}<rect x="30" y="30" width="20" height="20"/>`)).toHaveLength(1);
  });
  it('white on black is a hole still, and black on that is ink', async () => {
    const body = '<rect x="10" y="10" width="80" height="80"/><rect x="20" y="20" width="60" height="60" fill="#fff"/><rect x="40" y="40" width="20" height="20"/>';
    expect(await inked(body, [15, 50], [30, 50], [50, 50])).toEqual([true, false, true]);
    expect(await inked(body.replace('x="40" y="40" width="20" height="20"', 'x="15" y="15" width="70" height="70"'), [30, 50], [50, 50])).toEqual([true, true]); // the white is painted over
  });
  it('a bar over a ring, inside it, stays whole, and so does a dot that fills a counter', async () => {
    const ring = '<path fill-rule="evenodd" d="M10 10h80v80h-80zM30 30h40v40h-40z"/>';
    expect(await inked(`${ring}<rect x="20" y="45" width="60" height="10"/>`, [25, 50], [50, 50], [75, 50], [50, 35], [15, 50])).toEqual([true, true, true, false, true]);
    expect(await inked(`${ring}<rect x="25" y="25" width="50" height="50"/>`, [50, 50], [28, 28])).toEqual([true, true]);
  });
  it('goes by the fill rule within a path', async () => {
    const d = 'M10 10h60v60h-60zM30 30h20v20h-20z'; // both run the same way round
    expect(await inked(`<path d="${d}"/>`, [40, 40])).toEqual([true]);
    expect(await inked(`<path fill-rule="evenodd" d="${d}"/>`, [40, 40])).toEqual([false]);
    expect(await inked(`<g style="fill-rule:evenodd"><path d="${d}"/></g>`, [40, 40])).toEqual([false]);
    expect(await inked('<path d="M10 10h60v60h-60zM30 30v20h20v-20z"/>', [40, 40])).toEqual([false]);
  });
  it('leaves the curves of shapes that do not meet as they were drawn, and stays the same in the set of a new font', async () => {
    const [ring, hole] = svg('<circle cx="50" cy="50" r="40"/><circle cx="50" cy="50" r="20" fill="white"/>'); expect([ring.length, hole.length]).toEqual([12, 12]); expect(Math.sign(signedArea(ring))).toBe(-Math.sign(signedArea(hole)));
    const p = await font(); const gid = 1; const q = importDrawing(p, gid, svg('<rect x="10" y="10" width="60" height="60"/><rect x="30" y="30" width="20" height="20"/>')); expect(q.glyphs[gid].contours).toHaveLength(1);
  });
  it('a white sheet behind a drawing with white in it is left out', async () => {
    const r = svgToContours('<svg viewBox="0 0 100 100"><rect width="100" height="100" fill="#fff"/><circle cx="50" cy="50" r="40"/><circle cx="50" cy="50" r="20" fill="#fff"/><rect x="45" y="0" width="10" height="100" fill="#fff"/></svg>');
    expect(r.background).toBe(true); expect([[20, 50], [50, 50], [50, 15], [5, 5]].map(([x, y]) => inkAt(r.contours, x, y))).toEqual([true, false, false, false]);
  });
});

describe('a PDF page is what it shows', () => {
  const pdf = (content, res = '') => { const o = (n, body) => `${n} 0 obj\n${body}\nendobj\n`; return new TextEncoder().encode(`%PDF-1.5\n${o(1, '<< /Type /Catalog /Pages 2 0 R >>')}${o(2, '<< /Type /Pages /Kids [3 0 R] /MediaBox [0 0 100 100] >>')}${o(3, `<< /Type /Page /Parent 2 0 R /Contents 4 0 R /Resources << ${res} >> >>`)}${o(4, `<< /Length ${content.length} >>\nstream\n${content}\nendstream`)}`); };
  const ink = async (content, places, res) => { const [p] = await readPdf(pdf(content, res)); return places.map(([x, y]) => inkAt(p.contours, x, 100 - y)); };
  it('white on black is a hole, black on black is not', async () => {
    expect(await ink('0 g 10 10 60 60 re f 1 g 30 30 20 20 re f', [[40, 40], [20, 20]])).toEqual([false, true]);
    expect(await ink('0 g 10 10 60 60 re f 30 30 20 20 re f', [[40, 40], [20, 20]])).toEqual([true, true]);
    expect(await ink('0 g 10 10 60 60 re f 1 g 40 40 50 50 re f', [[60, 60], [20, 20], [80, 80]])).toEqual([false, true, false]); // over the edge: only what is painted over goes
  });
  it('a page with both fill rules keeps each', async () => {
    expect(await ink('0 g 10 10 30 30 re 20 20 10 10 re f* 60 10 30 30 re 70 20 10 10 re f', [[25, 25], [75, 25]])).toEqual([false, true]);
  });
  it('white that a window cuts off, or that shines through, hides nothing', async () => {
    expect(await ink('0 g 10 10 60 60 re f q 80 80 10 10 re W n 1 g 30 30 20 20 re f Q', [[40, 40]])).toEqual([true]);
    expect(await ink('0 g 10 10 60 60 re f /G gs 1 g 30 30 20 20 re f', [[40, 40]], '/ExtGState << /G << /ca 0.2 >> >>')).toEqual([true]);
  });
});

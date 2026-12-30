// Letters as SVG: what is seen, right way up, in a tight frame. Read back with the app's own SVG reader and compared by its ink.
import { describe, it, expect, beforeAll, vi } from 'vitest';
import * as opentype from 'opentype.js';
import JSZip from 'jszip';
import { createFont } from '../src/fontlab/engine/newFont.js';
import { resolveContours } from '../src/fontlab/engine/project.js';
import { setOutline } from '../src/fontlab/engine/edits.js';
import { addPaletteColor, ensurePalette, addColorLayer, setLayerPaint, colorLayersOf } from '../src/fontlab/engine/color.js';
import { importSvgSet } from '../src/fontlab/engine/ligature.js';
import { exactBounds, signedArea } from '../src/fontlab/engine/outline.js';
import { copySvg, lettersSvg, makeSvg, svgDownload } from '../src/studio/letterSvg.js';

const parseCff = b => opentype.parse(b); const metrics = { ascender: 900, descender: -350, lineGap: 0, xHeight: 500, capHeight: 700 };
const box = (x0, y0, x1, y1, back = false) => { const c = [{ x: x0, y: y0, on: true }, { x: x0, y: y1, on: true }, { x: x1, y: y1, on: true }, { x: x1, y: y0, on: true }]; return back ? c.reverse() : c; };
const drop = [{ x: 100, y: -120, on: true }, { x: 20, y: 0, cubic: true }, { x: 180, y: 0, cubic: true }]; // an outline whose handles reach past its ink
let p; let A; let B; let gid;
beforeAll(async () => {
  p = await createFont({ family: 'T', metrics, cps: [32, 65, 97, 66, 0x301, 0x995, 0x1820], opentype, parseCff }); gid = (c) => p.glyphs.findIndex(g => g.unicodes.includes(c.codePointAt(0))); A = gid('A'); B = gid('B');
  p = setOutline(p, A, { contours: [box(50, 0, 450, 700), box(150, 100, 350, 300, true)], advance: 500 }); p = setOutline(p, gid('a'), { contours: [box(0, -200, 300, 500)], advance: 320 });
}, 60000);
const view = (svg) => /viewBox="([^"]+)"/.exec(svg)[1].split(' ').map(Number);

describe('A letter as SVG', () => {
  it('stands the right way up in a frame that ends with the ink, holes and all', () => {
    const svg = lettersSvg(p, [A]); expect(view(svg)).toEqual([50, -700, 400, 700]); expect(svg).toMatch(/width="400" height="700"/);
    expect(svg.match(/<path/g)).toHaveLength(1); expect(svg).toContain('M50 0L50 -700L450 -700L450 0Z'); expect(svg).toContain('M350 -100L350 -300'); expect(svg).not.toContain('fill');
    const q = setOutline(p, A, { contours: [drop] }); expect(view(lettersSvg(q, [A]))).toEqual([20, 0, 160, 120].map((v, i) => [exactBounds([drop]).xMin, -exactBounds([drop]).yMax, exactBounds([drop]).xMax - exactBounds([drop]).xMin, exactBounds([drop]).yMax + 120][i]).map(v => Math.round(v * 100) / 100));
  });
  it('comes back from the Studio’s own reader as the same drawing', async () => {
    const { blob, fileName } = await svgDownload(p, [A]); expect(fileName).toBe('A.svg'); const q = await createFont({ family: 'U', metrics, cps: [32, 65], opentype, parseCff });
    const r = importSvgSet(q, [{ name: fileName, text: await blob.text() }]); const got = resolveContours(r.project, r.project.glyphs.findIndex(g => g.unicodes.includes(65))); const area = (cs) => Math.abs(cs.reduce((n, c) => n + signedArea(c), 0)); const b = exactBounds(got);
    expect(got).toHaveLength(2); const k = (b.yMax - b.yMin) / 700; expect((b.xMax - b.xMin) / k).toBeCloseTo(400, 0); expect(area(got) / (k * k) / area(resolveContours(p, A))).toBeCloseTo(1, 1);
  });
  it('shows a letter of parts, and a layer that is cut out of the one below as a hole', async () => {
    const q = setOutline(p, B, { contours: [], components: [{ glyph: A, a: 1, b: 0, c: 0, d: 1, dx: 200, dy: 50 }] }); expect(view(lettersSvg(q, [B]))).toEqual([250, -750, 400, 700]);
    const glyphs = p.glyphs.slice(); glyphs[B] = { ...glyphs[B], contours: [box(0, 0, 400, 400), box(100, 100, 700, 200), box(900, 0, 990, 90)], meta: { ...glyphs[B].meta, layers: [{ id: 'a', name: 'One', kind: 'ink', n: 1 }, { id: 'b', name: 'Cut', kind: 'ink', n: 1, mode: 'cut' }, { id: 'c', name: 'Left out', kind: 'ink', n: 1, out: false }] } };
    const svg = await makeSvg({ ...p, glyphs }, [B]); expect(svg).toBeTruthy(); expect(view(svg)).toEqual([0, -400, 400, 400]);
  });
  it('has its colours, half seen ones and gradients too, as drawing programs read them', () => {
    let q = ensurePalette(p); const half = addPaletteColor(q, '#FF000080'); q = addColorLayer(half.project, A, { color: -1 }).project; q = addColorLayer(q, A, { contours: [box(0, 0, 900, 50)], color: half.index }).project;
    const layers = colorLayersOf(q, A); expect(layers).toHaveLength(2); const svg = lettersSvg(q, [A]); expect(svg.match(/<path/g)).toHaveLength(layers.length); expect(svg).not.toMatch(/currentColor|rgba|style=/); expect(view(svg)).toEqual([0, -700, 900, 700]); expect(svg).toMatch(/<path fill="black" d.*\n<path fill="#FF0000" fill-opacity="0.502"/);
    const g = lettersSvg(setLayerPaint(q, A, layers[1].glyph, { type: 'linear', to: 0, angle: 90 }), [A]); const id = /fill="url\(#([\w-]+)\)"/.exec(g)[1]; expect(g).toContain(`<linearGradient id="${id}"`); const [, y1, y2] = /y1="([-\d.]+)" x2="[-\d.]+" y2="([-\d.]+)"/.exec(g).map(Number); expect(y2).toBeLessThan(y1); // (upwards)
  });
  it('sets several side by side, none over another, and gives none for an empty one', () => {
    const q = setOutline(p, gid('\u0301'), { contours: [box(-250, 600, -100, 750)], advance: 0 }); const svg = lettersSvg(q, [A, gid(' '), gid('\u0301'), gid('a')]); expect(svg.match(/<g>/g)).toHaveLength(3); expect(svg).toContain('<title>A</title>');
    const xs = [...svg.matchAll(/d="([^"]+)"/g)].map(m => [...m[1].matchAll(/[ML](-?[\d.]+) /g)].map(v => +v[1])).map(v => [Math.min(...v), Math.max(...v)]); expect(xs[1][0]).toBeGreaterThanOrEqual(500); expect(xs[2][0]).toBeGreaterThanOrEqual(xs[1][1]); expect(view(svg).slice(1)).toEqual([-750, xs[2][1] - 50, 950]);
    expect(lettersSvg(p, [gid(' ')])).toBe(null);
  });
  it('stands a letter that lies in the font the way it is read', () => { const m = gid('\u1820'); const q = setOutline(p, m, { contours: [box(0, 100, 600, 300)] }); expect(view(lettersSvg(q, [m]))).toEqual([0, -300, 600, 200]); expect(view(lettersSvg(q, [m], { stands: () => true }))).toEqual([100, 0, 200, 600]); });
});

describe('Taking it away', () => {
  it('many are a ZIP with a file each, A and a apart on every system', async () => {
    const { blob, fileName, count } = await svgDownload(p, [A, gid('a'), gid('B')], { stem: 'T' }); expect([fileName, count]).toEqual(['T-svg.zip', 2]); expect(Object.keys((await JSZip.loadAsync(await blob.arrayBuffer())).files)).toEqual(['A.svg', 'a (2).svg']); expect(await svgDownload(p, [B])).toBe(null);
  });
  it('copies as text where a browser takes no pictures, and says when nothing is drawn', async () => {
    const wrote = vi.fn(async () => {}); vi.stubGlobal('navigator', { clipboard: { writeText: wrote } }); await copySvg(makeSvg(p, [A])); expect(wrote.mock.calls[0][0]).toMatch(/^<svg/); await expect(copySvg(makeSvg(p, [B]))).rejects.toMatchObject({ code: 'empty' }); vi.unstubAllGlobals();
  });
});

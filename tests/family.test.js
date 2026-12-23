import { describe, it, expect, beforeAll } from 'vitest';
import * as opentype from 'opentype.js';
import JSZip from 'jszip';
import { makeTestFontBuffer } from './fixture.js';
import { openProject, compileProject, resolveContours, glyphBounds, styleName, familyName } from '../src/fontlab/engine/project.js';
import { addGlyph } from '../src/fontlab/engine/edits.js';
import { newAnchorClass, readFontAnchors } from '../src/fontlab/engine/anchors.js';
import { boundsOfContours } from '../src/fontlab/engine/outline.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { hasHinting } from '../src/fontlab/engine/autohint.js';
import { makeStyle, planStyle, styleOf, styleNameOf } from '../src/fontlab/engine/family.js';
import { buildFamilyZip, buildFontFile } from '../src/fontlab/labExport.js';

const open = (buf) => openProject(buf, { parseCff: (b) => opentype.parse(b) });
const on = (x, y) => ({ x, y, on: true });
const box = (x0, y0, x1, y1) => [on(x0, y0), on(x0, y1), on(x1, y1), on(x1, y0)];
const hole = (x0, y0, x1, y1) => box(x0, y0, x1, y1).reverse();
const near = (a, b, d = 2) => expect(Math.abs(a - b), `${a} ≈ ${b}`).toBeLessThanOrEqual(d);

/** Letters under a headline, a mark without a width, and a letter built of parts. */
const family = async () => {
  let p = await open(makeTestFontBuffer());
  const add = (o) => { p = addGlyph(p, o); return p.glyphs.length - 1; };
  const bar = (w) => box(-5, 620, w + 5, 700);
  const ka = add({ name: 'kaBn', unicodes: [0x995], advance: 600, contours: [bar(600), box(100, 0, 200, 640), box(400, 0, 500, 640)] });
  const ga = add({ name: 'gaBn', unicodes: [0x997], advance: 500, contours: [bar(500), box(200, 0, 300, 640)] });
  const pin = add({ name: 'pin', advance: 500, contours: [box(100, 0, 400, 300), hole(235, 135, 265, 165)] });
  const u = add({ name: 'uMark', unicodes: [0x9C1], advance: 0, contours: [box(-300, -200, -200, -100)] });
  const ku = add({ name: 'ku', advance: 600, components: [{ glyph: ka, dx: 0, dy: 0, a: 1, b: 0, c: 0, d: 1 }, { glyph: u, dx: 600, dy: -20, a: 1, b: 0, c: 0, d: 1 }] });
  const cls = { ...newAnchorClass('below'), marks: { uMark: [-250, -100] }, bases: { kaBn: [300, 0], gaBn: [250, 0] } };
  p = { ...p, anchors: [cls] };
  return { p, ka, ga, u, ku, pin };
};

describe('the other styles of a family', () => {
  beforeAll(async () => { await loadPathOps(); });

  it('names styles and reads them back', async () => {
    expect([styleNameOf(400, false), styleNameOf(400, true), styleNameOf(600, true)]).toEqual(['Regular', 'Italic', 'SemiBold Italic']);
    const { p } = await family();
    const { project } = await makeStyle(p, { weight: 700, italic: true });
    expect(styleName(project)).toBe('Bold Italic');
    expect(familyName(project)).toBe(familyName(p));
    expect(styleOf(project)).toEqual({ weight: 700, italic: true });
    expect(project.os2.usWeightClass).toBe(700);
    expect(project.os2.fsSelection & 0x61).toBe(0x21); // bold and italic, not regular
    expect(project.head.macStyle).toBe(3);
    expect(project.post.italicAngle).toBe(-10);
  });

  it('makes Bold thicker while the headline stays level and joined', async () => {
    const { p, ka, ga } = await family();
    const { project: b } = await makeStyle(p, { weight: 700 });
    [ka, ga].forEach((g) => {
      const was = glyphBounds(p, g); const is = glyphBounds(b, g);
      near(is.yMax, 700); near(is.yMin, 0);
      near(is.xMin, was.xMin); near(is.xMax - b.glyphs[g].advance, was.xMax - p.glyphs[g].advance); // the overlap with the next letter
      expect(b.glyphs[g].advance).toBeGreaterThan(p.glyphs[g].advance);
    });
    expect(planStyle(p, { weight: 300 }).dx).toBeLessThan(0);
    expect(planStyle(p, { weight: 700, strength: 0.5 }).dx).toBeCloseTo(planStyle(p, { weight: 700 }).dx / 2);
  });

  it('keeps marks and parts where they sat on their letters', async () => {
    const { p, ka, u, ku } = await family();
    for (const style of [{ weight: 700 }, { weight: 300 }, { weight: 400, italic: true }, { weight: 700, italic: true }]) {
      const { project: q } = await makeStyle(p, style);
      const plan = planStyle(p, style);
      const centre = (cs, dx = 0, dy = 0) => { const b = boundsOfContours(cs); return [(b.xMin + b.xMax) / 2 + dx, (b.yMin + b.yMax) / 2 + dy]; };
      // the mark drawn through its anchor, and as a part: in the new style its middle is where the letter's own points went
      const viaAnchor = (f) => { const [bx, by] = f.anchors[0].bases.kaBn; const [mx, my] = f.anchors[0].marks.uMark; return centre(f.glyphs[u].contours, bx - mx, by - my); };
      const viaPart = (f) => { const c = f.glyphs[ku].components[1]; return centre(f.glyphs[u].contours, c.dx, c.dy); };
      [viaAnchor, viaPart].forEach((place) => {
        const want = plan.point(p.glyphs[ka], ...place(p)); const is = place(q);
        near(is[0], want[0]); near(is[1], want[1]);
      });
      const parts = q.glyphs[ku].components;
      expect(parts.length).toBe(2);
      near(parts[1].dx, 600 + 2 * plan.dx + plan.tan * parts[1].dy, 1);
      expect(resolveContours(q, ku).length).toBe(resolveContours(q, ka).length + 1);
    }
  });

  it('leans the italic without changing widths', async () => {
    const { p, ga } = await family();
    const { project: i } = await makeStyle(p, { weight: 400, italic: true, angle: 12 });
    expect(i.glyphs[ga].advance).toBe(500);
    expect(i.glyphs[ga].contours.length).toBe(p.glyphs[ga].contours.length);
    const xs = (y) => i.glyphs[ga].contours.flat().filter(q => q.y === y).map(q => q.x);
    near(Math.min(...xs(640)) - Math.min(...xs(0)), 640 * Math.tan((12 * Math.PI) / 180));
  });

  it('holds back where a counter would close, and says so', async () => {
    const { p, pin } = await family();
    const { project, eased } = await makeStyle(p, { weight: 700 });
    expect(eased).toContain(pin);
    expect(project.glyphs[pin].contours.length).toBe(2);
  });

  it('moves the anchors inside an opened font too', async () => {
    const { p, ka } = await family();
    const re = await open(compileProject(p));
    expect(re.anchors?.length || 0).toBe(0);
    const { project } = await makeStyle(re, { weight: 700 });
    const plan = planStyle(re, { weight: 700 });
    const was = readFontAnchors(re.raw.GPOS).find(s => s.bases.has(ka)).bases.get(ka)[0];
    const is = readFontAnchors(project.raw.GPOS).find(s => s.bases.has(ka)).bases.get(ka)[0];
    near(is[0], was[0] + plan.dx, 1);
    near(is[1], (was[1] + plan.dy) * plan.ky, 1);
  });

  it('changes only the glyphs asked for in a preview, with their parts', async () => {
    const { p, ka, ga, ku } = await family();
    const { project } = await makeStyle(p, { weight: 700 }, { gids: [ku] });
    expect(project.glyphs[ga].contours).toBe(p.glyphs[ga].contours);
    expect(project.glyphs[ka].advance).toBeGreaterThan(600);
  });

  it('refuses a variable font', async () => {
    const { p } = await family();
    expect(() => planStyle({ ...p, raw: { ...p.raw, fvar: new Uint8Array(4) } }, { weight: 700 })).toThrow(/variable/);
  });

  it('packs a family with its CSS, and applies the hinting asked for', async () => {
    const { p } = await family();
    const { project: bold } = await makeStyle(p, { weight: 700 });
    const { blob, fileName } = await buildFamilyZip([{ project: p, name: 'Regular' }, { project: bold, name: 'Bold' }], { family: 'My Font', format: 'web' });
    expect(fileName).toBe('My-Font-family.zip');
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    expect(Object.keys(zip.files).sort()).toEqual(['My-Font-Bold.woff2', 'My-Font-Regular.woff2', 'My-Font.css']);
    expect(await zip.file('My-Font.css').async('string')).toMatch(/My-Font-Bold\.woff2[^}]*font-weight: 700/);
    const read = async (hinting) => open(await buildFontFile(p, { hinting }));
    expect(hasHinting(await read('none'))).toBe(false);
    const smooth = await read('smooth');
    expect(smooth.glyphs.some(g => g.instructions?.length)).toBe(false);
    expect([...smooth.raw.gasp].slice(-2)).toEqual([0, 0x0A]);
    expect((await read('auto')).glyphs.some(g => g.instructions?.length)).toBe(true);
  });
});

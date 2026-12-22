import { describe, it, expect } from 'vitest';
import * as opentype from 'opentype.js';
import { createFont, METRIC_PRESETS } from '../src/fontlab/engine/newFont.js';
import { compileProject } from '../src/fontlab/engine/project.js';
import { decomposeSyllable, composeSyllable, vowelShape, buildHangul, missingJamo, S_COUNT } from '../src/fontlab/engine/hangul.js';

const box = (p) => ({ ...p, glyphs: p.glyphs.map((g, i) => (i && g.unicodes.length && !g.contours.length ? { ...g, contours: [[{ x: 100, y: 0, on: true }, { x: 100, y: 700, on: true }, { x: 900, y: 700, on: true }, { x: 900, y: 0, on: true }]] } : g)) });

describe('Hangul', () => {
  it('decomposes and composes syllables', () => {
    expect(decomposeSyllable(0xAC00)).toEqual({ l: 0, v: 0, t: 0 }); // 가
    expect(decomposeSyllable('한'.codePointAt(0))).toEqual({ l: 18, v: 0, t: 4 });
    expect(composeSyllable(18, 0, 4)).toBe('한'.codePointAt(0));
    expect(decomposeSyllable(0x41)).toBeNull();
    expect(S_COUNT).toBe(11172);
    expect(vowelShape(0)).toBe('vertical'); // ㅏ
    expect(vowelShape(8)).toBe('horizontal'); // ㅗ
    expect(vowelShape(9)).toBe('mixed'); // ㅘ
  });
  it('builds every syllable from the compatibility jamo, as components', async () => {
    const jamo = Array.from({ length: 0x3163 - 0x3131 + 1 }, (_, i) => 0x3131 + i);
    let p = await createFont({ family: 'K', upm: 1000, metrics: METRIC_PRESETS.latin, cps: [...jamo, 0xAC00], opentype, parseCff: (b) => opentype.parse(b) });
    p = box(p);
    expect(missingJamo(p)).toEqual({ l: [], v: [], t: [] });
    const t0 = Date.now();
    const res = buildHangul(p);
    expect(Date.now() - t0).toBeLessThan(3000);
    expect(res.built).toBe(11171); // 가 is drawn by hand: left alone
    expect(res.skipped).toBe(1);
    expect(res.added).toBe(11171);
    expect(buildHangul(p, { redo: true }).built).toBe(11172);
    const han = res.project.glyphs.find(g => g.unicodes.includes('한'.codePointAt(0)));
    expect(han.components).toHaveLength(3);
    expect(han.advance).toBe(1000);
    // a few syllables compile into a font
    const small = buildHangul(p, { cps: ['한', '글', '과'].map(c => c.codePointAt(0)) });
    const font = opentype.parse(compileProject(small.project));
    expect(font.charToGlyph('글').getPath(0, 0, 1000).commands.length).toBeGreaterThan(8);
  });
});

describe('vertical writing', () => {
  it('writes vhea and vmtx and makes vert forms that HarfBuzz uses', async () => {
    const { makeVerticalForms } = await import('../src/fontlab/engine/vertical.js');
    const { getHarfBuzz } = await import('../src/utils/hb.js');
    const { setSource } = await import('../src/fontlab/engine/source.js');
    let p = await createFont({ family: 'V', upm: 1000, metrics: METRIC_PRESETS.latin, cps: [0x6C34, 0x3001, 0x300C, 0x30FC, 0x3041], opentype, parseCff: (b) => opentype.parse(b) });
    p = setSource(box(p), { settings: { scripts: ['Hani', 'Hira'] } });
    const res = makeVerticalForms(p);
    // 、 。 ぁ moved, 「 ー turned (。 comes with every new CJK font)
    expect(res.project.glyphs.slice(-res.added).map(g => g.name)).toEqual(['uni3001.vert', 'uni3002.vert', 'uni300C.vert', 'uni3041.vert', 'uni30FC.vert']);
    const bytes = compileProject(res.project);
    const u8 = new Uint8Array(bytes); const dv = new DataView(u8.buffer);
    const tags = Array.from({ length: dv.getUint16(4) }, (_, i) => String.fromCharCode(...u8.slice(12 + i * 16, 16 + i * 16)));
    expect(tags).toContain('vhea');
    expect(tags).toContain('vmtx');
    const hb = await getHarfBuzz();
    const font = new hb.Font(new hb.Face(new hb.Blob(bytes)));
    const buf = new hb.Buffer(); buf.addText('水「ー'); buf.guessSegmentProperties(); buf.setDirection(hb.Direction.TTB);
    hb.shape(font, buf);
    const names = buf.getGlyphInfos().map(g => res.project.glyphs[g.codepoint].name);
    expect(names[1]).toMatch(/\.vert$/);
    expect(names[2]).toMatch(/\.vert$/);
    expect(buf.getGlyphPositions()[0].yAdvance).toBe(-1000); // one em down per glyph
    // the Studio's column: one em per glyph, centred on the column's line
    const { layoutColumn } = await import('../src/utils/hb.js');
    const col = layoutColumn(hb, bytes, '水「ー', { fontSize: 100 });
    expect(col.height).toBe(300);
    expect(col.glyphs.map(g => Math.round(g.y))).toEqual([80, 180, 280]); // the vertical origin at the ascender
    expect(col.glyphs[0].x).toBeCloseTo(-50, 0);
  });
});

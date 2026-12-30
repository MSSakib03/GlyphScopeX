// Small sizes on a low-resolution screen: the instructions of a font run here (ttInterp.js) and its outlines turned into greys
// (raster.js). tests/fixtures/pixels.json holds two small fonts and what FreeType 2.14 draws of them, pixel by pixel.
import { readFileSync } from 'fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import * as opentype from 'opentype.js';
import { readSfnt } from '../src/fontlab/engine/sfnt.js';
import { hintedFont } from '../src/fontlab/engine/ttInterp.js';
import { inkOf } from '../src/fontlab/engine/raster.js';
import { PIXEL_SIZES, pixelLine } from '../src/fontlab/engine/pixelLine.js';
import { autohint } from '../src/fontlab/engine/autohint.js';
import { compileProject, openProject } from '../src/fontlab/engine/project.js';
import { inOneGo } from '../src/fontlab/engine/pieces.js';
import ProofPage from '../src/studio/ProofPage.jsx';
import PixelPage from '../src/studio/PixelPage.jsx';
import { makeTestFontBuffer } from './fixture.js';

const FIXTURE = JSON.parse(readFileSync(new URL('./fixtures/pixels.json', import.meta.url), 'utf8')); const bytes = (s) => new Uint8Array(Buffer.from(s, 'base64'));
const letterOf = (font) => { const f = opentype.parse(font.buffer.slice(font.byteOffset, font.byteOffset + font.byteLength)); return (ch) => f.charToGlyphIndex(ch); };
/** The greatest difference of a pixel between a drawing here and one of FreeType's. */
const apart = (ink, [, , x, y, w, h, data]) => {
  const theirs = bytes(data); const at = (c, r) => (c < 0 || r < 0 || c >= ink.width || r >= ink.height ? 0 : ink.ink[r * ink.width + c]); let most = 0; let sum = 0; ink.ink.forEach((v) => { sum += v; });
  for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) { const v = at(x + c - ink.left, ink.top - y + r); most = Math.max(most, Math.abs(v - theirs[r * w + c])); sum -= v; }
  return Math.max(most, sum > 4 * h ? 255 : 0); // (ink outside their picture)
};

describe('the pixels of a hinted font', () => {
  it.each(FIXTURE.map(f => [f.name, f]))('are those FreeType draws: %s', (_, { font, drawn }) => {
    const data = bytes(font); const letters = hintedFont(readSfnt(data).tables); const gid = letterOf(data); expect(letters.hinted).toBe(true); let without = 0;
    drawn.forEach((d) => { const [size, ch] = d; const at = letters.at(size); expect(at.failed).toBeNull(); const g = at.glyph(gid(ch)); expect(g.failed).toBeUndefined(); expect([size, ch, apart(inkOf(g), d) <= 12]).toEqual([size, ch, true]); if (apart(inkOf(letters.at(size, { hinted: false }).glyph(gid(ch))), d) > 40) without++; });
    expect(without).toBeGreaterThan(drawn.length / 2); // (the hints do something here)
  });

  it('are those of the plain outline when the instructions are at fault, and that is said', () => {
    const { tables } = readSfnt(bytes(FIXTURE[1].font)); const spoilt = new Map(tables); spoilt.set('prep', new Uint8Array([0x21])); const at = hintedFont(spoilt).at(12); expect(at.failed).toMatch(/Too few values/);
    expect(at.glyph(2)).toEqual(hintedFont(tables).at(12, { hinted: false }).glyph(2)); spoilt.set('prep', new Uint8Array([0xB8, 0xFF, 0xFD, 0x1C])); expect(hintedFont(spoilt).at(12).failed).toMatch(/never end/); // (a jump back to itself, for ever)
    expect(hintedFont(new Map())).toBeNull();
  });

  it('count exactly how much of a pixel is ink', () => {
    const box = (x0, y0, x1, y1) => ({ x: [x0, x0, x1, x1].map(v => v * 64), y: [y0, y1, y1, y0].map(v => v * 64), on: [1, 1, 1, 1], ends: [3] }); const ink = inkOf(box(0.5, 0, 2, 1.25));
    expect([ink.left, ink.top]).toEqual([0, 2]); expect([...ink.ink.slice(0, 3)]).toEqual([32, 64, 0]); expect([...ink.ink.slice(ink.width, ink.width + 3)]).toEqual([128, 255, 0]); expect(inkOf({ x: [], y: [], on: [], ends: [] }).width).toBe(0);
  });

  it('put level strokes of a font hinted here on whole pixels, in a line of text', async () => {
    const p = await openProject(makeTestFontBuffer(), { parseCff: b => opentype.parse(b) }); const buffer = compileProject(autohint(p).project); const letters = hintedFont(readSfnt(buffer).tables); const at = p.glyphs.findIndex(g => g.unicodes.includes(0x42)); // (a box, 0 to 700)
    const line = { glyphs: [{ id: at, x: 0, y: 0 }, { id: at, x: p.glyphs[at].advance, y: 0 }], width: p.glyphs[at].advance * 2 }; const font = { upm: p.upm, top: p.upm * 0.8, bottom: -p.upm * 0.2 };
    PIXEL_SIZES.forEach((px) => {
      const [plain, hinted] = [false, true].map(h => inOneGo(pixelLine(letters.at(px, { hinted: h }), line, font, px))); expect(hinted.width).toBe(plain.width); expect(hinted.ink).toHaveLength(hinted.width * hinted.height); expect(plain.ink.some(v => v > 100)).toBe(true);
      // the top of the box fills its row as the row below it is filled; without hints it covers a part of it, but where the height is a whole number
      const rows = ({ width, ink }) => Array.from({ length: ink.length / width }, (_, r) => ink.slice(r * width, (r + 1) * width).reduce((a, b) => a + b, 0)).filter(Boolean); const [a, b] = [rows(hinted), rows(plain)];
      expect(a[0]).toBe(a[1]); if (px * 0.7 % 1 > 0.01 && px * 0.7 % 1 < 0.99) expect(b[0]).toBeLessThan(b[1]);
    });
  });
});

describe('the page', () => {
  it('is a view of the proof, with its line, its choice of hints and every size', async () => {
    const p = await openProject(makeTestFontBuffer(), { parseCff: b => opentype.parse(b) }); const html = renderToStaticMarkup(<PixelPage project={p} text="AB" />); PIXEL_SIZES.forEach(px => expect(html).toContain(`>${px}</span>`)); expect(html).toContain('Automatic: snap to pixels'); expect(html).toContain('With hints');
    const proof = renderToStaticMarkup(<ProofPage project={p} family="F" view="pixels" />); expect(proof).toContain('Small on screen'); expect(proof).toContain('The line to set'); expect(proof).not.toContain('Letter spacing');
  });
});

// A picture behind several letters is in the saved project once, and old projects with the pictures in their places still open.
import { describe, it, expect } from 'vitest';
import * as opentype from 'opentype.js';
import { createFont } from '../src/fontlab/engine/newFont.js';
import { compileProject, openProject } from '../src/fontlab/engine/project.js';
import { addLayer, onGlyph } from '../src/fontlab/engine/layers.js';
import { setSource } from '../src/fontlab/engine/source.js';
import { storePictures, withPictures } from '../src/fontlab/engine/pictureStore.js';

const PIC = `data:image/png;base64,${'iVBORw0KGgoAAAA'.repeat(4000)}`; const OTHER = `data:image/png;base64,${'AAAAw0KGgoiVBOR'.repeat(40)}`; const parseCff = (b) => opentype.parse(b);
const make = async () => { let p = await createFont({ family: 'Pics', upm: 1000, metrics: { ascender: 800, descender: -200, lineGap: 0, xHeight: 500, capHeight: 700 }, cps: [...'abc'].map(c => c.codePointAt(0)), opentype, parseCff }); [1, 2, 3].forEach((i) => { p = onGlyph(p, i, g => addLayer(g, { kind: 'picture', src: i === 3 ? OTHER : PIC, x: 0, y: 700, w: 500, h: 700 })); }); return setSource(p, { settings: { ...(p.design?.settings || {}), refPicture: { src: PIC, w: 5, h: 5 } } }); };
const srcs = (p) => [1, 2, 3].map(i => JSON.stringify(p.glyphs[i].meta).match(/data:image[^"]*/)?.[0]);
describe('pictures in a project', () => {
  it('are written once and come back in every place', async () => { const p = await make(); const file = compileProject(p, { forStorage: true }); const text = new TextDecoder('latin1').decode(file); expect(text.split(PIC.slice(0, 400)).length - 1).toBe(1); expect(file.byteLength).toBeLessThan(PIC.length * 1.6); const q = await openProject(file, { parseCff }); expect(srcs(q)).toEqual([PIC, PIC, OTHER]); expect(q.design.settings.refPicture.src).toBe(PIC); });
  it('a project written the old way opens as before', () => { const old = { meta: { a: { image: { src: PIC, x: 1 } } } }; expect(withPictures(old)).toBe(old); });
  it('nothing is copied when there is no picture, and points are passed over', () => { const d = { design: { a: 1 }, meta: { a: { versions: [{ contours: [[{ x: 1, y: 2, on: true }]] }] } } }; expect(storePictures(d)).toBe(d); const w = storePictures({ x: [{ s: PIC }, { s: PIC }], n: d }); expect(Object.keys(w.pictures)).toHaveLength(1); expect(w.n).toBe(d); expect(withPictures(JSON.parse(JSON.stringify(w)))).toEqual({ x: [{ s: PIC }, { s: PIC }], n: d }); });
});

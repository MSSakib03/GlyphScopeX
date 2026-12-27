// A font written again after a change takes the unchanged glyphs from what was written before, and is byte for byte the same font.
import { describe, it, expect } from 'vitest';
import * as opentype from 'opentype.js';
import { createFont } from '../src/fontlab/engine/newFont.js';
import { setOutline } from '../src/fontlab/engine/edits.js';
import { compileProject } from '../src/fontlab/engine/project.js';

const make = () => createFont({ family: 'Again', upm: 1000, metrics: { ascender: 800, descender: -200, lineGap: 0, xHeight: 500, capHeight: 700 }, cps: [...'abc'].map(c => c.codePointAt(0)), opentype, parseCff: (b) => opentype.parse(b) });
const round = (r) => [{ x: 0, y: r, on: true }, { x: 0, y: r * 1.55, on: false, cubic: true }, { x: r * 0.45, y: 2 * r, on: false, cubic: true }, { x: r, y: 2 * r, on: true }, { x: r, y: 0, on: true }];
const fresh = (p) => ({ ...p, glyphs: p.glyphs.map(g => ({ ...g, contours: g.contours.map(c => c.map(q => ({ ...q }))) })) });
const body = (b) => { const u = new Uint8Array(b); return u.length > 60 ? u : null; };

describe('writing the font again', () => {
  it('gives what a first writing gives, after each change', async () => {
    let p = await make(); const ids = [...'abc'].map(c => p.glyphs.findIndex(g => g.unicodes.includes(c.codePointAt(0)))); ids.forEach((i, k) => { p = setOutline(p, i, { contours: [round(100 + k * 40)] }); });
    const one = compileProject(p); expect(body(compileProject(p))).toEqual(body(compileProject(fresh(p)))); expect(body(one)).toBeTruthy();
    const q = setOutline(p, ids[1], { contours: [round(77)] }); expect(body(compileProject(q))).toEqual(body(compileProject(fresh(q)))); expect(body(compileProject(p))).toEqual(body(compileProject(fresh(p))));
  });
});

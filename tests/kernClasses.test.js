import { describe, it, expect } from 'vitest';
import * as opentype from 'opentype.js';
import { makeTestFontBuffer } from './fixture.js';
import { openProject } from '../src/fontlab/engine/project.js';
import { addGlyph } from '../src/fontlab/engine/edits.js';
import { kernGroupOf } from '../src/fontlab/engine/source.js';
import { suggestKernGroups, applyKernGroups } from '../src/fontlab/engine/kernClasses.js';

const open = (buf) => openProject(buf, { parseCff: (b) => opentype.parse(b) });
const box = (x0, x1) => [[{ x: x0, y: 0, on: true }, { x: x0, y: 700, on: true }, { x: x1, y: 700, on: true }, { x: x1, y: 0, on: true }]];

describe('automatic kerning groups', () => {
  it('groups same-shaped sides and accented letters with their base', async () => {
    let p = await open(makeTestFontBuffer());
    p = addGlyph(p, { name: 'H', unicodes: [0x48], advance: 600, contours: box(50, 550) });
    p = addGlyph(p, { name: 'N', unicodes: [0x4E], advance: 700, contours: box(60, 640) });
    p = addGlyph(p, { name: 'Aacute', unicodes: [0xC1], advance: 600, contours: box(0, 10) });
    const g = suggestKernGroups(p);
    const hGroup = [...g.left.entries()].find(([, m]) => m.includes('H'));
    expect(hGroup[1]).toContain('N');
    const aGroup = [...g.right.entries()].find(([, m]) => m.includes('Aacute'));
    expect(aGroup[1]).toContain('A');
    const { project, moved } = applyKernGroups(p, g);
    expect(moved).toBeGreaterThan(2);
    expect(kernGroupOf(project, 'N', 'left')).toBe(kernGroupOf(project, 'H', 'left'));
  });
});

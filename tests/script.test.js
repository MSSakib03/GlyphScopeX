import { describe, it, expect } from 'vitest';
import * as opentype from 'opentype.js';
import { makeTestFontBuffer } from './fixture.js';
import { openProject, glyphBounds } from '../src/fontlab/engine/project.js';
import { runScript, SCRIPT_EXAMPLES } from '../src/fontlab/engine/scriptApi.js';

const open = (buf) => openProject(buf, { parseCff: (b) => opentype.parse(b) });
const gid = (p, n) => p.glyphs.findIndex(g => g.name === n);

describe('scripts', () => {
  it('reads and changes the font through the API, and prints', async () => {
    const p = await open(makeTestFontBuffer());
    const r = runScript(p, "print(font.glyph('A').width); font.setSidebearings('B', 50, 50); font.setKern('A', 'V', -30); font.addRule('ss01', ['A'], 'V'); print(selection);", { selection: [gid(p, 'V')] });
    expect(r.error).toBeNull();
    expect(r.output).toEqual(['600', '["V"]']);
    expect(r.changed).toBe(true);
    const b = glyphBounds(r.project, gid(p, 'B'));
    expect(b.xMin).toBe(50);
    expect(r.project.glyphs[gid(p, 'B')].advance - b.xMax).toBe(50);
    expect(r.project.design.kerning).toEqual({ 'A|V': -30 });
    expect(r.project.rules).toEqual([{ kind: 'sub', feature: 'ss01', input: ['A'], output: 'V' }]);
  });

  it('leaves the font as it was when the script fails', async () => {
    const p = await open(makeTestFontBuffer());
    const r = runScript(p, "font.setWidth('B', 10); font.glyph('nothing').width;");
    expect(r.error).toMatch(/null|undefined/);
    expect(r.project).toBe(p);
    expect(r.changed).toBe(false);
  });

  it('runs every example without an error', async () => {
    const p = await open(makeTestFontBuffer());
    SCRIPT_EXAMPLES.forEach(ex => expect(runScript(p, ex.code, { selection: [gid(p, 'A')] }).error).toBeNull());
  });
});

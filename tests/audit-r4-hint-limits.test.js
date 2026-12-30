// Small on screen runs the instructions a font brings. A damaged or hostile program must end soon, whatever it repeats, and
// cannot ask for a picture that fills the memory; the glyph is then drawn without its hints.
import { describe, expect, it } from 'vitest';
import { hintedFont } from '../src/fontlab/engine/ttInterp.js';

const u16 = (...v) => v.flatMap(x => [(x >> 8) & 255, x & 255]);
const box = (ins) => new Uint8Array([...u16(1, 0, 0, 500, 700), ...u16(3), ...u16(ins.length), ...ins, 1, 1, 1, 1, ...u16(0, 0, 500, 0), ...u16(0, 700, 0, -700), 0]);
/** A font made by hand: glyph 1 a box with instructions, each next one `times` the one before it. */
const font = ({ prep = [], ins = [], twilight = 0, parts = 0, times = 3 }) => {
  const glyphs = [new Uint8Array(0), box(ins)];
  for (let k = 0; k < parts; k++) { const b = u16(-1, 0, 0, 500, 700); for (let i = 0; i < times; i++) b.push(...u16(0x2 | (i < times - 1 ? 0x20 : 0), glyphs.length - 1), 0, 0); glyphs.push(new Uint8Array(b)); }
  const loca = []; const all = []; glyphs.forEach((g) => { loca.push(all.length); all.push(...g); while (all.length & 3) all.push(0); }); loca.push(all.length);
  const head = new Uint8Array(54); head.set(u16(1000), 18); head.set(u16(1), 50); const maxp = new Uint8Array(32); maxp.set(u16(glyphs.length), 4); maxp.set(u16(2, twilight, 0, 10, 0, 200), 14);
  const hhea = new Uint8Array(36); hhea.set(u16(800, -200), 4); hhea.set(u16(1), 34); const hmtx = new Uint8Array(4 + 2 * glyphs.length); hmtx.set(u16(600));
  const t = new Map([['glyf', new Uint8Array(all)], ['loca', new Uint8Array(loca.flatMap(v => u16(v >>> 16, v)))], ['head', head], ['maxp', maxp], ['hhea', hhea], ['hmtx', hmtx], ['cvt ', new Uint8Array(u16(700, 0, 80))]]);
  if (prep.length) t.set('prep', new Uint8Array(prep)); return hintedFont(t);
};
const W = (v) => [0xB8, ...u16(v)]; const B = (v) => [0xB0, v];
const NEVER = 'The instructions never end.';

describe('instructions at fault', () => {
  it('an empty function called millions of times', () => {
    expect(font({ prep: [...B(0), 0x2C, 0x2D, ...W(0x4000), ...Array(8).fill([0x20, 0x60]).flat(), ...B(0), 0x2A] }).at(12).failed).toBe(NEVER); // (16384 doubled eight times)
  });
  it('long stretches jumped over again and again', () => {
    expect(font({ prep: [...W(2000), ...B(0), 0x58, ...Array(30000).fill(0x4D), 0x59, ...B(1), 0x61, 0x20, ...W(-30012), 0x23, 0x78] }).at(12).failed).toBe(NEVER);
  });
  it('a zone of many points moved again and again', () => {
    expect(font({ twilight: 65000, ins: [...B(0), 0x13, ...B(0), 0x15, ...B(0), 0x11, ...W(2000), ...B(0), 0x37, ...B(1), 0x61, 0x20, ...W(-11), 0x23, 0x78] }).at(12).glyph(1).failed).toBe(NEVER);
  });
  it('a point sent far away: the glyph stands as it does without instructions', () => {
    const plain = font({}).at(12).glyph(1); const far = font({ ins: [0x00, ...B(1), ...W(0x7FFF), ...W(0x7FFF), 0x63, 0x48, 0x30] }).at(12).glyph(1);
    expect(far.failed).toMatch(/far away/); expect([...far.y]).toEqual([...plain.y]); expect(plain.failed).toBeUndefined();
  });
  it('parts of parts without end', () => {
    const f = font({ parts: 7, times: 5 }).at(12); const deep = f.glyph(8); expect(deep.failed).toMatch(/Too many parts/); expect(deep.x.length).toBeLessThanOrEqual(8000);
    const few = f.glyph(3); expect(few.failed).toBeUndefined(); expect(few.x).toHaveLength(100); // (25 boxes)
  });
});

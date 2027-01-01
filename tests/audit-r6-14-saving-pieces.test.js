// Sixth round of the deep audit: what a project saves beside the font (drawings of the masters, layers, designs, versions) was written in one go
// after every change: 70-90 ms for a Bengali font with a Bold and a design on. It is written in pieces now, and comes out the same, byte for byte.
import { it, expect } from 'vitest';
import { encodeSaved, savingData } from '../src/fontlab/engine/source.js';

const line = (n) => Array.from({ length: n }, (_, i) => ({ x: i * 7.5, y: (i * i) % 901, on: i % 3 === 0, ...(i % 3 && { cubic: true }) }));
const project = (n) => ({ upm: 1000, opened: true, rules: [{ kind: 'sub', feature: 'liga', input: ['a', 'b'], output: 'ক্ষ "x" \\ \u2028 \ud83d\ude00 \ud800' }], anchors: [], glyphs: Array.from({ length: n }, (_, i) => ({ name: `g${i}`, unicodes: [], advance: 500, contours: [line(30)], components: [], meta: { note: i % 2 ? `শব্দ ${i}` : undefined, masters: { Bold: { advance: 520, contours: [line(30), line(33)] } } } })), design: { masters: [{ name: 'Bold', location: { wght: 700 } }], settings: { designs: { hollow: { width: 20 } }, list: [1, null, undefined, 'x'], gone: undefined } } });
const state = { n: 3, names: {}, outlines: { 1: { k: 'x', c: [[1.5, 2, 3]] } }, had: [undefined, 4] };
it('gives way while it writes, and writes what it wrote', () => {
  const p = project(400); const gen = savingData(p, state); let n = 0; let r = gen.next(); while (!r.done) { n++; r = gen.next(); } expect(n).toBeGreaterThan(6);
  const text = new TextDecoder().decode(r.value); expect(JSON.stringify(JSON.parse(text))).toBe(text); expect(JSON.parse(text).rules).toEqual(JSON.parse(JSON.stringify(p.rules))); expect(JSON.parse(text).state).toEqual(JSON.parse(JSON.stringify(state)));
  expect(Object.keys(JSON.parse(text).meta)).toHaveLength(400); expect([...encodeSaved(p, state)]).toEqual([...r.value]);
  expect(text.startsWith('{"v":3,"opened":true,"rules":[')).toBe(true);
});

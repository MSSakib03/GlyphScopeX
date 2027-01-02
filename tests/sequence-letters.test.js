// Letters with marks that Unicode has no code for: right by the places of the marks, and as glyphs with a rule. Shaped with HarfBuzz.
import { beforeAll, describe, expect, it } from 'vitest';
import * as opentype from 'opentype.js';
import DATA from '../src/data/languages.json';
import { METRIC_PRESETS, createFont } from '../src/fontlab/engine/newFont.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { setOutline } from '../src/fontlab/engine/edits.js';
import { compileProject, resolveContours } from '../src/fontlab/engine/project.js';
import { exactBounds } from '../src/fontlab/engine/outline.js';
import { placeMarks } from '../src/fontlab/engine/anchors.js';
import { isBelow, isOver } from '../src/fontlab/engine/accentSpots.js';
import { makeSequenceLetters, sequencesIn } from '../src/fontlab/engine/sequenceLetters.js';
import { scriptOf } from '../src/fontlab/engine/scripts.js';
import { getHarfBuzz, layoutLine } from '../src/utils/hb.js';

beforeAll(() => loadPathOps());
const box = (x0, y0, x1, y1) => [[x0, y0], [x0, y1], [x1, y1], [x1, y0]].map(([x, y]) => ({ x, y, on: true }));
const font = async (text) => {
  let p = await createFont({ family: 'Q', upm: 1000, metrics: METRIC_PRESETS.latin, cps: [...new Set(text)].map(c => c.codePointAt(0)), opentype, parseCff: b => opentype.parse(b) });
  // (ọ is as wide as o: a mark goes over the letter it is made of)
  p.glyphs.forEach((g, i) => { const cp = g.unicodes[0]; if (cp === undefined || cp === 0x20) return; const mark = /\p{M}/u.test(String.fromCodePoint(cp)); p = setOutline(p, i, { contours: [mark ? box(-160, isBelow(cp) ? -160 : 560, -60, isBelow(cp) ? -80 : 640) : box(60, 0, 300 + (String.fromCodePoint(cp).normalize('NFD').codePointAt(0) % 20) * 12, 500)] }); });
  return p;
};
const shaper = async (p) => { const hb = await getHarfBuzz(); const bytes = compileProject(p); return (text) => layoutLine(hb, bytes.buffer || bytes, text, { fontSize: 1000 }).glyphs.map(g => ({ ...g, name: p.glyphs[g.id]?.name })); };

describe('letters with marks and no code', () => {
  it('finds them in a text, and leaves out those with a code', () => { expect(sequencesIn('ɛ̃ é m̀ ọ́ ọ ̃ ɛ̃').map(x => x.text)).toEqual(['ɛ̃', 'm̀', 'ọ́']); });
  it('makes each from its letter and marks, and text shows it however it is typed', async () => {
    const p = await font('ɛmoọiı\u0303\u0300\u0301\u0323'); const res = makeSequenceLetters(p, 'ɛ̃ m̀ ọ́ i̋ ŋ̀'); expect(res.made.map(x => x.text)).toEqual(['ɛ̃', 'm̀', 'ọ́']); expect(res.missing.sort()).toEqual(['\u030B', 'ŋ'].sort());
    const q = res.project; const say = await shaper(q); const one = res.made.map(x => q.glyphs[x.gid].name); expect(say('ɛ̃').map(g => g.name)).toEqual([one[0]]); expect(say('m̀').map(g => g.name)).toEqual([one[1]]); for (const t of ['ọ́', 'o\u0323\u0301', 'o\u0301\u0323', 'ó\u0323']) expect([t, say(t).map(g => g.name)]).toEqual([t, [one[2]]]);
    expect(say('ọ')).toHaveLength(1); const g = q.glyphs[res.made[2].gid]; expect(g.components).toHaveLength(2); expect(exactBounds(resolveContours(q, res.made[2].gid)).yMax).toBeGreaterThan(560); expect(makeSequenceLetters(q, 'ɛ̃ m̀ ọ́').project).toBe(q);
  });
  it('without ọ in the font the three parts make it; i loses its dot', async () => {
    const p = await font('oiı\u0301\u0323\u030D'); const { project: q, made } = makeSequenceLetters(p, 'ọ́ i̍'); const say = await shaper(q); expect(say('ọ́')).toHaveLength(1); expect(q.glyphs[made[0].gid].components).toHaveLength(3); expect(say('i̍')).toHaveLength(1); expect(q.glyphs[q.glyphs[made[1].gid].components[0].glyph].unicodes).toEqual([0x131]);
  });
  it('every such letter of every Latin and Cyrillic language stands right by the places of the marks, and as a glyph', async () => {
    const all = [...new Set(Object.values(DATA).flatMap(r => sequencesIn(r[3]).map(x => x.text)).filter(s => ['Latn', 'Cyrl'].includes(scriptOf(s.codePointAt(0)))))]; expect(all.length).toBeGreaterThan(150);
    const p = placeMarks(await font(all.join('').normalize('NFC') + all.join('').normalize('NFD') + 'ı'), ['Latn', 'Cyrl']).project; const say = await shaper(p); const wrong = [];
    all.forEach((s) => { const line = say(s); if (line.some(g => g.id === 0)) { wrong.push(`${s} lacks`); return; } const [b, ...marks] = line.map(g => { const box1 = exactBounds(resolveContours(p, g.id)); return { cp: p.glyphs[g.id].unicodes[0], x0: box1.xMin + g.x, x1: box1.xMax + g.x, y0: box1.yMin - g.y, y1: box1.yMax - g.y }; });
      marks.forEach((m) => { if (!/\p{M}/u.test(String.fromCodePoint(m.cp)) || isOver(m.cp)) return; const off = [0x31B, 0x328, 0x327, 0x315, 0x358].includes(m.cp) ? 0 : Math.abs((m.x0 + m.x1 - b.x0 - b.x1) / 2); if (off > 40 || m.x1 < b.x0 || m.x0 > b.x1 || (isBelow(m.cp) ? m.y0 > 0 : m.cp !== 0x31B && m.y1 < 500)) wrong.push(`${s} ${m.cp.toString(16)} ${JSON.stringify(m)}`); }); });
    expect(wrong).toEqual([]);
    const bare = await shaper({ ...p, anchors: [] }); const [b, m] = bare('ɛ̃'); expect(m.x + 0).toBe(p.glyphs[b.id].advance); // (without places the mark stands behind its letter, as it was drawn)
    const res = makeSequenceLetters(p, all.join(' ')); expect(res.missing).toEqual([]); const now = await shaper(res.project); expect(all.filter(s => now(s).length !== 1)).toEqual([]);
  }, 60000);
});

// A letter with three marks or more and no code, typed before its parts are drawn: made too, and filled in by the drawings.
import { beforeAll, expect, it } from 'vitest';
import * as opentype from 'opentype.js';
import { METRIC_PRESETS, createFont } from '../src/fontlab/engine/newFont.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { renameGlyph, setOutline } from '../src/fontlab/engine/edits.js';
import { resolveContours } from '../src/fontlab/engine/project.js';
import { exactBounds } from '../src/fontlab/engine/outline.js';
import { followBuilt } from '../src/fontlab/engine/families.js';
import { isBelow } from '../src/fontlab/engine/accentSpots.js';
import { makeSequenceLetters, noCodeLetters } from '../src/fontlab/engine/sequenceLetters.js';

beforeAll(() => loadPathOps());
const box = (x0, y0, x1, y1) => [[x0, y0], [x0, y1], [x1, y1], [x1, y0]].map(([x, y]) => ({ x, y, on: true }));
const TEXT = ['ɛ̣̃́', 'ɔ̱̤́', 'ṹ̯̂'];
const marks = [...new Set(TEXT.join('').normalize('NFD'))]; const cps = [...new Set([...marks, ...TEXT.flatMap(t => [...t.normalize('NFC')])])].map(c => c.codePointAt(0));
const empty = () => createFont({ family: 'Q', upm: 1000, metrics: METRIC_PRESETS.latin, cps, opentype, parseCff: b => opentype.parse(b) });
const shapeOf = (cp) => (/\p{M}/u.test(String.fromCodePoint(cp)) ? box(-160, isBelow(cp) ? -160 : 560, -60, isBelow(cp) ? -80 : 640) : box(60, 0, 400, 500));
const draw = (p, follow) => p.glyphs.reduce((q, g, i) => { const cp = g.unicodes[0]; if (cp === undefined || cp === 0x20 || !cps.includes(cp)) return q; const next = setOutline(q, i, { contours: [shapeOf(cp)] }); return follow ? followBuilt(q, next) : next; }, p);
const boxesOf = (p, gid) => p.glyphs[gid].components.slice(1).map(c => { const b = exactBounds(resolveContours(p, c.glyph)); return { below: isBelow(p.glyphs[c.glyph].unicodes[0]), lo: b.yMin + c.dy, hi: b.yMax + c.dy, x: (b.xMin + b.xMax) / 2 + c.dx }; });

it('each is made empty, and its marks stand over and under it without touching once all is drawn', async () => {
  const list = noCodeLetters(TEXT.join(' ')); const { project, made, missing } = makeSequenceLetters(await empty(), list, { wait: true }); expect(missing).toEqual([]); expect(made.map(x => x.text)).toEqual(TEXT.map(t => t.normalize('NFC')));
  const q = draw(project, true);
  made.forEach(({ text, gid }) => {
    const all = boxesOf(q, gid); expect([text, all.length]).toEqual([text, q.rules.find(r => r.output === q.glyphs[gid].name).input.length - 1]);
    all.forEach(m => { expect(Math.abs(m.x - 230)).toBeLessThan(20); if (m.below) expect(m.hi).toBeLessThan(0); else expect(m.lo).toBeGreaterThan(500); });
    all.forEach((m, i) => all.slice(i + 1).forEach(o => expect([text, m.hi < o.lo || o.hi < m.lo]).toEqual([text, true])));
  });
});
it('it follows its third mark when that is drawn anew, and when that gets another name', async () => {
  const { project, made } = makeSequenceLetters(await empty(), noCodeLetters(TEXT[0]), { wait: true }); let q = draw(project, true); const { gid } = made[0]; const at = q.glyphs.findIndex(g => g.unicodes[0] === 0x301);
  q = renameGlyph(q, at, 'sharp'); const next = setOutline(q, at, { contours: [box(-260, 560, -60, 700)] }); const now = followBuilt(q, next); const acute = boxesOf(now, gid).find((_, i) => now.glyphs[gid].components[i + 1].glyph === at); expect(Math.abs(acute.x - 230)).toBeLessThan(20); expect(acute.hi - acute.lo).toBe(140);
});

// Arabic joins (H4-007, H4-008): begun as thick as the pen and on the line; forms that wait for a drawing are not judged.
import { describe, it, expect, beforeAll } from 'vitest';
import * as opentype from 'opentype.js';
import { createFont, METRIC_PRESETS } from '../src/fontlab/engine/newFont.js';
import { exactBounds } from '../src/fontlab/engine/outline.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { addPiece, strokePiece } from '../src/fontlab/engine/live.js';
import { brushById } from '../src/fontlab/engine/brushSet.js';
import { makeJoiningForms, startForms } from '../src/fontlab/engine/joining.js';
import { checkJoins, joinFor, makeKashida } from '../src/fontlab/engine/joins.js';

beforeAll(() => loadPathOps());
const curve = (pts) => { const out = []; for (let i = 0; i < pts.length - 1; i++) { const p = [pts[Math.max(0, i - 1)], pts[i], pts[i + 1], pts[Math.min(pts.length - 1, i + 2)]]; for (let k = 0; k < 12; k++) { const t = k / 12; const f = (j) => 0.5 * (2 * p[1][j] + (p[2][j] - p[0][j]) * t + (2 * p[0][j] - 5 * p[1][j] + 4 * p[2][j] - p[3][j]) * t * t + (3 * p[1][j] - p[0][j] - 3 * p[2][j] + p[3][j]) * t * t * t); out.push([f(0), f(1)]); } } return [...out, pts.at(-1)]; };
/** The letters as a hand writes them with the reed: ب س ن ع ك, right to left. */
const HAND = {
  0x628: [640, [[600, 220], [590, 60], [500, 35], [250, 30], [90, 50], [60, 200]], [[330, -120], [350, -125]]],
  0x633: [900, [[860, 230], [840, 50], [760, 40], [720, 220], [700, 50], [620, 40], [570, 220], [560, 0], [470, -170], [260, -190], [90, -80], [60, 110]]],
  0x646: [560, [[500, 220], [490, 0], [400, -160], [220, -180], [80, -60], [60, 130]], [[280, 230], [300, 225]]],
  0x639: [560, [[430, 360], [280, 380], [180, 280], [300, 220], [440, 230], [220, 140], [90, -60], [180, -240], [480, -250]]],
  0x643: [660, [[580, 640], [590, 90], [500, 35], [240, 30], [90, 60], [60, 190]]],
};
const font = async (extra = [0x62D, 0x641, 0x645, 0x647, 0x64A]) => { let p = await createFont({ family: 'A', upm: 1000, metrics: METRIC_PRESETS.latin, cps: [...Object.keys(HAND).map(Number), ...extra], opentype, parseCff: b => opentype.parse(b) }); Object.entries(HAND).forEach(([cp, [adv, ...lines]]) => { const i = p.glyphs.findIndex(g => g.unicodes.includes(+cp)); lines.forEach((l) => { p = addPiece(p, i, strokePiece({ line: curve(l).map(([x, y], k) => ({ x, y, t: k * 8 })), size: 80, brush: brushById('reed') })); }); const glyphs = p.glyphs.slice(); glyphs[i] = { ...glyphs[i], advance: adv }; p = { ...p, glyphs }; }); return p; };

describe('joins of Arabic written with the Qalam', () => {
  it('are proposed as thick as its level stroke, standing on the line, also with every form still a copy', async () => {
    const p = await font(); const copies = makeJoiningForms(p, [...Object.keys(HAND).map(Number), 0x62D]).project;
    for (const q of [p, copies]) { const j = joinFor(q); expect(j.thick).toBeGreaterThan(40); expect(j.thick).toBeLessThanOrEqual(82); expect(j.height).toBeGreaterThan(0); expect(j.height).toBeLessThan(75); }
  });
  it('a kashida made before any form is drawn is as thick as the pen too', async () => { const p = await font(); const q = makeKashida(makeJoiningForms(p, Object.keys(HAND).map(Number)).project).project; const g = q.glyphs.find(x => x.unicodes.includes(0x640)); const b = exactBounds(g.contours); expect(b.yMax - b.yMin).toBeGreaterThan(40); expect(b.yMax - b.yMin).toBeLessThan(90); });
  it('the first form of ع is its head in one piece, not loose slices', async () => { const p = await font(); const { project: q } = startForms(p, [0x639], { ...joinFor(p), keep: 0.5 }); const i = p.glyphs.findIndex(g => g.unicodes.includes(0x639)); for (const f of ['init', 'medi']) { const g = q.glyphs.find(x => x.name === `${p.glyphs[i].name}.${f}`); const b = g.contours.map(c => exactBounds([c])); const big = b.reduce((m, x) => (x.xMax - x.xMin > m.xMax - m.xMin ? x : m)); expect(b.every(x => x.xMin >= big.xMin && x.xMax <= big.xMax && x.yMin >= big.yMin && x.yMax <= big.yMax)).toBe(true); expect(big.yMin).toBeGreaterThan(-60); expect(big.yMax).toBeGreaterThan(380); } });
  it('one letter that goes below the line does not pull the join down', async () => { const p = await font(); const only = p.glyphs.findIndex(g => g.unicodes.includes(0x646)); const j = joinFor(p, [only]); expect(j.height).toBeGreaterThan(0); expect(j.height).toBeLessThan(60); });
  it('forms begun from the letters meet; copies are counted as waiting and not judged', async () => {
    const p = await font(); const cps = Object.keys(HAND).map(Number); const copies = makeJoiningForms(p, [...cps, 0x62D]).project; const before = checkJoins(copies, 'joined'); expect(before.rows).toEqual([]); expect(before.checked).toBe(0); expect(before.waiting).toBe(18);
    const j = joinFor(copies); const { project: q, made } = startForms(copies, cps, { ...j, keep: 0.5 }); expect(made).toBe(15); const res = checkJoins(q, 'joined'); expect(res.waiting).toBe(3); expect(res.checked).toBe(20); expect(res.rows.length).toBeLessThanOrEqual(3); expect(Math.abs(res.usual.thick - j.thick)).toBeLessThanOrEqual(3); expect(joinFor(q)).toEqual({ thick: Math.round(res.usual.thick), height: Math.round(res.usual.mid) });
  });
});

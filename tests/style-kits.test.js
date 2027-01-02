// Every style of every script that has kits can be drawn: a kit is there, what it names exists, and its main pen paints strokes as thick
// and as thin as the letters of the style's model.
import { beforeAll, describe, expect, it } from 'vitest';
import KITS from '../src/data/styleKits';
import { ALIGN, TYPES } from '../src/fontlab/engine/fontTypes';
import { kitOf } from '../src/fontlab/engine/styleKits';
import { cleanRecord } from '../src/fontlab/engine/brushSet';
import { paintStroke, strokeCover } from '../src/fontlab/engine/brushes';
import { loadPathOps } from '../src/fontlab/engine/pathops';
import { DESIGN_BY_ID } from '../src/fontlab/engine/designs';
import { thicknessMap } from '../src/fontlab/engine/stems';
import { exactBounds } from '../src/fontlab/engine/outline';
import HEIGHTS from '../src/data/modelHeights.json';
import { TOOLS } from '../src/studio/tools';
import { modelLetter } from './modelLetters';

const line = (x0, y0, x1, y1) => Array.from({ length: 31 }, (_, i) => ({ x: x0 + ((x1 - x0) * i) / 30, y: y0 + ((y1 - y0) * i) / 30 }));
/** How thick a brush paints a straight stroke, in thousandths of the em: what stands in the middle half of it, measured across. */
const thick = (step, dx, dy) => {
  const L = 900; const bare = cleanRecord({ ...step.brush, serif: null, worn: null }); const cs = paintStroke(line(0, 0, dx * L, dy * L), step.size * 1000, bare, {}); if (!cs.length) return 0;
  const ws = thicknessMap(cs, 10).rays.filter((q) => { const s = q.x * dx + q.y * dy; return s > L * 0.3 && s < L * 0.7 && Math.abs(q.nx * dx + q.ny * dy) < 0.2; }).map(q => q.w).sort((a, b) => a - b); return ws.length ? ws[ws.length >> 1] : 0;
};
const SMALL = { Latn: 'hl' }; const LETTERS = { Latn: 'nhHIEo' }; const ROUND = { Latn: 'o' }; // stems and level strokes; the round letter whose thinnest places show how the pen is held
const modelOf = (type) => (typeof type.model === 'string' ? type.model : type.model && Object.values(type.model)[0]);
const apart = (a, b) => { const d = ((((a - b) % 180) + 180) % 180); return Math.min(d, 180 - d); };
// Bounds: a fifth of a stem is what the weights of one letter to the next differ by in the models themselves (small letters and capitals); a level
// stroke a quarter, and never closer than 20 units, as hairlines are measured with the bars beside them; the axis 20 degrees, the half of the
// way from a book hand (20) to a broken one (40 and over). Where a model is not written with one pen, its number says nothing of the pen:
const APART = { Latn: {
  modern: { up: 1 }, // the median falls on the sides of its thin legs; the stem itself is 110
  gothic: { level: 1 }, // its level strokes are only the hairline bars, which the second pen draws
  wood: { up: 1, axis: 1 }, // each stem is two halves with a white line between them, the pen paints the whole
  brushscript: { up: 1 }, // each stroke swells from 65 to 110 and leans: no one number is its stem
  deco: { level: 1 }, // the level strokes are the thin lines of the second pen
} };
/** The uprights and the level strokes of a style's model, in thousandths of the em: the middle values. */
const ofModel = async (key, script) => {
  const up = []; const level = []; for (const ch of LETTERS[script]) { const cs = await modelLetter(key, ch); if (!cs) continue; thicknessMap(cs, 8).rays.forEach((q) => { if (q.w > 420) return; if (Math.abs(q.nx) > 0.98 && SMALL[script].includes(ch)) up.push(q.w); if (Math.abs(q.ny) > 0.98) level.push(q.w); }); }
  const mid = (l) => { l.sort((a, b) => a - b); return l.length ? l[l.length >> 1] : null; };
  const o = await modelLetter(key, ROUND[script]); let axis = null; if (o) { const rays = thicknessMap(o, 4).rays.filter(q => q.w < 420).sort((a, b) => a.w - b.w); const few = rays.slice(0, Math.max(3, Math.round(rays.length * 0.08))); if (few.length && few[0].w < rays[Math.floor(rays.length * 0.9)].w * 0.6) { let x = 0; let y = 0; few.forEach((q) => { const a = 2 * Math.atan2(q.nx, -q.ny); x += Math.cos(a); y += Math.sin(a); }); axis = Math.round((Math.atan2(y, x) * 90) / Math.PI); } }
  return { up: mid(up), level: mid(level), axis };
};

beforeAll(() => loadPathOps());
describe('a kit for every style', () => {
  Object.keys(KITS).forEach((script) => (TYPES[script] || []).forEach((type) => it(`${script} ${type.id}`, async () => {
    const kit = kitOf(script, type.id); expect(kit.length, 'no kit').toBeGreaterThan(0); expect(new Set(kit.map(s => s.id)).size).toBe(kit.length);
    kit.forEach((s) => {
      expect(s.name && s.for, s.id).toBeTruthy(); expect([s.brush, s.tool, s.design].filter(Boolean).length, s.id).toBe(1);
      if (s.tool) expect(TOOLS.some(t => t.id === s.tool.id), `no tool ${s.tool.id}`).toBe(true);
      if (s.design) { const d = DESIGN_BY_ID[s.design]; expect(d, `no design ${s.design}`).toBeTruthy(); Object.entries(s.set).forEach(([k, v]) => { const c = (d.controls || []).find(x => x.key === k); expect(c, `${s.design} has no ${k}`).toBeTruthy(); if (typeof v === 'number') { expect(v).toBeGreaterThanOrEqual(c.min); expect(v).toBeLessThanOrEqual(c.max); } else expect(c.options.map(o => o[0])).toContain(v); }); }
      if (s.brush) { const at = line(200, 600, 200, 0); const size = s.size * 1000; expect(cleanRecord(s.brush)).toEqual(s.brush); const cs = paintStroke(s.brush.filled ? [...at, { x: 20, y: 300 }] : at, size, s.brush, {}); expect(cs.length, `${s.id} paints nothing`).toBeGreaterThan(0); expect(strokeCover(at, size, s.brush).length).toBeGreaterThan(0); }
    });
    const main = kit.find(s => s.brush); if (!main || main.brush.filled || (main.brush.nib.tines || 1) > 1) return;
    const key = modelOf(type); if (!key) return; const no = APART[script]?.[type.id] || {};
    const want = await ofModel(key, script); const up = thick(main, 0, -1); const level = thick(main, 1, 0); if (process.env.SAY) console.log(script, type.id, 'model', Math.round(want.up), Math.round(want.level), want.axis, 'kit', Math.round(up), Math.round(level), main.brush.nib.angle);
    if (!no.up) expect(Math.abs(up - want.up), `upright strokes: ${up} for ${want.up}`).toBeLessThanOrEqual(Math.max(14, want.up * 0.2));
    if (!no.level) expect(Math.abs(level - want.level), `level strokes: ${level} for ${want.level}`).toBeLessThanOrEqual(Math.max(20, want.level * 0.25));
    if (!no.axis && want.axis !== null && main.brush.nib.thinness < 0.7) expect(apart(main.brush.nib.angle, want.axis), `axis: ${main.brush.nib.angle} for ${want.axis}`).toBeLessThanOrEqual(20);
  })));
});

describe('the heights of the models', () => it('are those the kits are fitted by', async () => {
  for (const script of Object.keys(KITS)) { for (const type of TYPES[script]) { const key = modelOf(type); const both = HEIGHTS[script]?.[type.id] || []; for (let k = 0; key && k < both.length; k++) { const cs = await modelLetter(key, (ALIGN[script] || ALIGN.Latn)[k][0]); expect(Math.abs(exactBounds(cs).yMax / 1000 - both[k]), type.id).toBeLessThan(0.003); } } }
}));

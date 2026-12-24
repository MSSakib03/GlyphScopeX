import { beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import * as opentype from 'opentype.js';
import { drawnShape } from '../src/studio/commands.js';
import { undrawnChars } from '../src/studio/exportTools.js';
import { needsDrawing } from '../src/fontlab/engine/drawn.js';
import { drawGroups } from '../src/studio/drawingOrder.js';
import { conjunctsToMake } from '../src/studio/scriptTools.js';
import { posterLetters } from '../src/studio/poster.js';
import { runInMasters } from '../src/studio/masterTools.js';
import { saveFault } from '../src/studio/useProjectDoc.js';
import { columnPieces } from '../src/studio/columnPieces.js';
import { addMaster, setMasterGlyph } from '../src/fontlab/engine/masters.js';
import { setOutline } from '../src/fontlab/engine/edits.js';
import { makeClusterForms } from '../src/fontlab/engine/conjuncts.js';
import { makeConjuncts } from '../src/fontlab/engine/conjunctBuilder.js';
import { METRIC_PRESETS, createFont } from '../src/fontlab/engine/newFont.js';
import { compileProject, openProject } from '../src/fontlab/engine/project.js';
import * as H from '../src/utils/hb.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { asLines, pointInPolygon, reverseContour, signedArea } from '../src/fontlab/engine/outline.js';

const box = (x, y, w, h) => [{ x, y, on: true }, { x, y: y + h, on: true }, { x: x + w, y: y + h, on: true }, { x: x + w, y, on: true }]; // clockwise
const winding = (cs, x, y) => cs.reduce((n, c) => { const l = asLines(c); return n + (pointInPolygon(x, y, l) ? Math.sign(signedArea(l)) : 0); }, 0);

const parseCff = (b) => opentype.parse(b);
const buf = (f) => { const b = fs.readFileSync(f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
const font = async (chars, extra = {}) => { // every letter a box
  const p = await createFont({ family: 'T', metrics: METRIC_PRESETS.latin, cps: [...chars].map(c => c.codePointAt(0)), opentype });
  return { ...p, ...extra, glyphs: p.glyphs.map((g, i) => (i && g.unicodes[0] > 0x20 && g.unicodes[0] !== 0xA0 && g.unicodes[0] !== 0x25CC ? { ...g, contours: [box(50, 0, 400, 500)], advance: 500, edited: true } : g)) };
};
const at = (p, ch) => p.glyphs.findIndex(g => g.unicodes.includes(ch.codePointAt(0)));
const bare = (p, i, more = {}) => ({ ...p, glyphs: p.glyphs.map((g, k) => (k === i ? { ...g, contours: [], edited: false, ...more } : g)) });

describe('what is not drawn yet (3029, 3030)', () => {
  it('is not the space of a symbol font', async () => {
    const p = bare(await font('\uF020\uF041'), 1); expect(p.glyphs[1].unicodes).toEqual([0x20]);
    const i = at(p, '\uF020'); const q = bare(p, i);
    expect(undrawnChars(q)).toEqual([i]); expect(undrawnChars({ ...q, cmapOptions: { symbol: true } })).toEqual([]);
  });
  it('is not what came empty in an opened font, until it is changed', async () => {
    const p = await font('ab'); const b = at(p, 'b'); const q = { ...bare(p, b), opened: true };
    expect(undrawnChars(q)).toEqual([]); expect(needsDrawing(q.glyphs[b], q)).toBe(false);
    expect(drawGroups(q).flatMap(x => x.glyphs).every(x => x.drawn)).toBe(true);
    expect(undrawnChars({ ...bare(p, b, { edited: true }), opened: true })).toEqual([b]);
  });
  it('is not a glyph with a picture in SVG, sbix or CBLC', async () => {
    const p = await font('abcd'); const [a, b, c, d] = [...'abcd'].map(x => at(p, x));
    const q = [a, b, c, d].reduce((acc, i) => bare(acc, i, { edited: true }), p);
    const w = (n, fn) => { const v = new DataView(new ArrayBuffer(n)); fn(v); return new Uint8Array(v.buffer); };
    const svg = w(24, (v) => { v.setUint32(2, 10); v.setUint16(10, 1); v.setUint16(12, a); v.setUint16(14, a); });
    const n = p.glyphs.length; const sbix = w(12 + 4 + (n + 1) * 4, (v) => { v.setUint32(4, 1); v.setUint32(8, 12); for (let g = 0; g <= n; g++) v.setUint32(16 + g * 4, (n + 2) * 4 + (g > b ? 20 : 0)); });
    const cblc = w(8 + 48 + 8 + 20, (v) => { v.setUint32(4, 1); v.setUint32(8, 56); v.setUint32(16, 1); v.setUint16(56, c); v.setUint16(58, c); v.setUint32(60, 8); v.setUint16(64, 1); v.setUint32(72, 0); v.setUint32(76, 9); });
    expect(undrawnChars({ ...q, raw: { ...p.raw, 'SVG ': svg, sbix, CBLC: cblc } })).toEqual([d]);
    expect(undrawnChars({ ...q, raw: { ...p.raw, CBLC: new Uint8Array(6) } })).toEqual([a, b, c, d]);
  });
});

describe('conjuncts made all together (3001)', () => {
  it('leave alone those the drawn reph, ra-phala and ya-phala already join', async () => {
    let p = await font('কতযরপম\u09CD', {}); p = makeClusterForms(p, 'Beng', { essential: true }).project;
    const need = await conjunctsToMake(p, ['ক্র', 'র্ক', 'ক্য', 'ক্ত']);
    expect(need.texts).toEqual(['ক্ত']);
    expect(makeConjuncts(p, need.texts, { shaped: need.shaped }).gids.length).toBe(1);
  });
});

describe('the letters of a poster (3018)', () => {
  it('begin with the script of the font, which stays alone when there are too many', async () => {
    const p = await font('ABকখগ', { design: { settings: { scripts: ['Beng'] } } }); expect(posterLetters(p).join('')).toBe('কখগAB');
    const wide = await font(`${String.fromCodePoint(...Array.from({ length: 230 }, (_, i) => 0x1E00 + i))}কখগ`, { design: { settings: { scripts: ['Beng'] } } });
    expect(posterLetters(wide).join('')).toBe('কখগ');
  });
});

describe('actions and the other masters (3032)', () => {
  const bold = async () => addMaster(await font('HO'), { name: 'Bold', location: { wght: 700 }, source: null, axis: { tag: 'wght', name: 'Weight', default: 400 } }).project;
  const lean = (cs) => cs[0][1].x !== cs[0][0].x;
  it('are done in every master on every glyph, or in none', async () => {
    let p = await bold(); const [H, O] = [at(p, 'H'), at(p, 'O')];
    // O has a round shape: nothing there to round, so its points stay as many
    const round = [[[0, 250, true], [0, 500], [250, 500, true], [500, 500], [500, 250, true], [500, 0], [250, 0, true], [0, 0]].map(([x, y, on]) => ({ x, y, on: !!on }))];
    p = setMasterGlyph(setOutline(p, O, { contours: round }), O, 'Bold', { contours: round, advance: 500 });
    const slant = { id: 'slant', settings: { angle: 10 } }; const res = runInMasters(p, [slant, { id: 'round', settings: { radius: 20 } }], [H, O]);
    expect(res.also).toEqual(['Bold']); expect(res.lost).toEqual([]);
    [H, O].forEach(i => expect(res.project.glyphs[i].meta.masters.Bold.contours).not.toEqual(p.glyphs[i].meta.masters.Bold.contours));
    const only = runInMasters(p, [slant], [H, O]); expect(only.not).toEqual(['Bold']); expect(lean(only.project.glyphs[H].contours)).toBe(true);
    [H, O].forEach(i => expect(only.project.glyphs[i].meta.masters.Bold).toEqual(p.glyphs[i].meta.masters.Bold));
  });
});

describe('saving on a full device (3019)', () => {
  it('says so in words', () => {
    expect(saveFault(Object.assign(new Error(''), { name: 'QuotaExceededError' }))).toMatch(/not enough storage/); expect(saveFault(new Error('x'))).toBe('x');
  });
});

const monbaiti = 'C:/Windows/Fonts/monbaiti.ttf';
describe('vertical text (3020)', () => {
  it.runIf(fs.existsSync(monbaiti))('keeps Mongolian words joined, and breaks at spaces', async () => {
    const hb = await H.getHarfBuzz(); const b = buf(monbaiti); const text = 'ᠮᠣᠩᠭᠣᠯ ᠪᠢᠴᠢᠭ';
    const got = columnPieces(H, hb, b, text, { fontSize: 40, features: '' });
    expect(got.length).toBe(2); expect(got.every(x => x.turned)).toBe(true);
    expect(got.flatMap(x => x.glyphs.map(g => g.id))).toEqual(H.layoutLine(hb, b, text, { fontSize: 40 }).glyphs.map(g => g.id));
    expect(got[0].height).toBeCloseTo(H.layoutLine(hb, b, text.slice(0, 7), { fontSize: 40 }).width, 1);
  });
  it('keeps other characters upright, one em after another', async () => {
    const hb = await H.getHarfBuzz(); const p = await font('日本'); const b = compileProject(p);
    const got = columnPieces(H, hb, b, '日本日', { fontSize: 40, features: '' }); const all = H.layoutColumn(hb, b, '日本日', { fontSize: 40 });
    expect(got.length).toBe(3); expect(got.some(x => x.turned)).toBe(false);
    let y = 0; got.forEach((x, i) => { expect(y + x.glyphs[0].y).toBeCloseTo(all.glyphs[i].y, 3); y += x.height; }); expect(y).toBeCloseTo(all.height, 3);
  });
});

describe('a hole where shapes lie over one another (3031)', () => {
  beforeAll(() => loadPathOps());
  const [a, b] = [box(0, 0, 300, 300), box(200, 0, 300, 300)];
  it('goes through all of them', () => {
    [box(220, 100, 60, 60), box(100, 100, 300, 60), reverseContour(box(100, 100, 300, 60))].forEach((c) => {
      const r = drawnShape([a, b, c], 2);
      expect(r.hole).toBe(true);
      [[230, 120], [270, 150]].forEach(([x, y]) => expect(winding(r.contours, x, y)).toBe(0));
      expect(winding(r.contours, 50, 50)).not.toBe(0); expect(winding(r.contours, 250, 50)).not.toBe(0);
      expect(asLines(r.contours[r.at]).map(q => q.x).sort((p, q) => p - q)[0]).toBe(asLines(c).map(q => q.x).sort((p, q) => p - q)[0]);
    });
  });
  it('leaves shapes elsewhere as they are, and a counter open', () => {
    const far = box(900, 0, 50, 50); const o = [box(0, 0, 300, 300), reverseContour(box(100, 100, 50, 50)), box(200, 0, 300, 300)];
    const r = drawnShape([far, ...o, box(220, 100, 40, 40)], 4);
    expect(r.contours[0]).toBe(far); expect(winding(r.contours, 120, 120)).toBe(0); expect(winding(r.contours, 230, 120)).toBe(0);
  });
});

import { describe, it, expect, beforeAll } from 'vitest';
import * as opentype from 'opentype.js';
import { makeTestFontBuffer } from './fixture.js';
import { openProject } from '../src/fontlab/engine/project.js';
import { setOutline } from '../src/fontlab/engine/edits.js';
import { setMeta, setSource, sourceOf } from '../src/fontlab/engine/source.js';
import { addMaster, masterAsProject } from '../src/fontlab/engine/masters.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { addPiece, drawPiece, livePieces, strokePiece } from '../src/fontlab/engine/live.js';
import { PLAIN } from '../src/fontlab/engine/brushes.js';
import { mirrorLine } from '../src/fontlab/engine/mirror.js';
import { newRuler, packRuler, readRulers } from '../src/fontlab/engine/rulers.js';
import { AIDS, lineFor, lineNote, nextTidy, readAids, strokeAgain, swapDrawn, withHandOf } from '../src/fontlab/engine/aids.js';
import { fingerAdd, fingerBack, fingerClose, fingerKnots, fingerMove, fingerPull, fingerStart, fingerTurn } from '../src/fontlab/engine/penTool.js';
import { editMaster } from '../src/studio/commands.js';
import { readGsx, writeGsx } from '../src/studio/gsxFile.js';
import { TOOLS } from '../src/studio/tools.js';
import { along, hand } from './aids-hand.js';

const parseCff = (b) => opentype.parse(b); const font = () => openProject(makeTestFontBuffer(), { parseCff });
const line = hand(along([100, 100], [500, 110]), { tremor: 1 }); const plain = (pts, shift, straighten) => ({ straight: false, pts, straighten });
const by = (aids, o = {}) => lineFor(line, { aids: { ...AIDS, ...aids }, width: 80, caught: { scale: 0.5 }, plain, ...o });

describe('which line a stroke is painted along', () => {
  it('is the hand’s own while nothing is switched on', () => {
    const got = by({}, { lifted: true }); expect(got.pts).toBe(line); expect(got.straighten).toBe(true); expect([got.on, got.tidy]).toEqual([undefined, undefined]);
  });
  it('is tidy only once the hand is lifted, and not with Shift', () => {
    expect(by({ tidy: 'exact' }).pts).toBe(line); expect(by({ tidy: 'exact' }, { lifted: true, shift: true }).tidy).toBe(undefined);
    const got = by({ tidy: 'exact' }, { lifted: true }); expect(got.tidy.kind).toBe('line'); expect(got.straight).toBe(true); expect(got.pts.length).toBe(2); expect(by({ tidy: 'gentle' }).straighten).toBe(false);
  });
  it('goes along a ruler before all else, unless the rulers are put away', () => {
    const rulers = [newRuler('straight', { x: 300, y: 112, upm: 1000 })];
    const got = by({ tidy: 'exact', steps: true }, { rulers, reach: 28, lifted: true }); expect(got.on).toBeTruthy(); expect(got.pts.every(p => Math.abs(p.y - 112) < 0.6)).toBe(true);
    expect(by({ rulers: false }, { rulers, reach: 28 }).pts).toBe(line); expect(by({}, { rulers, reach: 1 }).on).toBe(undefined);
    expect(lineNote(got)).toMatch(/^\d+ · /);
  });
  it('is straight in steps while it is drawn', () => { const { pts } = by({ steps: true }); expect(pts.length).toBe(2); expect(pts[1].y).toBeCloseTo(pts[0].y, 5); });
  it('keeps the pressure of the hand', () => { const got = withHandOf([{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 100, y: 0 }], [{ x: 0, y: 2, p: 0.2 }, { x: 100, y: 3, p: 0.8 }]); expect(got.map(p => Math.round(p.p * 10))).toEqual([2, 5, 8]); });
  it('reads the choices of this device, and none or nonsense as they begin', () => {
    expect(readAids(undefined)).toEqual(AIDS); expect(readAids({ tidy: 'very', hold: 3, side: 'outside', rulers: false })).toEqual({ ...AIDS, side: 'outside', rulers: false });
    expect(['off', 'gentle', 'exact'].map(nextTidy)).toEqual(['gentle', 'exact', 'off']);
  });
});

describe('strokes in the glyph', () => {
  beforeAll(() => loadPathOps());
  const piece = (pts, exact) => strokePiece({ line: pts, raw: pts, size: 60, brush: PLAIN, steadyBy: 0, tolerance: 1, exact });
  const paint = (p, gid, items) => items.reduce((q, it) => { const band = drawPiece(q, it); return addPiece(setOutline(q, gid, { contours: [...q.glyphs[gid].contours, ...band] }), gid, it, band); }, p);
  it('the tidy one takes the place of the hand’s, live, and what was there before stays', async () => {
    const p = paint(setOutline(await font(), 1, { contours: [], components: [] }), 1, [piece([{ x: 0, y: 600 }, { x: 400, y: 600 }])]);
    const rough = piece(line); const band = drawPiece(p, rough); const q = paint(p, 1, [rough]);
    const tidy = swapDrawn(q, 1, band, [rough.id], [piece([line[0], { ...line.at(-1), y: line[0].y }], true)]);
    expect(tidy.glyphs[1].contours.length).toBe(2); expect(livePieces(tidy.glyphs[1]).length).toBe(2); expect(livePieces(tidy.glyphs[1]).some(x => x.item.id === rough.id)).toBe(false);
    expect(tidy.glyphs[1].contours[0]).toEqual(p.glyphs[1].contours[0]); expect(swapDrawn(p, 1, band, [rough.id], [rough])).toBe(p);
  });
  it('the last stroke again is another one, with its middle where it was asked for', () => {
    const it0 = piece([{ x: 0, y: 0 }, { x: 100, y: 40 }]); const it1 = strokeAgain(it0, 500, 500); expect(it1.id).not.toBe(it0.id); expect([it1.line[0].slice(0, 2), it1.line.at(-1).slice(0, 2)]).toEqual([[450, 480], [550, 520]]);
  });
  it('a mirrored stroke goes into another master as outline, and leaves the first alone', async () => {
    const p = addMaster(setOutline(await font(), 1, { contours: [], components: [] }), { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', default: 400 } }).project;
    const items = mirrorLine([{ x: 50, y: 0 }, { x: 50, y: 400 }], { x: 300, y: null }, { reach: 5 }).map(l => piece(l.pts)); expect(items.length).toBe(2);
    const q = editMaster(p, 'Bold', m => paint(m, 1, items)).project; expect(masterAsProject(q, 'Bold').glyphs[1].contours.length).toBe(2); expect(q.glyphs[1].contours.length).toBe(0); expect(q.glyphs[1].meta?.live).toBe(undefined);
  });
  it('rulers and the mirror come back from a .gsx file, and a file without them opens as before', async () => {
    const p = await font(); const rulers = ['straight', 'arc', 'curve', 'lines'].map((s, i) => packRuler(newRuler(s, { x: i * 10, y: 5, upm: 1000 })));
    const open = (q) => readGsx(new File([writeGsx({ name: 'x', project: q })], 'x.gsx'), { parseCff }).then(r => r.project || r);
    const back = await open(setMeta(setSource(p, { settings: { rulers } }), [1], { mirror: { x: 0, y: null } }));
    expect(sourceOf(back).settings.rulers).toEqual(rulers); expect(readRulers(sourceOf(back).settings.rulers).length).toBe(4); expect(back.glyphs[1].meta.mirror.x).toBe(0);
    expect(readRulers(sourceOf(await open(p)).settings?.rulers)).toEqual([]);
  });
});

describe('the pen for fingers', () => {
  const draw = (...at) => at.slice(1).reduce((s, q) => fingerAdd(s.contours, s.pen, { x: q[0], y: q[1] }), fingerStart([], { x: at[0][0], y: at[0][1] }));
  it('sets points, and the curve goes through them', () => {
    const { contours, pen } = draw([0, 0], [0, 200], [200, 200]); expect(fingerKnots(contours[pen.ci]).map(k => [k.x, k.y])).toEqual([[0, 0], [0, 200], [200, 200]]); expect(contours[0].some(p => !p.on)).toBe(true);
    const closed = fingerClose(contours, pen); expect(closed[0].filter(p => p.on).length).toBe(3); expect(closed[0].at(-1).on).toBeFalsy();
  });
  it('corners all round make straight sides', () => {
    let s = draw([0, 0], [0, 200], [200, 200]); [0, 1, 2].forEach((i) => { s = fingerTurn(s.contours, s.pen, i, true); }); expect(fingerClose(s.contours, s.pen)[0].every(p => p.on)).toBe(true);
  });
  it('a handle dragged out stays when another point moves, and goes when its point is taken back', () => {
    let s = draw([0, 0], [0, 200], [200, 200]); s = fingerPull(s.contours, s.pen, 2, { x: 260, y: 150 }); s = fingerMove(s.contours, s.pen, 0, { x: -40, y: 0 });
    expect(s.pen.pulled).toEqual({ 2: [60, -50] }); expect(s.contours[0].at(-2)).toMatchObject({ x: 140, y: 250 }); expect(fingerBack(s.contours, s.pen).pen.pulled).toEqual({});
  });
  it('leaves no stray piece: one or two points go when it stops', () => { const { contours, pen } = draw([0, 0], [50, 50]); expect(fingerClose(contours, pen)).toEqual([]); const one = fingerStart([], { x: 1, y: 1 }); expect(fingerBack(one.contours, one.pen)).toEqual({ contours: [], pen: null }); });
});

it('no two tools share a key', () => { const keys = TOOLS.flatMap(x => [x.keys].flat().filter(Boolean)); expect(new Set(keys).size).toBe(keys.length); expect(TOOLS.find(x => x.id === 'ruler').keys).toBe('E'); });

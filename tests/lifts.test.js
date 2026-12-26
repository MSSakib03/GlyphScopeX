import { describe, it, expect, beforeAll, vi } from 'vitest';
import { createLifts } from '../src/studio/lifts.js';
import { drawnInto, drawnNeeds, drawnShape } from '../src/studio/commands.js';
import { editLayerLines } from '../src/studio/layerEdit.js';
import { addLayer, layersOf } from '../src/fontlab/engine/layers.js';
import { loadPathOps, pathKitParts, removeOverlaps, takePathKit } from '../src/fontlab/engine/pathops.js';
import { createShapes } from '../src/fontlab/engine/shapeWorker.js';
import { erase } from '../src/fontlab/engine/eraser.js';
import { swapDrawn } from '../src/fontlab/engine/aids.js';
import { addPiece, drawPiece, strokePiece } from '../src/fontlab/engine/live.js';
import { setOutline } from '../src/fontlab/engine/edits.js';
import { BRUSH_SET } from '../src/fontlab/engine/brushes.js';

const box = (x0, y0, x1, y1) => [{ x: x0, y: y0, on: true }, { x: x0, y: y1, on: true }, { x: x1, y: y1, on: true }, { x: x1, y: y0, on: true }]; // clockwise: ink
const tick = (ms = 0) => new Promise((go) => { setTimeout(go, ms); });
const glyph = (contours = [], meta) => ({ name: 'a', unicodes: [97], advance: 600, contours, components: [], ...(meta && { meta }) });
const proj = (...glyphs) => ({ upm: 1000, glyphs });

describe('What is let go lands in the order it was let go (lifts.js)', () => {
  it('a lift whose outline is there lands at once when nothing was let go before it', () => {
    const lifts = createLifts(); const seen = [];
    lifts.begin(1).land(() => seen.push('a'));
    expect(seen).toEqual(['a']); expect(lifts.pending()).toBe(0);
  });

  it('a later lift whose outline is ready first waits for the earlier one, in each letter by itself', () => {
    const lifts = createLifts(); const seen = [];
    const a = lifts.begin(1); const b = lifts.begin(1); const other = lifts.begin(2);
    b.land(() => seen.push('b')); expect(seen).toEqual([]); expect(lifts.pending(1)).toBe(2);
    other.land(() => seen.push('other')); expect(seen).toEqual(['other']); // (another letter does not wait)
    a.land(() => seen.push('a')); expect(seen).toEqual(['other', 'a', 'b']); expect(lifts.pending()).toBe(0);
  });

  it('a lift nothing comes of gives its place up, and one that fails does not stop the line', () => {
    const lifts = createLifts(); const seen = []; const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    const a = lifts.begin(1); const b = lifts.begin(1); const c = lifts.begin(1);
    c.land(() => seen.push('c')); b.land(() => { throw new Error('no'); }); a.drop();
    expect(seen).toEqual(['c']); expect(lifts.pending()).toBe(0); quiet.mockRestore();
  });

  it('a landing that asks again (a promise) is waited for before the next lands', async () => {
    const lifts = createLifts(); const seen = []; let done;
    lifts.begin(1).land(() => new Promise((go) => { done = () => { seen.push('a, asked again'); go(); }; }));
    lifts.begin(1).land(() => seen.push('b'));
    expect(seen).toEqual([]); expect(lifts.pending(1)).toBe(2);
    done(); await tick(); expect(seen).toEqual(['a, asked again', 'b']); expect(lifts.pending()).toBe(0);
  });

  it('Undo waits until nothing is on its way, and is done at once when nothing is', async () => {
    const lifts = createLifts(); const seen = [];
    lifts.after(() => seen.push('undo 0')); expect(seen).toEqual(['undo 0']);
    const a = lifts.begin(1); const b = lifts.begin(7);
    lifts.after(() => seen.push('undo')); expect(seen).toEqual(['undo 0']);
    a.land(() => seen.push('stroke')); expect(seen).toEqual(['undo 0', 'stroke']); // (another letter still waits for its outline)
    b.land(() => seen.push('rub')); expect(seen).toEqual(['undo 0', 'stroke', 'rub', 'undo']);
  });

  it('nothing lands while a drag holds the whole outline; it lands when the drag is over', () => {
    const lifts = createLifts(); const seen = []; let dragging = true; const free = lifts.hold(() => dragging);
    lifts.begin(1).land(() => seen.push('stroke')); lifts.after(() => seen.push('undo'));
    expect(seen).toEqual([]);
    dragging = false; lifts.go(); expect(seen).toEqual(['stroke', 'undo']);
    free(); dragging = true; lifts.begin(1).land(() => seen.push('next')); expect(seen).toEqual(['stroke', 'undo', 'next']); // (the canvas is gone: nothing holds)
  });

  it('a lift whose answer never comes gives up after a while, so Undo is never stuck', () => {
    let fire = null; const lifts = createLifts({ later: (fn) => { fire = fn; return 1; }, sooner: () => {} }); const seen = [];
    const a = lifts.begin(1); lifts.after(() => seen.push('undo'));
    fire(); expect(seen).toEqual(['undo']);
    a.land(() => seen.push('late')); expect(seen).toEqual(['undo']); // (what comes after that is not put into the letter)
  });
});

describe('A hole drawn where shapes lie on one another: the joining can be done elsewhere (commands.js)', () => {
  beforeAll(async () => { await loadPathOps(); });
  const two = [box(0, 0, 300, 300), box(200, 0, 500, 300)]; const hole = box(220, 100, 280, 200); // in the part both cover
  const lone = box(40, 100, 120, 200); // in the first only

  it('`drawnNeeds` names the shapes to join without joining them, and nothing where no join is needed', () => {
    expect(drawnNeeds([...two, hole], 2)).toEqual(two);
    expect(drawnNeeds([...two, lone], 2)).toBe(null);
    expect(drawnNeeds([...two, box(600, 0, 700, 100)], 2)).toBe(null); // on paper: ink
  });

  it('a shape drawn in ink is a hole, in a counter it is ink again, and far shapes are left out of the join', () => {
    const ring = [box(0, 0, 400, 400), [...box(100, 100, 300, 300)].reverse()]; const turn = (c) => Math.sign(c.reduce((a, p, i) => a + p.x * c[(i + 1) % c.length].y - c[(i + 1) % c.length].x * p.y, 0));
    const inInk = drawnShape([...ring, box(20, 150, 80, 250)], 2);
    expect(inInk.hole).toBe(true); expect(turn(inInk.contours[2])).toBe(-turn(ring[0]));
    const inCounter = drawnShape([...ring, box(150, 150, 250, 250)], 2);
    expect(inCounter.hole).toBe(false); expect(turn(inCounter.contours[2])).toBe(turn(ring[0]));
    const against = [...box(150, 150, 250, 250)].reverse(); // drawn the other way round: turned to ink
    expect(turn(drawnShape([...ring, against], 2).contours[2])).toBe(turn(ring[0]));
    const far = box(900, 900, 990, 990); const list = [...two, far, hole];
    expect(drawnNeeds(list, 3)).toEqual(two); expect(drawnNeeds(list, 3)).toEqual(two); // (asked twice: the same)
  });

  it('gives at once what `drawnShape` gives when nothing is to be joined', () => {
    const asked = vi.fn(); const got = drawnInto(two, [lone], asked);
    expect(typeof got.then).toBe('undefined'); expect(asked).not.toHaveBeenCalled();
    expect(got).toEqual(drawnShape([...two, lone], 2)); expect(got.hole).toBe(true);
  });

  it('asks for the join once and puts the hole through the joined shape, as `drawnShape` does on the page', async () => {
    const asked = vi.fn(list => Promise.resolve(removeOverlaps(list)));
    const got = await drawnInto(two, [hole], asked);
    expect(asked).toHaveBeenCalledTimes(1); expect(asked.mock.calls[0][0]).toEqual(two);
    const here = drawnShape([...two, hole], 2);
    expect(got).toEqual(here); expect(got.hole).toBe(true); expect(got.contours).toHaveLength(2); expect(got.at).toBe(1);
  });

  it('several shapes go in one after the other (the sides of a mirror), each on what the one before left', async () => {
    const asked = vi.fn(list => Promise.resolve(removeOverlaps(list)));
    const got = await drawnInto(two, [hole, lone], asked);
    const here = [hole, lone].reduce((acc, x) => drawnShape([...acc, x], acc.length).contours, two);
    expect(got.contours).toEqual(here); expect(asked).toHaveBeenCalledTimes(1); // (after the first hole the shapes are one: nothing more to join)
  });

  it('a join that fails leaves the shapes as they are; one that was stopped stops it all', async () => {
    const got = await drawnInto(two, [hole], () => Promise.reject(new Error('no tools')));
    expect(got).toEqual(drawnShape([...two, hole], 2, { join: () => null })); expect(got.contours).toHaveLength(3); expect(got.hole).toBe(false);
    const stopped = Object.assign(new Error('stopped'), { name: 'AbortError' });
    await expect(drawnInto(two, [hole], () => Promise.reject(stopped))).rejects.toBe(stopped);
  });
});

describe('The Eraser in the layer in hand (layerEdit.js `editLayerLines`)', () => {
  beforeAll(async () => { await loadPathOps(); });
  const rub = [{ x: 150, y: -50 }, { x: 150, y: 150 }];

  it('rubs in an ink layer and leaves the other layers as they are', () => {
    let g = glyph([box(0, 0, 300, 100)]); g = addLayer(g, { name: 'Top', contours: [box(0, 0, 300, 100)] }); const top = layersOf(g).find(l => l.name === 'Top');
    const q = editLayerLines(proj(g), 0, top.id, (cs, open) => { expect(open).toEqual([]); return erase(cs, rub, 40, { mode: 'area', open }); });
    const after = q.glyphs[0]; const [low, high] = layersOf(after).filter(l => l.kind === 'ink');
    expect(low.n).toBe(1); expect(high.n).toBe(2); expect(after.contours[0]).toBe(g.contours[0]);
  });

  it('a sketch keeps which of its lines are not closed: a line rubbed through is two lines', () => {
    const line = [{ x: 0, y: 50, on: true }, { x: 300, y: 50, on: true }];
    const g = addLayer(glyph([box(0, 0, 300, 100)]), { kind: 'sketch', contours: [box(0, 200, 100, 300), line], open: [1] }); const sk = layersOf(g).find(l => l.kind === 'sketch');
    expect(sk.open).toEqual([1]);
    const q = editLayerLines(proj(g), 0, sk.id, (cs, open) => erase(cs, rub, 40, { mode: 'area', open }));
    const now = layersOf(q.glyphs[0]).find(l => l.kind === 'sketch');
    expect(now.contours).toHaveLength(3); expect(now.open).toEqual([1, 2]); expect(now.contours[0]).toBe(sk.contours[0]);
    expect(q.glyphs[0].contours).toBe(g.contours); // the letter itself is not touched
    // whole shapes: the line goes, nothing is left open
    const whole = editLayerLines(proj(g), 0, sk.id, (cs, open) => erase(cs, rub, 40, { mode: 'stroke', open }));
    const left = layersOf(whole.glyphs[0]).find(l => l.kind === 'sketch'); expect(left.contours).toHaveLength(1); expect(left.open).toEqual([]);
  });

  it('nothing changes when nothing was touched, or the layer is locked', () => {
    const g = addLayer(glyph([box(0, 0, 300, 100)]), { kind: 'sketch', contours: [box(0, 200, 100, 300)] }); const sk = layersOf(g).find(l => l.kind === 'sketch'); const p = proj(g);
    expect(editLayerLines(p, 0, sk.id, (cs, open) => erase(cs, [{ x: 900, y: 900 }, { x: 950, y: 950 }], 40, { open }))).toBe(p);
    expect(editLayerLines(p, 0, sk.id, () => null)).toBe(p);
    const made = vi.fn(); const locked = proj(addLayer(glyph([]), { kind: 'sketch', contours: [box(0, 0, 9, 9)], lock: true }));
    expect(editLayerLines(locked, 0, layersOf(locked.glyphs[0]).find(l => l.kind === 'sketch').id, made)).toBe(locked); expect(made).not.toHaveBeenCalled();
  });
});

describe('The tidy line takes the place of the hand’s own with outlines made elsewhere (aids.js `swapDrawn`)', () => {
  beforeAll(async () => { await loadPathOps(); });
  it('gives the same letter with the outlines handed in as when it paints them itself', () => {
    const brush = BRUSH_SET.find(b => b.id === 'fineliner') || BRUSH_SET[0];
    const hand = strokePiece({ line: [{ x: 0, y: 0 }, { x: 150, y: 8 }, { x: 300, y: 0 }], size: 40, brush, steadyBy: 0, tolerance: 1.5 });
    const tidy = strokePiece({ line: [{ x: 0, y: 0 }, { x: 300, y: 0 }], size: 40, brush, steadyBy: 0, tolerance: 1, exact: true });
    const p0 = proj(glyph([])); const band = drawPiece(p0, hand); const p = addPiece(setOutline(p0, 0, { contours: band }), 0, hand, band);
    const self = swapDrawn(p, 0, band, [hand.id], [tidy]); const given = swapDrawn(p, 0, band, [hand.id], [tidy], [drawPiece(p, tidy)]);
    expect(given.glyphs[0].contours).toEqual(self.glyphs[0].contours); expect(given.glyphs[0].meta.live).toEqual(self.glyphs[0].meta.live);
    expect(given.glyphs[0].contours).not.toEqual(band);
  });
});

describe('The shape tools are in the build once: the page hands them to the worker', () => {
  it('the worker is sent { tools } when it is opened, before it is asked to load them itself', async () => {
    const sent = []; const w = { onmessage: null, onerror: null, postMessage: (m) => { sent.push(m); }, terminate() {} };
    const shapes = createShapes({ makeWorker: () => w, tools: () => Promise.resolve(['source', 'wasm']) });
    shapes.warm(); await tick();
    expect(sent).toEqual([{ tools: ['source', 'wasm'] }]);
    // tools that cannot be had on the page: the worker is told so, and says itself that it is unable
    const sent2 = []; const w2 = { onmessage: null, onerror: null, postMessage: (m) => { sent2.push(m); }, terminate() {} };
    createShapes({ makeWorker: () => w2, tools: () => Promise.reject(new Error('offline')) }).warm(); await tick();
    expect(sent2).toEqual([{ tools: null }]);
  });

  it('what was handed over is what the loader then uses', async () => {
    const parts = await pathKitParts(); expect(typeof parts[0]).toBe('string'); expect(typeof parts[1]).toBe('string');
    takePathKit(null); takePathKit(['only one']); expect(await pathKitParts()).toEqual(parts); // (nothing usable: as before)
    takePathKit(parts); expect(await pathKitParts()).toEqual(parts); await expect(loadPathOps()).resolves.toBeTruthy();
  });
});

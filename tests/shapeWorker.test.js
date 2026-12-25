import { describe, it, expect, beforeAll, vi } from 'vitest';
import { createShapes, strokeArgs } from '../src/fontlab/engine/shapeWorker.js';
import { JOBS, serveShapes, packContours, unpackContours, wireArgs, wireResult, unwire } from '../src/fontlab/engine/shapeJobs.js';
import { loadPathOps, removeOverlaps } from '../src/fontlab/engine/pathops.js';
import { BRUSHES, paintStroke } from '../src/fontlab/engine/brushes.js';
import { fitLine } from '../src/fontlab/engine/curveFit.js';
import { erase } from '../src/fontlab/engine/eraser.js';
import { drawPiece, strokePiece } from '../src/fontlab/engine/live.js';

const box = (x0, y0, x1, y1) => [{ x: x0, y: y0, on: true }, { x: x0, y: y1, on: true }, { x: x1, y: y1, on: true }, { x: x1, y: y0, on: true }];
const wave = (n = 60, dx = 0) => Array.from({ length: n }, (_, i) => ({ x: dx + i * 8, y: 100 + 60 * Math.sin(i / 7), t: i * 8 }));
const tick = (ms = 0) => new Promise((go) => { setTimeout(go, ms); });
const xy = (c) => c.map(p => [p.x, p.y]);

/** A worker that only notes what it is sent; the test answers by hand. */
const fakeWorker = () => {
  const w = { sent: [], ended: false, onmessage: null, onerror: null, postMessage(m, transfer) { if (w.ended) throw new Error('ended'); w.sent.push(m); w.transfers = (w.transfers || 0) + (transfer?.length || 0); }, terminate() { w.ended = true; } };
  w.say = (data) => w.onmessage?.({ data });
  w.jobs = () => w.sent.filter(m => m.job);
  return w;
};
/** A worker that really does the jobs, on this thread: what is sent is copied as a real one would copy it. */
const realWorker = ({ load = loadPathOps, packFrom } = {}) => {
  const inner = { onmessage: null, postMessage: (m, transfer = []) => { const data = structuredClone(m, { transfer }); setTimeout(() => outer.onmessage?.({ data }), 0); } };
  const outer = { onmessage: null, onerror: null, ended: false, posts: 0, postMessage: (m, transfer = []) => { outer.posts++; const data = structuredClone(m, { transfer }); setTimeout(() => { if (!outer.ended) inner.onmessage?.({ data }); }, 0); }, terminate: () => { outer.ended = true; } };
  serveShapes(inner, { load, packFrom });
  return outer;
};

describe('Shapes off the page: the queue (shapeWorker.js)', () => {
  beforeAll(async () => { await loadPathOps(); });

  it('answers come in the order they were asked for, whichever the worker has ready first', async () => {
    const w = fakeWorker(); const shapes = createShapes({ makeWorker: () => w });
    const got = [];
    const a = shapes.run('fitLine', { points: wave() }, { key: 7 }).then((v) => { got.push('a'); return v; });
    const b = shapes.run('fitLine', { points: wave() }, { key: 7 }).then((v) => { got.push('b'); return v; });
    const c = shapes.run('fitLine', { points: wave() }, { key: 7 }).then((v) => { got.push('c'); return v; });
    expect(w.jobs().map(m => m.id)).toEqual([1, 2, 3]); // all sent at once: the worker does them one after the other
    expect(shapes.pending(7)).toBe(3); expect(shapes.where()).toBe('starting');
    w.say({ ready: true }); expect(shapes.where()).toBe('worker');
    w.say({ id: 3, result: 'third' }); w.say({ id: 2, result: 'second' }); await tick();
    expect(got).toEqual([]); // the first is not there yet
    w.say({ id: 1, result: 'first' });
    expect(await Promise.all([a, b, c])).toEqual(['first', 'second', 'third']);
    expect(got).toEqual(['a', 'b', 'c']);
    await shapes.settled(7); expect(shapes.pending(7)).toBe(0); expect(shapes.pending()).toBe(0);
  });

  it('another glyph does not wait for this one', async () => {
    const w = fakeWorker(); const shapes = createShapes({ makeWorker: () => w }); w.say({ ready: true });
    const got = [];
    const a = shapes.run('fitLine', { points: wave() }, { key: 'A' }).then(() => got.push('A'));
    const b = shapes.run('fitLine', { points: wave() }, { key: 'B' }).then(() => got.push('B'));
    w.say({ id: 2, result: 1 }); await b; expect(got).toEqual(['B']);
    expect(shapes.pending('A')).toBe(1); expect(shapes.pending('B')).toBe(0);
    w.say({ id: 1, result: 1 }); await a; expect(got).toEqual(['B', 'A']);
  });

  it('an error of one job fails that job only, and the next still comes after it', async () => {
    const w = fakeWorker(); const shapes = createShapes({ makeWorker: () => w }); w.say({ ready: true });
    const a = shapes.run('removeOverlaps', { contours: [] }, { key: 1 }); const b = shapes.run('removeOverlaps', { contours: [] }, { key: 1 });
    w.say({ id: 2, result: [] }); w.say({ id: 1, error: 'These shapes could not be combined.' });
    await expect(a).rejects.toThrow('These shapes could not be combined.');
    expect(await b).toEqual([]);
    await expect(shapes.run('nothing', {})).rejects.toThrow('Unknown job');
  });

  it('a job that is stopped fails at once with an AbortError, the worker is told, and the others go on', async () => {
    const w = fakeWorker(); const shapes = createShapes({ makeWorker: () => w }); w.say({ ready: true });
    const stop = new AbortController();
    const a = shapes.run('fitLine', { points: wave() }, { key: 1 });
    const b = shapes.run('fitLine', { points: wave() }, { key: 1, signal: stop.signal });
    const c = shapes.run('fitLine', { points: wave() }, { key: 1 });
    stop.abort();
    await expect(b).rejects.toMatchObject({ name: 'AbortError' }); // though the first has not come yet
    expect(w.sent.filter(m => m.cancel !== undefined)).toEqual([{ cancel: 2 }]);
    w.say({ id: 2, result: 'too late' }); // the worker had begun it: its answer is dropped
    w.say({ id: 3, result: 'c' }); w.say({ id: 1, result: 'a' });
    expect(await Promise.all([a, c])).toEqual(['a', 'c']);
    expect(shapes.pending(1)).toBe(0);
    // stopped before it was asked: nothing is sent
    const sent = w.sent.length;
    await expect(shapes.run('fitLine', { points: wave() }, { signal: stop.signal })).rejects.toMatchObject({ name: 'AbortError' });
    expect(w.sent.length).toBe(sent);
  });

  it('stopped while its answer waits its turn: it fails and the answer is not given', async () => {
    const w = fakeWorker(); const shapes = createShapes({ makeWorker: () => w }); w.say({ ready: true });
    const stop = new AbortController(); let given = false;
    const a = shapes.run('fitLine', { points: wave() }, { key: 1 });
    const b = shapes.run('fitLine', { points: wave() }, { key: 1, signal: stop.signal }); b.then(() => { given = true; }, () => {});
    w.say({ id: 2, result: 'b' }); await tick(); stop.abort();
    await expect(b).rejects.toMatchObject({ name: 'AbortError' });
    w.say({ id: 1, result: 'a' }); expect(await a).toBe('a'); expect(given).toBe(false);
  });

  it('no worker to be had: the jobs are done on the page, with the same answers, in order', async () => {
    const points = wave(); const contours = [box(0, 0, 100, 100), box(50, 50, 150, 150)];
    for (const makeWorker of [null, () => { throw new Error('no workers here'); }]) {
      const shapes = createShapes({ makeWorker }); const got = [];
      const a = shapes.run('removeOverlaps', { contours }, { key: 1 }).then((v) => { got.push('a'); return v; });
      const b = shapes.run('fitLine', { points, tolerance: 2 }, { key: 1 }).then((v) => { got.push('b'); return v; });
      expect(await a).toEqual(removeOverlaps(contours)); expect(await b).toEqual(fitLine(points, 2));
      expect(got).toEqual(['a', 'b']); expect(shapes.where()).toBe('page');
    }
  });

  it('the worker says it cannot load the shape tools: what was asked is done on the page and no worker is tried again', async () => {
    const made = []; const shapes = createShapes({ makeWorker: () => { const w = fakeWorker(); made.push(w); return w; } });
    const points = wave(); const got = [];
    const a = shapes.run('fitLine', { points }, { key: 1 }).then((v) => { got.push('a'); return v; });
    const b = shapes.run('paintStroke', { points, size: 40, brush: BRUSHES[0] }, { key: 1 }).then((v) => { got.push('b'); return v; });
    made[0].say({ unable: true });
    expect(await a).toEqual(fitLine(points)); expect(await b).toEqual(paintStroke(points, 40, BRUSHES[0]));
    expect(got).toEqual(['a', 'b']); expect(made[0].ended).toBe(true);
    expect(await shapes.run('fitLine', { points })).toEqual(fitLine(points));
    expect(made).toHaveLength(1); expect(shapes.where()).toBe('page');
  });

  it('a worker that breaks before it is ready, or does not get ready in time, is given up for the page', async () => {
    const points = wave();
    const w1 = fakeWorker(); const s1 = createShapes({ makeWorker: () => w1 });
    const a = s1.run('fitLine', { points }); w1.onerror({ preventDefault() {}, message: 'no module workers' });
    expect(await a).toEqual(fitLine(points)); expect(s1.where()).toBe('page'); expect(w1.ended).toBe(true);

    vi.useFakeTimers();
    try {
      const w2 = fakeWorker(); const s2 = createShapes({ makeWorker: () => w2, startWait: 500 });
      const b = s2.run('fitLine', { points }); let done = false; b.then(() => { done = true; });
      await vi.advanceTimersByTimeAsync(400); expect(done).toBe(false); expect(s2.where()).toBe('starting');
      await vi.advanceTimersByTimeAsync(200);
      expect(await b).toEqual(fitLine(points)); expect(s2.where()).toBe('page'); expect(w2.ended).toBe(true);
      // one that got ready in time is not given up later
      const w3 = fakeWorker(); const s3 = createShapes({ makeWorker: () => w3, startWait: 500 });
      const c = s3.run('fitLine', { points }); w3.say({ ready: true }); await vi.advanceTimersByTimeAsync(2000);
      expect(s3.where()).toBe('worker'); w3.say({ id: 1, result: 'c' }); expect(await c).toBe('c');
    } finally { vi.useRealTimers(); }
  });

  it('a worker that breaks in the middle: what it had not answered is done on the page; a new one is tried once', async () => {
    const made = []; const shapes = createShapes({ makeWorker: () => { const w = fakeWorker(); made.push(w); return w; } });
    const points = wave(); const got = [];
    const a = shapes.run('fitLine', { points }, { key: 1 }).then((v) => { got.push('a'); return v; });
    const b = shapes.run('fitLine', { points, tolerance: 3 }, { key: 1 }).then((v) => { got.push('b'); return v; });
    made[0].say({ ready: true }); made[0].say({ id: 1, result: 'from the worker' });
    made[0].onerror({ message: 'out of memory' });
    expect(await a).toBe('from the worker'); expect(await b).toEqual(fitLine(points, 3)); expect(got).toEqual(['a', 'b']);
    expect(shapes.where()).toBe('idle');
    const c = shapes.run('fitLine', { points }); expect(made).toHaveLength(2);
    made[1].say({ ready: true }); made[1].onerror({ message: 'again' });
    expect(await c).toEqual(fitLine(points)); expect(shapes.where()).toBe('page');
  });

  it('something that cannot be sent (a function) is done on the page, and the worker is kept', async () => {
    const w = realWorker(); const shapes = createShapes({ makeWorker: () => w });
    const points = wave();
    expect(await shapes.run('fitLine', { points, note: () => 1 })).toEqual(fitLine(points));
    await tick(5); expect(shapes.where()).toBe('worker'); expect(w.ended).toBe(false);
  });
});

describe('Shapes off the page: the jobs and what is sent (shapeJobs.js)', () => {
  beforeAll(async () => { await loadPathOps(); });

  it('the worker gives what the page gives: a brush stroke, a pattern of a glyph, joined shapes, a fitted line', async () => {
    const worker = createShapes({ makeWorker: () => realWorker() }); const page = createShapes({ makeWorker: null });
    const points = wave(300); const glyph = [box(0, 0, 60, 60)];
    const asks = [
      ['paintStroke', { points, size: 40, brush: BRUSHES[0], steadyBy: 12, tolerance: 1.2 }],
      ['paintStroke', { points, raw: points, size: 60, brush: BRUSHES[3], steadyBy: 0 }],
      ['paintStroke', { points, size: 50, brush: { ...BRUSHES[0], motif: 'glyph:star', gap: 10 }, shapes: { star: glyph } }],
      ['removeOverlaps', { contours: [box(0, 0, 100, 100), box(50, 50, 150, 150)] }],
      ['combine', { a: [box(0, 0, 100, 100)], b: [box(50, 50, 150, 150)], op: 'difference' }],
      ['fitLine', { points, tolerance: 2 }],
      ['fitFreehand', { points: Array.from({ length: 80 }, (_, i) => ({ x: 200 + 150 * Math.cos(i / 80 * 6.283), y: 200 + 100 * Math.sin(i / 80 * 6.283) })), tolerance: 4 }],
      ['refit', { contours: paintStroke(points, 40, BRUSHES[0]), tolerance: 3, always: true }],
    ];
    for (const [job, args] of asks) {
      const [a, b] = await Promise.all([worker.run(job, args, { key: 1 }), page.run(job, args, { key: 1 })]);
      expect(a, job).toEqual(b); expect(a, job).toEqual(JOBS[job].run(args));
      expect(a === null || a.length > 0, job).toBe(true);
    }
    expect(worker.where()).toBe('worker'); expect(page.where()).toBe('page');
    // the brush's own answer, straight from brushes.js
    expect(await worker.run('paintStroke', asks[0][1])).toEqual(paintStroke(points, 40, BRUSHES[0], { steadyBy: 12, tolerance: 1.2 }));
  });

  it('a stroke kept beside the outline is asked for as drawPiece paints it', async () => {
    const worker = createShapes({ makeWorker: () => realWorker() });
    const item = strokePiece({ line: wave(120), raw: wave(120), size: 44, brush: BRUSHES[0], steadyBy: 9, tolerance: 1.2 });
    const project = { glyphs: [{ name: 'star', contours: [box(0, 0, 60, 60)] }] };
    expect(await worker.paint(item)).toEqual(drawPiece(project, item));
    const patterned = strokePiece({ line: wave(120), size: 44, brush: { ...BRUSHES[0], motif: 'glyph:star', gap: 0 } });
    const shapeOf = (name) => project.glyphs.find(g => g.name === name)?.contours || [];
    expect(strokeArgs(patterned, shapeOf).shapes).toEqual({ star: project.glyphs[0].contours });
    expect(strokeArgs(item, shapeOf).shapes).toBeUndefined();
    expect(await worker.paint(patterned, shapeOf)).toEqual(drawPiece(project, patterned));
  });

  it('a job that throws in the worker fails with the same words as on the page', async () => {
    const worker = createShapes({ makeWorker: () => realWorker() }); const page = createShapes({ makeWorker: null });
    const bad = ['combine', { a: [box(0, 0, 10, 10)], b: [box(0, 0, 10, 10)], op: 'divide' }];
    await expect(worker.run(...bad)).rejects.toThrow('Unknown operation divide');
    await expect(page.run(...bad)).rejects.toThrow('Unknown operation divide');
    expect(await worker.run('fitLine', { points: wave() })).toEqual(fitLine(wave())); // and goes on
  });

  it('the real worker loop does not begin a job it was told to drop', async () => {
    const w = realWorker(); const shapes = createShapes({ makeWorker: () => w }); const stop = new AbortController();
    const done = [];
    const a = shapes.run('fitLine', { points: wave(200) }, { key: 1 }).then(() => done.push('a'));
    const b = shapes.run('fitLine', { points: wave(200) }, { key: 1, signal: stop.signal }).then(() => done.push('b'), () => done.push('b stopped'));
    const c = shapes.run('fitLine', { points: wave(200) }, { key: 1 }).then(() => done.push('c'));
    stop.abort(); await Promise.all([a, b, c]);
    expect(done).toEqual(['b stopped', 'a', 'c']);
  });

  it('the shape tools do not load in the worker: it says so and the page does the work', async () => {
    const shapes = createShapes({ makeWorker: () => realWorker({ load: () => Promise.reject(new Error('no wasm')) }) });
    const contours = [box(0, 0, 100, 100), box(50, 50, 150, 150)];
    expect(await shapes.run('removeOverlaps', { contours })).toEqual(removeOverlaps(contours));
    expect(shapes.where()).toBe('page');
  });

  it('contours as numbers: every point comes back as it was, and what is not a plain point is not packed', () => {
    const cs = [[{ x: 1.5, y: -2, on: true }, { x: 3, y: 4, on: false }, { x: 5, y: 6, on: false, cubic: true }, { x: 7, y: 8, on: true, smooth: true }, { x: 9, y: 10, on: true, smooth: false, cubic: false }], [], [{ x: 0, y: 0, on: true }]];
    const packed = packContours(cs); expect(packed.v).toBeInstanceOf(Float64Array); expect(packed.v.length).toBe(6 * 3);
    const back = unpackContours(structuredClone(packed, { transfer: [packed.v.buffer] }));
    expect(back).toEqual(cs); expect(back.map(c => c.map(p => Object.keys(p).sort()))).toEqual(cs.map(c => c.map(p => Object.keys(p).sort()))); // (a mark that is there and false stays there)
    expect(packContours([[{ x: 1, y: 2, on: true, name: 'top' }]])).toBeNull();
    expect(packContours([[{ x: 1, y: 2, on: 1 }]])).toBeNull();
    expect(packContours([[{ x: 1, y: 2, on: true, smooth: 1 }]])).toBeNull();
  });

  it('long outlines change hands as numbers, short ones are copied; the arguments stay as they were', () => {
    const long = [Array.from({ length: 500 }, (_, i) => ({ x: i, y: i * 2, on: i % 3 === 0, ...(i % 3 ? { cubic: true } : {}) }))]; const short = [box(0, 0, 10, 10)];
    const a = wireArgs('removeOverlaps', { contours: long }); expect(a.transfer).toHaveLength(1); expect(a.data.contours.packed).toBe(1);
    expect(unwire(structuredClone(a.data, { transfer: a.transfer }))).toEqual({ contours: long }); expect(long[0]).toHaveLength(500);
    const b = wireArgs('removeOverlaps', { contours: short }); expect(b.transfer).toHaveLength(0); expect(b.data.contours).toBe(short);
    const named = [[{ x: 1, y: 2, on: true, id: 9 }, ...long[0]]]; expect(wireArgs('removeOverlaps', { contours: named }).data.contours).toBe(named);
    const r = wireResult('removeOverlaps', long); expect(unwire(structuredClone(r.data, { transfer: r.transfer }))).toEqual(long);
    const p = wireResult('erase', { changed: true, order: [-1], at: [0], made: long, open: [] }); expect(p.transfer).toHaveLength(1);
    expect(unwire(structuredClone(p.data, { transfer: p.transfer }))).toEqual({ changed: true, order: [-1], at: [0], made: long, open: [] });
    expect(wireArgs('fitLine', { points: [{ x: 1, y: 2 }] }).data).toEqual({ points: [{ x: 1, y: 2 }] });
    expect(unwire(null)).toBeNull(); expect(unwire([1, 2])).toEqual([1, 2]);
  });

  it('a whole outline through the worker as numbers gives what the page gives', async () => {
    const worker = createShapes({ makeWorker: () => realWorker({ packFrom: 1 }), packFrom: 1 });
    const letter = []; for (let k = 0; k < 12; k++) letter.push(...paintStroke(wave(80, k * 30).map(p => ({ ...p, y: p.y + k * 25 })), 30, BRUSHES[0]));
    expect(await worker.run('removeOverlaps', { contours: letter })).toEqual(removeOverlaps(letter));
  });
});

describe('Shapes off the page: joining', () => {
  beforeAll(async () => { await loadPathOps(); });

  it('some contours of an outline are joined elsewhere and put back into it as it is then', async () => {
    const shapes = createShapes({ makeWorker: () => realWorker() });
    const a = box(0, 0, 100, 100); const b = box(50, 50, 150, 150); const far = box(500, 500, 600, 600); const all = [far, a, b];
    const res = await shapes.join(all, [1, 2], { key: 1 });
    expect(res.joined).toEqual(removeOverlaps([a, b]));
    const out = res.put(all); expect(out[0]).toBe(far); expect(out.slice(1)).toEqual(res.joined);
    // a stroke landed meanwhile: it stays, and the joined shape still comes at the end
    const more = box(700, 0, 800, 100); const later = res.put([far, a, more, b]); expect(later.slice(0, 2)).toEqual([far, more]); expect(later.slice(2)).toEqual(res.joined);
    // one of the two is gone or was changed: the answer no longer holds
    expect(res.put([far, a])).toBeNull(); expect(res.put([far, a, b.map(p => ({ ...p }))])).toBeNull();
  });
});

describe('Shapes off the page: the Eraser', () => {
  beforeAll(async () => { await loadPathOps(); });
  const shapesOn = (where) => createShapes({ makeWorker: where === 'worker' ? () => realWorker() : null });

  it('only the contours the tip comes near are sent; the others are the same objects in the answer', async () => {
    const w = realWorker(); const seen = []; const post = w.postMessage; w.postMessage = (m, t) => { seen.push(m); post(m, t); };
    const shapes = createShapes({ makeWorker: () => w });
    const all = [box(0, 0, 100, 100), box(300, 0, 400, 100), box(700, 0, 800, 100)]; const hand = [{ x: 350, y: -20 }, { x: 350, y: 120 }];
    const res = await shapes.erase(all, hand, 20, {}, { key: 3 });
    expect(seen.filter(m => m.job === 'erase').map(m => m.args.contours.length)).toEqual([1]);
    const out = res.put(all);
    expect(res.changed).toBe(true); expect(out.contours.map(xy)).toEqual(erase(all, hand, 20).contours.map(xy));
    expect(out.contours[0]).toBe(all[0]); expect(out.contours[3]).toBe(all[2]);
  });

  it('every mode, lines that are not closed and the sides of a mirror: the worker, the page and eraser.js agree', async () => {
    const ring = [box(0, 0, 400, 400), box(120, 120, 280, 280).reverse()]; const bar = box(-50, 180, 450, 220); const line = [{ x: -100, y: 300, on: true }, { x: 500, y: 300, on: true }];
    const all = [...ring, bar, line, box(900, 900, 950, 950)]; const open = [3];
    const hands = [[{ x: 200, y: 200 }], [{ x: -40, y: 150 }, { x: -40, y: 330 }], [[{ x: 60, y: -30 }, { x: 60, y: 430 }], [{ x: 340, y: -30 }, { x: 340, y: 430 }]]];
    for (const mode of ['area', 'stroke', 'to-crossing']) for (const hand of hands) {
      const want = erase(all, hand, 24, { mode, open });
      for (const where of ['worker', 'page']) {
        const res = await shapesOn(where).erase(all, hand, 24, { mode, open }, { key: 1 }); const got = res.put(all, open);
        expect(got.contours.map(xy), `${mode} ${where}`).toEqual(want.contours.map(xy)); expect(got.open, `${mode} ${where}`).toEqual(want.open); expect(got.changed).toBe(want.changed);
        want.contours.forEach((c, i) => { if (all.includes(c)) expect(got.contours[i], `${mode} ${where} ${i}`).toBe(c); });
      }
    }
  });

  it('nothing near: no job is sent, the answer keeps its turn and the outline is the same list', async () => {
    const w = fakeWorker(); const shapes = createShapes({ makeWorker: () => w }); w.say({ ready: true });
    const all = [box(0, 0, 100, 100)]; const order = [];
    const a = shapes.run('fitLine', { points: wave() }, { key: 1 }).then(() => order.push('stroke'));
    const b = shapes.erase(all, [{ x: 500, y: 500 }], 20, {}, { key: 1 }).then((res) => { order.push('eraser'); return res; });
    expect(w.jobs()).toHaveLength(1); await tick(); expect(order).toEqual([]);
    w.say({ id: 1, result: [] }); await a; const res = await b;
    expect(order).toEqual(['stroke', 'eraser']); expect(res.changed).toBe(false); expect(res.put(all).contours).toBe(all);
  });

  it('an edit that lands first: the answer still holds if it left alone what the tip could touch, and not otherwise', async () => {
    const shapes = shapesOn('worker');
    const a = box(0, 0, 100, 100); const b = box(300, 0, 400, 100); const hand = [{ x: 350, y: -20 }, { x: 350, y: 120 }];
    const res = await shapes.erase([a, b], hand, 20, {}, { key: 1 });
    // a stroke was added elsewhere meanwhile, and the first box moved to another place in the list
    const far = box(600, 600, 700, 700); const later = res.put([far, b, a]);
    expect(later.contours.map(xy)).toEqual(erase([far, b, a], hand, 20).contours.map(xy)); expect(later.contours[0]).toBe(far); expect(later.contours[3]).toBe(a);
    // the box that was rubbed has been changed meanwhile
    expect(res.put([a, b.map(p => ({ ...p, y: p.y + 1 }))])).toBeNull();
    // it is gone
    expect(res.put([a])).toBeNull();
    // something new lies under the tip now
    expect(res.put([a, b, box(330, 40, 370, 60)])).toBeNull();
    // and asked again with the outline as it is, it is right
    const now = [a, b, box(330, 40, 370, 60)]; const again = await shapes.erase(now, hand, 20, {}, { key: 1 });
    expect(again.put(now).contours.map(xy)).toEqual(erase(now, hand, 20).contours.map(xy));
  });
});

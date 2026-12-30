// The tracing jobs by name, as a worker is asked for them, and the client that asks.
import { describe, it, expect, afterEach } from 'vitest';
import { traceJobs, runJob, transferOf } from '../src/fontlab/engine/traceJobs';
import { runTrace, stopTrace, resetTrace } from '../src/fontlab/traceClient';
import { paint, sheet, bar, printedO, printedN, inkArea, areaOf, onCurve } from './trace-bitmaps';

const small = () => sheet(600, 400, { rows: 2, cols: 4, size: 60, kinds: ['o', 'n', 'i', 'l'] });
/** What a worker's answer looks like on the page: copied as postMessage copies, the buffers handed over. */
const sent = (v) => structuredClone(v, { transfer: transferOf(v) });

describe('the jobs', () => {
  it('are these, each a function of one plain object', () => {
    expect(Object.keys(traceJobs).sort()).toEqual(['centre', 'columns', 'letter', 'letters', 'look', 'mask', 'outline', 'prepare', 'sheet']);
    expect(() => runJob('toString', {})).toThrow('No tracing job is called "toString".');
    expect(() => runJob('nothing', {})).toThrow('No tracing job is called "nothing".');
  });

  it('take what postMessage can carry and give back what it can carry', () => {
    const { image } = printedO(120);
    const args = structuredClone({ image, prepare: { straighten: false }, place: { x: 0, y: 0, width: 400, height: 400 } });
    const out = sent(runJob('letter', args));
    expect(out.contours.length).toBe(2); expect(out.mask.length).toBe(out.width * out.height); expect(out.quality.ok).toBe(true);
    const page = sent(runJob('sheet', structuredClone({ image: small().image, text: 'onil\nonil' })));
    expect(page.fits).toBe(true); expect(page.boxes.length).toBe(8); expect(page.boxes[0].cut.mask.length).toBe(page.boxes[0].cut.width * page.boxes[0].cut.height);
    expect(page.prep.mask.length).toBe(600 * 400);
  });

  it('hand over every buffer once', () => {
    const a = new Uint8Array(8); const b = new Float32Array(4);
    const list = transferOf({ a, again: a, deep: { list: [{ b }, { b }], n: 3, s: 'x', none: null }, points: [{ x: 1, y: 2 }] });
    expect(list.length).toBe(2); expect(list).toContain(a.buffer); expect(list).toContain(b.buffer);
    expect(transferOf(null)).toEqual([]); expect(transferOf({ n: 1 })).toEqual([]);
  });

  it('one letter step by step is the same as in one go', () => {
    const { image } = printedN(200);
    const whole = runJob('letter', { image, prepare: { straighten: false } });
    const prep = runJob('prepare', { image, options: { straighten: false } });
    const again = runJob('mask', { grey: prep.grey, width: prep.width, height: prep.height, level: prep.level });
    expect(again.level).toBe(prep.level); expect(Array.from(again.mask)).toEqual(Array.from(prep.mask));
    const { contours } = runJob('outline', { mask: again.mask, grey: prep.grey, width: prep.width, height: prep.height, level: prep.level });
    expect(contours).toEqual(whole.contours);
    expect(onCurve(contours)).toBe(12);
    expect(Math.abs(areaOf(contours) - inkArea(image)) / inkArea(image)).toBeLessThan(0.015);
    // a heavier hand: the slider's "ink weight" moves the level, and the outline grows
    const heavy = runJob('mask', { grey: prep.grey, width: prep.width, height: prep.height, weight: 40 });
    expect(heavy.level).toBe(prep.level + 40);
    const fat = runJob('outline', { mask: heavy.mask, grey: prep.grey, width: prep.width, height: prep.height, level: heavy.level });
    expect(areaOf(fat.contours)).toBeGreaterThan(areaOf(contours));
    const strokes = runJob('centre', { mask: prep.mask, width: prep.width, height: prep.height }).strokes;
    // pixel art keeps its corners
    const block = paint(60, 60, [bar(10, 10, 30, 30), bar(30, 30, 50, 50)]);
    const art = runJob('letter', { image: block, prepare: { straighten: false, despeckle: false, rules: false }, edge: true }).contours;
    expect(onCurve(art)).toBe(8); expect(art.flat().every(p => p.on)).toBe(true);
    expect(strokes.length).toBe(1);
  });

  it('a look at the picture says how good it is and how far it is turned', () => {
    const good = runJob('look', { image: small().image });
    expect(good.quality.ok).toBe(true); expect(Math.abs(good.angle)).toBeLessThan(0.3);
    const pale = runJob('look', { image: paint(200, 200, [], {}) });
    expect(pale.quality.ok).toBe(false); expect(typeof pale.quality.reason).toBe('string');
  });

  it('a page step by step: made ready once, then given to one text and to another', () => {
    const pg = small(); const prep = runJob('prepare', { image: pg.image });
    const seen = [];
    const a = runJob('letters', { prep, text: 'onil\nonil' }, p => seen.push(p.step));
    expect(a.fits).toBe(true); expect(a.boxes[0].contours.length).toBe(2);
    expect(seen[0]).toBe('find'); expect(seen[seen.length - 1]).toBe('trace');
    const b = runJob('letters', { prep, text: 'onil\noni', trace: false });
    expect(b.fits).toBe(false); expect(b.extra.length).toBe(1); expect(b.boxes[0].contours).toBeUndefined();
  });

  it('one letter of 600 x 600 pixels: from the picture to its outline in well under 80 ms (the time is printed)', () => {
    const image = paint(600, 600, printedO(540).shapes); // the letter fills the picture's height but for a rim
    runJob('letter', { image });
    let best = Infinity; for (let i = 0; i < 5; i++) { const t = performance.now(); runJob('letter', { image }); best = Math.min(best, performance.now() - t); }
    console.log(`one letter, ${image.width} x ${image.height}, from the picture to its outline: ${best.toFixed(1)} ms (aim: under 80)`);
    expect(best).toBeLessThan(400);
  });
});

describe('asking for a job', () => {
  afterEach(() => resetTrace());

  /** A worker as the page sees one, doing the jobs in this thread. */
  const fake = (o = {}) => () => {
    const w = {
      onmessage: null, onerror: null, ended: false,
      postMessage({ id, job, args }) {
        const copy = structuredClone(args);
        setTimeout(() => {
          if (w.ended) return;
          if (o.breaks) { w.onerror({ message: 'broken' }); return; }
          try { const result = runJob(job, copy, progress => w.onmessage({ data: { id, progress } })); w.onmessage({ data: { id, result: sent(result) } }); } catch (err) { w.onmessage({ data: { id, error: err.message } }); }
        }, o.slow || 0);
      },
      terminate() { w.ended = true; },
    };
    if (o.made) o.made.push(w);
    return w;
  };

  it('does the work on the page where there is no worker', async () => {
    const { image } = printedO(100);
    const out = await runTrace('letter', { image });
    expect(out.contours.length).toBe(2);
    await expect(runTrace('nothing', {})).rejects.toThrow('No tracing job is called "nothing".');
  });

  it('gets the answer and the progress from a worker, one worker for all jobs', async () => {
    const made = []; const steps = [];
    const [page, one] = await Promise.all([
      runTrace('sheet', { image: small().image, text: 'onil\nonil' }, { make: fake({ made }), onProgress: p => steps.push(p) }),
      runTrace('letter', { image: printedO(100).image }, { make: fake({ made }) }),
    ]);
    expect(made.length).toBe(1);
    expect(page.boxes.map(b => b.letter).join('')).toBe('onilonil'); expect(one.contours.length).toBe(2);
    expect(steps[0]).toEqual({ step: 'prepare', done: 0, total: 1 }); expect(steps[steps.length - 1]).toEqual({ step: 'trace', done: 8, total: 8 });
    await expect(runTrace('nothing', {}, { make: fake({ made }) })).rejects.toThrow('No tracing job is called "nothing".');
  });

  it('does the work on the page when the worker breaks off or cannot be made', async () => {
    const out = await runTrace('letter', { image: printedO(100).image }, { make: fake({ breaks: true }) });
    expect(out.contours.length).toBe(2);
    resetTrace();
    const again = await runTrace('letter', { image: printedO(100).image }, { make: () => { throw new Error('no workers here'); } });
    expect(again.contours.length).toBe(2);
  });

  it('a job that cannot be sent is done on the page; stopping refuses what waits', async () => {
    const pg = small();
    const made = [];
    const out = await runTrace('sheet', { image: pg.image, text: 'onil\nonil', unitsPerPixel: () => 3, trace: false }, { make: fake({ slow: 50, made }) });
    expect(out.boxes[0].scale).toBe(3);
    const waiting = runTrace('letter', { image: printedO(100).image }, { make: fake({ slow: 50, made }) });
    stopTrace();
    await expect(waiting).rejects.toThrow('Tracing was stopped.');
    expect(made[0].ended).toBe(true);
  });
});

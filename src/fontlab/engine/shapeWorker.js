// Shapes off the page. Letting a stroke go asks for its outline, and that takes long enough to be felt:
// the hand is already drawing the next one. One worker that stays, with the shape tools loaded once,
// does these jobs (shapeJobs.js) and the page only waits for the answer:
//
//   shapes.run(job, args, { signal, key }) → Promise of the result
//
// • Answers for one `key` (a glyph) are given in the order they were asked for, whichever is ready first:
//   a later stroke never lands before an earlier one.
// • A job can be stopped with an AbortSignal: its promise fails with an AbortError at once, and it is not
//   begun where it has not been yet.
// • Where no worker can start, or the shape tools do not load in it, or it breaks, the jobs are done on
//   the page by the same functions: the answers are the same, only the page stands still meanwhile.

import { JOBS, PACK_FROM, unwire, wireArgs } from './shapeJobs';
import { loadPathOps, pathKitParts } from './pathops';
import { eraseAsk, erasePatch, eraserScope, placeErasePatch } from './eraser';
import { joinedNibs, openLine } from './live';
import { serifAmong } from './serifEnds';

const START_WAIT = 10000; // a worker that has not loaded its tools by then is not waited for
const stopped = () => Object.assign(new Error('It was stopped.'), { name: 'AbortError' });
const noop = () => {};
const breath = () => new Promise((go) => { setTimeout(go, 0); });
const ownWorker = typeof Worker === 'undefined' ? null : () => new Worker(new URL('./shapes.worker.js', import.meta.url), { type: 'module' });
const toolsFor = (job, args) => !!JOBS[job].tools && !(job === 'erase' && args.mode === 'stroke');

/**
 * What a stroke kept beside the outline (live.js) asks of the 'paintStroke' job: as `drawPiece` paints it.
 * `shapeOf(name)`: the contours of a glyph, for a brush whose pattern is one (`shapesOf(project)`).
 */
export const strokeArgs = (item, shapeOf = null, around = null) => {
  const motif = item.brush?.motif; const name = typeof motif === 'string' && motif.startsWith('glyph:') ? motif.slice(6) : null;
  // the nib set along the line, and (given the letter's other strokes) its joins thinned: as `drawPiece` paints it
  const nibs = joinedNibs(item, around);
  return { points: openLine(item.line), size: item.size, brush: serifAmong(item, (around || []).filter(o => o?.kind === 'stroke')), raw: openLine(item.raw || item.line), steadyBy: item.steady || 0, tolerance: item.tol || 1.5, ...(name !== null && shapeOf ? { shapes: { [name]: shapeOf(name) || [] } } : {}), ...(nibs ? { nibs } : {}) };
};

/**
 * @param makeWorker  () → a Worker running shapes.worker.js; null for none (everything on the page)
 * @param load        loads the shape tools on the page, for the jobs done there
 * @param startWait   how long the worker may take to load its tools, in ms
 * @param packFrom    from how many points on contours are sent as numbers
 * @param tools       () → a promise of what the worker is handed before its first job ({ tools }: shapes.worker.js waits for it); null: nothing is handed
 */
export const createShapes = ({ makeWorker = ownWorker, load = loadPathOps, startWait = START_WAIT, packFrom = PACK_FROM, tools = null } = {}) => {
  let worker = null; // { w, ready, timer }
  let unable = !makeWorker; // no worker here: not tried again
  let crashes = 0; let lastId = 0;
  const jobs = new Map(); // id → { id, job, args, done, fail, onPage }: asked and not answered yet
  const tails = new Map(); // key → a promise: every answer asked for so far has been given
  const waiting = new Map(); // key → how many answers are still to be given

  // --- on the page -----------------------------------------------------------------------------------
  const page = []; let paging = false;
  const pump = async () => {
    paging = true;
    while (page.length) {
      const j = page.shift(); if (!jobs.has(j.id)) continue;
      try { if (toolsFor(j.job, j.args)) await load(); if (jobs.has(j.id)) j.done(await JOBS[j.job].run(j.args)); } catch (err) { j.fail(err); }
      if (page.length) await breath(); // the page may paint between two of them
    }
    paging = false;
  };
  const toPage = (j) => { j.onPage = true; page.push(j); if (!paging) pump(); };

  // --- the worker --------------------------------------------------------------------------------------
  const shut = () => { if (!worker) return; clearTimeout(worker.timer); try { worker.w.terminate(); } catch { /* gone already */ } worker = null; };
  /** The worker is done with; what it had not answered is done on the page, in the order it was asked. */
  const giveUp = (forGood) => {
    if (forGood) unable = true;
    shut(); [...jobs.values()].filter(j => !j.onPage).sort((a, b) => a.id - b.id).forEach(toPage);
  };
  const open = () => {
    const w = makeWorker(); const own = { w, ready: false, timer: 0 }; worker = own;
    own.timer = setTimeout(() => { if (worker === own && !own.ready) giveUp(true); }, startWait);
    w.onmessage = ({ data }) => {
      if (worker !== own || !data) return;
      if (data.ready) { own.ready = true; clearTimeout(own.timer); return; }
      if (data.unable) { giveUp(true); return; }
      const j = jobs.get(data.id); if (!j || j.onPage) return; // (stopped meanwhile)
      if (data.error !== undefined) j.fail(new Error(data.error)); else j.done(unwire(data.result));
    };
    // it broke: before it was ready it will not start here at all; later, once is forgiven
    w.onerror = (e) => { e?.preventDefault?.(); if (worker === own) giveUp(!own.ready || ++crashes > 1); };
    w.onmessageerror = w.onerror;
    if (tools) { const hand = (parts) => { if (worker === own) try { w.postMessage({ tools: parts }); } catch { giveUp(true); } }; Promise.resolve().then(tools).then(hand, () => hand(null)); }
  };
  const send = (j) => {
    if (unable) { toPage(j); return; }
    try { if (!worker) open(); } catch { giveUp(true); if (!j.onPage) toPage(j); return; }
    try { const { data, transfer } = wireArgs(j.job, j.args, packFrom); worker.w.postMessage({ id: j.id, job: j.job, args: data }, transfer); }
    catch (err) { if (err?.name === 'DataCloneError') toPage(j); else { giveUp(true); if (!j.onPage) toPage(j); } } // (something that cannot be sent, a function say, is no fault of the worker)
  };

  // --- asking --------------------------------------------------------------------------------------------
  /** `begin(done, fail, id)` starts the work; the promise gives its answer after all earlier ones of the same key. */
  const ask = (begin, { signal = null, key = '' } = {}) => {
    if (signal?.aborted) return Promise.reject(stopped());
    const id = ++lastId; let halt = null; let stop = null;
    const work = new Promise((done, fail) => { begin((v) => { jobs.delete(id); done(v); }, (e) => { jobs.delete(id); fail(e); }, id); });
    work.catch(noop); // (heard below; this only keeps it from counting as unheard while it waits its turn)
    if (signal) {
      // stopped: the promise fails at once, even if the answer is there and only waits its turn; the worker is told not to begin
      halt = new Promise((_, fail) => { stop = () => { const j = jobs.get(id); if (j) { jobs.delete(id); if (!j.onPage && worker) try { worker.w.postMessage({ cancel: id }); } catch { /* gone */ } } fail(stopped()); }; });
      halt.catch(noop); signal.addEventListener('abort', stop, { once: true });
    }
    const before = tails.get(key) || Promise.resolve();
    const given = halt ? Promise.race([halt, before.then(() => work)]) : before.then(() => work);
    waiting.set(key, (waiting.get(key) || 0) + 1);
    const tail = given.then(noop, noop).then(() => {
      if (stop) signal.removeEventListener('abort', stop);
      const n = waiting.get(key) - 1; if (n) waiting.set(key, n); else waiting.delete(key);
      if (tails.get(key) === tail) tails.delete(key);
    });
    tails.set(key, tail);
    return given;
  };

  /**
   * Do a job of shapeJobs.js. `signal`: an AbortSignal that stops it; `key`: answers with the same key
   * (a glyph's number, say) come in the order they were asked for.
   */
  const run = (job, args = {}, opts = {}) => {
    if (!JOBS[job]) return Promise.reject(new Error(`Unknown job ${job}`));
    return ask((done, fail, id) => { const j = { id, job, args, done, fail, onPage: false }; jobs.set(id, j); send(j); }, opts);
  };
  /** An answer there is already, given in its turn like the others. */
  const inTurn = (value, opts = {}) => ask((done) => { done(value); }, opts);

  /**
   * The Eraser (eraser.js) on an outline. Only the contours the tip could change are sent. The answer is
   *   { changed, put(contoursNow, openNow) → { contours, open, changed } | null }
   * `put` gives the outline with the rubbing done: every contour it did not touch is the same object.
   * It is asked with the outline as it is when the answer lands; if another edit has meanwhile changed
   * what the tip could touch (or added to it), the answer no longer holds and `put` gives null: ask again.
   * @param points  the hand's line [{ x, y }], or several lines (the sides of a mirror)
   * @param opts    { mode: 'area' | 'stroke' | 'to-crossing', open: numbers of the lines that are not closed, tolerance }
   */
  const erase = (contours, points, width, { mode = 'area', open = [], tolerance, band = null, soft = 0 } = {}, opts = {}) => {
    const { scope, args } = eraseAsk(contours, points, width, { mode, open, tolerance, band, soft });
    // nothing near, or whole shapes that go: no need of the worker, but the answer keeps its turn
    const patch = !scope.length ? inTurn({ changed: false }, opts) : mode === 'stroke' ? inTurn(erasePatch(args.contours, args.points, width, args), opts) : run('erase', args, opts);
    return patch.then(p => ({
      changed: !!p.changed,
      put: (now = contours, lines = open) => {
        let at = scope;
        if (now !== contours) {
          at = eraserScope(now, args.points, width, { mode, open: lines, tolerance: args.tolerance, band });
          if (at.length !== scope.length || at.some((i, j) => now[i] !== contours[scope[j]] || lines.includes(i) !== open.includes(scope[j]))) return null;
        }
        return p.changed ? placeErasePatch(now, lines, p, at) : { contours: now, open: lines, changed: false };
      },
    }));
  };

  /**
   * Some contours of an outline joined into one shape (overlaps removed), as a shape drawn into ink is
   * joined with what it lies on. The answer is { joined, put(contoursNow) → contours | null }: `put` gives
   * the outline with those contours gone and the joined ones at its end; null when one of them is no longer
   * in the outline (another edit came first): ask again.
   * @param picked  the numbers of the contours to join
   */
  const join = (contours, picked, opts = {}) => {
    const those = [...new Set(picked)].sort((a, b) => a - b).map(i => contours[i]).filter(Boolean);
    return run('removeOverlaps', { contours: those }, opts).then(joined => ({
      joined,
      put: (now = contours) => { const there = new Set(now); if (those.some(c => !there.has(c))) return null; const gone = new Set(those); return [...now.filter(c => !gone.has(c)), ...joined]; },
    }));
  };

  return {
    run,
    erase,
    join,
    /** The outline of a stroke kept beside the outline (live.js): what `drawPiece` gives for it. */
    paint: (item, shapeOf = null, opts = {}) => run('paintStroke', strokeArgs(item, shapeOf, opts.around || null), opts),
    /** Start the worker now (a drawing tool was taken up), so the first stroke does not wait for it. */
    warm: () => { if (!unable && !worker) try { open(); } catch { giveUp(true); } },
    /** How many answers are still to come, for one key or for all. */
    pending: (key) => (key === undefined ? [...waiting.values()].reduce((a, b) => a + b, 0) : waiting.get(key) || 0),
    /** Resolves when every answer asked for so far has been given (for one key, or for all): never fails. */
    settled: (key) => (key === undefined ? Promise.all([...tails.values()]).then(noop) : tails.get(key) || Promise.resolve()),
    /** Where the jobs are done now: 'worker' (ready), 'starting', 'page' (no worker can be had) or 'idle' (none started yet). */
    where: () => (unable ? 'page' : worker ? (worker.ready ? 'worker' : 'starting') : 'idle'),
    /** Let the worker go; what it had not answered is done on the page. A later job starts a new one. */
    close: () => giveUp(false),
  };
};

/** The one for the app. */
export const shapes = createShapes({ tools: pathKitParts });

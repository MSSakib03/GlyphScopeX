// Asks for tracing work (engine/traceJobs.js) and gets a promise: the work is done in a worker,
// so the page goes on answering while a sheet is read; where a worker cannot be had, it is done
// on the page after the next paint. One worker serves all jobs in turn and is let go when idle.
import { runJob } from './engine/traceJobs';

const IDLE = 60000;
let worker = null; let unable = false; let idle = 0; let next = 1;
const jobs = new Map(); // id → { resolve, reject, onProgress, name, args, transfer, make, stay }

const close = () => { clearTimeout(idle); if (worker) worker.terminate(); worker = null; };
const settle = (id) => { jobs.delete(id); if (!jobs.size) { clearTimeout(idle); idle = setTimeout(close, IDLE); } };
/** Without a worker: on the page, after it has had a moment to paint. */
const here = (j) => { setTimeout(() => { try { j.resolve(runJob(j.name, j.args, j.onProgress)); } catch (err) { j.reject(err); } }, 0); };
const giveUp = () => { unable = true; close(); const left = [...jobs.values()]; jobs.clear(); left.forEach(here); };

const open = (make) => {
  const w = make();
  w.onmessage = ({ data }) => {
    if (!data || data.ready) return;
    const j = jobs.get(data.id); if (!j) return;
    if (data.progress) { if (j.onProgress) j.onProgress(data.progress); return; }
    settle(data.id);
    if (data.error) j.reject(new Error(data.error)); else j.resolve(data.result);
  };
  w.onerror = () => { if (worker === w) giveUp(); }; // it could not start, or broke off: the jobs are done here
  return w;
};
const makeWorker = () => new Worker(new URL('./traceWorker.js', import.meta.url), { type: 'module' });

/**
 * Do a tracing job: runTrace('sheet', { image, text }, { onProgress }) → Promise of its answer.
 * `transfer`: buffers of `args` to hand over without a copy (the caller's arrays are empty after).
 * What is sent must be plain data: give `unitsPerPixel` as a number, not as a function.
 * `stay`: work that goes on when a tracing window closes (stopTrace): it is begun again then. Not together with `transfer`.
 * `make`: another way to make the worker (for tests).
 */
export const runTrace = (name, args = {}, { onProgress = null, transfer = [], stay = false, make = makeWorker } = {}) => new Promise((resolve, reject) => { send({ resolve, reject, onProgress, name, args, transfer, make, stay }); });
const send = (j) => {
  const { name, args, transfer, make } = j;
  if (unable || (make === makeWorker && typeof Worker === 'undefined')) { here(j); return; }
  const id = next++; jobs.set(id, j); clearTimeout(idle);
  // no worker to be had: from now on here. A job that cannot be sent (it holds a function) is done here too.
  try { if (!worker) worker = open(make); } catch { jobs.delete(id); unable = true; here(j); return; }
  try { worker.postMessage({ id, job: name, args }, transfer); } catch { settle(id); here(j); }
};

/** Stop the worker and whatever it is doing: the jobs waiting are refused, but for those that `stay` (a form being read on its page), which are done from their beginning. */
export const stopTrace = ({ all = false } = {}) => { close(); const left = [...jobs.values()]; jobs.clear(); left.forEach((j) => { if (j.stay && !all) send(j); else j.reject(new Error('Tracing was stopped.')); }); };

/** Forget that a worker could not be had (for tests). */
export const resetTrace = () => { stopTrace({ all: true }); unable = false; };

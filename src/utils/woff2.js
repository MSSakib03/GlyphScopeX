// WOFF2 <-> TTF/OTF via Google's woff2 library compiled to WebAssembly (wawoff2).
// The WASM is embedded in the package, so this works offline and in Electron.
// The modules are imported on demand only: the compressor alone is close to 1 MB.
// They run in a worker, as packing a large font takes a minute and more; where none can start, on the page.
import { isStarted, runBinding, start } from './woff2Binding';

export const isWoff2 = (buffer) => {
  const b = new Uint8Array(buffer, 0, Math.min(4, buffer.byteLength));
  return b[0] === 0x77 && b[1] === 0x4F && b[2] === 0x46 && b[3] === 0x32; // "wOF2"
};

const sources = {
  compress: () => import('wawoff2/build/compress_binding.js?raw').then(m => m.default),
  decompress: () => import('wawoff2/build/decompress_binding.js?raw').then(m => m.default),
};

// ---------------------------------------------------------------------------
// The worker: one for all jobs, closed when it has had nothing to do for a while (its memory only grows)
// ---------------------------------------------------------------------------

const NO_WORKER = Symbol('no worker');
const START_WAIT = 15000; const IDLE = 5000;
let worker = null; // { w, sent: kinds whose source it has, ready }
let unable = false; // no worker starts here: not tried again
let idle = 0; let lastId = 0;
const jobs = new Map(); // id → { kind, source, bytes, resolve, reject }

const closeWorker = () => { clearTimeout(idle); clearTimeout(worker?.timer); worker?.w.terminate(); worker = null; };
const giveUp = (forGood = true) => { unable = forGood; closeWorker(); const left = [...jobs.values()]; jobs.clear(); left.forEach(j => j.resolve(NO_WORKER)); };
const settle = (id) => {
  const job = jobs.get(id); jobs.delete(id);
  if (!jobs.size) { clearTimeout(idle); idle = setTimeout(closeWorker, IDLE); }
  return job;
};
const post = (id) => {
  const { kind, source, bytes } = jobs.get(id);
  worker.w.postMessage({ id, kind, bytes, ...(!worker.sent.has(kind) && { source }) }); worker.sent.add(kind);
};
const openWorker = () => {
  const w = new Worker(new URL('./woff2Worker.js', import.meta.url), { type: 'module' });
  const own = { w, sent: new Set(), ready: false, timer: setTimeout(() => giveUp(false), START_WAIT) };
  worker = own;
  w.onmessage = ({ data }) => {
    if (worker !== own) return;
    if (data.ready) { own.ready = true; clearTimeout(own.timer); return; }
    if (data.unable) { giveUp(); return; }
    const job = settle(data.id); if (!job) return;
    if (data.error) job.reject(new Error(data.error)); else job.resolve(data.buffer);
  };
  w.onerror = (e) => {
    e.preventDefault?.(); if (worker !== own) return;
    if (!own.ready) { giveUp(); return; }
    closeWorker(); const left = [...jobs.values()]; jobs.clear(); left.forEach(j => j.reject(new Error(e.message || 'The WOFF2 module broke off.')));
  };
};
const inWorker = (kind, source, bytes) => new Promise((resolve, reject) => {
  if (unable || typeof Worker === 'undefined') { resolve(NO_WORKER); return; }
  clearTimeout(idle);
  const id = ++lastId; jobs.set(id, { kind, source, bytes, resolve, reject });
  try { if (!worker) openWorker(); post(id); } catch { giveUp(); }
});

const stopped = () => Object.assign(new Error('it was stopped.'), { name: 'AbortError' });
/** Ends the packing under way; its download fails with an AbortError. */
const stopPacking = () => {
  const packing = [...jobs].filter(([, j]) => j.kind === 'compress'); packing.forEach(([id]) => jobs.delete(id));
  closeWorker(); packing.forEach(([, j]) => j.reject(stopped()));
  // a font being opened meanwhile goes on in a new worker
  if (jobs.size) try { openWorker(); [...jobs.keys()].forEach(post); } catch { giveUp(); }
};

const run = async (kind, buffer, onPage = null) => {
  const source = await sources[kind](); const bytes = new Uint8Array(buffer);
  const made = await inWorker(kind, source, bytes);
  if (made !== NO_WORKER) return made;
  await onPage?.();
  if (!isStarted(kind)) await start(kind, source);
  return runBinding(kind, bytes);
};

// ---------------------------------------------------------------------------

let watcher = null;
/**
 * Tells `fn` of packing that takes a while: ({ seconds, stop }) every second, null at the end.
 * `stop` is null where it runs on the page, which then stands still until it is done.
 */
export const watchPacking = (fn) => { watcher = fn; return () => { if (watcher === fn) watcher = null; }; };

/** WOFF2 → sfnt (TTF/OTF) */
export const woff2ToSfnt = async (buffer) => {
  const result = await run('decompress', buffer);
  if (!result) throw new Error('This WOFF2 file could not be decoded.');
  return result;
};

/** sfnt (TTF/OTF) → WOFF2 */
export const sfntToWoff2 = async (buffer) => {
  const from = Date.now(); let told = false;
  const tell = (stop) => { told = true; watcher?.({ seconds: Math.round((Date.now() - from) / 1000), stop }); };
  const timer = setInterval(() => tell(stopPacking), 1000);
  try {
    const result = await run('compress', buffer, async () => {
      clearInterval(timer); if (buffer.byteLength < 200000) return;
      tell(null); await new Promise((ok) => { setTimeout(ok, 60); }); // said before the page stands still
    });
    if (!result) throw new Error('WOFF2 compression failed.');
    return result;
  } finally { clearInterval(timer); if (told) watcher?.(null); }
};

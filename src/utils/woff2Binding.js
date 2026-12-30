/**
 * Calls `fn` when `seconds` of the page's own running have gone by without an end. It counts seconds in which this thread had a turn, not those of the
 * clock: in a page that is hidden, asleep or starved by other programs the module can't get ahead either, and must not be given up for it.
 * @returns {() => void}  ends the waiting
 */
export const afterRunning = (seconds, fn) => { let left = seconds; const timer = setInterval(() => { left--; if (left <= 0) { clearInterval(timer); fn(); } }, 1000); return () => clearInterval(timer); };

/**
 * Start one of wawoff2's Emscripten bindings. In browsers the bindings do not export
 * their Module object (only under Node), so run the source with our own Module and
 * wait until its embedded WASM is ready. The source is bundled as text (?raw), so no
 * fetch is needed: this works offline and from file:// in Electron.
 */
const startBinding = (source, fnName) => new Promise((resolve, reject) => {
  const Module = {};
  const enough = afterRunning(20, () => reject(new Error('The WOFF2 module did not start.')));
  Module.onRuntimeInitialized = () => { enough(); resolve(Module); };
  Module.onAbort = (why) => { enough(); reject(new Error(`The WOFF2 module did not start: ${why?.message || why}`)); };
  try {
    // `process` is hidden so the binding never takes its Node.js code path (tests run in Node)
    new Function('Module', 'process', `${source}\n;return Module;`)(Module, undefined);
  } catch (e) {
    enough();
    reject(e);
    return;
  }
  if (typeof Module[fnName] === 'function') { enough(); resolve(Module); }
});

const started = {}; // 'compress' | 'decompress' → its module
export const isStarted = (kind) => !!started[kind];
export const start = (kind, source) => (started[kind] ||= startBinding(source, kind).catch((err) => { started[kind] = null; throw err; }));

/** Runs 'compress' or 'decompress' on a font's bytes; null when the module refuses them. */
export const runBinding = async (kind, bytes) => {
  const mod = await started[kind];
  let result;
  // a module that broke off can't be used again
  try { result = mod[kind](bytes); } catch (err) { started[kind] = null; throw err; }
  return result === false ? null : result.buffer.slice(result.byteOffset, result.byteOffset + result.byteLength);
};

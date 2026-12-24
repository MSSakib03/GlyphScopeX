/**
 * Start one of wawoff2's Emscripten bindings. In browsers the bindings do not export
 * their Module object (only under Node), so run the source with our own Module and
 * wait until its embedded WASM is ready. The source is bundled as text (?raw), so no
 * fetch is needed: this works offline and from file:// in Electron.
 */
const startBinding = (source, fnName) => new Promise((resolve, reject) => {
  const Module = {};
  const timer = setTimeout(() => reject(new Error('The WOFF2 module did not start.')), 20000);
  Module.onRuntimeInitialized = () => { clearTimeout(timer); resolve(Module); };
  try {
    // `process` is hidden so the binding never takes its Node.js code path (tests run in Node)
    new Function('Module', 'process', `${source}\n;return Module;`)(Module, undefined);
  } catch (e) {
    clearTimeout(timer);
    reject(e);
    return;
  }
  if (typeof Module[fnName] === 'function') { clearTimeout(timer); resolve(Module); }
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

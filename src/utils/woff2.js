// WOFF2 <-> TTF/OTF via Google's woff2 library compiled to WebAssembly (wawoff2).
// The WASM is embedded in the package, so this works offline and in Electron.
// Imported on demand only: the compressor alone is close to 1 MB.

export const isWoff2 = (buffer) => {
  const b = new Uint8Array(buffer, 0, Math.min(4, buffer.byteLength));
  return b[0] === 0x77 && b[1] === 0x4F && b[2] === 0x46 && b[3] === 0x32; // "wOF2"
};

const toArrayBuffer = (u8) => u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength);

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

let decoder = null;
let encoder = null;

/** WOFF2 → sfnt (TTF/OTF) */
export const woff2ToSfnt = async (buffer) => {
  if (!decoder) decoder = import('wawoff2/build/decompress_binding.js?raw').then(m => startBinding(m.default, 'decompress')).catch((err) => { decoder = null; throw err; });
  const mod = await decoder;
  const result = mod.decompress(new Uint8Array(buffer));
  if (result === false) throw new Error('This WOFF2 file could not be decoded.');
  return toArrayBuffer(result);
};

/** sfnt (TTF/OTF) → WOFF2 */
export const sfntToWoff2 = async (buffer) => {
  if (!encoder) encoder = import('wawoff2/build/compress_binding.js?raw').then(m => startBinding(m.default, 'compress')).catch((err) => { encoder = null; throw err; });
  const mod = await encoder;
  const result = mod.compress(new Uint8Array(buffer));
  if (result === false) throw new Error('WOFF2 compression failed.');
  return toArrayBuffer(result);
};

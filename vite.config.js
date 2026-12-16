const fs = require('fs');
const { defineConfig } = require('vite');
const react = require('@vitejs/plugin-react');

/**
 * harfbuzzjs initialises itself with `init(await createHarfBuzz())`, which fetches
 * harfbuzz.wasm from disk. fetch() cannot read file:// URLs in the Electron build, so
 * let the app hand over the WASM bytes itself (see src/utils/hb.js).
 */
const harfbuzzEmbeddedWasm = () => ({
  name: 'harfbuzz-embedded-wasm',
  enforce: 'pre',
  transform(code, id) {
    const file = id.split('?')[0];
    // The WASM is passed in as bytes, so don't let Vite copy harfbuzz.wasm into the build
    if (/harfbuzzjs[\\/]dist[\\/]harfbuzz\.js$/.test(file)) {
      return code.replace('new URL("harfbuzz.wasm",import.meta.url).href', '"harfbuzz.wasm"');
    }
    if (!/harfbuzzjs[\\/]dist[\\/]index\.mjs$/.test(file)) return null;
    const target = 'init(await createHarfBuzz());';
    if (!code.includes(target)) this.error('harfbuzzjs changed: update the harfbuzz-embedded-wasm plugin');
    return code.replace(target, 'init(await createHarfBuzz(globalThis.__glyphscopexHarfBuzz || {}));');
  },
});

// Content Security Policy for the built app (web and Electron). Nothing is loaded from other
// sites; 'unsafe-eval' is needed by the WOFF2 module and WebAssembly. Not used by the dev
// server, whose hot reload relies on inline scripts.
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-eval' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data: blob:",
  "connect-src 'self' data: blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ');
const contentSecurityPolicy = () => ({
  name: 'content-security-policy',
  apply: 'build',
  transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' }],
});

/** Runs public/theme-init.js before the page is drawn (a classic script, so Vite leaves it as is). */
const themeInit = () => ({
  name: 'theme-init',
  transformIndexHtml: () => [{ tag: 'script', attrs: { src: './theme-init.js' }, injectTo: 'head' }],
});

/** `import data from 'x.wasm?base64'` → the file as a base64 string (bundled, no fetch). */
const wasmBase64 = () => ({
  name: 'wasm-base64',
  enforce: 'pre',
  load(id) {
    if (!id.endsWith('.wasm?base64')) return null;
    const file = id.slice(0, -'?base64'.length);
    return `export default ${JSON.stringify(fs.readFileSync(file).toString('base64'))};`;
  },
});

module.exports = defineConfig({
  plugins: [wasmBase64(), harfbuzzEmbeddedWasm(), contentSecurityPolicy(), themeInit(), react()],
  base: './',
  // Pre-bundling would skip the transform above
  optimizeDeps: { exclude: ['harfbuzzjs'] },
  build: {
    // unicodeNamesData.js (~1.8 MB of Unicode character names) is lazy-loaded on start-up,
    // and the HarfBuzz / WOFF2 chunks embed their WASM; their sizes are expected.
    chunkSizeWarningLimit: 6000,
  },
});

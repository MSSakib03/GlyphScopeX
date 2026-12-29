const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { defineConfig } = require('vite');
const react = require('@vitejs/plugin-react');
const site = require('./site/build');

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
const MODELS = 'https://glyphscopex.vercel.app/models/';
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-eval' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  `font-src 'self' data: blob: ${MODELS}`, // the desktop app has the small model fonts; the slices of the East Asian ones come from the app's own site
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

/**
 * A head of its own for each page of the app, the guide pages, sitemap.xml and robots.txt
 * (site/build.js). Offline, the guides are kept too and every other address opens the app.
 */
const sitePages = () => ({
  name: 'site-pages',
  transformIndexHtml: { order: 'pre', handler: (html) => site.appPage(html, 'home') },
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      const page = site.guidePages()[`${req.url.split(/[?#]/)[0].slice(1)}.html`];
      if (!page) { next(); return; }
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.end(page);
    });
  },
  writeBundle({ dir }) {
    const index = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
    Object.entries(site.extraFiles(index)).forEach(([name, text]) => fs.writeFileSync(path.join(dir, name), text));
  },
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

/**
 * The shape tools (PathKit, about 470 kB) are in the build once: a worker is handed them by the page
 * (src/fontlab/engine/pathops.js `pathKitParts` → `takePathKit`), so in a worker's own build they are left out.
 */
const shapeToolsFromThePage = () => ({
  name: 'shape-tools-from-the-page',
  enforce: 'pre',
  resolveId(id) { return /^pathkit-wasm\/bin\/pathkit\.(js\?raw|wasm\?base64)$/.test(id) ? '\0shape-tools-from-the-page' : null; },
  load(id) { return id === '\0shape-tools-from-the-page' ? 'export default null;' : null; },
});

/**
 * Offline use: sw.js keeps every file of this build (the app is all client-side, about 12 MB),
 * so the app opens and works without a connection once it has been opened online. A new build
 * gets a new list and a new cache name; src/pwa.js offers the reload.
 */
const serviceWorker = () => ({
  name: 'service-worker',
  apply: 'build',
  generateBundle(_, bundle) {
    const pub = path.join(__dirname, 'public');
    const fromPublic = fs.readdirSync(pub).filter(f => fs.statSync(path.join(pub, f)).isFile());
    const page = site.appPage(fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8'), 'home') + CSP; // (the built page itself is not in the bundle yet)
    const files = ['./', ...Object.keys(bundle).filter(f => f !== 'index.html'), ...fromPublic.filter(f => f !== 'sw.js')].sort();
    // By name and content: theme-init.js, the manifest and the icons keep their names when they change
    const hash = crypto.createHash('sha256');
    files.forEach(f => {
      const made = bundle[f];
      hash.update(`\n${f}\n`).update(f === './' ? page : made ? made.code ?? made.source : fs.readFileSync(path.join(pub, f)));
    });
    const pictures = fs.readdirSync(path.join(pub, 'guide-img')).map(f => `guide-img/${f}`);
    pictures.forEach(f => hash.update(`\n${f}\n`).update(fs.readFileSync(path.join(pub, f))));
    const guides = Object.entries(site.guidePages()).map(([f, html]) => { hash.update(html); return `./${f.replace(/\.html$/, '')}`; });
    const version = hash.digest('hex').slice(0, 12);
    const template = fs.readFileSync(path.join(__dirname, 'src', 'sw-template.js'), 'utf8');
    this.emitFile({ type: 'asset', fileName: 'sw.js', source: template.replace('__VERSION__', version).replace('[/* __FILES__ */]', JSON.stringify(files)).replace('[/* __GUIDES__ */]', JSON.stringify([...pictures, ...guides])) });
  },
});

module.exports = defineConfig({
  plugins: [wasmBase64(), harfbuzzEmbeddedWasm(), contentSecurityPolicy(), themeInit(), sitePages(), serviceWorker(), react()],
  base: './',
  // Pre-bundling would skip the transform above
  optimizeDeps: { exclude: ['harfbuzzjs'] },
  // the script runner's worker (src/studio/scriptWorker.js) imports the same engine modules; src/utils/woff2Worker.js is the other one
  worker: { format: 'es', plugins: () => [shapeToolsFromThePage(), wasmBase64(), harfbuzzEmbeddedWasm()] },
  // fonts are built and shaped for real in the tests: on a busy computer that takes longer than vitest's 5 s
  test: { dir: 'tests', testTimeout: 30000 },
  build: {
    // unicodeNamesData.js (~1.8 MB of Unicode character names) is lazy-loaded on start-up,
    // and the HarfBuzz / WOFF2 chunks embed their WASM; their sizes are expected.
    chunkSizeWarningLimit: 6000,
  },
});

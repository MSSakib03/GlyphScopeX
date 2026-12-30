/* GlyphScopeX service worker (vite.config.js fills in the version and the file list). */
const CACHE = 'glyphscopex-__VERSION__';
const FILES = [/* __FILES__ */];
const GUIDES = [/* __GUIDES__ */]; // the guide pages and their pictures
const PATIENCE = 2500; // ms a page may take over the network before the kept one is shown

self.addEventListener('install', (event) => {
  // a few at a time, so that the page the person is working in keeps its line and its processor
  // (assets/ files are named by their content; one of another name may lie in the browser's own cache from the version before)
  const fresh = (f) => (f.startsWith('assets/') ? f : new Request(f, { cache: 'no-cache' }));
  const all = async (cache) => { for (let i = 0; i < FILES.length; i += 4) await cache.addAll(FILES.slice(i, i + 4).map(fresh)); };
  event.waitUntil(caches.open(CACHE).then((cache) => all(cache)
    // the app works without the guides, so one that can't be had, or never comes, doesn't stop the rest
    .then(() => Promise.all(GUIDES.map(async (f) => {
      try { await cache.add(new Request(f, { cache: 'no-cache', signal: AbortSignal.timeout(15000) })); } catch { /* read online */ }
    })))));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('glyphscopex-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// The page asks for the new version once the person agrees to reload
self.addEventListener('message', (event) => {
  if (event.data === 'skip-waiting') self.skipWaiting();
  if (event.data === 'store') event.ports[0]?.postMessage(CACHE); // so a page can tell whether it is of this version
});

// (nothing is kept under an address with a query, so it is taken off here: with `ignoreSearch` the browser opens every kept file to
// compare its address, for each file a page asks for, and that takes seconds on a busy computer)
const own = (req) => caches.match(/[?#]/.test(req.url) ? req.url.split(/[?#]/)[0] : req);
const isGuide = (req) => GUIDES.some((f) => new URL(f, self.location.href).pathname === new URL(req.url).pathname);
/** A guide that could not be had when this version was installed is kept once it comes. */
const keepGuide = async (req, res) => {
  if (!res.ok || res.redirected || !isGuide(req) || await own(req)) return;
  try { await (await caches.open(CACHE)).put(req.url.split(/[?#]/)[0], res); } catch { /* no room */ }
};

/**
 * A page from the network, so a new version shows at once; the kept one when offline, and also when the
 * network takes the request but doesn't answer in time (such a request never fails by itself).
 */
const page = async (req) => {
  // the whole page has to be here, not only the start of the answer
  const online = fetch(req).then(async (res) => { await res.clone().arrayBuffer(); await keepGuide(req, res.clone()); return res; });
  let timer;
  const late = new Promise((resolve) => { timer = setTimeout(resolve, PATIENCE); });
  const res = await Promise.race([online, late]).catch(() => null);
  clearTimeout(timer);
  if (res) return res;
  const hit = await own(req);
  if (hit) return hit;
  // any other address is the app; the app in place of a guide that is only slow would be the wrong page
  const app = () => caches.match('./');
  return isGuide(req) ? online.catch(async (err) => { const kept = await app(); if (kept) return kept; throw err; }) : await app() || online;
};

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.mode === 'navigate') { event.respondWith(page(req)); return; }
  // Files of the build never change under one name: the kept copy first; and the network where the store can't be read
  event.respondWith(own(req).catch(() => null).then((hit) => hit || fetch(req)));
});

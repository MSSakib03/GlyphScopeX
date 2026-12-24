/* GlyphScopeX service worker (vite.config.js fills in the version and the file list). */
const CACHE = 'glyphscopex-__VERSION__';
const FILES = [/* __FILES__ */];
const GUIDES = [/* __GUIDES__ */]; // the guide pages and their pictures
const PATIENCE = 2500; // ms a page may take over the network before the kept one is shown

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)
    // the app works without the guides, so one that can't be had, or never comes, doesn't stop the rest
    .then(() => Promise.all(GUIDES.map(async (f) => {
      try { await cache.add(new Request(f, { signal: AbortSignal.timeout(15000) })); } catch { /* read online */ }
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
self.addEventListener('message', (event) => { if (event.data === 'skip-waiting') self.skipWaiting(); });

/** The kept page of an address: a guide's own; any other address is the app. */
const keptPage = (req) => caches.match(req, { ignoreSearch: true }).then((hit) => hit || caches.match('./'));

/**
 * A page from the network, so a new version shows at once; the kept one when offline, and also when the
 * network takes the request but doesn't answer in time (such a request never fails by itself).
 */
const page = async (req) => {
  // the whole page has to be here, not only the start of the answer
  const online = fetch(req).then(async (res) => { await res.clone().arrayBuffer(); return res; });
  let timer;
  const late = new Promise((resolve) => { timer = setTimeout(resolve, PATIENCE); });
  const res = await Promise.race([online, late]).catch(() => null);
  clearTimeout(timer);
  return res || await keptPage(req) || online;
};

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.mode === 'navigate') { event.respondWith(page(req)); return; }
  // Files of the build never change under one name: the kept copy first
  event.respondWith(caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req)));
});

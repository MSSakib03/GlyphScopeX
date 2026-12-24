// Packs and unpacks WOFF2 away from the page, which would stand still meanwhile (see woff2.js).
// The page sends the module's source with the first job of a kind, so it isn't in the build twice.
import { runBinding, start } from './woff2Binding';

self.onmessage = async ({ data: { id, kind, source, bytes } }) => {
  try { await start(kind, source); } catch { self.postMessage({ id, unable: true }); return; }
  try {
    const buffer = await runBinding(kind, bytes);
    self.postMessage({ id, buffer }, buffer ? [buffer] : []);
  } catch (err) { self.postMessage({ id, error: err?.message || String(err) }); }
};
self.postMessage({ ready: true });

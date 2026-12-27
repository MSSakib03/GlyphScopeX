// Offline use and installing the app (the service worker is built by vite.config.js).

let installEvent = null;
const installListeners = new Set();
const tellInstall = () => installListeners.forEach(fn => fn(!!installEvent));

/** Whether the browser offers to install the app now; `fn(available)` hears of changes. */
export const onInstallChange = (fn) => { installListeners.add(fn); fn(!!installEvent); return () => installListeners.delete(fn); };

/** Ask the browser to install the app. @returns {Promise<boolean>} whether it was installed */
export const installApp = async () => {
  if (!installEvent) return false;
  const e = installEvent; installEvent = null; tellInstall();
  e.prompt();
  const { outcome } = await e.userChoice;
  return outcome === 'accepted';
};

/** Only the built site over https (or on this computer) has a service worker; not the desktop app. */
export const canWorkOffline = () => typeof navigator !== 'undefined' && 'serviceWorker' in navigator
  && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1');

const TAB_LOCK = 'glyphscopex-tab';
/** Every tab holds a shared lock as long as it is open, so a tab can tell whether it is alone. */
const holdTabLock = () => { navigator.locks?.request(TAB_LOCK, { mode: 'shared' }, () => new Promise(() => {})).catch(() => {}); };
const isOnlyTab = async () => {
  try { return (await navigator.locks.query()).held.filter(l => l.name === TAB_LOCK).length <= 1; } catch { return false; }
};

/** The name of the store a worker keeps its files in; null from one that doesn't say (an old one, or one that has stopped). */
const storeOf = (worker) => new Promise((resolve) => {
  const line = new MessageChannel();
  line.port1.onmessage = (e) => { resolve(e.data); line.port1.close(); };
  worker.postMessage('store', [line.port2]);
  setTimeout(resolve, 3000, null);
});
/** Whether this page is of the version `worker` keeps: a refresh brings the new page before its worker is there. */
const isPageOf = async (worker) => {
  try {
    const cacheName = worker && await storeOf(worker);
    const files = [...document.querySelectorAll('script[type=module][src], link[rel=stylesheet][href]')].map(e => e.src || e.href).filter(u => u.startsWith(location.origin));
    return !!cacheName && files.length > 0 && (await Promise.all(files.map(u => caches.match(u, { cacheName })))).every(Boolean);
  } catch { return false; }
};

/**
 * Register the service worker.
 * @param {{ onReady?: () => void, onUpdate?: (apply: () => void) => void }} handlers
 *   onReady: the app has just been kept for offline use (the first time);
 *   onUpdate: a new version is waiting; `apply()` switches to it and reloads.
 */
export const startPwa = ({ onReady, onUpdate } = {}) => {
  if (typeof window === 'undefined') return;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvent = e; tellInstall(); });
  window.addEventListener('appinstalled', () => { installEvent = null; tellInstall(); });
  if (!import.meta.env.PROD || !canWorkOffline()) return;
  holdTabLock();
  // No worker serves the page on the first visit, and none after a hard reload, although one is kept then
  let unserved = !navigator.serviceWorker.controller;
  let kept = false;
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', async () => {
    const first = unserved; unserved = false;
    if (first && !kept) return; // the first worker taking over is no update; any later one is
    if (await isPageOf(navigator.serviceWorker.controller)) return; // the page is that version already
    // After a hard reload a new version takes over by itself, and the files of the one on the page
    // are gone: only a reload puts that right
    if (first) { onUpdate?.(() => window.location.reload()); return; }
    if (reloading) return;
    reloading = true;
    window.location.reload();
  });
  const watch = (reg) => {
    kept = !!reg.active;
    // A new version is ready. `fresh`: it was when the page opened, so nothing has been done here yet and it is
    // taken at once. A page that is that version already takes it without a word. With other tabs open it is not
    // taken, as that reloads them: an old page offers it, a new one leaves it to them.
    const ready = async (worker, fresh) => {
      const [alone, same] = await Promise.all([isOnlyTab(), isPageOf(worker)]);
      if (alone && (same || fresh)) worker.postMessage('skip-waiting');
      else if (!same) onUpdate?.(() => worker.postMessage('skip-waiting'));
    };
    if (reg.waiting && navigator.serviceWorker.controller) ready(reg.waiting, true);
    // a tab that stays open for days hears of new versions as well
    let asked = Date.now();
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible' || Date.now() - asked < 3600000) return;
      asked = Date.now(); reg.update().catch(() => { /* offline */ });
    });
    reg.addEventListener('updatefound', () => {
      const worker = reg.installing;
      worker?.addEventListener('statechange', () => {
        if (worker.state !== 'installed') return;
        if (navigator.serviceWorker.controller) ready(worker, false);
        else if (!kept) onReady?.();
      });
    });
  };
  const register = () => navigator.serviceWorker.register('./sw.js').then(watch).catch((err) => console.warn('Offline use is not available:', err));
  // the first visit fetches the whole app for offline use: that waits until the page stands and has nothing to do. Later visits
  // only ask for a new version
  const calm = () => { if (navigator.serviceWorker.controller) { register(); return; } setTimeout(() => (window.requestIdleCallback ? window.requestIdleCallback(register, { timeout: 15000 }) : register()), 5000); };
  if (document.readyState === 'complete') calm(); else window.addEventListener('load', calm, { once: true });
};

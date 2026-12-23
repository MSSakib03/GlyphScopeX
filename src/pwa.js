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
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // The first worker taking over is no update; any later one is. After a hard reload a new version takes
    // over by itself, and the files of the one on the page are gone: only a reload puts that right
    if (unserved) { unserved = false; if (kept) onUpdate?.(() => window.location.reload()); return; }
    if (reloading) return;
    reloading = true;
    window.location.reload();
  });
  const watch = (reg) => {
    kept = !!reg.active;
    const offer = (worker) => onUpdate?.(() => worker.postMessage('skip-waiting'));
    // Opened or refreshed with a new version ready: nothing has been done on the page yet, so it is
    // taken at once. With other tabs open it is only offered, as taking it reloads them too.
    if (reg.waiting && navigator.serviceWorker.controller) {
      const ready = reg.waiting;
      isOnlyTab().then((alone) => { if (alone) ready.postMessage('skip-waiting'); else offer(ready); });
    }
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
        if (navigator.serviceWorker.controller) offer(worker);
        else if (!kept) onReady?.();
      });
    });
  };
  const register = () => navigator.serviceWorker.register('./sw.js').then(watch).catch((err) => console.warn('Offline use is not available:', err));
  if (document.readyState === 'complete') register(); else window.addEventListener('load', register, { once: true });
};

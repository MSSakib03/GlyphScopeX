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
  let firstTime = !navigator.serviceWorker.controller;
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // The first worker taking over is no update; any later one is
    if (firstTime) { firstTime = false; return; }
    if (reloading) return;
    reloading = true;
    window.location.reload();
  });
  const watch = (reg) => {
    const offer = (worker) => onUpdate?.(() => worker.postMessage('skip-waiting'));
    if (reg.waiting && navigator.serviceWorker.controller) offer(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const worker = reg.installing;
      worker?.addEventListener('statechange', () => {
        if (worker.state !== 'installed') return;
        if (navigator.serviceWorker.controller) offer(worker);
        else onReady?.();
      });
    });
  };
  const register = () => navigator.serviceWorker.register('./sw.js').then(watch).catch((err) => console.warn('Offline use is not available:', err));
  if (document.readyState === 'complete') register(); else window.addEventListener('load', register, { once: true });
};

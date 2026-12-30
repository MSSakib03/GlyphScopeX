// The automatic backup of the desktop app: when a project changed since the last one, and at most as often as the person set, all projects go as one ZIP
// into the folder they chose (desktop/backup.js writes it and clears old ones). It is the same ZIP as "Back up all" makes.
import { lastChange } from '../fontlab/changeNote';
import { desktop, sendBlob } from './desktop';

const KEY = 'gsx-auto-backup'; // { change, folder }: what the last backup holds, and where it went
export const BACKED_UP = 'gsx-auto-backup';
const LOOK = 60000; const FIRST = 20000; const AGAIN = 10 * 60000; // after a fault it is tried again so much later

const holds = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
/** Whether a backup is due. `state`: what desktop().backup.state() gives; `change`: `lastChange()`. */
export const isDue = (state, change, was = holds(), now = Date.now()) => {
  if (!state.folder) return false;
  if (was.folder !== state.folder) return true;
  if (change === (was.change || '')) return false;
  return !state.last || now - state.last.at >= state.every * 60000 || state.last.at > now; // (the clock was put back)
};

let running = null; let fault = null; let faultAt = 0;
const said = () => window.dispatchEvent(new Event(BACKED_UP));
/** What went wrong the last time, in words, or null. */
export const backupFault = () => fault;
export const isBackingUp = () => !!running;
const why = (err) => ({ QuotaExceededError: 'there is no room left in the folder', NotAllowedError: 'the computer does not allow writing in the folder', NotFoundError: 'the folder is not there. If it is on a drive, connect that' }[err?.name] || err?.message || String(err));

/** Make a backup now. @returns {Promise<{ state?, count, failed, partly, why? }>} */
export const backUpNow = () => {
  running ||= (async () => {
    const change = lastChange(); const { backup } = desktop(); said();
    try {
      const { backUpAll } = await import('../studio/backup'); const { folder, there } = await backup.state(); if (!there) throw Object.assign(new Error(), { name: 'NotFoundError' });
      const { blob, count, failed, partly } = await backUpAll([]); const whole = !failed.length && !partly.length;
      const state = blob ? await sendBlob(backup.begin, blob, { whole }) : await backup.state();
      const names = [...failed, ...partly].map(f => `“${f.name}”`); fault = whole ? null : `${names.slice(0, 4).join(', ')}${names.length > 4 ? ` and ${names.length - 4} more` : ''} could not be read whole. The older backups all stay`;
      if (blob || !failed.length) localStorage.setItem(KEY, JSON.stringify({ change, folder })); else faultAt = Date.now();
      return { state, count, failed, partly, why: fault };
    } catch (err) { console.error(err); fault = why(err); faultAt = Date.now(); return { count: 0, failed: [], partly: [], why: fault }; }
    finally { running = null; setTimeout(said); }
  })();
  return running;
};

/** Look now and then whether a backup is due. `onFault(words)` hears of each new fault once. */
export const startAutoBackup = ({ onFault = () => {}, first = FIRST, every = LOOK } = {}) => {
  if (!desktop()) return () => {};
  let told = null; let off = false; let timer;
  const look = async () => {
    try {
      if (!running && Date.now() - faultAt >= AGAIN && isDue(await desktop().backup.state(), lastChange())) { const { why: wrong } = await backUpNow(); if (wrong && wrong !== told) onFault(wrong); told = wrong || null; }
    } catch (err) { console.error(err); }
    if (!off) timer = setTimeout(look, every);
  };
  timer = setTimeout(look, first); return () => { off = true; clearTimeout(timer); };
};

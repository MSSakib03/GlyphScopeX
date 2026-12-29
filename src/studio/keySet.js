// The keys of the Studio as they are now: the usual ones, with what the user changed in the window of the keys (KeysDialog.jsx).
// Commands, tools, tooltips and help texts all ask here, so that a changed key is shown wherever the usual one stood.

import { useSyncExternalStore } from 'react';
import { KEYS_PREF, cleanKeys, heldKey, setPref, subscribePrefs } from '../fontlab/labPrefs';

const raw = () => { try { return globalThis.localStorage?.getItem(KEYS_PREF) ?? ''; } catch { return ''; } };
let from = null; let map = {};
/** What the user changed: { command id: combo or '' }. */
export const ownKeys = () => { const now = raw(); if (now !== from) { from = now; try { map = cleanKeys(JSON.parse(now || '{}')); } catch { map = {}; } } return map; };
export const setOwnKeys = (next) => setPref(KEYS_PREF, next);
/** Draws the component again when a key changes; the value is new then. */
export const useKeySet = () => useSyncExternalStore(subscribePrefs, raw, () => '');

const usualOf = new Map(); // usual key → the command that has it (for the help texts, which name keys)
const listOf = (keys) => [].concat(keys || []).filter(Boolean);
const learn = (id, usual) => listOf(usual).forEach(k => { if (!usualOf.has(k)) usualOf.set(k, id); });
/** The keys a command has now, given its usual ones: the changed one stands for all that are not fixed. In the form they came in. */
export const keysNow = (id, usual) => {
  learn(id, usual); const own = ownKeys()[id]; if (own === undefined) return usual;
  const all = [own, ...listOf(usual).filter(heldKey)].filter(Boolean); return all.length > 1 ? all : all[0] || '';
};
/** Presses the key a command has now, for what reaches the window's commands only by their keys. False when it has none. */
export const pressKeyOf = (id, usual) => {
  const parts = (listOf(keysNow(id, usual))[0] || '').split(/\+(?=.)/); const key = parts.pop(); if (!key) return false; const held = (m) => parts.includes(m); const one = key.length === 1;
  document.body.dispatchEvent(new KeyboardEvent('keydown', { // (from the page, as a real key comes: sent to the window itself it passes by the Studio's listener, which is put on again at every key)
     key: one ? key.toLowerCase() : key, code: /^[a-z]$/i.test(key) ? `Key${key.toUpperCase()}` : /^\d$/.test(key) ? `Digit${key}` : one ? '' : key, ctrlKey: held('Ctrl'), altKey: held('Alt'), shiftKey: held('Shift'), bubbles: true,
  })); return true;
};
/** A command with the keys it has now; `usual` keeps the first ones. */
export const withOwnKeys = (c) => { if (!c.id) return c; const usual = c.usual ?? c.keys; const keys = keysNow(c.id, usual); return keys === c.keys && !c.usual ? c : { ...c, keys, usual }; };
/** A tool whose `keys` are always those of now. */
export const liveTool = (x, id = `tool-${x.id}`) => { const usual = x.keys; learn(id, usual); return Object.defineProperty({ ...x, usual, cmd: id }, 'keys', { enumerable: true, get: () => listOf(keysNow(id, usual))[0] || '' }); };

const swap = (k) => { const id = usualOf.get(k); const own = id === undefined ? undefined : ownKeys()[id]; return own === undefined || heldKey(k) ? k : own; };
/** A help text that names usual keys, with the keys of now: "Fit (Ctrl+0)" → "Fit (Alt+0)". */
export const swapKeys = (text) => {
  if (!text || !Object.keys(ownKeys()).length) return text;
  if (usualOf.has(text)) return swap(text) || 'No key';
  const two = /^(\S) and (\S)$/.exec(text); if (two) return `${swap(two[1]) || 'no key'} and ${swap(two[2]) || 'no key'}`;
  return text.replace(/ ?\(((?:(?:Ctrl|Alt|Shift)\+)*(?:F\d{1,2}|[^\s()]))\)/g, (all, k) => { const now = swap(k); return now === k ? all : now ? all.replace(k, () => now) : ''; })
    .replace(/(?<![(\w])(?:(?:Ctrl|Alt|Shift)\+)+(?:F\d{1,2}|[^\s().,;:]|[.,;:](?=\s|$))(?!\w)/g, k => swap(k) || 'no key');
};

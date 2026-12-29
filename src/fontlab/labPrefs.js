// Font Lab preferences kept in this browser: one place to read and change them, so the
// Settings dialog and the views that use a setting stay in step (FontLab Preferences).

import { useSyncExternalStore } from 'react';

const EVENT = 'gsx-lab-pref';
const read = (key) => { try { return globalThis.localStorage?.getItem(key) ?? null; } catch { return null; } };

/** A stored value (JSON; texts kept by older versions are raw); `fallback` when unset. */
export const getPref = (key, fallback) => {
  const raw = read(key);
  if (raw === null) return fallback;
  try { return JSON.parse(raw); } catch { return raw; }
};
export const setPref = (key, value) => {
  try { globalThis.localStorage?.setItem(key, JSON.stringify(value)); } catch { /* private mode */ }
  try { globalThis.dispatchEvent?.(new CustomEvent(EVENT, { detail: key })); } catch { /* no window */ }
};
export const subscribePrefs = (fn) => {
  const on = () => fn();
  globalThis.addEventListener?.(EVENT, on); globalThis.addEventListener?.('storage', on);
  return () => { globalThis.removeEventListener?.(EVENT, on); globalThis.removeEventListener?.('storage', on); };
};
/** [value, set] for a preference; every view using the same key updates together. */
export const usePref = (key, fallback) => {
  const raw = useSyncExternalStore(subscribePrefs, () => read(key), () => null);
  let value = fallback;
  if (raw !== null) { try { value = JSON.parse(raw); } catch { value = raw; } }
  return [value, (v) => setPref(key, v)];
};

// ---- keyboard shortcuts -------------------------------------------------------------------------
// What the user changed: { command id: combo, or '' for no key }. A command that is not in it has its usual keys (src/studio/keySet.js).

export const KEYS_PREF = 'gsx.lab.keys';
const MOD_NAMES = { Control: 1, Meta: 1, Shift: 1, Alt: 1, AltGraph: 1, CapsLock: 1, Dead: 1, Process: 1, Unidentified: 1 };
const PLACES = { BracketLeft: '[', BracketRight: ']' };

/** A key press as text, like "Ctrl+Shift+K" (Cmd counts as Ctrl). Null for a lone modifier. A letter or digit of another layout (Bangla) is named by its place. */
export const comboOf = (e) => {
  if (!e?.key || MOD_NAMES[e.key]) return null;
  const letter = /^Key([A-Z])$/.exec(e.code || '')?.[1]; const digit = /^Digit(\d)$/.exec(e.code || '')?.[1];
  let k = e.key === ' ' ? 'Space' : e.key.length === 1 ? e.key.toUpperCase() : e.key; let shift = e.shiftKey;
  if (letter && !/^[A-Z]$/.test(k)) k = letter; else if (digit) k = digit; else if (e.altKey && PLACES[e.code]) k = PLACES[e.code];
  if (k.length === 1 && !/[A-Z0-9]/.test(k)) shift = false; // '?' or '+' is a key of its own
  return [(e.ctrlKey || e.metaKey) && 'Ctrl', e.altKey && 'Alt', shift && 'Shift', k].filter(Boolean).join('+');
};

const last = (combo) => (combo.endsWith('++') || combo === '+' ? '+' : combo.split('+').pop());
const ALWAYS = new Set(['Escape', 'Enter', 'Tab', 'Space', 'Backspace', 'Delete', 'Home', 'End', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']);
/** Keys that stay as they are in every editor, and those the canvas uses itself. */
const STAY = new Set(['Ctrl+Z', 'Ctrl+Y', 'Ctrl+Shift+Z', 'Ctrl+C', 'Ctrl+V', 'Ctrl+X', 'Ctrl+A', 'Ctrl+K', '?', '1', '2', '3', '4', 'Shift+4', ';', '[', ']']);
const BROWSER = /^(Ctrl\+(Shift\+)?[WTNRLQ]|Ctrl\+Shift\+[IJ]|Ctrl\+[HM1-9]|Shift\+F5|Ctrl\+(Shift\+)?F5|F5|F11|F12|Alt\+F4)$/;
/** Whether a combo can't be given to a command: 'stays', 'browser', or null. */
export const heldKey = (combo) => (ALWAYS.has(last(combo)) || STAY.has(combo) ? 'stays' : BROWSER.test(combo) ? 'browser' : null);

/** A stored map, with only what makes sense in it. */
export const cleanKeys = (map) => (map && typeof map === 'object' && !Array.isArray(map) ? Object.fromEntries(Object.entries(map).filter(([, v]) => typeof v === 'string' && (!v || !heldKey(v)))) : {});

/**
 * Give `id` a key ('' for none, null for its usual ones).
 * @param {{ id, usual: string[], keys: string[] }[]} list  every command with its usual keys and those it has now
 * @param {{ from?: 'take'|'swap' }} [opts]  what happens to the command that has the key now
 * @returns {{ map } | { held: 'stays'|'browser' } | { clash: object }}
 */
export const assignKey = (map, list, id, combo, { from = null } = {}) => {
  const next = { ...map }; const own = list.find(c => c.id === id); if (!own) return { map: next };
  const wanted = combo === null ? own.usual : combo ? [combo] : [];
  if (combo && heldKey(combo)) return { held: heldKey(combo) };
  const others = list.filter(c => c.id !== id && c.keys.some(k => wanted.includes(k) && !heldKey(k)));
  if (others.length && !from) return { clash: others[0] };
  const free = own.keys.find(k => !heldKey(k)) || '';
  others.forEach((o, i) => { next[o.id] = from === 'swap' && !i ? free : ''; });
  if (combo === null || (combo && own.usual.find(k => !heldKey(k)) === combo)) delete next[id]; else next[id] = combo;
  others.forEach((o) => { if (next[o.id] && o.usual.find(k => !heldKey(k)) === next[o.id]) delete next[o.id]; });
  return { map: next };
};

// ---- workspaces ----------------------------------------------------------------------------------

export const WORKSPACES_PREF = 'gsx.lab.workspaces';
/** Ready-made layouts; the user's own are added after them. */
export const BUILT_IN_WORKSPACES = [
  { name: 'Drawing', mode: 'text', inspOpen: true, inspTab: 'glyph', builtIn: true },
  { name: 'Spacing and kerning', mode: 'text', inspOpen: true, inspTab: 'kerning', builtIn: true },
  { name: 'Glyph overview', mode: 'glyphs', inspOpen: true, inspTab: 'glyph', layout: 'grid', builtIn: true },
  { name: 'Features', mode: 'rules', inspOpen: false, featuresTab: 'rules', builtIn: true },
  { name: 'Review and download', mode: 'check', inspOpen: true, inspTab: 'export', builtIn: true },
];

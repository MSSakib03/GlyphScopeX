// Font Lab preferences kept in this browser: one place to read and change them, so the
// Settings dialog and the views that use a setting stay in step (FontLab Preferences).

import { useSyncExternalStore } from 'react';

const EVENT = 'gsx-lab-pref';
const read = (key) => { try { return globalThis.localStorage?.getItem(key) ?? null; } catch { return null; } };

/** A stored value, JSON when it parses, else the raw string; `fallback` when unset. */
export const getPref = (key, fallback) => {
  const raw = read(key);
  if (raw === null) return fallback;
  try { return JSON.parse(raw); } catch { return raw; }
};
export const setPref = (key, value) => {
  try { globalThis.localStorage?.setItem(key, typeof value === 'string' ? value : JSON.stringify(value)); } catch { /* private mode */ }
  try { globalThis.dispatchEvent?.(new CustomEvent(EVENT, { detail: key })); } catch { /* no window */ }
};
const subscribe = (fn) => {
  const on = () => fn();
  globalThis.addEventListener?.(EVENT, on); globalThis.addEventListener?.('storage', on);
  return () => { globalThis.removeEventListener?.(EVENT, on); globalThis.removeEventListener?.('storage', on); };
};
/** [value, set] for a preference; every view using the same key updates together. */
export const usePref = (key, fallback) => {
  const raw = useSyncExternalStore(subscribe, () => read(key), () => null);
  let value = fallback;
  if (raw !== null) { try { value = JSON.parse(raw); } catch { value = raw; } }
  return [value, (v) => setPref(key, v)];
};

// ---- keyboard shortcuts -------------------------------------------------------------------------

export const KEYS_PREF = 'gsx.lab.keys';
const MOD_NAMES = { Control: 1, Meta: 1, Shift: 1, Alt: 1 };

/** A key press as text, like "Ctrl+Shift+K" (Cmd counts as Ctrl). Null for a lone modifier. */
export const comboOf = (e) => {
  if (!e?.key || MOD_NAMES[e.key]) return null;
  const k = e.key === ' ' ? 'Space' : e.key.length === 1 ? e.key.toUpperCase() : e.key;
  return [(e.ctrlKey || e.metaKey) && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', k].filter(Boolean).join('+');
};

/** Keys the editor itself needs: they can't be given to a command. */
export const RESERVED_KEYS = new Set(['Ctrl+K', 'Ctrl+Z', 'Ctrl+Y', 'Ctrl+Shift+Z', 'Ctrl+C', 'Ctrl+V', 'Ctrl+X', 'Ctrl+A', 'Ctrl+I', 'Ctrl+Shift+R', 'Escape', 'Enter', 'Tab', 'Backspace', 'Delete',
  'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']);
/** Keys that type or that the drawing tools use; a command may only take them with Ctrl or Alt. */
export const needsModifier = (combo) => !/^(Ctrl|Alt)\+/.test(combo) && !/^F\d{1,2}$/.test(combo.replace(/^Shift\+/, ''));

/** The command ids keyed by their own shortcut, for a key map { id: combo }. Later ids lose a clash. */
export const keyIndex = (map) => {
  const out = new Map();
  Object.entries(map || {}).forEach(([id, combo]) => { if (combo && !out.has(combo)) out.set(combo, id); });
  return out;
};

/** Give `id` the combo (null clears it); a command that had it loses it. Returns the new map, or { error }. */
export const assignKey = (map, id, combo) => {
  const next = { ...(map || {}) };
  if (!combo) { delete next[id]; return next; }
  if (RESERVED_KEYS.has(combo)) return { error: `${combo} is kept for the editor itself.` };
  if (needsModifier(combo)) return { error: 'Use Ctrl, Alt or a function key with it, so typing and the drawing tools keep their letters.' };
  Object.keys(next).forEach(k => { if (next[k] === combo) delete next[k]; });
  next[id] = combo;
  return next;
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

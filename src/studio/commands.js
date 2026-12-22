// Every Studio command lives here once. Menus, the command palette (Ctrl+K), keyboard shortcuts,
// "Repeat last command" and help all read the same list, so a command has one home.
//
// A command: { id, label, menu, keys?, when?(ctx) → true | 'why it can’t run', run(ctx), hint? }
// `keys` is written like 'Ctrl+Shift+Z' ('Ctrl' is ⌘ on a Mac), or a single key for tools.

export const MENUS = [
  { id: 'file', label: 'File' },
  { id: 'edit', label: 'Edit' },
  { id: 'glyph', label: 'Glyph' },
  { id: 'contour', label: 'Contour' },
  { id: 'metrics', label: 'Metrics' },
  { id: 'features', label: 'Features' },
  { id: 'font', label: 'Font' },
  { id: 'view', label: 'View' },
  { id: 'help', label: 'Help' },
];

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/i.test(navigator.userAgentData?.platform || navigator.platform || navigator.userAgent || '');

/** 'Ctrl+Shift+Z' → { ctrl, shift, alt, key } */
export const parseKeys = (keys) => {
  const parts = keys.split('+');
  const key = parts.pop();
  const mods = new Set(parts.map(m => m.toLowerCase()));
  return { ctrl: mods.has('ctrl'), shift: mods.has('shift'), alt: mods.has('alt'), key: key.length === 1 ? key.toLowerCase() : key };
};

/** How a shortcut is shown on this computer. */
export const showKeys = (keys) => (keys ? keys.split('+').map(k => (k === 'Ctrl' ? (isMac ? '⌘' : 'Ctrl') : k === 'Alt' ? (isMac ? '⌥' : 'Alt') : k === 'Shift' ? (isMac ? '⇧' : 'Shift') : k)).join(isMac ? '' : '+') : '');

/** Does a key event press this shortcut? */
export const pressed = (e, keys) => {
  const k = parseKeys(keys);
  const ctrl = e.ctrlKey || e.metaKey;
  if (ctrl !== k.ctrl || e.altKey !== k.alt) return false;
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  // a shifted character is its own key ('?' or '+'), so Shift only counts for letters and named keys
  if (k.key.length === 1 && !/[a-z0-9]/.test(k.key)) return key === k.key || e.code === k.key;
  if (e.shiftKey !== k.shift) return false;
  if (key === k.key) return true;
  // keys pressed on another keyboard layout (Bangla): use the physical key
  return k.key.length === 1 && /[a-z]/.test(k.key) && e.code === `Key${k.key.toUpperCase()}`;
};

/** Whether the key went to a text field (then single-key shortcuts must not fire). */
export const typingIn = (e) => {
  const t = e.target;
  return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
};

/** Can the command run now? true, or the reason it can't. */
export const canRun = (cmd, ctx) => {
  if (!cmd.when) return true;
  try { return cmd.when(ctx); } catch { return false; }
};

/** Find the command for a key event (null if none). */
export const commandForKey = (cmds, e) => {
  const typing = typingIn(e);
  return cmds.find(c => c.keys && (!typing || /Ctrl|Alt/.test(c.keys) || c.keys === 'Escape') && [].concat(c.keys).some(k => pressed(e, k))) || null;
};

/** Search the commands for the palette: every word must match the label, menu or hint. */
export const searchCommands = (cmds, q) => {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const real = cmds.filter(c => c.id && c.label); // not the menus' separators
  if (!words.length) return real;
  return real.filter((c) => {
    const hay = `${c.label} ${c.menuLabel || ''} ${c.hint || ''} ${c.id}`.toLowerCase();
    return words.every(w => hay.includes(w));
  });
};

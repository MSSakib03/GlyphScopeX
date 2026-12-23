// Every Studio command lives here once. Menus, the command palette (Ctrl+K), keyboard shortcuts,
// "Repeat last command" and help all read the same list, so a command has one home.
//
// A command: { id, label, menu, keys?, when?(ctx) → true | 'why it can’t run', run(ctx), hint? }
// `keys` is written like 'Ctrl+Shift+Z' ('Ctrl' is ⌘ on a Mac), or a single key for tools.

import { clearGlyphs, decompose, setOutline, setSpacing } from '../fontlab/engine/edits';
import { masterAsProject, setMasterGlyph } from '../fontlab/engine/masters';
import { resolveContours } from '../fontlab/engine/project';
import { setMeta } from '../fontlab/engine/source';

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
const split = (keys) => (keys.endsWith('++') ? [...keys.slice(0, -2).split('+'), '+'] : keys.split('+')); // 'Ctrl++' is Ctrl and the plus key
export const parseKeys = (keys) => {
  const parts = split(keys);
  const key = parts.pop();
  const mods = new Set(parts.map(m => m.toLowerCase()));
  return { ctrl: mods.has('ctrl'), shift: mods.has('shift'), alt: mods.has('alt'), key: key.length === 1 ? key.toLowerCase() : key };
};

/** How a shortcut is shown on this computer. */
export const showKeys = (keys) => (keys ? split(keys).map(k => (k === 'Ctrl' ? (isMac ? '⌘' : 'Ctrl') : k === 'Alt' ? (isMac ? '⌥' : 'Alt') : k === 'Shift' ? (isMac ? '⇧' : 'Shift') : k)).join(isMac ? '' : '+') : '');

// where a key sits, for layouts that give another character there (Bangla digits, Option on a Mac)
const CODES = { '[': 'BracketLeft', ']': 'BracketRight' };
/** Does a key event press this shortcut? */
export const pressed = (e, keys) => {
  const k = parseKeys(keys);
  const ctrl = e.ctrlKey || e.metaKey;
  if (ctrl !== k.ctrl || e.altKey !== k.alt) return false;
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  // a shifted character is its own key ('?' or '+'), so Shift only counts for letters and named keys
  if (k.key.length === 1 && !/[a-z0-9]/.test(k.key)) return key === k.key || ((k.ctrl || k.alt) && !!CODES[k.key] && e.code === CODES[k.key]);
  if (e.shiftKey !== k.shift) return false;
  if (key === k.key) return true;
  // keys pressed on another keyboard layout (Bangla): use the physical key
  if (k.key.length !== 1) return false;
  return /[a-z]/.test(k.key) ? e.code === `Key${k.key.toUpperCase()}` : e.code === `Digit${k.key}`;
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

// what these keys do in a text field belongs to the text
const TEXT_KEYS = new Set(['Ctrl+A', 'Ctrl+C', 'Ctrl+V', 'Ctrl+X', 'Ctrl+Z', 'Ctrl+Shift+Z', 'Ctrl+Y', 'Ctrl+D', 'Delete', 'Backspace']);
/** Find the command for a key event (null if none). */
export const commandForKey = (cmds, e) => {
  const typing = typingIn(e);
  return cmds.find(c => c.keys && [].concat(c.keys).some(k => (!typing || (/Ctrl|Alt/.test(k) && !TEXT_KEYS.has(k)) || k === 'Escape') && pressed(e, k))) || null;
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

// ---------------------------------------------------------------------------
// What copy, paste and delete do to the project
// ---------------------------------------------------------------------------
const scaled = (contours, k) => contours.map(c => c.map(pt => ({ ...pt, x: Math.round(pt.x * k), y: Math.round(pt.y * k) })));
/** Whether glyph `gid` is built, at any depth, from glyph `part` (or is it). */
const reaches = (p, gid, part, depth = 0) => gid === part || (depth < 16 && !!p.glyphs[gid]?.components?.some(c => reaches(p, c.glyph, part, depth + 1)));

/** Glyphs for the clipboard: outlines with the parts worked in, and the parts themselves for the same project (`doc`). */
export const copyGlyphs = (p, gids, doc) => ({
  kind: 'glyphs', upm: p.upm, doc,
  glyphs: gids.map(gid => p.glyphs[gid]).filter(g => g && !g.removed).map(g => ({ contours: resolveContours(p, p.glyphs.indexOf(g)), parts: (g.components || []).map(c => ({ ...c, name: p.glyphs[c.glyph]?.name })), advance: g.advance })),
});
/** Put copied glyphs into `to`, one after another. Parts stay parts where the same glyphs are there to build from; else (or `flat`) they come as contours. */
export const pasteGlyphs = (p, to, clip, { doc = null, flat = false } = {}) => to.reduce((acc, gid, i) => {
  const src = clip.glyphs[i % clip.glyphs.length]; const k = acc.upm / (clip.upm || acc.upm);
  const linked = !flat && src.parts.length && clip.doc === doc && src.parts.every(c => acc.glyphs[c.glyph]?.name === c.name && !acc.glyphs[c.glyph].removed && !reaches(acc, c.glyph, gid));
  const shape = linked ? { contours: [], components: src.parts.map((c) => { const q = { ...c }; delete q.name; return q; }) } : { contours: scaled(src.contours, k), components: [] };
  return setSpacing(setOutline(acc, gid, shape), gid, { advance: src.advance * k });
}, p);
/** Add copied contours to a glyph; one built from parts is turned into contours first. Returns { project, from: index of the first new contour }. */
export const pasteContours = (p, gid, { contours, upm }) => {
  const q = decompose(p, gid); const own = q.glyphs[gid].contours;
  return { project: setOutline(q, gid, { contours: [...own, ...scaled(contours, p.upm / (upm || p.upm))] }), from: own.length };
};
/** The glyphs that stay and have one of `gids` as a part. */
export const builtFrom = (p, gids) => { const gone = new Set(gids); return p.glyphs.flatMap((g, i) => (!g.removed && !gone.has(i) && g.components?.some(c => gone.has(c.glyph)) ? [i] : [])); };
/** Delete glyphs; those built from them keep their shape as contours. */
export const deleteGlyphs = (p, gids) => clearGlyphs(builtFrom(p, gids).reduce((acc, i) => decompose(acc, i), p), gids);

/**
 * A change made while another master is shown: `fn` works on the font as that master draws it.
 * Outlines and widths go to the master; anchors, rules, guides, notes and the like belong to the
 * whole font. Parts are shared by every master, so a glyph built from them is left alone here.
 * @returns {{ project, left: number[] }} left = glyphs whose parts would have changed
 */
export const editMaster = (p, master, fn) => {
  const mp = masterAsProject(p, master);
  const next = fn(mp); const left = [];
  if (!next || next === mp) return { project: p, left };
  let out = p;
  ['design', 'anchors', 'rules'].forEach((k) => { if (next[k] !== mp[k]) out = { ...out, [k]: next[k] }; });
  mp.glyphs.forEach((was, gid) => {
    const now = next.glyphs[gid];
    if (!now || now === was) return;
    const drawn = now.contours !== was.contours || now.advance !== was.advance;
    if ((now.components?.length || was.components?.length) && (now.components !== was.components || drawn)) { left.push(gid); return; }
    if (drawn) out = setMasterGlyph(out, gid, master, { contours: now.contours, advance: now.advance });
    // (a letter's own data that moved with its outline is the main master's: it stays there)
    const keys = [...new Set([...Object.keys(was.meta || {}), ...Object.keys(now.meta || {})])].filter(k => k !== 'masters' && k !== 'live' && !(drawn && (k === 'image' || k === 'guide')) && now.meta?.[k] !== was.meta?.[k]);
    if (keys.length) out = setMeta(out, [gid], Object.fromEntries(keys.map(k => [k, now.meta?.[k]])));
  });
  if (next.glyphs.length > mp.glyphs.length) out = { ...out, glyphs: [...out.glyphs, ...next.glyphs.slice(mp.glyphs.length)] };
  return { project: out, left };
};

/** A conjunct with its script's vowel signs aa, i, u and e, which sit at the same places in each Indic block; other scripts show it alone. */
export const conjunctLine = (text) => {
  const block = (text.codePointAt(0) ?? 0) & ~0x7F;
  if (block < 0x0900 || block > 0x0D00) return text;
  return [text, ...[0x3E, 0x3F, 0x41, 0x47].map(o => String.fromCodePoint(block + o)).filter(s => /\p{M}/u.test(s)).map(s => text + s)].join(' ');
};

// The list of keys of the Studio (K4), made from what the keys really do: the commands with their keys, the tools, and the moves
// that work with every tool. A key that changes in its one home changes here as well.

import { LINE_TOOLS, TOOLS } from './tools';

const listOf = (keys) => [].concat(keys || []).filter(Boolean);
const NAMES = { undo: 'Undo', redo: 'Redo', repeat: 'Repeat the last command' };
/**
 * @param {object[]} commands  as the menus hold them: { id, label, menuLabel, keys?, usual?, hint? }
 * @param {boolean} [every]  also the commands without a key
 * @returns {{ name: string, rows: { keys: string[], usual: string[], does: string, id: string }[] }[]}  `id` is the command's
 */
export const keyGroups = (commands = [], every = false) => {
  const seen = new Set(); const by = new Map();
  const put = (name, id, does, now, usual) => { const keys = listOf(now); const first = listOf(usual ?? now); if (seen.has(id) || (!every && !keys.length && !first.length)) return; seen.add(id); (by.get(name) || by.set(name, []).get(name)).push({ keys, usual: first, does, id }); };
  [...TOOLS, ...LINE_TOOLS].forEach(x => put('Tools', x.cmd, x.name, x.keys, x.usual));
  const lines = new Set(LINE_TOOLS.map(x => x.cmd)); const full = new Map(commands.filter(c => lines.has(c.id)).map(c => [c.id, c]));
  by.get('Tools').forEach((r) => { const c = full.get(r.id); if (c) { r.keys = listOf(c.keys); r.usual = listOf(c.usual ?? c.keys); } }); // (the two ways of working have a digit as well)
  commands.forEach((c) => { if (c.id && c.label && !c.unlisted) put(c.menuLabel || 'More', c.id, NAMES[c.id] || c.label, c.keys, c.usual); });
  return [...by].map(([name, rows]) => ({ name, rows }));
};
const low = (s) => s.toLowerCase();
/** Only the rows that hold what was typed: in what they do or in their keys. */
export const findKeys = (groups, q) => { const words = low(q).split(/\s+/).filter(Boolean); if (!words.length) return groups; return groups.map(g => ({ ...g, rows: g.rows.filter((r) => { const hay = low(`${r.does} ${r.keys.join(' ')}`); return words.every(w => hay.includes(w)); }) })).filter(g => g.rows.length); };

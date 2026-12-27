// The list of keys of the Studio (K4), made from what the keys really do: the commands with their keys, the tools, and the moves
// that work with every tool. A key that changes in its one home changes here as well.

import { LINE_TOOLS, TOOLS } from './tools';

/**
 * @param {object[]} commands  as the menus hold them: { id, label, menuLabel, keys?, hint? }
 * @returns {{ name: string, rows: { keys: string[], does: string, id: string }[] }[]}
 */
export const keyGroups = (commands = []) => {
  const seen = new Set(); const by = new Map(); const put = (name, row) => (by.get(name) || by.set(name, []).get(name)).push(row);
  [...TOOLS, ...LINE_TOOLS].forEach((x) => { const keys = [].concat(x.keys || []).filter(Boolean); if (keys.length && !seen.has(x.id)) { seen.add(x.id); put('Tools', { keys, does: x.name, id: `tool-${x.id}` }); } });
  commands.forEach((c) => { const keys = [].concat(c.keys || []).filter(Boolean); if (!c.id || !c.label || !keys.length || seen.has(`c-${c.id}`)) return; seen.add(`c-${c.id}`); if (c.id.startsWith('tool-') && seen.has(c.id.slice(5))) return; put(c.menuLabel || 'More', { keys, does: c.id === 'undo' ? 'Undo' : c.id === 'redo' ? 'Redo' : c.id === 'repeat' ? 'Repeat the last command' : c.label, id: c.id }); });
  return [...by].map(([name, rows]) => ({ name, rows }));
};
const low = (s) => s.toLowerCase();
/** Only the rows that hold what was typed: in what they do or in their keys. */
export const findKeys = (groups, q) => { const words = low(q).split(/\s+/).filter(Boolean); if (!words.length) return groups; return groups.map(g => ({ ...g, rows: g.rows.filter((r) => { const hay = low(`${r.does} ${r.keys.join(' ')}`); return words.every(w => hay.includes(w)); }) })).filter(g => g.rows.length); };

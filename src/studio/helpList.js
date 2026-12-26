// The help as one list to search: every command by its own label and hint, every tool and page by what its help says.

import { TOOLS, LINE_TOOLS, PAGE_HELP, EVERYWHERE } from './tools';

const topic = (kind, where) => (x, id = x.id) => ({ kind, id: `${kind}-${id}`, title: x.label || x.name, text: x.about || '', how: x.how || [], where, keys: x.keys || '' });
/**
 * Everything the help can say, from what the Studio already knows about itself.
 * @param {object[]} commands  the commands as the menus hold them: { id, label, hint?, menuLabel?, keys? }
 * @returns {{ kind: 'cmd'|'tool'|'page'|'keys', id, title, text, how, where, keys, c? }[]}
 */
export const helpEntries = (commands = []) => [
  ...commands.filter(c => c.id && c.label).map(c => ({ kind: 'cmd', id: `cmd-${c.id}`, title: c.label, text: c.hint || '', how: [], where: c.menuLabel ? `${c.menuLabel} menu` : 'Command', keys: [].concat(c.keys || [])[0] || '', c })),
  ...TOOLS.map(x => topic('tool', 'Tool')(x)),
  ...LINE_TOOLS.map(x => topic('tool', 'Tool')(x, `line-${x.id}`)),
  ...Object.entries(PAGE_HELP).map(([id, x]) => topic('page', 'Page')(x, id)),
  { kind: 'keys', id: 'keys-every', title: 'With every drawing tool', text: 'Keys and moves that work whatever tool is in hand.', how: EVERYWHERE, where: 'Keys', keys: '' },
];
const low = (s) => String(s || '').toLowerCase();
/** The entries that hold every word of `q`: those with the words in their title first, then in what they say. With nothing typed, all of them. */
export const searchHelp = (entries, q) => {
  const words = low(q).split(/\s+/).filter(Boolean); if (!words.length) return entries;
  return entries.flatMap((e, i) => {
    const title = low(e.title); const hay = `${title} ${low(e.text)} ${low(e.where)} ${low(e.keys)} ${e.how.map(r => low(r.join(' '))).join(' ')}`;
    if (!words.every(w => hay.includes(w))) return [];
    return [{ e, i, r: title.startsWith(words[0]) ? 0 : words.every(w => title.includes(w)) ? 1 : 2 }];
  }).sort((a, b) => a.r - b.r || a.i - b.i).map(x => x.e);
};

// The box of commands opens to explain instead of to run when it was asked to
let wanted = false;
export const askExplain = () => { wanted = true; };
export const takeExplain = () => { const was = wanted; wanted = false; return was; };
/** Opens the box of commands on the help, by the Studio's own button for it (or its key). */
export const openHelpSearch = () => {
  askExplain(); const button = document.querySelector('button[aria-label="Commands and glyphs"]');
  if (button) button.click(); else window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }));
};

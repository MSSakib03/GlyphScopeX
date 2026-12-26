// How the toolbar of the drawing window fits its width: every tool stands in the open, as a button of its own, in
// groups with a thin line between them. When the room gets less, first the names under the icons go (those of the
// tools used most last), then the groups used least fold into "More", one after another. Nothing ever wraps to a second row.
// Plain numbers and lists, so the rule can be tested; the toolbar measures its own width and asks here.

/** The groups from left to right, with the tools of each (ids of tools.js; 'space', 'kern', 'text' and 'conjuncts' are the line tools and the two buttons beside them). */
export const LAYOUT = [
  { id: 'pick', items: ['points', 'select', 'stem'] },
  { id: 'line', items: ['space', 'kern', 'text'] },
  { id: 'paint', items: ['brush', 'stroke', 'pencil', 'eraser'] },
  { id: 'pen', items: ['pen', 'rapid'] },
  { id: 'shape', items: ['rect', 'ellipse', 'polygon'] },
  { id: 'rulers', items: ['ruler'] },
  { id: 'change', items: ['scale', 'rotate', 'warp'] },
  { id: 'cut', items: ['knife', 'measure', 'anchor'] },
  { id: 'image', items: ['image', 'conjuncts'] },
  { id: 'view', items: ['hand', 'zoom'] },
  { id: 'show', items: ['show'] }, // the "View" button: what the canvas shows
];
/** The order the groups fold into "More": the ones used least first. The brushes and "View" always stay. */
export const FOLD = ['view', 'change', 'image', 'cut', 'shape', 'pen', 'line', 'rulers', 'pick'];

/** The groups that keep their names one step longer than the rest. */
export const MAIN = ['pick', 'paint'];
/** Does a group show names at a level? */
export const namedAt = (level, id) => level.names === true || (level.names === 'main' && MAIN.includes(id));

export const ICON = 34; // a button with its icon only, with the gap after it
export const DIVIDER = 11; // the thin line between two groups
export const MORE = 72; // the "More" button
/** The width of a button with its name under the icon (10 px letters), with the gap after it. */
export const named = (name) => Math.max(48, Math.round(String(name).length * 5.3) + 13) + 2;

/** Every way the toolbar can stand, from the roomiest on: [{ names: true | 'main' | false, more: [group ids folded] }]. */
export const levels = (fold = FOLD) => [{ names: true, more: [] }, { names: 'main', more: [] }, { names: false, more: [] }, ...fold.map((_, i) => ({ names: false, more: fold.slice(0, i + 1) }))];

/**
 * The width a level needs.
 * @param groups  [{ id, items: [{ id, name }] }] as they are shown (a group with no item is left out)
 */
export const widthOf = (level, groups, { icon = ICON, more = MORE } = {}) => {
  const open = groups.filter(g => g.items.length && !level.more.includes(g.id));
  const folded = groups.some(g => g.items.length && level.more.includes(g.id));
  const buttons = open.reduce((sum, g) => sum + g.items.reduce((w, it) => w + (namedAt(level, g.id) ? named(it.name) : icon), 0), 0);
  return buttons + DIVIDER * Math.max(0, open.length - 1) + (folded ? more + DIVIDER : 0);
};

/**
 * The level for a width: the first that fits; the last when none does.
 * @param o  { icon, more: the widths of a button and of "More" where they are not the usual (a touch screen: 42 px buttons); names: false keeps the names off whatever the room; from: begin at this level (the toolbar found that one too wide when it measured itself) }
 * @returns {{ at: number, names: true | 'main' | false, more: string[], width: number }}
 */
export const fitToolbar = (width, groups, { names = true, from = 0, fold = FOLD, icon = ICON, more = MORE } = {}) => {
  const all = levels(fold); const first = Math.max(names ? 0 : 2, Math.min(from, all.length - 1));
  for (let at = first; at < all.length; at++) { const need = widthOf(all[at], groups, { icon, more }); if (need <= width || at === all.length - 1) return { at, ...all[at], width: need }; }
  return { at: all.length - 1, ...all[all.length - 1], width: widthOf(all[all.length - 1], groups, { icon, more }) };
};

/** On a phone: the tools one tap away in the strip at the foot of the drawing; the rest wait in the "More" sheet. */
export const PHONE_STRIP = ['points', 'brush', 'pencil', 'eraser', 'stroke', 'ruler'];
/** The width of each of the n buttons of the strip (with the way out and "More") in a window `width` wide. */
export const stripButton = (width, n = PHONE_STRIP.length + 2) => Math.floor((width - 8) / n);

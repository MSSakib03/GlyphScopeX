// Small rules of the glyph viewer (App.jsx), kept apart from the page so that they can be tested.

import { codesOf, hasUnicode } from './utils';

/** Whether two plain objects hold the same values; `same` compares one value with the other. */
export const sameValues = (a, b, same = Object.is) => a === b || (!!a && !!b && typeof a === 'object' && typeof b === 'object' && Object.keys(a).length === Object.keys(b).length && Object.keys(a).every(k => Object.hasOwn(b, k) && (Object.is(a[k], b[k]) || same(a[k], b[k]))));

/** Whether a step of the undo history holds these settings: what is set again to what it was is no change. */
export const isStep = (step, globalSettings, overrides) => sameValues(step.globalSettings, globalSettings) && sameValues(step.overrides, overrides, sameValues);

/** The key that was pressed, in lower case. On a keyboard of another script (Bangla) a letter key is named by its place, as in the Studio. */
export const shortcutKey = (e) => {
  const key = e.key || '';
  // eslint-disable-next-line no-control-regex
  const place = /^[^\x00-\x7F]+$/.test(key) && /^Key([A-Z])$/.exec(e.code || '');
  return (place ? place[1] : key).toLowerCase();
};

// "glyph36", "cid01024": a number, which says nothing of what another font has under it
const NUMBER_NAME = /^(glyph|gid|cid|g|index)[._-]?\d+$/i;
/** The glyphs of the overlay font by character and by name. */
export const overlayMap = (glyphs) => {
  const byUnicode = new Map(); const byName = new Map();
  glyphs.forEach((g) => {
    codesOf(g).forEach(c => { if (!byUnicode.has(c)) byUnicode.set(c, g); });
    if (g.name && !NUMBER_NAME.test(g.name)) byName.set(g.name, g);
  });
  return { byUnicode, byName };
};
/** The glyph drawn over `g`: that of its character, else the one with its name; null for none. */
export const overlayOf = (map, g) => (map && ((hasUnicode(g) && map.byUnicode.get(g.unicode)) || (g.name && map.byName.get(g.name)))) || null;

/** Gives each name once: one that is taken gets the next free number ("a_2"). `keyOf`: what counts as the same name. */
export const uniqueNames = (keyOf = (name) => name) => {
  const used = new Set(); const last = new Map(); // a name → the number given last, so that thousands of one name are quick
  return {
    has: (name) => used.has(keyOf(name)),
    take: (name) => {
      let out = name; const key = keyOf(name);
      if (used.has(key)) { let n = last.get(key) || 1; do { n++; out = `${name}_${n}`; } while (used.has(keyOf(out))); last.set(key, n); }
      used.add(keyOf(out)); return out;
    },
  };
};

/** The file name of the font a project began with, for the list of open fonts: where a newer version has its name (`taken`), "Foo (original).ttf". */
export const originalFileName = (name, taken) => {
  let out = name;
  for (let n = 1; taken(out); n++) out = name.replace(/(\.[^.]*)?$/, (end) => ` (original${n > 1 ? ` ${n}` : ''})${end}`);
  return out;
};

/** Glyph numbers as they are in a newer version of the font (`to`: old number → new one); those it no longer has are left out. */
export const renumbered = (indices, to) => new Set([...indices].filter(i => to.has(i)).map(i => to.get(i)));

/**
 * The open fonts without the one of this id, or null when it is not among them.
 * @returns {null | { fonts: object[], index: number, active: number, moved: (i: number | null) => number | null }}
 *   index: where it stood; active: the place of the font shown now; moved: another place in the old list as it is in the new one
 *   (null where there is none, or for the font shown now: the overlay is never the font itself)
 */
export const withoutFont = (fonts, activeIndex, id) => {
  const index = fonts.findIndex(f => f.id === id);
  if (index < 0) return null;
  const rest = fonts.filter((_, i) => i !== index);
  const active = index === activeIndex ? Math.max(0, Math.min(index, rest.length - 1)) : index < activeIndex ? activeIndex - 1 : activeIndex;
  const moved = (i) => { if (i === null || i === index) return null; const to = i > index ? i - 1 : i; return to === active ? null : to; };
  return { fonts: rest, index, active, moved };
};

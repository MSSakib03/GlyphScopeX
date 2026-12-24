// One key for good spacing (FontLab's ";"): side bearings worked out from the shape, against a
// straight letter of the glyph's own script, and the same for the kerning of one pair.

import { inkBounds, partsFirst, resolveContours } from './project';
import { setSpacing } from './edits';
import { widthGrid } from './newFont';
import { autoSpace } from './spacing';
import { autoKernValues } from './autoKern';
import { readGlyphClasses, GLYPH_CLASS } from './layout';
import { SCRIPT_BY_ID, scriptOf, scriptOfName, mainScriptOf } from './scripts';

const drawn = (g) => !g.removed && (g.contours?.length || g.components?.length);
// a combining mark hangs on the letter before it: giving it sides would push the text and move it off the letter
const hangs = (g, classed) => { const ch = g.unicodes.length ? String.fromCodePoint(g.unicodes[0]) : ''; const mark = g.meta?.gdef ? g.meta.gdef === 'mark' : classed; return g.advance <= 0 ? mark || /\p{M}/u.test(ch) : mark && !/\p{Mc}/u.test(ch); };
const scriptOfGlyph = (p, g) => {
  const id = g.unicodes.length ? scriptOf(g.unicodes[0]) : scriptOfName(g.name);
  return SCRIPT_BY_ID[id] || SCRIPT_BY_ID[mainScriptOf(p)] || SCRIPT_BY_ID.Latn;
};

/** The letter a glyph is spaced against: the first one drawn of n o H O, ক ব, न ग, ه ب … */
export const spacingRef = (p, gid) => {
  const letters = scriptOfGlyph(p, p.glyphs[gid]).space || [];
  for (const ch of letters) {
    const ref = p.glyphs.findIndex(g => drawn(g) && g.unicodes.includes(ch.codePointAt(0)));
    if (ref >= 0) return { ref, letters };
  }
  return { ref: -1, letters };
};

/**
 * Space glyphs by their shapes, each against its own script's reference letter. Combining marks stay as they are.
 * @returns {{ project, changed: number[], missing: string[][], refs: number[] }} missing: letters to draw first; refs: asked for, but the others are measured against them
 */
export const autoSides = (p, gids) => {
  const groups = new Map(); const missing = []; const refs = [];
  const classes = readGlyphClasses(p.raw?.GDEF);
  gids.filter(i => drawn(p.glyphs[i]) && !hangs(p.glyphs[i], classes.get(i) === GLYPH_CLASS.MARK)).forEach((gid) => {
    const { ref, letters } = spacingRef(p, gid);
    if (ref < 0) { if (!missing.some(m => m[0] === letters[0])) missing.push(letters); return; }
    if (ref === gid) { refs.push(gid); return; }
    groups.set(ref, [...(groups.get(ref) || []), gid]);
  });
  let project = p; const changed = [];
  groups.forEach((list, ref) => { const res = autoSpace(project, list, { ref }); project = res.project; changed.push(...res.changed); });
  // a font for code keeps its grid: the letters stand in the middle of their cells
  const grid = widthGrid(p);
  if (grid) partsFirst(project, changed).forEach((gid) => { const cell = grid.fit(p.glyphs[gid].advance); const b = inkBounds(project, gid); if (b) project = setSpacing(project, gid, { lsb: Math.round((cell - (b.xMax - b.xMin)) / 2), advance: cell }); });
  return { project, changed, missing, refs };
};

/**
 * The kerning a pair needs (glyph ids, in reading order), or null when there is nothing to measure
 * against. The aim is the usual white between the letters of the script, as when the whole font is
 * kerned at once; with only a few letters drawn it is the white of two reference letters.
 */
export const autoPair = (p, left, right, { bottom, top }) => {
  if (!drawn(p.glyphs[left]) || !drawn(p.glyphs[right])) return null;
  const opts = { resolve: (q, gid) => resolveContours(q, gid), bottom, top, rtl: (gid) => scriptOfGlyph(p, p.glyphs[gid]).dir === 'rtl' };
  const valueIn = (list) => list.find(v => v.left === left && v.right === right)?.value ?? 0;
  const script = scriptOfGlyph(p, p.glyphs[left]);
  const letters = [];
  p.glyphs.forEach((g, i) => { if (letters.length < 60 && drawn(g) && g.unicodes.length && /\p{L}/u.test(String.fromCodePoint(g.unicodes[0])) && scriptOfGlyph(p, g) === script) letters.push(i); });
  if (letters.length >= 5) {
    const pairs = letters.flatMap(a => letters.map(b => [a, b]));
    if (!letters.includes(left) || !letters.includes(right)) pairs.push([left, right]);
    return valueIn(autoKernValues(p, pairs, opts));
  }
  const { ref } = spacingRef(p, left);
  if (ref < 0) return null;
  return valueIn(autoKernValues(p, [[left, right]], { ...opts, reference: [ref, ref] }));
};

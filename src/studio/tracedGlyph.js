// A traced outline put in its glyph: the same for a sheet of letters and for a picture of each.

import { setGlyphProps, setOutline, setSpacing } from '../fontlab/engine/edits';
import { editMaster } from './commands';
import { addLayer, canDrawOn, listsOf, onGlyph } from '../fontlab/engine/layers';
import { addPiece, placedPiece } from '../fontlab/engine/live';
import { editLayer, layerInHand, oneLayer, viewOf } from './layerEdit';
import { inkBounds } from '../fontlab/engine/project';
import { boundsOfContours } from '../fontlab/engine/outline';
import { letterSides } from '../fontlab/engine/pictureFit';
import { headlineEnds } from '../fontlab/engine/sidesAfterStroke';
import { keepVersion } from '../fontlab/engine/versions';
import { SCRIPT_BY_ID, isConsonant, scriptOf } from '../fontlab/engine/scripts';

const isMark = (cp) => cp !== undefined && cp !== null && /[\p{Mn}\p{Me}]/u.test(String.fromCodePoint(cp));

/**
 * Where a mark without a width has the middle of its ink: where it was drawn before, else over the
 * middle of a usual letter of its script, which stands before the point the mark starts from.
 */
const markCentre = (p, gid, cp) => {
  const had = inkBounds(p, gid); if (had) return (had.xMin + had.xMax) / 2;
  const script = cp === undefined || cp === null ? null : scriptOf(cp);
  const widths = p.glyphs.flatMap(g => (!g.removed && g.advance > 0 && g.unicodes.some(c => /\p{L}/u.test(String.fromCodePoint(c)) && (!SCRIPT_BY_ID[script] || script === 'Zinh' || scriptOf(c) === script) && (!SCRIPT_BY_ID[script]?.virama || isConsonant(script, c))) ? [g.advance] : [])).sort((a, b) => a - b);
  const half = (widths[widths.length >> 1] || p.upm * 0.6) / 2;
  return SCRIPT_BY_ID[script]?.dir === 'rtl' ? half : -half;
};

/**
 * The sides of a traced letter: the ones proposed for it (from the room it had on the sheet), each at least one
 * unit; the script's usual ones where nothing was proposed. None where a headline must join its neighbours, and
 * none on a side that was cut out of a joined word (`touch`: [left, right]).
 * @param {{ lsb?: number, rsb?: number, touch?: boolean[] } | null} sides
 */
export const sidesFor = (p, cp, sides = null) => {
  const usual = letterSides(p, cp);
  if (!usual) return { lsb: 0, rsb: 0 };
  const one = (v, touch) => (touch ? 0 : Number.isFinite(v) && v >= 1 ? Math.round(v) : usual);
  return { lsb: one(sides?.lsb, sides?.touch?.[0]), rsb: one(sides?.rsb, sides?.touch?.[1]) };
};

/**
 * The sides of a traced letter once its outline is in the glyph `gid` of `q`. In a script with a headline a side is 0 or a little
 * under it only where the letter's own headline reaches the edge of its ink (there it joins its neighbour); a side the
 * headline leaves open gets white, as a letter drawn by hand does (sidesAfterStroke.js). A letter with no headline to
 * be seen, and every other script: see sidesFor.
 */
export const sidesOfTraced = (q, gid, cp, sides = null) => {
  const got = sidesFor(q, cp, sides); if (letterSides(q, cp)) return got;
  const head = headlineEnds(q, gid); if (!head) return got;
  const open = (v, touch) => (touch ? 0 : Number.isFinite(v) && v >= 1 ? Math.round(v) : Math.round(q.upm * 0.06));
  const met = (e) => (e.in > 0 ? -e.in : 0); // (a bar's end cut aslant, or a letter that reaches past it below)
  return { lsb: head.left.joins ? met(head.left) : open(sides?.lsb, sides?.touch?.[0]), rsb: head.right.joins ? met(head.right) : open(sides?.rsb, sides?.touch?.[1]) };
};

/**
 * Put a traced outline in a glyph and give it its sides. A mark that has no width keeps none: with one,
 * it and all that follows would move on past the letter.
 * @param {{ cp?: number, added?: boolean, vertical?: boolean, advance?: number, sides?: object }} at  `added`: the glyph is new, so
 *   its width says nothing yet; `advance`: the width of a letter from a vertical column; `sides`: the sides proposed (see sidesFor)
 */
export const putTraced = (p, gid, contours, { cp, added = false, vertical = false, advance, sides = null } = {}) => {
  const g = p.glyphs[gid]; const drawn = g.contours?.length || g.components?.length;
  const none = added ? isMark(cp) : g.advance === 0 && (drawn || isMark(cp) || !g.unicodes.length);
  const mid = none ? markCentre(p, gid, cp) : 0;
  const q = setOutline(p, gid, { contours, components: [] });
  if (none) { const b = boundsOfContours(contours); return b ? setSpacing(q, gid, { lsb: Math.round(mid - (b.xMax - b.xMin) / 2), advance: 0 }) : q; }
  if (vertical) return setGlyphProps(q, gid, { advance });
  return setSpacing(q, gid, sidesOfTraced(q, gid, cp, sides));
};

/**
 * Add a traced outline to a letter that may be drawn already: into the layer in hand, or into a new layer.
 * `p` is the project itself (not a master's view of it); `master`: the master in view when it is not the main one.
 * A letter that was empty gets its sides (see sidesFor); one that was drawn keeps its width.
 * @param {object} o  pieces: [{ item, band }] strokes that stay live (live.js), `band` the contours each made, in the order of `contours`;
 *   into: 'hand' | 'new' (a master that draws the letter with other contours than the main one has it as one layer: there it goes into that) | 'replace' (in place of what is drawn: see putTraced);  hand: the id of the layer in hand;  name: the new layer's name;  sides;  cp
 * @returns the project; the same one when nothing could be added (the layer in hand is locked or hidden)
 */
export const addTraced = (p, gid, contours, { pieces = [], into = 'hand', hand = null, master = null, name = 'Traced', sides = null, cp } = {}) => {
  const was = viewOf(p, gid, master); if (!was || !contours?.length) return p;
  const inView = (q, fn) => (master ? editMaster(q, master, fn).project : fn(q));
  const live = (v) => pieces.reduce((a, x) => addPiece(a, gid, x.item, x.band), v);
  const code = cp ?? was.unicodes?.[0];
  if (into === 'replace') return inView(p, v => live(putTraced(v, gid, contours, { cp: code, sides })));
  const l = layerInHand(was, hand); let q;
  const own = p.glyphs[gid].meta?.masters?.[master]; const alone = !!master && Array.isArray(own?.contours) && !listsOf(p.glyphs[gid])[master];
  if (into === 'new' && alone) q = inView(p, v => live(setOutline(v, gid, { contours: [...v.glyphs[gid].contours, ...contours] })));
  else if (into === 'new') q = onGlyph(p, gid, g => addLayer(g, { kind: 'ink', name, contours, live: pieces.map(x => placedPiece(x.item, x.band)) }));
  else if (!l || oneLayer(was, l) || was.components?.length) { if (l && !canDrawOn(l)) return p; q = inView(p, v => live(setOutline(v, gid, { contours: [...v.glyphs[gid].contours, ...contours] }))); }
  else { q = editLayer(p, gid, l.id, own => [...own, ...contours], { master }); if (q !== p && l.kind === 'ink') q = inView(q, live); }
  if (q === p) return p;
  const empty = !(was.contours?.length || was.components?.length);
  if (!empty || (was.advance === 0 && isMark(code))) return q;
  return inView(q, v => setSpacing(v, gid, sidesOfTraced(v, gid, code, sides)));
};

/** What to do with a letter that is drawn already when another drawing of it comes from paper. */
export const TAKES = [
  { id: 'new', name: 'Use the new one', about: 'The drawing there now is kept as a version' },
  { id: 'old', name: 'Keep what is there', about: 'The new one is kept as a version' },
  { id: 'replace', name: 'Replace it', about: 'Undo brings it back' },
];
/**
 * Another drawing of a letter (T36). `put(p, gid)` sets it in the glyph as it would without a choice.
 * @param {'new'|'old'|'replace'} how  see TAKES; a letter with nothing drawn takes the drawing in any case
 * @returns {{ project, kept: boolean }}  kept: one of the two went into the versions
 */
export const putTake = (p, gid, put, how, { name = 'From paper', now = Date.now() } = {}) => {
  const g = p.glyphs[gid]; if (how === 'replace' || !(g.contours?.length || g.components?.length)) return { project: put(p, gid), kept: false };
  if (how === 'new') { const res = keepVersion(p, gid, 'Before the sheet', { now }); return { project: put(res.project, gid), kept: !!res.id }; }
  // the new drawing is made, kept as a version, and the letter goes back to what it was, with that version in its list
  const res = keepVersion(put(p, gid), gid, name, { now }); if (!res.id) return { project: p, kept: false };
  const glyphs = p.glyphs.slice(); glyphs[gid] = { ...g, meta: { ...(g.meta || {}), versions: res.project.glyphs[gid].meta.versions } }; return { project: { ...p, glyphs }, kept: true };
};

// The layer in hand, and how an edit of the letter on the canvas becomes an edit of that layer.
//
// The canvas works on the letter's whole outline (`glyph.contours`, point keys "contour:point"). A letter that
// is one ink layer is edited as it always was (`setOutline`). With more layers every change of the outline is
// made in a layer through `setContoursOfLayer` (layers.js), so the runs always add up; the functions here turn
// what a tool made into that. Plain values in, plain values out.

import { addLayer, layersOf, newLayers, canDrawOn, hiddenShapes, inkOf, lockedShapes, setContoursOfLayer, onGlyph, pickable, shownContours } from '../fontlab/engine/layers';
import { keyOf } from '../fontlab/editorOps';
import { setOutline } from '../fontlab/engine/edits';
import { masterAsProject } from '../fontlab/engine/masters';
import { inkOff } from '../fontlab/engine/conjunctBuilder';
import { shippedContours } from '../fontlab/engine/layerOps';
import { editMaster, sameOutline as sameDrawing } from './commands';

const inkLayers = (g) => layersOf(g).filter(l => l.kind === 'ink');

/** The layer tools draw in when none was chosen: the top ink layer that can be drawn on, else the top ink layer. */
export const defaultLayer = (g) => { const ink = inkLayers(g); return ink.findLast(canDrawOn) || ink[ink.length - 1] || null; };
/** The layer in hand: the chosen one while it is there (ink or a sketch), else the default. */
export const layerInHand = (g, chosen = null) => (g ? layersOf(g).find(l => l.id === chosen && (l.kind === 'ink' || l.kind === 'sketch')) || defaultLayer(g) : null);
/** The picture in hand: the chosen one while it is there, else the top picture that is shown, else the top one. */
export const pictureInHand = (g, chosen = null) => { const all = g ? layersOf(g).filter(l => l.kind === 'picture') : []; return all.find(l => l.id === chosen) || all.findLast(l => !l.hide) || all[all.length - 1] || null; };
/** Why a layer takes no change now, in words; null when it does. */
export const whyNot = (l) => (!l ? null : l.lock ? 'This layer is locked.' : l.hide ? 'This layer is hidden.' : null);
/**
 * What to say after layer `l` was merged into `b` below it (`was` and `now`: the letter before and after) when the letter is another
 * one in the font for it; null when it looks as it did there.
 */
export const mergeNote = (was, l, b, now) => {
  if (l?.kind !== 'ink' || b?.kind !== 'ink') return null; const [a, z] = [shippedContours(was), shippedContours(now)];
  if (!a.length && !z.length) return null; if (a.length && z.length && inkOff(a, z) < 0.001) return null;
  if (l.out && !b.out) return 'Merged. The layer below is left out of the font, so these shapes are left out now too.';
  if (!l.out && b.out) return l.mode === 'add' ? 'Merged. The layer was left out of the font; its shapes are part of the letter now.' : 'Merged. The layer was left out of the font; it has changed the letter now.';
  return l.mode === 'cut' ? 'Merged. It was cut out of the layer below only: the layers further down are whole again.' : l.mode === 'keep' ? 'Merged. It was worked into the layer below only: the layers further down are whole again.' : null;
};
/** Whether the letter is one ink layer and that one is in hand: then a change of its outline is a change of the letter, as it always was. */
export const oneLayer = (g, l) => l?.kind === 'ink' && inkLayers(g).length === 1;

const owns = new WeakMap(); // a glyph → layer id → the layer's contours in the letter's list
/** What is drawn in a layer of the letter in view: the whole list itself when the layer holds all of it. */
export const ownOf = (g, l) => {
  if (!g || !l) return [];
  if (l.kind !== 'ink') return l.contours || [];
  if (l.start === 0 && l.end === g.contours.length) return g.contours;
  const had = owns.get(g) || owns.set(g, new Map()).get(g);
  if (!had.has(l.id)) had.set(l.id, g.contours.slice(l.start, l.end));
  return had.get(l.id);
};

/** The shapes of the letter in view that are hidden one by one, as the contours themselves; null when there are none. */
export const outOfSight = (g) => { const l = g ? hiddenShapes(g) : []; return l.length ? new Set(l.map(i => g.contours[i])) : null; };
/** The shapes no tool may touch: those hidden and those locked one by one, as the contours themselves; null when there are none. */
export const outOfReach = (g) => { const l = g ? [...hiddenShapes(g), ...lockedShapes(g)] : []; return l.length ? new Set(l.map(i => g.contours[i])) : null; };
/** A list without the shapes that are out of sight. */
export const inSight = (contours, hidden) => (hidden && contours.some(c => hidden.has(c)) ? contours.filter(c => !hidden.has(c)) : contours);
/**
 * A tool's way to make the outline (`next(contours, open)`), given only what can be seen: nothing is rubbed out, cut or joined
 * that is hidden. The hidden shapes go behind what it made, untouched. `lines`: it gives { contours, open } and not a list.
 */
export const pastHidden = (next, hidden, lines = false) => (!hidden ? next : (cs, open) => {
  const kept = cs.filter(c => hidden.has(c)); if (!kept.length) return next(cs, open);
  const seen = cs.filter(c => !hidden.has(c)); const out = next(seen, open); const list = lines ? out?.contours : out;
  if (!list || list === seen) return lines ? null : cs;
  return lines ? { ...out, contours: [...list, ...kept] } : [...list, ...kept];
});

const sets = new WeakMap(); // a glyph → what of it can be taken hold of and what is shown
const setsOf = (g) => {
  let s = sets.get(g);
  if (!s) {
    const n = g.contours?.length || 0; const pick = pickable(g); const shown = shownContours(g);
    s = { pick: pick.length === n ? null : new Set(pick), shown: shown.length === n ? null : new Set(shown) };
    sets.set(g, s);
  }
  return s;
};
/** The contours (numbers) the pointer may take hold of; null when it may take all of them. */
export const pickSet = (g) => (g ? setsOf(g).pick : null);
/** The contours (numbers) that are drawn; null when all are. */
export const shownSet = (g) => (g ? setsOf(g).shown : null);
/** A list with only the contours of `set` in it, each at its own place (the others are empty): for hit tests that give numbers of the list. */
export const only = (contours, set) => (set ? contours.map((c, i) => (set.has(i) ? c : [])) : contours);
/** The point keys of a selection that may be held: those of contours in `set`. */
export const heldKeys = (sel, set) => { if (!set || !sel.size) return sel; const out = [...sel].filter(k => set.has(Number(k.split(':')[0]))); return out.length === sel.size ? sel : new Set(out); };
/** Every point of the contours in `set` (all of them when null). */
export const keysIn = (contours, set) => { const out = new Set(); contours.forEach((c, ci) => { if (!set || set.has(ci)) c.forEach((_, pi) => out.add(keyOf(ci, pi))); }); return out; };

/**
 * A whole outline `to` that takes the place of `was` (the letter's contours in view), as a list for each ink layer
 * that changes. A contour that is still the same one stays in its layer; with as many contours as before the rest
 * were changed where they stood; else one that stands where contours went takes the first of their places, and a
 * new one goes to the layer in hand (`hand`).
 * @returns {Map<string, object[][]>} layer id → its contours now
 */
export const spreadOutline = (g, was, to, hand = null) => {
  const ink = inkLayers(g); const layerOfOld = []; ink.forEach((l) => { for (let j = l.start; j < l.end; j++) layerOfOld[j] = l.id; });
  const top = ink[ink.length - 1]?.id ?? null; const into = ink.some(l => l.id === hand) ? hand : top;
  const at = new Map(was.map((c, j) => [c, j])); const used = new Set();
  const from = to.map((c) => { const j = at.get(c); if (j === undefined || used.has(j)) return -1; used.add(j); return j; });
  const ids = from.map(j => (j >= 0 ? layerOfOld[j] : null));
  if (to.length === was.length) ids.forEach((id, k) => { if (!id) ids[k] = layerOfOld[k] ?? into; });
  else {
    ids.forEach((id, k) => {
      if (id) return;
      let a = -1; for (let i = k - 1; i >= 0; i--) if (from[i] >= 0) { a = from[i]; break; }
      let b = was.length; for (let i = k + 1; i < to.length; i++) if (from[i] >= 0) { b = from[i]; break; }
      let gone = -1; for (let j = a + 1; j < b; j++) if (!used.has(j)) { gone = j; break; }
      if (gone >= 0) { used.add(gone); ids[k] = layerOfOld[gone] ?? into; } else ids[k] = into;
    });
  }
  const out = new Map();
  ink.forEach((l) => {
    const list = to.filter((_, k) => ids[k] === l.id);
    if (list.length !== l.n || list.some((c, i) => c !== was[l.start + i])) out.set(l.id, list);
  });
  return out;
};

/** The first of these layers that takes no change now (locked or hidden), or null. */
export const closedAmong = (g, ids) => layersOf(g).find(l => ids.includes(l.id) && !canDrawOn(l)) || null;

/**
 * The project after the layer `id` of glyph `gid` was changed. `next`: the layer's new contours, or how to make
 * them from the ones it has by then. `master`: the master in view when it is not the main one. `p` is the project
 * itself, never a master's view of it.
 */
export const editLayer = (p, gid, id, next, { master = null } = {}) => onGlyph(p, gid, (g) => {
  const l = layersOf(g).find(x => x.id === id); if (!l || !canDrawOn(l)) return g;
  const own = inkOf(g, id, { master }); const to = typeof next === 'function' ? next(own) : next;
  return !to || to === own ? g : setContoursOfLayer(g, id, to, { master });
});
/**
 * The same for a change that knows lines that are not closed (the Eraser): `make(contours, open)` gives
 * { contours, open } or nothing. An ink layer has none (`open` is empty and what comes back is not kept); a sketch keeps them.
 */
export const editLayerLines = (p, gid, id, make, { master = null } = {}) => onGlyph(p, gid, (g) => {
  const l = layersOf(g).find(x => x.id === id); if (!l || !canDrawOn(l)) return g;
  const sketch = l.kind === 'sketch'; const own = inkOf(g, id, { master }); const out = make(own, sketch ? l.open : []);
  if (!out?.contours || out.contours === own) return g;
  return setContoursOfLayer(g, id, out.contours, sketch ? { master, open: out.open || [] } : { master });
});
/**
 * What a tool made in the layer in hand (`next`: as for `editLayer`, or with `lines` as for `editLayerLines`), and `after`, what else of the
 * letter goes with it (its live strokes, its width), done to the project as the master in view shows it. A tool that gives a list of its own asks for
 * `after` also when every shape in it stands as it did: a stroke that is parted is parted there. A sketch has nothing that goes with it.
 */
export const editInHand = (p, gid, layer, next, after, { lines = false, master = null } = {}) => {
  let asked = false; const id = layer.id;
  const q = lines ? editLayerLines(p, gid, id, (cs, open) => { const out = next(cs, open); asked = !!out?.contours && out.contours !== cs; return out; }, { master })
    : editLayer(p, gid, id, (cs) => { const to = next(cs); asked = !!to && to !== cs; return to && sameDrawing(to, cs) ? cs : to; }, { master });
  if (layer.kind === 'sketch' || (q === p && !asked)) return q;
  return master ? editMaster(q, master, after).project : after(q);
};
/** The project after several layers of a glyph got new contours (`lists`: layer id → contours, from `spreadOutline`). */
export const editLayers = (p, gid, lists, { master = null } = {}) => onGlyph(p, gid, (g) => { let out = g; lists.forEach((cs, id) => { out = setContoursOfLayer(out, id, cs, { master }); }); return out; });

/** The glyph as the canvas shows it: the main master's, or the one of the master in view. */
export const viewOf = (p, gid, master = null) => (master ? masterAsProject(p, master) : p).glyphs[gid];
/**
 * The project after the outline in view of glyph `gid` became what `make(contours, glyph)` gives, from the letter
 * as it is by then. A letter that is one ink layer is changed as it always was (`setOutline`, in the master in
 * view); else the change is made layer by layer. Nothing changes when it would reach a layer that is locked or hidden
 * (`refused` is told which).
 */
export const outlineEdit = (p, gid, make, { master = null, hand = null, refused = null } = {}) => {
  const vg = viewOf(p, gid, master); if (!vg) return p;
  const next = make(vg.contours, vg); if (!next || next === vg.contours) return p;
  const l = layerInHand(vg, hand);
  if (oneLayer(vg, l)) { if (!canDrawOn(l)) { refused?.(l); return p; } const fn = (q) => setOutline(q, gid, { contours: next }); return master ? editMaster(p, master, fn).project : fn(p); }
  const lists = spreadOutline(vg, vg.contours, next, l?.id);
  const closed = closedAmong(vg, [...lists.keys()]); if (closed) { refused?.(closed); return p; }
  return editLayers(p, gid, lists, { master });
};
const sameOutline = (a, b) => a.length === b.length && a.every((c, i) => c.length === b[i].length && c.every((q, k) => { const o = b[i][k]; return q.x === o.x && q.y === o.y && !q.on === !o.on; }));
/**
 * An outline copied behind the letter. It goes into a sketch layer that is empty, else into a new one above the sketches there are:
 * a sketch that holds a drawing is never written over. One that holds this very outline already is enough.
 * @returns {{ glyph, name: string|null, had: boolean }}  the layer it is in; `had`: it was there
 */
export const outlineBehind = (g, contours) => {
  const sketches = layersOf(g).filter(l => l.kind === 'sketch'); const had = sketches.find(l => l.contours.length && sameOutline(l.contours, contours)); if (had) return { glyph: g, name: had.name, had: true };
  const empty = sketches.find(l => !l.contours.length && !l.lock); const copy = contours.map(c => c.map(q => ({ ...q })));
  const glyph = empty ? setContoursOfLayer(g, empty.id, copy, { open: [] }) : addLayer(g, { kind: 'sketch', contours: copy });
  return { glyph, name: (empty ? empty : layersOf(glyph).find(l => newLayers(g, glyph).includes(l.id)))?.name || null, had: false };
};
/** Where the layer in hand lies in the letter's list: { start, end }; null for a sketch. */
export const runInHand = (g, chosen = null) => { const l = layerInHand(g, chosen); return l?.kind === 'ink' ? { start: l.start, end: l.end } : null; };

/** The glyphs a line of letters names: characters, and names written with a slash (/a.alt). */
export const glyphsNamed = (p, text) => {
  const byCode = new Map(); const byName = new Map();
  p.glyphs.forEach((g, i) => { if (g.removed) return; byName.set(g.name, i); g.unicodes.forEach((cp) => { if (!byCode.has(cp)) byCode.set(cp, i); }); });
  const out = []; const rest = text.replace(/\/([^\s/]+)/g, (_, name) => { if (byName.has(name)) out.push(byName.get(name)); return ' '; });
  [...rest].forEach((ch) => { const i = /\s/.test(ch) ? undefined : byCode.get(ch.codePointAt(0)); if (i !== undefined) out.push(i); });
  return [...new Set(out)];
};

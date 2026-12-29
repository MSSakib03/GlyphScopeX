// A locked layer keeps its drawing whatever is done to the letter: by a command, an action, a script, a design or a letter it is
// built from. The tools of the canvas ask before they draw (canDrawOn, layerEdit.js); this looks at what every other change
// made of the letter, in the one place all changes go through (useProjectDoc.js), and gives the letter back as it was.

import { layersOf, listsOf } from './layers';

const near = (a, b) => Math.abs(a - b) < 1e-6;
/** Whether two contours are the same points, `b` moved by `dx` to the side. */
const sameAt = (a, b, dx) => a === b && !dx ? true : a.length === b.length && a.every((p, i) => { const q = b[i]; return near(p.x + dx, q.x) && near(p.y, q.y) && !p.on === !q.on && !p.cubic === !q.cubic; });
/** Whether the drawing is the same: where it was, or moved to the side as a whole (a side bearing was set; that is not a change of the drawing). */
const sameDrawing = (a, b) => { if (a === b) return true; if (a.length !== b.length) return false; const i = a.findIndex(c => c.length); if (i < 0) return true; return !!b[i].length && a.every((c, k) => sameAt(c, b[k], b[i][0].x - a[i][0].x)); };
/** …but not beside a shape of the letter that stayed where it was, or went another way: then the locked one was moved by itself. `held`: its contours, `now` what they are, `all` and `next` the whole lists. */
const movedAlone = (held, now, all, next) => {
  const i = held.findIndex(c => c.length); if (i < 0) return false; const by = now[i][0].x - held[i][0].x; if (near(by, 0)) return false;
  const stays = new Set(next); return all.some((c, k) => c.length && !held.includes(c) && (stays.has(c) || (all.length === next.length && !!next[k].length && !near(next[k][0].x - c[0].x, by) && sameAt(c, next[k], next[k][0].x - c[0].x))));
};
const EMPTY = [];

/** The locked drawings of a glyph: { layer, shape: whether one shape of an open layer is locked, lists: { master: contours } }. */
const lockedOf = (g) => layersOf(g).flatMap((l) => {
  if (l.kind === 'sketch') return l.lock && l.contours.length ? [{ layer: l, shape: false, lists: { '': l.contours } }] : EMPTY;
  if (l.kind !== 'ink' || !l.n || (!l.lock && !l.fix.length)) return EMPTY;
  const lists = Object.entries(listsOf(g)); const part = (from, to) => Object.fromEntries(lists.map(([m, cs]) => [m, cs.slice(from, to)]));
  return l.lock ? [{ layer: l, shape: false, lists: part(l.start, l.end) }] : l.fix.map(k => ({ layer: l, shape: true, lists: part(l.start + k, l.start + k + 1) }));
});
/**
 * What of the locked drawings of `was` is another one in `now`: the first of them, or null. `followed`: `now` is after what follows
 * a change too (a side that is held moves the letter the other way again), so a locked shape beside one that stands still tells nothing.
 */
export const lockBroken = (was, now, { followed = false } = {}) => {
  if (!was || !now || was === now || now.removed || !was.meta?.layers) return null; // (a letter without layers of its own has none that is locked)
  const held = lockedOf(was); if (!held.length) return null;
  const there = layersOf(now); const lists = listsOf(now); const before = listsOf(was);
  const kept = (cs, to, m) => sameDrawing(cs, to) && (followed || !movedAlone(cs, to, before[m], lists[m]));
  return held.find((h) => {
    const l = there.find(x => x.id === h.layer.id && x.kind === h.layer.kind);
    if (h.layer.kind === 'sketch') return !l || !sameDrawing(h.lists[''], l.contours);
    // (a master that was taken away, or no longer fits, has no drawing to compare)
    return Object.entries(h.lists).some(([m, cs]) => { const all = lists[m]; if (!all) return m === ''; if (!h.shape) return !l || !kept(cs, all.slice(l.start, l.end), m); const [c] = cs; return !all.some(d => d === c || kept([c], [d], m)); });
  }) || null;
};
const sameProject = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].every(k => a[k] === b[k]);
/**
 * `next` with every letter as it was in `prev` whose locked drawing it changed.
 * `followed`: as for `lockBroken`.
 * @returns {{ project, kept: { gid, shape }[] }} `project` is `prev` itself when nothing else changed; `kept`: the letters given back
 */
export const keepLocked = (prev, next, { followed = false } = {}) => {
  if (!prev || !next || prev === next || prev.glyphs === next.glyphs) return { project: next, kept: EMPTY };
  const kept = []; let glyphs = null;
  prev.glyphs.forEach((g, gid) => { const broken = lockBroken(g, next.glyphs[gid], { followed }); if (!broken) return; kept.push({ gid, shape: broken.shape }); (glyphs ||= next.glyphs.slice())[gid] = g; });
  if (!glyphs) return { project: next, kept };
  if (glyphs.length === prev.glyphs.length && glyphs.every((g, i) => g === prev.glyphs[i])) glyphs = prev.glyphs;
  const project = { ...next, glyphs }; return { project: sameProject(prev, project) ? prev : project, kept };
};
/** Why letters stayed as they were, in words. */
export const lockedWords = (kept, project, one = true) => {
  if (one && kept.length === 1) return kept[0].shape ? 'A shape of this letter is locked, so nothing changed. Unlock it in Layers.' : 'A layer of this letter is locked, so nothing changed. Unlock it in Layers.';
  const names = kept.slice(0, 6).map(k => { const g = project.glyphs[k.gid]; const cp = g.unicodes[0]; return cp !== undefined && /[\p{L}\p{N}]/u.test(String.fromCodePoint(cp)) ? String.fromCodePoint(cp) : g.name; });
  return `${kept.length === 1 ? '1 letter has' : `${kept.length} letters have`} a locked layer and stayed as ${kept.length === 1 ? 'it was' : 'they were'}: ${names.join(', ')}${kept.length > 6 ? '…' : '.'}`;
};

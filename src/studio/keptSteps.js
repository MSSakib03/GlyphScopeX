// The last steps of a project, kept with it so that Undo works after the page was closed or read again. A step holds only what it
// changed: the glyphs as they were before it, and the small parts of the project beside them (settings, kerning, names…).

import { inOneGo } from '../fontlab/engine/pieces';
import { openContour, packContour } from '../fontlab/engine/source';

const MOST = 20; // steps
const ROOM = 1500000; // characters all of them may take…
const GONE = 12000000; // …beside those that took glyphs out: their drawings are nowhere else, so they get room of their own
const PIECE = 60000; // characters read or written at a time
/** Parts of a project that are the font's own files or are worked out from it: a step that changes one of them ends the list. */
const FIXED = new Set(['raw', 'id', 'upm']);
const namesOf = (p) => p.glyphs.map(g => g?.name).join('\n');
/** Whether a list is a contour that three numbers a point say all of. */
const plain = (c) => c.length > 0 && c.every((p) => { if (!p || typeof p !== 'object' || typeof p.on !== 'boolean' || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return false; for (const k in p) if (k !== 'x' && k !== 'y' && k !== 'on' && ((k !== 'cubic' && k !== 'smooth') || (p[k] !== undefined && typeof p[k] !== 'boolean'))) return false; return true; });
// (the instructions and the variations of a glyph are bytes, which JSON does not know: they go as text; a list of numbers by place is how they were kept before. A contour goes as its numbers)
const asText = (k, v) => (v instanceof Uint8Array ? { '@bytes': btoa(Array.from(v, b => String.fromCharCode(b)).join('')) } : Array.isArray(v) && plain(v) ? { '@contour': packContour(v).join(' ') } : v);
const asBytes = (k, v) => (typeof v?.['@contour'] === 'string' ? openContour(v['@contour'].split(' ').map(Number)) : typeof v?.['@bytes'] === 'string' ? Uint8Array.from(atob(v['@bytes']), c => c.charCodeAt(0)) : (k === 'instructions' || k === 'vars') && v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Uint8Array) ? Uint8Array.from(Object.values(v)) : v);
const print = (s) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0; return h.toString(36); };
const LATER = '2:'; // before the print of the names: contours are written as numbers (a version of the app from before does not take them for its own)
const ADDS = '3:'; // the same, with a step that put glyphs in

/** What turns `after` back into `before`: { glyphs: [[index, glyph]], rest: { key: value }, gone: [keys it did not have], out: whether it took glyphs out, had: how many there were, where it put new ones in }, or null when it is more than a step may hold. */
const difference = (before, after) => {
  const had = before.glyphs.length; if (after.glyphs.length < had) return null; const glyphs = []; let out = false;
  if (before.glyphs !== after.glyphs) for (let i = 0; i < before.glyphs.length; i++) if (before.glyphs[i] !== after.glyphs[i]) { if (before.glyphs[i].name !== after.glyphs[i].name) return null; if (after.glyphs[i].removed && !before.glyphs[i].removed) out = true; glyphs.push([i, before.glyphs[i]]); }
  const rest = {}; const gone = []; for (const k of new Set([...Object.keys(before), ...Object.keys(after)])) if (k !== 'glyphs' && before[k] !== after[k]) { if (FIXED.has(k)) return null; if (before[k] === undefined) gone.push(k); else rest[k] = before[k]; }
  return { glyphs, rest, gone, out, ...(after.glyphs.length > had && { had }) }; // (new glyphs stand at the end)
};
// (saving comes after every change: what a step was written as is kept as long as the project before it is there)
const written = new WeakMap(); // the project before a step → { after, room, step: { was, more } | null, size, out }
/** A step in words, a piece at a time: null when it can't be kept, or takes more than `room`. */
const writing = function* (before, after, room) {
  const had = written.get(before); if (had?.after === after && (had.step || had.room >= room)) return had;
  const d = difference(before, after); const made = { after, room, step: null, size: 0, out: !!d?.out }; const most = d?.out ? Math.max(room, GONE) : room;
  if (d) {
    try {
      const { glyphs, rest, gone, had: were } = d; const lists = []; let list = []; let size = 0; const was = JSON.stringify({ rest, ...(gone.length && { gone }), ...(were && { had: were }) }, asText); made.size = was.length;
      for (const g of glyphs) { const text = JSON.stringify(g, asText); list.push(text); size += text.length + 1; made.size += text.length + 1; if (made.size > most) break; if (size > PIECE) { lists.push(list); list = []; size = 0; yield; } }
      if (made.size <= most) { lists.push(list); const [first, ...more] = lists.map(l => `[${l.join(',')}]`); made.step = { was: `{"glyphs":${first},${was.slice(1)}`, ...(more.length && { more }) }; made.adds = !!were; }
    } catch { made.step = null; }
  }
  written.set(before, made); return made;
};
/** packSteps in pieces (engine/pieces.js): a step that took many letters out holds all their drawings. */
export const packing = function* ({ project, past }, { most = MOST, room = ROOM } = {}) {
  if (!past?.length) return undefined;
  const steps = []; let after = project; let size = 0; let large = 0; let adds = false;
  for (let i = past.length - 1; i >= 0 && steps.length < most; i--) {
    const d = yield* writing(past[i].project, after, room); if (!d.step) break; if (d.out) large += d.size; else size += d.size; if (size > room || large > Math.max(room, GONE)) break; adds ||= d.adds;
    steps.unshift({ label: past[i].label, at: past[i].at, sel: past[i].sel || null, ...d.step }); after = past[i].project; yield;
  }
  return steps.length ? { names: (adds ? ADDS : LATER) + print(namesOf(project)), steps } : undefined;
};
/**
 * The steps to write beside a project, or undefined when there are none.
 * @param doc  { project, past } — `past` as useProjectDoc.js keeps it: each step the project before it
 */
export const packSteps = (doc, opts) => inOneGo(packing(doc, opts));
/** unpackSteps in pieces. */
export const unpacking = function* (project, kept) {
  const out = [];
  try {
    if (!kept?.steps?.length || ![ADDS, LATER, ''].some(v => kept.names === v + print(namesOf(project)))) return out;
    let after = project;
    for (let i = kept.steps.length - 1; i >= 0; i--) {
      const s = kept.steps[i]; const d = JSON.parse(s.was, asBytes); for (const text of s.more || []) { yield; d.glyphs.push(...JSON.parse(text, asBytes)); }
      const next = { ...after, ...d.rest }; d.gone?.forEach((k) => { delete next[k]; });
      if (d.had > 0) next.glyphs = after.glyphs.slice(0, d.had); if (d.glyphs.length) { next.glyphs = next.glyphs.slice(); for (const [k, g] of d.glyphs) { if (next.glyphs[k]?.name !== g.name) return out; next.glyphs[k] = g; } }
      out.unshift({ project: next, label: s.label, at: s.at, sel: s.sel }); after = next; yield;
    }
    return out;
  } catch { return []; }
};
/** The steps back again for the project as it was opened; [] when they do not belong to it. */
export const unpackSteps = (project, kept) => inOneGo(unpacking(project, kept));

// What the brush picker shows and keeps: the brushes in their groups, the search, the ones used last and
// the ones starred, the small stroke painted with each (worked out once and kept), and what the nib
// dial reads and sets in a brush. No React here: plain values in, plain values out.

import { BRUSH_GROUPS, BRUSH_SET, BRUSHES, PATTERNS, brushById, brushPreview, cleanBrush, isNewBrush, listOwnBrushes } from '../fontlab/engine/brushes';
import { edgeAngle } from '../fontlab/engine/nib';
import { SCRIPT_BY_ID } from '../fontlab/engine/scripts';
import { profileOf } from '../fontlab/engine/scriptProfiles';

// --- which brush is which ---------------------------------------------------------------------------

/** A brush's name for lists that are kept: the two engines share some ids ('round', 'reed'…), so the form goes with it. */
export const brushKey = (b) => (b ? `${isNewBrush(b) ? 2 : 1}:${b.id}` : '');
/** The brush a key names, or null when it is no longer there (a brush of one's own that was deleted). */
export const brushByKey = (key, own = []) => {
  const [form, ...rest] = String(key || '').split(':'); const id = rest.join(':');
  const mine = own.find(b => brushKey(b) === key); if (mine) return mine;
  return form === '2' ? brushById(id) : form === '1' ? BRUSHES.find(b => b.id === id) || PATTERNS.find(b => b.id === id) || null : null;
};
/** Whether two brushes paint the same: the same brush with the same settings. */
export const sameBrush = (a, b) => a === b || (!!a && !!b && brushKey(a) === brushKey(b) && JSON.stringify(cleanBrush(a)) === JSON.stringify(cleanBrush(b)));
/** The brush as it comes (from the set, the first engine's list or one's own), for "Put back". */
export const brushAsMade = (b, own = listOwnBrushes()) => brushByKey(brushKey(b), own);

export const CLASSIC = 'Classic';
/**
 * The groups of the picker, in order: the pens of the script first, the patterns (those of both engines) and
 * last the ten brushes of the first engine, so that nothing a user chose before is gone.
 * @returns {{ id: string, title: string, brushes: object[] }[]}
 */
export const brushGroups = (script = undefined) => [
  ...BRUSH_GROUPS.map((g, i) => ({ id: g, title: g, brushes: [...(i === 0 ? scriptFirst(BRUSH_SET.filter(b => b.group === g), script) : BRUSH_SET.filter(b => b.group === g)), ...(g === 'Patterns' ? PATTERNS : [])] })),
  { id: CLASSIC, title: CLASSIC, brushes: BRUSHES },
];
const fold = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
/** Whether a brush answers what was typed: every word is in its name, what it is for, or its group. */
export const brushMatches = (b, query, group = '') => {
  const words = fold(query).split(/\s+/).filter(Boolean); if (!words.length) return true;
  const hay = fold(`${b.name} ${b.about || ''} ${group || b.group || ''}`);
  return words.every(w => hay.includes(w));
};
/** The groups with only the brushes that answer the search; groups left empty are dropped. */
export const searchBrushes = (groups, query) => (fold(query).trim() ? groups.map(g => ({ ...g, brushes: g.brushes.filter(b => brushMatches(b, query, g.title)) })).filter(g => g.brushes.length) : groups);

// --- used last, and starred -------------------------------------------------------------------------

const STARS = 'gsx-brush-stars'; const RECENT = 'gsx-brush-recent'; const MOST = 6;
const store0 = () => { try { return globalThis.localStorage || null; } catch { return null; } };
const readKeys = (store, name) => { try { const l = JSON.parse(store?.getItem(name) || '[]'); return Array.isArray(l) ? l.filter(k => typeof k === 'string' && /^[12]:.+/.test(k)).slice(0, 60) : []; } catch { return []; } };
const writeKeys = (store, name, list) => { if (!store) return false; try { store.setItem(name, JSON.stringify(list)); return true; } catch { return false; } };
/** The keys of the starred brushes, oldest first. */
export const starredKeys = (store = store0()) => readKeys(store, STARS);
/** Star a brush, or take its star away; gives the keys as they are then. */
export const toggleStar = (brush, store = store0()) => {
  const key = brushKey(brush); const now = starredKeys(store); const next = now.includes(key) ? now.filter(k => k !== key) : [...now, key];
  writeKeys(store, STARS, next); return next;
};
/** The keys of the brushes picked last, newest first. */
export const recentKeys = (store = store0()) => readKeys(store, RECENT).slice(0, MOST);
/** A brush was picked: it is the newest of the recent ones. */
export const noteRecent = (brush, store = store0()) => {
  const key = brushKey(brush); if (!key || /^1:pat-glyph-/.test(key)) return recentKeys(store); // (a pattern made of a glyph belongs to one font)
  const next = [key, ...readKeys(store, RECENT).filter(k => k !== key)].slice(0, MOST);
  writeKeys(store, RECENT, next); return next;
};
/** Keys as brushes; those that are no longer there are left out. */
export const brushesOf = (keys, own = []) => keys.map(k => brushByKey(k, own)).filter(Boolean);

// --- the brush a new font starts with -----------------------------------------------------------------

/** The script a font is drawn for, of those it was made with: the first that is not Latin (Latin is usually the companion). */
export const penScript = (scripts) => { const ids = (Array.isArray(scripts) ? scripts : []).filter(id => SCRIPT_BY_ID[id]); return ids.find(id => id !== 'Latn') || ids[0] || null; };
/**
 * The brush a script's usual pen is (a profile's `pen`: { brush, angle }), with the nib turned to the profile's
 * angle; null for a round pen of one thickness, which is the brush every font has anyway.
 */
export const brushOfPen = (pen) => {
  if (!pen || !pen.brush || pen.brush === 'round') return null;
  const b = brushById(pen.brush); if (!b) return null;
  return pen.angle !== null && pen.angle !== undefined && hasFlatNib(b) && nibAngle(b) !== pen.angle ? withNib(b, { angle: pen.angle }) : b;
};
let scriptInHand = null; // the script of the font that was opened last: its pens come first in the picker
/**
 * The pen of a font's script, from the script's profile: a reed for Bangla, a qalam for Arabic, a broad nib at 30°
 * for Latin, a pointed brush for Chinese and Japanese… `hands`: the hand chosen for a script (Arabic: 'nastaliq'…).
 * null where the usual pen is round, and for no script: those keep the usual brush.
 */
export const brushForScripts = (scripts, hands = null) => {
  const id = penScript(scripts); scriptInHand = id;
  return id ? brushOfPen(profileOf(id, hands?.[id] || null).pen) : null;
};
/** Whether a brush answers to how hard a stylus is pressed (with a mouse or a finger some of them make it up from the stroke's direction). */
export const answersPressure = (b) => (isNewBrush(b) ? (b?.moves || []).some(m => m.from === 'pressure') : (b?.pressure || 0) > 0);
/**
 * A script's usual pen in words, with the name of the brush a new font of it starts with, so the two cannot
 * disagree: "A flat pen held at 30°: the brush “Broad nib, roman”".
 */
export const usualPenText = (pen) => {
  const b = brushOfPen(pen);
  if (!b) return 'A round pen: one thickness everywhere (the brush “Round pen”)';
  const held = pen.angle !== null && pen.angle !== undefined && hasFlatNib(b);
  const what = held ? `A flat pen held at ${pen.approx ? 'about ' : ''}${nibAngle(b)}°` : answersPressure(b) ? 'A soft brush: thick where it is pressed, thin where it is lifted' : 'A pen of its own';
  return `${what} (the brush “${b.name}”)`;
};
// the scripts a pen of the group "Pens of the script" was cut for
const QALAM = ['Arab', 'Syrc', 'Thaa', 'Hebr'];
const PEN_OF = { 'bangla-reed': ['Beng'], slant: ['Beng'], 'deva-reed': ['Deva', 'Guru', 'Gujr'], reed: QALAM, thuluth: QALAM, nastaliq: QALAM, ruqah: QALAM, kufic: QALAM };
/** A group's brushes with those of a script first (the others keep their order). */
export const scriptFirst = (brushes, script = scriptInHand) => (script ? [...brushes.filter(b => PEN_OF[b.id]?.includes(script)), ...brushes.filter(b => !PEN_OF[b.id]?.includes(script))] : brushes);

// --- the nib, as the dial shows and sets it -----------------------------------------------------------

/** Whether a brush has a nib with an edge to turn: one of the second engine that is not a round tip. */
export const hasFlatNib = (b) => isNewBrush(b) && !!b.nib && !(b.nib.shape === 'ellipse' && b.nib.thinness >= 0.99) && !(b.nib.shape === 'rect' && b.nib.thinness >= 0.99 && b.nib.round >= 0.99);
/** The angle of the nib's edge, in whole degrees anticlockwise from the baseline (0–179). */
export const nibAngle = (b) => { const a = Math.round(edgeAngle(b?.nib?.angle ?? 0)); return a === 180 ? 0 : a; };
const tilts = (m) => m.from === 'tilt' && m.to === 'angle';
/** How the pen is held: 'stay' at one angle, 'line' it turns with the stroke, 'pen' it follows how a stylus leans. */
export const penWay = (b) => (!isNewBrush(b) ? b?.turn || 'stay' : (b.moves || []).some(tilts) ? 'pen' : (b.follow ?? 1) < 0.5 ? 'line' : 'stay');
export const PEN_WAYS = [['stay', 'Fixed angle', 'The nib keeps its angle, as a pen held in the hand does'], ['line', 'Turns with the line', 'The nib always lies across the stroke: one thickness, whichever way it goes'], ['pen', 'Follows the stylus', 'The nib turns as a stylus that knows its lean is turned; with a mouse or a finger it keeps its angle']];
/** A brush of the second engine with something of its nib changed; always clean, never the set's own object. */
export const withNib = (b, patch) => cleanBrush({ ...b, nib: { ...b.nib, ...patch } });
/** …held another way. */
export const withPenWay = (b, way) => {
  const moves = (b.moves || []).filter(m => !tilts(m));
  return cleanBrush({ ...b, follow: way === 'line' ? 0 : 1, moves: way === 'pen' ? [...moves, { from: 'tilt', to: 'angle', set: true }] : moves });
};
/** The brush as a pen that knows its barrel uses it: a flat nib that keeps its angle is turned by the hand; every other brush as it is. */
export const forBarrel = (b, known) => (known && hasFlatNib(b) && penWay(b) === 'stay' ? withPenWay(b, 'pen') : b);
/** The angles offered beside the dial: [degrees, what hand it is]. */
export const NIB_ANGLES = [[30, '30°', 'Roman and most Latin book hands'], [45, '45°', 'Italic, blackletter and thuluth'], [55, '55°', 'Naskh: everyday Arabic'], [135, '135°', 'Bangla and Devanagari: the reverse of a Latin pen']];
/** An angle from where the pointer is on the dial (dx to the right, dy down, from its middle); `step`: degrees it goes in. */
export const angleOnDial = (dx, dy, step = 1) => { if (Math.hypot(dx, dy) < 1e-6) return null; const a = edgeAngle((Math.atan2(-dy, dx) * 180) / Math.PI); const to = Math.round(a / step) * step; return to >= 180 ? 0 : to; };

// --- the small stroke painted with a brush -------------------------------------------------------------

// A hand's stroke, pressed harder in the middle: a wave in a box of 140 × 40, y up as in a letter (so a nib's
// angle looks as it does on the canvas). Worked out six times as large and shown small, for the engines
// work in whole units.
const BIG = 6;
const WAVE = Array.from({ length: 60 }, (_, i) => { const t = i / 59; return { x: (12 + t * 116) * BIG, y: -(20 + 13 * Math.sin(t * 7.4 + 0.5)) * BIG, p: 0.2 + 0.7 * Math.sin(t * Math.PI), t: i * 10 }; });
const paths = new Map(); const MOST_KEPT = 400;
const told = new WeakMap(); // a brush → itself as text (a brush is never changed, only replaced)
const textOf = (brush) => { let t = told.get(brush); if (t === undefined) { t = JSON.stringify(brush); told.set(brush, t); } return t; };
const sampleKey = (brush, size) => `${size}|${textOf(brush)}`;
/** The stroke as an SVG path in a box of 140 × 40, made now. `shapeOf`: the glyph a pattern may repeat. */
export const paintSample = (brush, size = 11, shapeOf = null) => { try { return brushPreview(WAVE, size * BIG, brush, { raw: WAVE, x: 0, y: 0, scale: 1 / BIG, flip: true, shapeOf }); } catch { return ''; } };
/** The stroke if it was painted before, else undefined. Patterns made of a glyph are never kept: the glyph may change. */
export const sampleKept = (brush, size = 11) => paths.get(sampleKey(brush, size));
const keep = (brush, size, d) => { if (paths.size >= MOST_KEPT) paths.delete(paths.keys().next().value); paths.set(sampleKey(brush, size), d); return d; };
const ofGlyph = (b) => typeof b?.motif === 'string' && b.motif.startsWith('glyph:');

const waiting = []; let busy = false;
const later = (fn) => { if (typeof requestIdleCallback === 'function') requestIdleCallback(fn, { timeout: 120 }); else setTimeout(fn, 0); };
const pump = () => {
  // a few at a time, so that opening the picker never stops the page: each stroke takes a millisecond or a few
  const end = (globalThis.performance?.now?.() ?? 0) + 6;
  while (waiting.length) {
    const job = waiting.shift(); let d = sampleKept(job.brush, job.size);
    if (d === undefined) d = keep(job.brush, job.size, paintSample(job.brush, job.size, job.shapeOf));
    job.tell.forEach(fn => fn(d));
    if ((globalThis.performance?.now?.() ?? 0) > end) break;
  }
  if (waiting.length) later(pump); else busy = false;
};
/**
 * Ask for a brush's stroke: `tell(path)` hears of it once, in a later turn, unless it is kept already (then the
 * path is given back at once and `tell` is not called). Gives { d, drop() }: `drop` withdraws the asking.
 */
export const askSample = (brush, size, shapeOf, tell) => {
  if (ofGlyph(brush)) return { d: paintSample(brush, size, shapeOf), drop: () => {} };
  const had = sampleKept(brush, size); if (had !== undefined) return { d: had, drop: () => {} };
  const key = sampleKey(brush, size); let job = waiting.find(j => j.key === key);
  if (!job) { job = { key, brush, size, shapeOf, tell: [] }; waiting.push(job); }
  job.tell.push(tell);
  if (!busy) { busy = true; later(pump); }
  return { d: undefined, drop: () => { job.tell = job.tell.filter(fn => fn !== tell); } };
};

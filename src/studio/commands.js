// Every Studio command lives here once. Menus, the command palette (Ctrl+K), keyboard shortcuts,
// "Repeat last command" and help all read the same list, so a command has one home.
//
// A command: { id, label, menu, keys?, when?(ctx) → true | 'why it can’t run', run(ctx), hint? }
// `keys` is written like 'Ctrl+Shift+Z' ('Ctrl' is ⌘ on a Mac), or a single key for tools.

import { clearGlyphs, decompose, setOutline, setSpacing } from '../fontlab/engine/edits';
import { anchorsBack, masterAsProject, masterDrawnOut, mastersOf, setMasterGlyph } from '../fontlab/engine/masters';
import { asLines, boundsOfContours, pointInPolygon, reverseContour, signedArea, wrongDirection } from '../fontlab/engine/outline';
import { pathOpsReady, removeOverlaps } from '../fontlab/engine/pathops';
import { resolveContours } from '../fontlab/engine/project';
import { setMeta } from '../fontlab/engine/source';
import { canDrawOn, layersOf, onGlyph, removeLayer, setContoursOfLayer } from '../fontlab/engine/layers';
import { sameRuns } from '../fontlab/engine/layerRuns';
import { buildConjunct, linkIn } from '../fontlab/engine/conjunctBuilder';
import { followLive } from '../fontlab/engine/live';
import { designedBase, designsOn, toolUnderDesigns } from '../fontlab/engine/designs';
import { swapKeys } from './keySet';

export const MENUS = [
  { id: 'file', label: 'File' },
  { id: 'edit', label: 'Edit' },
  { id: 'glyph', label: 'Glyph' },
  { id: 'contour', label: 'Contour' },
  { id: 'metrics', label: 'Metrics' },
  { id: 'features', label: 'Features' },
  { id: 'font', label: 'Font' },
  { id: 'view', label: 'View' },
  { id: 'help', label: 'Help' },
];

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/i.test(navigator.userAgentData?.platform || navigator.platform || navigator.userAgent || '');

/** 'Ctrl+Shift+Z' → { ctrl, shift, alt, key } */
const split = (keys) => (keys.endsWith('++') ? [...keys.slice(0, -2).split('+'), '+'] : keys.split('+')); // 'Ctrl++' is Ctrl and the plus key
export const parseKeys = (keys) => {
  const parts = split(keys);
  const key = parts.pop();
  const mods = new Set(parts.map(m => m.toLowerCase()));
  return { ctrl: mods.has('ctrl'), shift: mods.has('shift'), alt: mods.has('alt'), key: key.length === 1 ? key.toLowerCase() : key };
};

/** How a shortcut is shown on this computer. */
export const showKeys = (keys) => (keys ? split(keys).map(k => (k === 'Ctrl' ? (isMac ? '⌘' : 'Ctrl') : k === 'Alt' ? (isMac ? '⌥' : 'Alt') : k === 'Shift' ? (isMac ? '⇧' : 'Shift') : k)).join(isMac ? '' : '+') : '');
/** A help text that names keys as on a PC, for this computer: Ctrl-click on a Mac opens a menu, there ⌘ does that work. */
export const keyText = (said, mac = isMac) => { const text = swapKeys(said); return mac && text ? text.replace(/\bCtrl(\+(?=\S)|\b)/g, '⌘').replace(/\bAlt(\+(?=\S)|\b)/g, '⌥') : text; };

// where a key sits, for layouts that give another character there (Bangla digits, Option on a Mac)
const CODES = { '[': 'BracketLeft', ']': 'BracketRight' };
/** Does a key event press this shortcut? */
export const pressed = (e, keys) => {
  const k = parseKeys(keys);
  const ctrl = e.ctrlKey || e.metaKey;
  if (ctrl !== k.ctrl || e.altKey !== k.alt) return false;
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  // a shifted character is its own key ('?' or '+'), so Shift only counts for letters and named keys
  if (k.key.length === 1 && !/[a-z0-9]/.test(k.key)) return key === k.key || ((k.ctrl || k.alt) && !!CODES[k.key] && e.code === CODES[k.key]);
  if (e.shiftKey !== k.shift) return false;
  if (key === k.key) return true;
  // keys pressed on another keyboard layout (Bangla): use the physical key
  if (k.key.length !== 1) return false;
  if (/^[a-z]$/.test(key) && /[a-z]/.test(k.key)) return false; // (another Latin letter there: a French or Turkish keyboard)
  return /[a-z]/.test(k.key) ? e.code === `Key${k.key.toUpperCase()}` : e.code === `Digit${k.key}`;
};

// fields that hold no text: sliders, boxes to tick, colours
const NO_TEXT = new Set(['range', 'checkbox', 'radio', 'color', 'button', 'submit', 'reset', 'file', 'image']);
/** Whether the key went to a text field (then single-key shortcuts must not fire). */
export const typingIn = (e) => {
  const t = e.target;
  return !!t && ((t.tagName === 'INPUT' && !NO_TEXT.has(t.type)) || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || !!t.isContentEditable);
};
/** Whether the field the key went to uses it: any key in a text, the arrows, Space and the like on a slider or a box. */
export const fieldTakes = (e) => typingIn(e) || (e.target?.tagName === 'INPUT' && (/^Arrow|^Page/.test(e.key) || [' ', 'Enter', 'Tab', 'Home', 'End'].includes(e.key)));

/** Whether Enter belongs to what has the focus (`grid`: the table of glyphs is in front, where it opens the glyph, except on a button). Ctrl+Enter is a command on every page. */
export const enterTaken = (e, grid) => (e.ctrlKey || e.metaKey ? typingIn(e) : !grid || !!e.target?.closest?.('button, a, summary, input'));

/** Can the command run now? true, or the reason it can't. */
export const canRun = (cmd, ctx) => {
  if (!cmd.when) return true;
  try { return cmd.when(ctx); } catch { return false; }
};

// what these keys do in a text field belongs to the text
const TEXT_KEYS = new Set(['Ctrl+A', 'Ctrl+C', 'Ctrl+V', 'Ctrl+X', 'Ctrl+Z', 'Ctrl+Shift+Z', 'Ctrl+Y', 'Ctrl+D', 'Delete', 'Backspace']);
/** Find the command for a key event (null if none). On a Mac Option with a key writes a character (Option+P is π): in a text it is typed. */
export const commandForKey = (cmds, e, mac = isMac) => {
  const typing = typingIn(e); if (typing && mac && e.altKey && !e.ctrlKey && !e.metaKey && (e.key.length === 1 || e.key === 'Dead')) return null;
  return cmds.find(c => c.keys && [].concat(c.keys).some(k => (!typing || (/Ctrl|Alt/.test(k) && !TEXT_KEYS.has(k)) || k === 'Escape') && pressed(e, k))) || null;
};

/** A command asked for by its id from a part of the page that does not hold the list (the start of a new font, the help): the editor window hears it and runs it. */
export const RUN_COMMAND = 'gsx:run';
export const runCommand = (id) => window.dispatchEvent(new CustomEvent(RUN_COMMAND, { detail: id }));

/** How well a command's names answer what was typed: 0 the very name, 1 it begins so, 2 its words begin so, 3 it holds it, 4 only the rest does. */
const rank = (names, words) => {
  const all = words.join(' '); const best = (f) => names.some(f);
  if (best(n => n === all)) return 0;
  if (best(n => n.startsWith(all))) return 1;
  if (best((n) => { const parts = n.split(/[^\p{L}\p{M}\p{N}]+/u); return words.every(w => parts.some(x => x.startsWith(w))); })) return 2;
  return best(n => words.every(w => n.includes(w))) ? 3 : 4;
};
/** Search the commands for the palette: every word must match the label (or `names`, others it goes by), menu or hint. The best match comes first, else they keep the menus' order. */
export const searchCommands = (cmds, q) => {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const real = cmds.filter(c => c.id && c.label); // not the menus' separators
  if (!words.length) return real;
  return real.flatMap((c, i) => {
    const names = [c.label, ...(c.names || [])].map(n => n.toLowerCase());
    const hay = `${names.join(' ')} ${c.menuLabel || ''} ${c.hint || ''} ${c.id}`.toLowerCase();
    return words.every(w => hay.includes(w)) ? [{ c, i, r: rank(names, words) }] : [];
  }).sort((a, b) => a.r - b.r || a.i - b.i).map(x => x.c);
};

// ---------------------------------------------------------------------------
// Contours: what is selected, and what is ink
// ---------------------------------------------------------------------------
const spot = (q) => `${q.x},${q.y},${q.on ? 1 : 0}`;
/** Whether two outlines are the same, point for point. */
export const sameOutline = (a, b) => a === b || (a.length === b.length && a.every((c, i) => c === b[i] || (c.length === b[i].length && c.every((q, k) => { const w = b[i][k]; return q.x === w.x && q.y === w.y && !q.on === !w.on && !q.smooth === !w.smooth && !q.cubic === !w.cubic; }))));
/** The selection after contours were sorted, turned, joined or given points: what stands where a selected point stood. */
export const pickAgain = (before, after, sel) => {
  if (!sel.size) return sel;
  const whole = (c) => c.map(spot).sort().join(' ');
  const at = new Map(after.map((c, i) => [whole(c), i])); const old = new Set(before.map(whole));
  const fresh = after.map((_, i) => i).filter(i => !old.has(whole(after[i])));
  const spots = new Map(); sel.forEach((k) => { const [ci, pi] = k.split(':').map(Number); const q = before[ci]?.[pi]; if (q) spots.set(ci, (spots.get(ci) || new Set()).add(spot(q))); });
  const out = new Set();
  spots.forEach((want, ci) => { const same = at.get(whole(before[ci])); (same === undefined ? fresh : [same]).forEach(i => after[i].forEach((q, pi) => { if (want.has(spot(q))) out.add(`${i}:${pi}`); })); });
  return out;
};
/** The selected points that an outline still has (the same set when it has them all). */
export const pointsLeft = (contours, sel) => { const left = [...sel].filter((k) => { const [ci, pi] = k.split(':').map(Number); return contours[ci]?.[pi]; }); return left.length === sel.size ? sel : new Set(left); };
/** Places spread over the inside of a contour given as lines. */
const spreadIn = (line) => {
  const b = boundsOfContours([line]); const n = 14; const out = [];
  for (let i = 1; i < n; i++) for (let k = 1; k < n; k++) { const x = b.xMin + ((b.xMax - b.xMin) * i) / n; const y = b.yMin + ((b.yMax - b.yMin) * k) / n; if (pointInPolygon(x, y, line)) out.push({ x, y }); }
  return out;
};
/** How many times contours (as lines) go round a place: 0 is paper, 2 is two shapes over one another. */
const windingAt = (lines, q) => lines.reduce((n, l) => n + (pointInPolygon(q.x, q.y, l) ? Math.sign(signedArea(l)) : 0), 0);
// A drawn shape is looked at in some two hundred places, among all the contours of the letter: the contours are made
// lines once, with their boxes and which way round they go (asking `shapeAt` for every place took a hundred times as long)
const asField = (contours) => {
  const lines = contours.map(asLines); const turns = lines.map(l => (l.length > 2 ? Math.sign(signedArea(l)) : 0)); const areas = contours.map(c => (c.length > 2 ? signedArea(c) : 0));
  const boxes = lines.map(l => boundsOfContours([l]));
  const around = (q) => { const out = []; for (let i = 0; i < lines.length; i++) { const bx = boxes[i]; if (turns[i] && q.x >= bx.xMin && q.x <= bx.xMax && q.y >= bx.yMin && q.y <= bx.yMax && pointInPolygon(q.x, q.y, lines[i])) out.push(i); } return out; };
  return {
    lines, boxes, around,
    /** How many shapes lie over one another at a place. */
    layers: (q) => Math.abs(around(q).reduce((n, i) => n + turns[i], 0)),
    /** The smallest shape of ink at a place (what `shapeAt` gives first); -1 on paper and inside a counter. */
    under: (q) => { const at = around(q); const ink = Math.sign(at.reduce((n, i) => n + Math.sign(areas[i]), 0)); if (!ink) return -1; return at.filter(i => Math.sign(areas[i]) === ink).reduce((x, y) => (Math.abs(areas[y]) < Math.abs(areas[x]) ? y : x)); },
  };
};
const layersAt = (contours, places) => { const field = asField(contours); return Math.max(0, ...places.map(field.layers)); };
/** The numbers of the shapes at these places, and of all that touches those (`field`: the contours as `asField` gives them). */
const shapesUnder = (field, places) => {
  const { boxes } = field; const meet = (a, b) => a.xMin <= b.xMax && b.xMin <= a.xMax && a.yMin <= b.yMax && b.yMin <= a.yMax;
  const those = new Set(places.flatMap(q => field.around(q)));
  for (let n = -1; n !== those.size;) { n = those.size; boxes.forEach((b, i) => { if (!those.has(i) && [...those].some(k => meet(b, boxes[k]))) those.add(i); }); }
  return those;
};
const joinHere = (list) => (pathOpsReady() ? removeOverlaps(list) : null);
/** The contours with the shapes at these places, and all that touches those, made one (`join(list)` → the list as one shape, or null); null when that can't be done. */
const joinedUnder = (contours, places, join = joinHere, those = shapesUnder(asField(contours), places)) => {
  try {
    const made = join(contours.filter((_, i) => those.has(i))); if (!made) return null;
    const next = [...contours.filter((_, i) => !those.has(i)), ...made];
    return layersAt(next, places) === 1 ? next : null;
  } catch { return null; }
};
/** What a contour just drawn is: which way round it goes, the places inside it, whether it is a hole, and whether the shapes under it must be joined first. */
// (looked at once for a list: `drawnNeeds` asks first and `drawnShape` then works on the same list)
let looked = null;
const drawnLook = (contours, ci) => { if (looked?.contours !== contours || looked.ci !== ci) looked = { contours, ci, look: lookAt(contours, ci) }; return looked.look; };
const lookAt = (contours, ci) => {
  const c = contours[ci]; const area = c && c.length > 2 ? signedArea(c) : 0; if (!area) return null;
  const rest = contours.filter((_, i) => i !== ci); const line = asLines(c); const field = asField(rest); const inInk = (q) => field.under(q) >= 0;
  const within = (area > 0) !== wrongDirection(contours).includes(ci); // in another shape, though it may touch its edge
  const places = within || line.every(inInk) ? spreadIn(line) : [];
  const hole = places.length > 0 && places.every(inInk);
  return { c, area, rest, places, hole, field, under1: hole ? field.under(places[0]) : -1, deep: hole && Math.max(0, ...places.map(field.layers)) > 1, those: null };
};
/** The shapes under the hole of a look, and all that touches them: found once. */
const thoseOf = (look) => look.those || (look.those = shapesUnder(look.field, look.places));
/**
 * The shapes `drawnShape` would join before it cuts the hole just drawn (contour `ci`): their contours, or null
 * when nothing is to be joined. Joining is the long part of it: this tells whether it is needed without doing it.
 */
export const drawnNeeds = (contours, ci) => {
  const look = drawnLook(contours, ci); if (!look?.deep) return null;
  const those = thoseOf(look); return look.rest.filter((_, i) => those.has(i));
};
/**
 * A contour just drawn (number `ci`), whichever way round the hand went: it adds ink, or cuts a hole when there is
 * nothing but ink under it (it could do nothing else there; round a counter it fills the counter). Where shapes lie
 * over one another a hole would only go through one of them: they are joined first.
 * `join(list)`: the shapes of `drawnNeeds` as one (or null: leave them); without it they are joined here, when the shape tools have loaded.
 * @returns {{ contours, hole: boolean, at: number }} the same contours when nothing had to be turned; `at`: the number of the drawn one in them
 */
export const drawnShape = (contours, ci, { join = joinHere } = {}) => {
  const look = drawnLook(contours, ci); if (!look) return { contours, hole: false, at: ci };
  const { c, area, rest, places, hole } = look;
  const turned = (way) => (Math.sign(area) === way ? c : reverseContour(c));
  if (look.deep) {
    const joined = joinedUnder(rest, places, join, thoseOf(look));
    if (joined) return { contours: [...joined, turned(-Math.sign(windingAt(joined.map(asLines), places[0])))], hole: true, at: joined.length };
  }
  const way = hole ? -Math.sign(signedArea(rest[look.under1])) : -1; // ink goes clockwise, a hole against the shape it is in
  const next = turned(way);
  return { contours: next === c ? contours : contours.map((x, i) => (i === ci ? next : x)), hole: hole && !look.deep, at: ci };
};
/**
 * Shapes just drawn put into `base` one after the other, as `drawnShape` does it, with the joining done elsewhere:
 * `joinAway(list)` → a promise of the list as one shape. Where nothing is to be joined the answer is there at once
 * (what `drawnShape` gives for the last of them); else it is a promise of that.
 */
export const drawnInto = (base, list, joinAway = null) => {
  const step = (acc, i, last) => {
    if (i === list.length) return last || { contours: base, hole: false, at: -1 };
    const all = [...acc, list[i]]; const those = joinAway ? drawnNeeds(all, acc.length) : null;
    const next = (opts) => { const res = drawnShape(all, acc.length, opts); return step(res.contours, i + 1, res); };
    if (!those) return next(undefined);
    return joinAway(those).then(made => next({ join: () => made }), (err) => { if (err?.name === 'AbortError') throw err; return next({ join: () => null }); });
  };
  return step(base, 0, null);
};
export const asInk = (contours, ci) => drawnShape(contours, ci).contours;
/**
 * `drawnShape` inside a run of the list (a layer, { start, end }): what lies in the other layers is not looked at
 * and stays as it is, so a shape drawn over ink of another layer is ink of its own layer.
 */
export const drawnIn = (contours, ci, run = null) => {
  if (!run || (run.start <= 0 && run.end >= contours.length) || ci < run.start || ci >= run.end) return drawnShape(contours, ci);
  const res = drawnShape(contours.slice(run.start, run.end), ci - run.start);
  return { contours: [...contours.slice(0, run.start), ...res.contours, ...contours.slice(run.end)], hole: res.hole, at: res.at + run.start };
};
/** The outline when the pen is put down in the middle of contour `ci`: one or two points hold no ink and go, more are a shape (`run`: within its layer). */
export const penLeft = (contours, ci, run = null) => {
  const c = contours[ci]; if (!c) return { contours, label: '', at: ci };
  if (c.length < 3) return { contours: contours.filter((_, i) => i !== ci), label: 'Removed an unfinished contour', at: ci };
  const { contours: made, hole, at } = drawnIn(contours, ci, run); return { contours: made, at, label: hole ? 'Cut a hole' : 'Drew with the pen' };
};
/** Whether an outline is another moved as a whole. */
const onlyMoved = (a, b) => { if (!a?.length || a.length !== b.length || !b[0].length) return false; const dx = b[0][0].x - a[0][0]?.x; const dy = b[0][0].y - a[0][0]?.y; return a.every((c, i) => c.length === b[i].length && c.every((q, k) => q.x + dx === b[i][k].x && q.y + dy === b[i][k].y)); };
/**
 * The conjuncts built since `at`, while the shape tools were not there to cut and join them, built again. The rest stay as
 * they were saved. Each gets its description anew, so that this is not taken for a change by hand (followConjuncts). Strokes with a
 * pattern of a glyph that was changed meanwhile are painted now too.
 */
export const rebuildEarly = (p, at) => p.glyphs.reduce((acc, g, gid) => {
  const conj = g.meta?.conjunct; const was = at.glyphs[gid]?.contours;
  return g.removed || !conj || conj.live === false || !g.contours.length || g.contours === was || onlyMoved(was, g.contours) ? acc : buildConjunct(acc, gid, { ...conj });
}, followLive(at, p));
/** Whether overlaps may be removed in this font: true, or why not. (The styles of a variable font that was opened would no longer fit.) */
export const mayJoin = (p) => (p.gvarInfo ? 'Overlaps stay in a variable font: its other styles would no longer match' : true);
export { joinInMasters } from '../fontlab/engine/masters';

// ---------------------------------------------------------------------------
// What copy, paste and delete do to the project
// ---------------------------------------------------------------------------
const scaled = (contours, k) => contours.map(c => c.map(pt => ({ ...pt, x: Math.round(pt.x * k), y: Math.round(pt.y * k) })));
/** Whether glyph `gid` is built, at any depth, from glyph `part` (or is it). */
const reaches = (p, gid, part, depth = 0) => gid === part || (depth < 16 && !!p.glyphs[gid]?.components?.some(c => reaches(p, c.glyph, part, depth + 1)));

/** Glyphs for the clipboard: outlines with the parts worked in, and for the same project (`doc`) the parts themselves and the other masters' drawings. */
export const copyGlyphs = (p, gids, doc) => ({
  kind: 'glyphs', upm: p.upm, doc,
  glyphs: gids.filter(gid => p.glyphs[gid] && !p.glyphs[gid].removed).map((gid) => {
    const g = p.glyphs[gid];
    return { contours: resolveContours(p, gid), parts: (g.components || []).map(c => ({ ...c, name: p.glyphs[c.glyph]?.name })), advance: g.advance, own: g.meta?.masters || {}, masters: Object.fromEntries(mastersOf(p).masters.map(m => [m.name, masterDrawnOut(p, gid, m.name)])) };
  }),
});
/**
 * Put copied glyphs into `to`, one after another. Parts stay parts where the same glyphs are there to build from; else
 * they come as contours. The other masters get theirs too, or lose the letter that was there. `flat`: into the one master that is shown.
 */
export const pasteGlyphs = (p, to, clip, { doc = null, flat = false } = {}) => to.reduce((acc, gid, i) => {
  const src = clip.glyphs[i % clip.glyphs.length]; const k = acc.upm / (clip.upm || acc.upm);
  const linked = !flat && src.parts.length && clip.doc === doc && src.parts.every(c => acc.glyphs[c.glyph]?.name === c.name && !acc.glyphs[c.glyph].removed && !reaches(acc, c.glyph, gid));
  const shape = linked ? { contours: [], components: src.parts.map((c) => { const q = { ...c }; delete q.name; return q; }) } : { contours: scaled(src.contours, k), components: [] };
  const q = setSpacing(setOutline(acc, gid, shape), gid, { advance: src.advance * k });
  if (flat || !q.glyphs[gid].meta?.masters && clip.doc !== doc) return q;
  const from = clip.doc === doc ? (linked ? src.own : src.masters) || {} : {};
  return mastersOf(q).masters.reduce((r, { name }) => { const m = from[name]; return m ? setMasterGlyph(r, gid, name, { contours: scaled(m.contours, k), advance: m.advance * k, parts: linked ? m.parts : undefined }) : r; }, setMeta(q, [gid], { masters: undefined }));
}, p);
/** Add copied contours to a glyph; one built from parts is turned into contours first. Returns { project, from: index of the first new contour }. */
export const pasteContours = (p, gid, { contours, upm }) => {
  const q = decompose(p, gid); const own = q.glyphs[gid].contours;
  return { project: setOutline(q, gid, { contours: [...own, ...scaled(contours, p.upm / (upm || p.upm))] }), from: own.length };
};
/** Copied contours in the units of this font. */
export const copiedFor = (p, { contours, upm }) => scaled(contours, p.upm / (upm || p.upm));
/** The glyphs that stay and have one of `gids` as a part. */
export const builtFrom = (p, gids) => { const gone = new Set(gids); return p.glyphs.flatMap((g, i) => (!g.removed && !gone.has(i) && g.components?.some(c => gone.has(c.glyph)) ? [i] : [])); };
/**
 * A glyph emptied, to begin its drawing again: every drawing layer that may be drawn on loses its ink, and the parts
 * the glyph was built from go. What lies behind the drawing (sketches, the picture) stays, and so does a drawing
 * layer that is locked. The width stays. The other masters lose the letter too and follow the new drawing, as with a
 * letter never drawn. One step.
 * @returns {{ project, kept: number }} kept: how many locked or hidden drawing layers kept their ink
 */
export const emptyGlyph = (p, gid) => {
  const g = p.glyphs[gid]; if (!g) return { project: p, kept: 0 };
  const ink = layersOf(g).filter(l => l.kind === 'ink'); const closed = ink.filter(l => !canDrawOn(l) && l.end > l.start);
  let q = p;
  if (!closed.length) { const drawn = designedBase(g); q = onGlyph(setOutline(q, gid, { contours: [], components: [] }), gid, x => (drawn ? { ...x, advance: drawn.advance } : x)); } // (as wide as it was drawn: what a design added would stay for good)
  else { ink.filter(canDrawOn).forEach((l) => { q = onGlyph(q, gid, x => setContoursOfLayer(x, l.id, [])); }); const now = q.glyphs[gid]; if (now.components?.length) q = setOutline(q, gid, { contours: now.contours, components: [] }); }
  return { project: q === p ? p : setMeta(q, [gid], { live: undefined, built: undefined, shapes: undefined, ...(!closed.length && { masters: undefined }) }), kept: closed.length };
};
/** A glyph without the first sketch behind it that holds a drawing and is not locked; empty and locked ones stay. */
export const clearBackground = (g) => { const sk = layersOf(g).find(l => l.kind === 'sketch' && l.contours.length && !l.lock); return sk ? removeLayer(g, sk.id) : g; };
/** A step taken back though others came after it: glyph `gid` is again as it was (`before`), while it is still as the step left it (`after`). The same project when it has changed since. */
export const takeBack = (p, gid, before, after) => (before && p.glyphs[gid] === after ? { ...p, glyphs: p.glyphs.map((g, i) => (i === gid ? before : g)) } : p);
/** Delete glyphs; those built from them keep their shape as contours. */
export const deleteGlyphs = (p, gids) => clearGlyphs(builtFrom(p, gids).reduce((acc, i) => decompose(acc, i), p), gids);

/**
 * A change made while another master is shown: `fn` works on the font as that master draws it.
 * Outlines and widths go to the master; anchors, rules, guides, notes and the like belong to the
 * whole font. Parts are shared by every master: a glyph built from them can only be spaced, and have them moved, here.
 * @returns {{ project, left: number[] }} left = glyphs whose parts would have changed
 */
export const editMaster = (p, master, fn) => {
  const mp = masterAsProject(p, master);
  const next = fn(mp); const left = [];
  if (!next || next === mp) return { project: p, left };
  let out = p;
  ['design', 'anchors', 'rules'].forEach((k) => { if (next[k] !== mp[k]) out = { ...out, [k]: k === 'anchors' ? anchorsBack(p, mp.anchors, next.anchors) : next[k] }; });
  // (how the letters lean is told of the main master's)
  const lean = mp.design?.settings?.slant; if (out.design?.settings && out.design.settings.slant !== lean) out = { ...out, design: { ...out.design, settings: { ...out.design.settings, slant: lean } } };
  mp.glyphs.forEach((was, gid) => {
    const now = next.glyphs[gid];
    if (!now || now === was) return;
    const drawn = now.contours !== was.contours || now.advance !== was.advance;
    if (was.components?.length && now.contours === was.contours && now.components?.length === was.components.length && now.components.every((c, i) => { const o = was.components[i]; return c === o || (c.glyph === o.glyph && c.a === o.a && c.b === o.b && c.c === o.c && c.d === o.d); })) {
      if (drawn || now.components !== was.components) out = setMasterGlyph(out, gid, master, { contours: now.contours, advance: now.advance, parts: now.components.map(({ dx, dy }) => ({ dx, dy })) });
    } else if ((now.components?.length || was.components?.length) && (now.components !== was.components || drawn)) { left.push(gid); return; }
    if (drawn) out = setMasterGlyph(out, gid, master, { contours: now.contours, advance: now.advance });
    // (a letter's own data that moved with its outline is the main master's: it stays there, as does how many shapes its layers hold. A new picture is for them all)
    const only = (k) => k === 'guide' || (k === 'image' && !!was.meta?.image && was.meta.image.src === now.meta?.image?.src);
    const keys = [...new Set([...Object.keys(was.meta || {}), ...Object.keys(now.meta || {})])].filter(k => k !== 'masters' && k !== 'live' && !(drawn && only(k)) && !(k === 'layers' && !sameRuns(was, now)) && now.meta?.[k] !== was.meta?.[k]);
    // (the style of a headline is the main master's, with the drawing it was made from here)
    const headed = (there) => { const all = out.glyphs[gid].meta?.headed; if (!all || !there) return all; const { base, key, at, own } = there; return { ...all, masters: { ...all.masters, [master]: { base, key, at, ...(own && { own }) } } }; };
    if (keys.length) out = setMeta(out, [gid], Object.fromEntries(keys.map(k => [k, k === 'headed' ? headed(now.meta?.headed) : k === 'conjunct' ? linkIn(was.meta?.conjunct, now.meta?.conjunct) : now.meta?.[k]])));
  });
  if (next.glyphs.length > mp.glyphs.length) out = { ...out, glyphs: [...out.glyphs, ...next.glyphs.slice(mp.glyphs.length)] };
  return { project: out, left };
};
/**
 * A change to what is shown: the main master, or `master`. `beneath`: one that gives letters another shape. With designs on it is done to the letters
 * as they were drawn, which then get their designs again (done to what is shown, the designs would be in the drawings for good).
 */
export const editShown = (p, master, fn, beneath = false) => {
  const edit = (d) => (master ? editMaster(d, master, fn) : { project: fn(d) || d, left: [] });
  return beneath && designsOn(p).length ? toolUnderDesigns(p, edit) : edit(p);
};

/** A conjunct with its script's vowel signs aa, i, u and e, which sit at the same places in each Indic block; other scripts show it alone. */
export const conjunctLine = (text) => {
  const block = (text.codePointAt(0) ?? 0) & ~0x7F;
  if (block < 0x0900 || block > 0x0D00) return text;
  return [text, ...[0x3E, 0x3F, 0x41, 0x47].map(o => String.fromCodePoint(block + o)).filter(s => /\p{M}/u.test(s)).map(s => text + s)].join(' ');
};

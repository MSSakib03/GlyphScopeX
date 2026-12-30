// What the tracing dialogs work out without the page: which request is the newest, where a cut of the picture
// lies, and where a traced letter goes in its glyph. Plain values in, plain values out.

import { toPicture } from '../fontlab/engine/tracePrep';
import { letterSpan } from '../fontlab/engine/pictureFit';
import { strokePiece } from '../fontlab/engine/live';
import { sidesFor } from './tracedGlyph';

/**
 * Jobs asked for while a slider moves: one runs at a time, only the newest one waits behind it, and the answer
 * of a job that was overtaken is dropped. `ask(job, done)`: `job()` gives a promise; `done(answer, error)` is
 * called for the newest only. `delay`: how long to wait for a newer one before starting (ms).
 */
export const newestWins = ({ delay = 0, later = setTimeout, never = clearTimeout } = {}) => {
  let busy = false; let waiting = null; let last = 0; let timer = null; let dead = false;
  const start = () => {
    if (busy || !waiting || dead) return;
    const { job, done, n } = waiting; waiting = null; busy = true;
    const end = (answer, error) => { busy = false; if (!dead && n === last) done(answer, error); start(); };
    let made; try { made = Promise.resolve(job()); } catch (err) { end(null, err); return; }
    made.then(answer => end(answer, null), err => end(null, err));
  };
  return {
    ask: (job, done) => { if (dead) return; waiting = { job, done, n: ++last }; if (timer !== null) never(timer); if (delay > 0) timer = later(() => { timer = null; start(); }, delay); else start(); },
    /** Let go of what was asked: nothing waits any more, and the answer of a job that runs is dropped. */
    drop: () => { last++; waiting = null; if (timer !== null) { never(timer); timer = null; } },
    /** Whether something is running or waiting. */
    busy: () => busy || !!waiting,
    stop: () => { dead = true; waiting = null; if (timer !== null) never(timer); },
  };
};

/**
 * What the editor turns to once a picture is in the letter. A trace is looked over with the points in hand, and what it could
 * not get right is named on the letter (Weak spots); not on a small screen, where those signs would lie over the letter:
 * there they come only when they are asked for.
 */
export const afterTrace = (ui, { traced, small = false }) => ({ tool: traced ? 'points' : 'image', ...(traced && !small && { display: { ...ui.display, weak: true } }) });

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** The grey level the slider "Ink and paper" stands at when the ink was found by itself: the one that was used, less the ink weight, which is added to it again. */
export const sliderLevel = (used, weight = 0) => clamp(Math.round(used - weight), 5, 250);

/** The whole picture as a cut: shares of its width and height. */
export const WHOLE = Object.freeze({ x0: 0, y0: 0, x1: 1, y1: 1 });
/** A cut (shares 0..1) as pixel edges of a picture w × h: at least 8 pixels each way. */
export const cropPixels = (crop, w, h) => {
  const x0 = clamp(Math.round(crop.x0 * w), 0, Math.max(0, w - 8)); const y0 = clamp(Math.round(crop.y0 * h), 0, Math.max(0, h - 8));
  return { x0, y0, x1: clamp(Math.round(crop.x1 * w), Math.min(w, x0 + 8), w), y1: clamp(Math.round(crop.y1 * h), Math.min(h, y0 + 8), h) };
};
/** A cut after one of its handles ('n', 's', 'e', 'w', 'nw' ... or 'move') went by dx, dy (shares): it stays in the picture and keeps a least size. */
export const dragCrop = (crop, handle, dx, dy, least = 0.04) => {
  if (handle === 'move') { const mx = clamp(dx, -crop.x0, 1 - crop.x1); const my = clamp(dy, -crop.y0, 1 - crop.y1); return { x0: crop.x0 + mx, y0: crop.y0 + my, x1: crop.x1 + mx, y1: crop.y1 + my }; }
  const c = { ...crop };
  if (handle.includes('w')) c.x0 = clamp(crop.x0 + dx, 0, crop.x1 - least);
  if (handle.includes('e')) c.x1 = clamp(crop.x1 + dx, crop.x0 + least, 1);
  if (handle.includes('n')) c.y0 = clamp(crop.y0 + dy, 0, crop.y1 - least);
  if (handle.includes('s')) c.y1 = clamp(crop.y1 + dy, crop.y0 + least, 1);
  return c;
};
export const isWhole = (crop) => crop.x0 <= 0.001 && crop.y0 <= 0.001 && crop.x1 >= 0.999 && crop.y1 >= 0.999;

/** The four corners of a picture w × h (top-left, top-right, bottom-right, bottom-left), a little inside. */
export const cornersOf = (w, h, inset = 0.04) => { const dx = w * inset; const dy = h * inset; return [{ x: dx, y: dy }, { x: w - dx, y: dy }, { x: w - dx, y: h - dy }, { x: dx, y: h - dy }]; };
/** Whether four corners still make a shape that can be pulled square: each turns the same way, none too near another. */
export const cornersFit = (c) => {
  if (!c || c.length !== 4) return false;
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = c[i]; const b = c[(i + 1) % 4]; const d = c[(i + 2) % 4];
    if (Math.hypot(b.x - a.x, b.y - a.y) < 12) return false;
    const z = (b.x - a.x) * (d.y - b.y) - (b.y - a.y) * (d.x - b.x); if (!z) return false;
    if (!sign) sign = Math.sign(z); else if (Math.sign(z) !== sign) return false;
  }
  return true;
};

/** How far to turn a picture so that its writing lies level, from what the engine found (degrees, one decimal; 0 when it is level enough, under half a degree, or unsure). */
export const turnFor = (look) => (look && Math.abs(look.angle) >= 0.5 && (look.sure ?? 1) > 0.2 ? Math.round(-look.angle * 10) / 10 || 0 : 0);

/**
 * Where a cut of the prepared picture stands in the glyph when the picture itself is placed there already
 * (`img`: { x, y, w } in font units, its top-left corner; `width`: the pixels of the picture as it came):
 * the middle of the cut stays where the picture shows it, and the size is the picture's.
 * @returns {{ k, ax, ay, fx, fy }}  font x = fx + (X − ax)·k, font y = fy − (Y − ay)·k for a place X, Y (y down) of the prepared picture
 */
export const placeOnPicture = (prep, box, img, width) => {
  const ax = (box.x0 + box.x1) / 2; const ay = (box.y0 + box.y1) / 2; const k0 = img.w / width;
  const mid = toPicture(prep, ax, ay); const side = toPicture(prep, ax + 20, ay); const down = toPicture(prep, ax, ay + 20);
  // pulled square, the picture is not everywhere the same size: the size at the middle of the cut counts
  const grow = (Math.hypot(side.x - mid.x, side.y - mid.y) + Math.hypot(down.x - mid.x, down.y - mid.y)) / 40 || 1;
  return { k: k0 * grow, ax, ay, fx: img.x + mid.x * k0, fy: img.y - mid.y * k0 };
};

/**
 * Where a letter's ink goes when nothing says where it stands: on the baseline, as tall as that letter usually
 * is (pictureFit.js), its left side at the side the script gives it. `ink`: the ink's box in the prepared picture.
 */
export const placeForInk = (project, cp, ink) => {
  const { bottom, top } = letterSpan(project, cp);
  const k = Math.min((top - bottom) / Math.max(1, ink.y1 - ink.y0), (project.upm * 1.6) / Math.max(1, ink.x1 - ink.x0));
  return { k, ax: ink.x0, ay: ink.y1, fx: sidesFor(project, cp).lsb, fy: bottom };
};

/** A place of a cut (x from its left, y up from its bottom edge: what the outline and centre jobs give) in the glyph. */
const mapper = (at, box) => (x, y) => ({ x: at.fx + (box.x0 + x - at.ax) * at.k, y: at.fy - (box.y1 - y - at.ay) * at.k });
/** Contours traced in a cut's own pixels, in the glyph: whole units. */
export const contoursAt = (contours, at, box) => { const to = mapper(at, box); return contours.map(c => c.map((p) => { const q = to(p.x, p.y); return { ...p, x: Math.round(q.x), y: Math.round(q.y) }; })); };
/** The cut itself in the glyph: { x, y (its top), w, h } as a picture layer wants it. */
export const pictureAt = (at, box) => { const to = mapper(at, box); const a = to(0, box.y1 - box.y0); return { x: Math.round(a.x), y: Math.round(a.y), w: Math.max(1, Math.round((box.x1 - box.x0) * at.k)), h: Math.max(1, Math.round((box.y1 - box.y0) * at.k)) }; };

/**
 * The centre lines of a letter as strokes a brush keeps live (live.js): each line in the glyph, as wide as the
 * pen that wrote it (the middle width along the line), with the brush in hand.
 * @param strokes  what the centre job gives: [{ pts: [{ x, y, w }], closed }]
 * @returns the stroke pieces (see strokePiece)
 */
export const strokesAt = (strokes, at, box, brush) => {
  const to = mapper(at, box);
  return strokes.filter(s => s.pts?.length).map((s) => {
    const line = s.pts.map(p => to(p.x, p.y)); if (s.closed && line.length > 2) line.push({ ...line[0] });
    if (line.length === 1) line.push({ x: line[0].x + 0.5, y: line[0].y });
    const widths = s.pts.map(p => p.w).filter(w => w > 0).sort((a, b) => a - b);
    const size = Math.max(4, Math.round((widths[widths.length >> 1] || 4) * at.k));
    return strokePiece({ line: line.map(p => ({ x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10, t: 0 })), size, brush, tolerance: 1 });
  });
};

/** How many points an outline has; for strokes, the points of their lines. */
export const pointsIn = (contours) => (contours || []).reduce((n, c) => n + (c.pts ? c.pts.length : c.length), 0);

/** The name of the step that puts the letters of a sheet into the font, as Undo shows it: what was done, like every other. */
export const sheetLabel = (n) => `Traced ${n === 1 ? 'a letter' : `${n} letters`} from a sheet`;

/** Whether this is a screen worked by finger with no keyboard to name keys for (a phone, a tablet without a mouse). */
export const fingerOnly = (win = typeof window === 'undefined' ? null : window) => !!win?.matchMedia && win.matchMedia('(pointer: coarse)').matches && !win.matchMedia('(any-pointer: fine)').matches;
/**
 * A hint without the keys it names, for a screen that has none: "paste it (Ctrl+V), or pick a file" → "paste it, or pick a
 * file"; a sentence that is only about a key goes altogether.
 */
export const withoutKeys = (text) => text.split(/(?<=\.)\s+/).filter(s => !/can be pasted \((?:Ctrl|⌘)/.test(s)).join(' ').replace(/\s*\((?:Ctrl|⌘|Alt|⌥|Shift|⇧)[^)]*\)/g, '');
/** Whether a line of help is about a key or a button of the mouse, which a screen worked by finger has not. */
export const namesKeys = (text) => /\b(Ctrl|Alt|Shift|Tab|Esc|Space|Enter|Backspace|Delete|Right-click|Middle|wheel|scroll wheel|F1)\b|⌘|⌥|⇧|[↑↓←→]|\bkeys?\b/i.test(text || '');
/** Rows of help ([what one does, what comes of it]) for a finger: those about keys left out, a click called a tap. */
export const touchRows = (rows) => rows.filter(([act]) => !namesKeys(act)).map(([act, does]) => { const say = (s) => s.replace(/\bDouble-click\b/g, 'Two taps').replace(/\bdouble-click\b/g, 'two taps').replace(/\bClick\b/g, 'Tap').replace(/\bclick(s?)\b/g, 'tap$1'); return [say(act), say(does).split(/;\s+/).filter(p => !namesKeys(p)).join('; ')]; }).filter(([, does]) => does);
/** Rows of help as this screen can use them. */
export const helpRows = (rows) => (fingerOnly() ? touchRows(rows) : rows);

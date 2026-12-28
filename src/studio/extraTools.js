// What the tools Push, Line and arc, and Bricks share between the canvas (ExtraCanvas.jsx) and their options
// (ExtraOptions.jsx). Both are loaded when one of these tools is first taken in hand.
//
// `x` is what the window for one letter hands over (TextTab.jsx): { tool, tab, setTab, project, g, gid, own: the contours
// of the layer in hand, master, plainHand, apply, commitOutline, commitByHand, refuse, lifts, stillHere, snapPoint, s: px in one
// unit, brushTip, brushWidth, usual: the usual stem or null, pick, setPick: the line in hand (its id), pointSel, setPointSel }

import { BRUSHES } from '../fontlab/engine/brushes';
import { livePieces, changePieces, pieceNow, shapesOf, strokePiece, addPiece } from '../fontlab/engine/live';
import { arcOf, arcPoints } from '../fontlab/engine/lineArc';
import { cleanCells, layCells, liveCells, ownBricks } from '../fontlab/engine/bricks';
import { loadPathOps } from '../fontlab/engine/pathops';
import { shapes } from '../fontlab/engine/shapeWorker';
import { listsOf } from '../fontlab/engine/layers';
import { setMeta, setSource, sourceOf } from '../fontlab/engine/source';

// --- push ------------------------------------------------------------------------------------------------
/** How the Push tool is set: { size: across, in units, strength: 0..1, bend }. A letter with other masters keeps its points as they are, so its straight edges stay straight. */
export const pushOf = (x) => { const fits = !!x.g && Object.keys(listsOf(x.g)).length > 1; return { size: x.tab.pushSize || Math.round(x.project.upm * 0.14), strength: (x.tab.pushStrength ?? 100) / 100, bend: !fits && x.tab.pushBend !== false, fits }; };

// --- line and arc ----------------------------------------------------------------------------------------
export const ENDS = [['round', 'Round', 'Round ends'], ['butt', 'Flat', 'Cut off straight where the line ends'], ['brush', 'Brush', 'Painted with the brush in hand']];
export const endsOf = (x) => (ENDS.some(e => e[0] === x.tab.arcEnds) ? x.tab.arcEnds : 'butt');
export const lineBrush = (x, ends = endsOf(x)) => (ends === 'brush' ? x.brushTip : { ...BRUSHES[0], cap: ends, arc: true });
export const lineWidth = (x) => x.tab.arcWidth || x.usual || Math.round(x.project.upm * 0.08);
/** The lines and arcs of the letter that are still true ones: [{ id, item, a, b, bow }]. */
const arcsKept = new WeakMap();
export const arcsOf = (x) => { if (x.master || !x.g) return []; if (!arcsKept.has(x.g)) arcsKept.set(x.g, livePieces(x.g).flatMap((p) => { const item = pieceNow(p); const arc = item.kind === 'stroke' ? arcOf(item.line) : null; return arc ? [{ id: item.id, item, idx: p.idx, ...arc }] : []; })); return arcsKept.get(x.g); };
export const arcPiece = (x, { a, b, bow }, of = null) => strokePiece({ line: arcPoints(a, b, bow), size: of?.size || lineWidth(x), brush: of?.brush || lineBrush(x), tolerance: 1, exact: true });
/** A new line or arc into the letter; it stays in hand. */
export const addArc = (x, arc, landed = () => {}) => {
  const item = arcPiece(x, arc); const turn = x.lifts.begin(x.gid);
  shapes.paint(item, shapesOf(x.project), { key: x.gid }).then((made) => turn.land(() => { landed(); if (!made.length) return; x.commitOutline(cs => [...cs, ...made], arc.bow ? 'Drew an arc' : 'Drew a line', q => addPiece(q, x.gid, item, made)); if (x.stillHere()) x.setPick(item.id); }), (err) => turn.land(() => { landed(); console.error(err); }));
};
/** The line in hand changed: its places, its width or its ends. */
export const changeArc = (x, id, patch, label, merge = false) => {
  if (x.refuse()) return Promise.resolve();
  return loadPathOps().then(() => x.apply(p => changePieces(p, [x.gid], (it) => { if (it.id !== id) return it; const next = { ...it, ...(patch.arc ? { line: arcPiece(x, patch.arc, it).line, raw: undefined, bends: undefined } : {}), ...(patch.size ? { size: patch.size } : {}), ...(patch.brush ? { brush: patch.brush } : {}) }; return next; }), label, merge ? { merge: true } : undefined));
};

// --- bricks ----------------------------------------------------------------------------------------------
export const bricksOf = (x) => ownBricks(sourceOf(x.project).settings);
/** The cells of the letter: the ones that are alive, or empty ones as the tool is set. @returns {{ cells, live }} */
const cellsKept = new WeakMap(); // (asked for at every drawing of the canvas: found once for each state of the letter)
export const cellsOf = (x) => {
  let live = null; const made = x.g?.meta?.cells; const bricks = sourceOf(x.project).settings?.bricks; if (made) { const k = cellsKept.get(x.own); if (k && k.made === made && k.bricks === bricks) live = k.live; else { live = liveCells({ contours: x.own, meta: x.g.meta }, bricksOf(x)); cellsKept.set(x.own, { made, bricks, live }); } }
  if (live) return { cells: live.cells, live };
  return { live: null, cells: cleanCells({ size: x.tab.cellSize || x.usual || Math.round(x.project.upm * 0.08), x: 0, y: 0, gap: x.tab.cellGap || 0, list: [] }) };
};
/** The letter with these cells in the place of the ones it has. */
export const putCells = (x, cells, label) => {
  const own = bricksOf(x); const was = x.g.meta?.cells; const clean = cleanCells(cells);
  x.commitOutline(cs => layCells(cs, liveCells({ contours: cs, meta: { cells: was } }, own), clean, own).contours, label, q => setMeta(q, [x.gid], { cells: clean.list.length ? clean : undefined }));
};
/** The font's own bricks changed: `fn(list)` → list. */
export const setBricks = (x, fn, label) => x.apply(p => setSource(p, { settings: { ...(sourceOf(p).settings || {}), bricks: fn(ownBricks(sourceOf(p).settings)) } }), label);

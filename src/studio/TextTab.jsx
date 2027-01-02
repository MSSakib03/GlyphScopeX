// A Text tab: a line of text set in the font being made, as in FontLab's Glyph window. The
// current glyph is drawn with its points and can be edited; the others are filled. Three modes on
// the same canvas: Draw, Space (side bearings) and Kern (pairs).

import React, { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { useNow } from './useNow';
import { liveStore, perFrame, useLive } from './liveStore';
import { PenHandles, PenKnots } from './PenMarks';
import { draftPainter } from './draft';
import { strokesAway } from './wholeStroke';
import DraftLayer from './DraftLayer';
import { gestureBegan, gestureEnded, gesturePulse } from '../fontlab/gesture';
import { useNarrow } from './useDismiss';
import { ChevronLeft, ChevronRight, Maximize, Type, ArrowDownToLine, Copy, FlipHorizontal2, FlipVertical2, Scissors, Spline, Trash2, ClipboardPaste } from 'lucide-react';
import { getCopied } from '../fontlab/editorOps';
import toast from 'react-hot-toast';
import { cn } from '../utils/utils';
import { resolveContours, inkBounds } from '../fontlab/engine/project';
import { setOutline, setSpacing } from '../fontlab/engine/edits';
import { contoursToPath, reverseContour, exactBounds, makeMatrix } from '../fontlab/engine/outline';
import { allKeys, boundsOfKeys, keyOf, parseKey, movingSet, movePoints, nearestSegment, insertPoint, explicitImplied, toggleCurves, keepSmooth, mirroredKeys, transformPoints, transformShapes } from '../fontlab/editorOps';
import { snapTo, rapidContour, keysAfterWarp, meshWarp, meshNodes, meshStands } from '../fontlab/engine/drawTools';
import { lineHits, setStartPoint } from '../fontlab/engine/contourOps';
import { kernFor, setKern } from '../fontlab/engine/kerning';
import { combineContours, loadPathOps, pathOpsReady } from '../fontlab/engine/pathops';
import { snapEnd, taperOf, withTaper } from '../fontlab/engine/strokeEnds';
import { addOverride, cleanNibs, nibAt, rubWidth } from '../fontlab/engine/strokeWidths';
import { applyErasePatch } from '../fontlab/engine/eraser';
import { askRub, ledBand, ledPoints, missingOf, rubMarks, rubOf } from './rubAway';
import { pointsUnder } from '../fontlab/engine/rubTips';
import { shapes } from '../fontlab/engine/shapeWorker';
import { lifts } from './lifts';
import { serifFrom } from '../fontlab/engine/serifEnds';
import { beginWith, brushInHand, forLetter } from './kitHand';
import { brushById, deadPress, handOf, knowsBarrel, pressless, isNewBrush, rememberBrush, tipRing } from '../fontlab/engine/brushes';
import { penOn, penStart, penAdd, penPull, penShift, penSharp, penBack, penClose, penNext, levelHandle, penMarksOf } from '../fontlab/engine/penTool';
import { couldBeEasy, easyAdd, easyBack, easyClose, easyDone, easyInsert, easyMove, easyOn, easyRemove, easyStart, easyTurn, keepPenMode, knotsOf, penModeOf, stillEasy } from './easyPenTool';
import { addPointAt, bendStretch, cubicOnly, giveTension, mendSpot, nearestOnOutline, pointsMeant, pullTension, removePoints, settled, simplifyOutline, slidePoint, squareHandle, tensionAt, tensionLines, togglePointAt, weakSpots } from './pointEdits';
import { Beside, HeavyMarks, LightTag, PlaceTag, TensionLines, WeakSpots } from './PointAids';
import { HEAVY, contourMarks, joinPaths, lightDrag, linePaths, markPaths, pointsOf, restOf } from './lightDrag';
import CornerGhosts from './CornerGhosts';
import { EXTRA, ExtraCanvas } from './extraLazy';
import { CloseSign, EasyPreview, PenChip, ShapeHandles, SimplifyStrip } from './PenBits';
import { pictureShown } from './imageLayer';
import { aboutOf, bendBox, bendKeys, bendShape, copiesRound, crossedBy, cutLines, evenStems, heldWay, knifeMore, roundedCorners } from '../fontlab/engine/toolMore';
import { caughtAlong, drawnSides, hardlyMoved, keysOf, lowCanvas, sidesOf, sidesThere, takenUp, wholeChosen } from './canvasRules';
import { FORMS, SHAPE_BOOLS, aliveRecipes, boolPick, changeShape, contourOf, formOf, liveShapesOf, plainShape, recipeFromDrag, roundSide, shapeUnder, withShape } from './shapeLive';
import { moveShapeHandle, shapeContours, shapeHandles } from '../fontlab/engine/liveShapes';
import { cleanOf, findMade, flatLine, pencilShape, readyLine, redrawOn, unitFor } from './pencilLine';
import { addKnot, addPiece, bendStroke, changePieces, drawPiece, hasJoined, joinStrokes, livePieces, minds, openLine, partStrokes, pieceNow, rejoin, removePiece, shapesOf, strokeKnots, strokePiece, strokesAround, strokesOf } from '../fontlab/engine/live';
import { cutStroke, drawnAgain, endFollows, endNear, goOn, nibLine, transformJoined, transformStroke } from '../fontlab/engine/strokeEdit';
import { StrokeGhost, StrokeLayer, StrokeShape } from './StrokeHandles';
import { sidesState } from '../fontlab/engine/sidesAfterStroke';
import { askLinked } from './linkAsk';
import { PASSING, tip } from './hints';
import { mainScriptOf } from '../fontlab/engine/scripts';
import { answersPressure, forBarrel, nibAngle, scriptFirst } from './brushList';
import { BRUSH_SET } from '../fontlab/engine/brushSet';
import { lockedShapes } from '../fontlab/engine/layers';
import { curlHandles, pullCurl } from './strokeCurve';
import { HANDLE_OFF, dotNib, evenWidth, handlesOf, nibLines, restyled, takesWidths, widenAt, widthMarks, widthsSet } from './strokeWidth';
import { straightStroke, meantStraight } from '../fontlab/engine/curveFit';
import { shapeAt, selectionBox, boxHandles, scaleByHandle, scaleFromMiddle, rotateByDrag, resizeImage } from '../fontlab/engine/canvasOps';
import { curvatureComb, worstBumps, directionMarks, inflectionMarks, gridLines, gridCellOf, gridHolds, gridShown, onGrid } from '../fontlab/engine/viewAids';
import { SOLID_EVENT } from './holdSolid';
import { staying, strokesOfMany } from './scriptTools';
import { beginLetter, beginningOf } from '../fontlab/engine/beginFrom';
import { parentOf } from './drawingOrder';
import { setAnchors, addAnchorClass, newAnchorClass, readFontAnchors } from '../fontlab/engine/anchors';
import { isNastaliq, moveEnd } from '../fontlab/engine/nastaliq';
import { anchorPlan } from '../fontlab/engine/anchorPlan';
import { setMeta } from '../fontlab/engine/source';
import { comingShape, lookAgainIn, waitingAids } from '../fontlab/engine/foresee';
import { AIDS, lineFor, lineNote, strokeAgain, swapDrawn, withHandOf } from '../fontlab/engine/aids';
import { anglesOf, catchFigure, dragFigure, figureContours, figureLine, restsAt, tidyLine } from '../fontlab/engine/assist';
import { hasMirror, middleOfInk, mirrorLine, withMirror } from '../fontlab/engine/mirror';
import { addCurvePoint, dragHandle, dropCurvePoint, moveRuler, nearestEdge, onRuler as heldOnRuler, packRuler, parallelTo, pinchRuler, readRulers, rulerFromContour, rulerFromLine, rulerHandles, setField, turnRuler } from '../fontlab/engine/rulers';
import { kindOf, linesOf, metricsIn, profileOf } from '../fontlab/engine/scriptProfiles';
import { textWide } from './textWide';
import { gripHold, gripOf, laidRuler, layChoices, signOf } from './rulerGrip';
import { GUARD, guardCancel, guardDown, guardMove, guardPinch, guardUp, newGuard, secondTouch, tapDown, tapMove, tapUp } from '../fontlab/engine/touchGuard';
// with a finger a dot is made by holding a moment: two quick taps fit the view, as they do in every map, and leave no dot
const NO_TWICE = { ...GUARD, again: -1 };
import ControlBar from './ControlBar';
import { CornerButtons, GuidePlace, SelectionPill, GlyphWidget, StatusGlyph, SourcesStrip, StartCard, CanvasMenu } from './CanvasWidgets';
import { hasMasters } from '../fontlab/engine/masters';
import Rulers from './Rulers';
import { CanvasRulers, Loupe, MirrorAxis, Note, RulerChip, RulerSign } from './CanvasAids';
import { pushTextHistory, sourceOf, setSource } from '../fontlab/engine/source';
import { pairInOrder, parseEditText, layoutEditText, plainText, presetsFor } from '../editor/textLine';
import { glyphPath, verticalFrame, charOf } from '../fontlab/labUtils';
import { inkSpans, stemAt, stemNear, explicitContours, moveEdges, setStemWidth, commonStems, nextStem, thicknessMap, thicknessHue } from '../fontlab/engine/stems';
import { autoPair } from '../fontlab/engine/autoSides';
import { ghostText, hasStartWidth, paleOf, setOwnWidth } from './ghost';
import { setSideValue, typedSides } from './sideLinks';
import PaleLetter from './PaleLetter';
import { useModels } from '../fontlab/models';
import { LINE_TOOLS, dialogOpen, onlyClicked } from './tools';
import { drawnShape, drawnIn, drawnInto, editMaster, fieldTakes, keyText, penLeft, pickAgain, sameOutline } from './commands';
import { followLayersIn, inkOf, layersOf, onGlyph, removeLayer, setLayer } from '../fontlab/engine/layers';
import { closedAmong, editInHand, editLayers, heldKeys, inSight, keysIn, layerInHand, oneLayer, only, outOfReach, outlineEdit, ownOf, pastHidden, pickSet, pictureInHand, runInHand, shownSet, spreadOutline, viewOf, whyNot } from './layerEdit';
import { fieldCls } from './styles';
import { inWidths } from './sliderScale';
import { drawingNow, firstStrokes, strokeMade } from './messagePlace';
import { cutHole, fillHole, regionAt, trimEnd } from '../fontlab/engine/regions';
import { Shape } from './ElementsPanel';
import { bowlHeights } from '../fontlab/engine/bowls';
import { endName, endOf, nextEnd, withEnd } from './brushMore';
import { changedBy, readyStroke, ringsClose, strokeSteady } from './brushLine';
import { smoothed, strokePatch, updated } from '../fontlab/engine/strokeSets';
import { asleepCount, wakeStrokes } from '../fontlab/engine/asleep';
import { HANDS, fingerMoves, penSeen, pillOn, sawPen } from './hands';
import { relatedGlyphs } from '../fontlab/engine/relatedLetters';
import { overshootFor } from '../fontlab/engine/liveShapes';
import { getPref, setPref } from '../fontlab/labPrefs';
import { colorDrawing } from '../fontlab/engine/color';
import ColorPaths from './ColorPaths';
import { besideModel, mendOdd, modelStem, oddPlaces } from '../fontlab/engine/oddOnes';
import { isSlanted, guideThrough, guideOfTwo, alongOf, nearestSlanted, turnTo, startAngle } from '../fontlab/engine/slantedGuides';
import { leavesLetter } from './gridPinch';
import { KEYED, keyPointerDoes, sayPointer } from './keyPointer';
import { arrowOn, carryTo, cursorOn, nameSpot, spun, standsUpright, stepTurn, turnView, turnedAt, twist, wholeTurn } from './viewTurn';
import { guidesOf, leanAt, slantLines, nuqtaGrid, nibLadder, nuqtas, penAngleLines, strokeOrder } from '../fontlab/engine/writingGuides';
import VerticalColumn from './VerticalColumn';
import { useT } from '../fontlab/i18n';

/** Is a point inside a polygon (the lasso)? */
const inside = (poly, x, y) => {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]; const b = poly[j];
    if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) hit = !hit;
  }
  return hit;
};

const MODES = [
  { id: 'draw', label: 'Draw', key: '1' },
  { id: 'space', label: 'Metrics', key: '2' },
  { id: 'kern', label: 'Kerning', key: '3' },
];
const HIT = 7; // px
/** How far from a thing the pointer still takes it: a fingertip covers what it points at. */
const reachOf = (L, px, finger = 20) => (L.touch ? Math.max(finger, px) : px);
/** The one of `list` that is nearest, within `reach`; else null. */
const nearestOf = (list, far, reach) => { let best = null; let d = reach; list.forEach((x) => { const q = far(x); if (q <= d && (!best || q < d)) { best = x; d = q; } }); return best; };
const PANELS = '[role="dialog"],[role="menu"],[role="listbox"]';
/** Whether the keyboard was moved to this control: then Space, Enter and Tab are its own. A click with the mouse leaves them to the canvas. */
const keyedControl = (t) => !!t?.matches?.('button,a,input,select,textarea,summary,[tabindex]') && !t.matches('svg') && !onlyClicked(t);
const r = Math.round;
/** Whether the only pointer is a finger: no keys are named there. */
const noKeys = () => typeof window !== 'undefined' && !!window.matchMedia?.('(hover: none) and (pointer: coarse)').matches;
/** The name of a mark place without its script: “Bengali: reph” is “reph” on the letter. */
const shortAnchor = (name) => String(name).replace(/^.*:\s+(?=\S)/, '');
const LINE_HELP = 'Type text; /name for a glyph, /? for the current one';
const PAINT = ['brush', 'pencil', 'eraser', 'stroke'];
const STROKES = ['brush', 'pencil', 'eraser']; // a stray touch with one of these leaves no mark
const CATCHES = ['pen', 'rapid', 'rect', 'ellipse', 'polygon']; // a click of these sets a place that lines, guides and points catch
const MAGNIFY = ['eraser', 'points', 'pen', 'knot', 'bend', 'curl', 'anchor', 'ruler']; // drags whose place the finger hides
const DRAWS = ['pen', 'brush', 'pencil', 'eraser', 'rect', 'ellipse', 'polygon', 'rapid', 'knife', ...EXTRA]; // tools that draw in the layer in hand
const INK_ONLY = ['pen', 'knife', ...EXTRA]; // …and those that have no use in a sketch
/** A shape the pen leaves without closing it, on the canvas or when the glyph goes. */
const penDone = (cs, pen, run = null) => (pen.easy ? (() => { const closed = easyDone(cs, pen); return closed.length < cs.length ? { contours: closed, label: 'Removed an unfinished contour', at: pen.ci } : penLeft(closed, pen.ci, run); })() : penLeft(cs, pen.ci, run));
/** A line that is not closed, as a path: a sketch's own lines. */
const linePath = (c) => (c.length ? `M${c.map(p => `${r(p.x * 10) / 10} ${r(p.y * 10) / 10}`).join('L')}` : '');
const SKETCH_TINT = '#38bdf8';
const arts = new WeakMap(); // a sketch layer → its paths (the layer is the same object while the letter is)
/** The closed shapes and the open lines of a sketch layer, as paths. */
const sketchPaths = (l) => {
  let a = arts.get(l);
  if (!a) { const open = new Set(l.open); a = { closed: contoursToPath(l.contours.filter((_, i) => !open.has(i)), 1), lines: l.open.map(i => linePath(l.contours[i])).join('') }; arts.set(l, a); }
  return a;
};
/** How ink that is not plainly part of the letter is drawn: cut out, kept where it overlaps, or left out of the font. */
const INK_LOOKS = { cut: 'fill-rose-500/25 stroke-rose-500', keep: 'fill-amber-400/25 stroke-amber-500', off: 'fill-sky-400/15 stroke-sky-500' };
/** Places along a closed outline, its first one again at the end. */
const pencilPlaces = (c) => { const l = flatLine(c); return l.length ? [...l, l[0]] : l; };
/** b, turned about a to the nearest 45°. */
const at45 = (a, b) => { const len = Math.hypot(b.x - a.x, b.y - a.y); const q = Math.round(Math.atan2(b.y - a.y, b.x - a.x) / (Math.PI / 4)) * (Math.PI / 4); return { x: a.x + Math.cos(q) * len, y: a.y + Math.sin(q) * len }; };

const NO_RULERS = [];
/** Whether a line from a to b comes near a stroke at all. */
const crossesBand = (it, a, b) => { const pad = it.size; const xs = it.line.map(p => p[0]); const ys = it.line.map(p => p[1]); return Math.min(a.x, b.x) <= Math.max(...xs) + pad && Math.max(a.x, b.x) >= Math.min(...xs) - pad && Math.min(a.y, b.y) <= Math.max(...ys) + pad && Math.max(a.y, b.y) >= Math.min(...ys) - pad; };
/** The view at another scale, with the place (px, py) on screen staying where it is. */
const zoomAt = (v, to, px, py) => { const ns = Math.max(0.005, Math.min(20, to)); return { s: ns, ox: px - (px - v.ox) * (ns / v.s), oy: py - (py - v.oy) * (ns / v.s) }; };

/** The lines of the font's own script (top of the teeth, top of the letters…). */
const scriptLines = (p) => { const id = mainScriptOf(p); return linesOf(profileOf(id, kindOf(p, id)), metricsIn(p)); };
const hasCaps = (p) => ['Latn', 'Grek', 'Cyrl', 'Armn'].includes(mainScriptOf(p));
/** The font's own lines (baseline, x-height…), for drawing and snapping. */
const metricLines = (p) => {
  const lines = [
    { y: 0, label: 'Baseline', strong: true },
    { y: p.hhea.ascender, label: 'Ascender' },
    { y: p.hhea.descender, label: 'Descender' },
  ];
  const caps = hasCaps(p); // scripts with capitals and small letters: only they have these two lines
  if (caps && p.os2.sxHeight) lines.push({ y: p.os2.sxHeight, label: 'x-height' });
  if (caps && p.os2.sCapHeight) lines.push({ y: p.os2.sCapHeight, label: 'Cap height' });
  const settings = sourceOf(p).settings || {};
  const hl = settings.headline;
  if (hl) lines.push({ y: hl, label: 'Headline (matra)', headline: true });
  // East Asian fonts draw in an em box (ideographic top 0.88 em, bottom -0.12 em) and keep the
  // character face inside it
  if ((settings.scripts || []).some(id => ['Hani', 'Hira', 'Kana', 'Hang', 'Bopo', 'Yiii'].includes(id))) {
    const u = p.upm;
    lines.push({ y: r(u * 0.88), label: 'Em box top' }, { y: r(-u * 0.12), label: 'Em box bottom' }, { y: r(u * 0.835), label: 'Character face top', faint: true }, { y: r(-u * 0.075), label: 'Character face bottom', faint: true });
  }
  // lines at one height share a label, so the names don't print over each other
  for (let i = lines.length - 1; i > 0; i--) {
    const at = lines.findIndex(l => l.y === lines[i].y);
    if (at < i) { const [b] = lines.splice(i, 1); lines[at] = { ...lines[at], ...b, label: `${lines[at].label} · ${b.label}` }; }
  }
  // guides of the user's own, kept with the font's source
  (settings.guides || []).forEach((gd, i) => { if (Number.isFinite(gd?.y)) lines.push({ y: gd.y, label: gd.label || 'Guide', guide: true, i }); });
  return lines;
};

// What follows the pointer is drawn by these, each from the store it is given: a move draws them again and nothing else.
/** How thick the ink is under the pointer. `hidden`: asked each time, for a drag begins without the canvas being drawn again. */
const StemGauge = ({ at, X, Y, hidden, model }) => {
  const stem = useLive(at); if (!stem || hidden()) return null;
  const by = besideModel(model, stem.h[1] - stem.h[0]); // (beside the stem of H, of n, of the letter the script is spaced by)
  return (
    <g className="stroke-pink-500 pointer-events-none" strokeWidth={1}>
      <line x1={X(stem.h[0])} x2={X(stem.h[1])} y1={Y(stem.y)} y2={Y(stem.y)} strokeDasharray="3 2" />
      <line x1={X(stem.x)} x2={X(stem.x)} y1={Y(stem.v[0])} y2={Y(stem.v[1])} strokeDasharray="3 2" />
      <Beside x={X(stem.x)} y={Y(stem.y)}><text x={12} y={-8} stroke="none" className="fill-pink-600 dark:fill-pink-400 text-[11px] font-semibold tabular-nums">↔ {r(stem.h[1] - stem.h[0])}  ↕ {r(stem.v[1] - stem.v[0])}{by && <tspan data-model-stem x={12} dy={14}>{by.ch} {r(by.w)}{by.d ? ` (${by.d > 0 ? '+' : '−'}${Math.abs(by.d)})` : ' ='}</tspan>}</text></Beside>
    </g>
  );
};
const inWin = (c) => (c.px === undefined ? c : { ...c, sx: c.px, sy: c.py }); // (a place as the window has it, where the page is turned)
const NoteAt = ({ at, says, ...rest }) => { const c = useLive(at); const text = useLive(says); return c && text ? <Note at={inWin(c)} text={text} {...rest} /> : null; };
/** What the eraser will take when the hand lifts: red, with what stays of a cut shape in the ink's colour over it. */
const Going = ({ at, transform }) => { const g = useLive(at); return g ? <g transform={transform} className={cn('pointer-events-none', g.pale && 'opacity-30', g.soft && 'opacity-60')} data-going={g.pale ? 'back' : ''}><path d={g.gone} className="fill-red-500 stroke-red-600" strokeWidth={1} vectorEffect="non-scaling-stroke" />{g.left && <path d={g.left} className="fill-gray-800 dark:fill-gray-200" />}</g> : null; };
/** The shape a drag is drawing (rectangle, ellipse, polygon), with its size beside it. */
const ShapeDraft = ({ at, contoursOf, transform, X, Y }) => {
  const shape = useLive(at); if (!shape) return null;
  const w = r(Math.abs(shape.b.x - shape.a.x)); const h = r(Math.abs(shape.b.y - shape.a.y)); const same = shape.like?.x || shape.like?.y;
  return (
    <>
      <path d={contoursToPath(contoursOf(shape), 1)} fillRule="evenodd" transform={transform} className="fill-brand-500/20 stroke-brand-600" strokeWidth={1} vectorEffect="non-scaling-stroke" />
      {shape.kind !== 'polygon' && <Beside x={X(Math.max(shape.a.x, shape.b.x))} y={Y(Math.max(shape.a.y, shape.b.y))}><text x={8} y={12} className={cn('text-[12px] font-semibold tabular-nums', same ? 'fill-pink-600 dark:fill-pink-400' : 'fill-gray-600 dark:fill-gray-300')}>{w} × {h}{same ? ' · like the other stems' : ''}</text></Beside>}
    </>
  );
};
/** What the Measure tool says along its line: the ink it crosses piece by piece, its length and angle. (The line itself is on the draft.) */
const MeasureNotes = ({ at, X, Y }) => {
  const m = useLive(at); if (!m) return null;
  return (
    <g>
      {m.hits.slice(1).map((h, i) => { const a = m.hits[i]; return <Beside key={`t${i}`} x={(X(a.x) + X(h.x)) / 2} y={(Y(a.y) + Y(h.y)) / 2}><text x={6} y={-6} className="fill-pink-600 dark:fill-pink-400 text-[11px] font-semibold tabular-nums">{r(Math.hypot(h.x - a.x, h.y - a.y))}</text></Beside>; })}
      <Beside x={X(m.b.x)} y={Y(m.b.y)}><text x={8} y={14} className="fill-gray-700 dark:fill-gray-200 text-[11px] tabular-nums">{r(m.len)} · {m.ang.toFixed(1)}°</text></Beside>
    </g>
  );
};
const LoupeAt = ({ at, shown, ...rest }) => { const c = useLive(at); return c?.touch && shown() ? <Loupe at={inWin(c)} {...rest} /> : null; };

/** The strip over the canvas while the line is spaced or kerned: what is in hand and how it is used. */
const LineRow = ({ mode }) => { const t = useT(); const it = LINE_TOOLS.find(x => x.id === mode); return it && <div data-options-row={mode} className="h-full flex items-center gap-2 px-3"><span className="shrink-0 min-w-[3.75rem] text-xs font-semibold text-gray-800 dark:text-gray-100">{t(it.name)}</span><span className="min-w-0 truncate text-[11px] text-gray-500 dark:text-gray-400">{keyText(it.how.slice(0, 4).map(([a, b]) => `${t(a)}: ${t(b)}`).join(' · '))}</span></div>; };
const TextTab = ({ project, apply, buffer, current, setCurrent, tab, setTab, tool, pointSel, setPointSel, display, snap, onStatus, active, onDisplay, onPlaceImage, onImageFile, onTrace, tracing, onTool, onMode, onSheet, onConjunct, onOpenGlyph, onStep, onOut = null, onZoom, zoomTo, focusText, onTextFocused, base, upNext, stemsOf, canvasDo, onCommand, endDrawing, onSay, onMarks = null, aids = AIDS, onAids = () => {}, hands = HANDS, onHands = null, history = null, fits = null, layerPick = null, picPick = null, applyMain = null, master = null, docked = false, toolSlot = null, onToolPanel = null, statusSlot = null }) => {
  const tr = useT();
  const g = current !== null ? project.glyphs[current] : null;
  // Layers (layers.js): the one in hand takes what the tools draw; what is hidden is not drawn, what is hidden or locked is not taken hold of.
  // All of it is worked out once for a letter as it stands, never for a move of the pointer
  const hand = useMemo(() => layerInHand(g, layerPick), [g, layerPick]);
  const plain = !g || oneLayer(g, hand); // one ink layer, in hand: the letter is edited as it always was
  const hidden = useMemo(() => outOfReach(g), [g]); // the shapes hidden or locked one by one: the tools leave them alone
  const own = useMemo(() => inSight(ownOf(g, hand), hidden), [g, hand, hidden]); // what is drawn in the layer in hand
  const run0 = hand?.kind === 'ink' ? hand.start : 0;
  const pick = pickSet(g); const seen = shownSet(g);
  const drawSet = useMemo(() => (plain || hand?.kind !== 'ink' ? pick : new Set(whyNot(hand) ? [] : Array.from({ length: hand.n }, (_, i) => hand.start + i))), [plain, hand, pick]); // what the Pen may take hold of
  const others = useMemo(() => (g ? layersOf(g).filter(l => l.kind !== 'ink' && l.kind !== 'guides') : []), [g]); // sketches and pictures, bottom first
  const guidesOff = useMemo(() => { const l = g && layersOf(g).find(x => x.kind === 'guides'); return l ? { hide: l.hide, lock: l.lock || l.hide } : { hide: false, lock: false }; }, [g]);
  const pic = useMemo(() => pictureInHand(g, picPick), [g, picPick]);
  const applyTo = applyMain || apply; const stepName = (label) => (master && applyMain ? `${label} (${master})` : label);
  /** Say why the layer takes no change; true when it does not. */
  const refuse = (l = hand) => { const why = whyNot(l); if (why) toast(tr(why), { id: 'layer-closed' }); return !!why; };
  const mode = tab.mode || 'draw';
  const frame = useMemo(() => verticalFrame(project), [project]);
  // Mongolian is written downwards, from a line that lies on its side in the font: its page stands upright by itself (viewTurn.js). A turn made by hand goes before it
  const downwards = useMemo(() => standsUpright(tab.text, g), [tab.text, g?.name, g?.unicodes]); // eslint-disable-line react-hooks/exhaustive-deps
  const upright = downwards && display.upright !== false; const turn = Number.isFinite(tab.turn) ? tab.turn : upright ? 90 : 0;
  const lineGap = (frame.top - frame.bottom) * 1.15 * (upright && turn ? -1 : 1); // (columns of Mongolian go on to the right: the next line lies above)
  const narrowNow = useNarrow(640);
  const lines = useMemo(() => metricLines(project), [project]);
  // sides that were never set, or one below 0: said beside the three numbers (sidesAfterStroke.js)
  const sidesNote = useMemo(() => { const st = current !== null && current !== undefined && project.glyphs[current] ? sidesState(project, current) : null; return st?.note ? { text: st.state === 'model' ? 'Sides not set' : st.open ? 'Headline open' : 'Side below 0', about: st.note } : null; }, [project, current]);
  // on a narrow screen the glyph's bar stands at the foot of the canvas: the toasts go over it (App.jsx reads --toast-lift)
  const [onScreen] = useState(noKeys); const blank = !g || (!g.contours.length && !g.components?.length);
  useLayoutEffect(() => { if (!active || !narrowNow) return undefined; document.documentElement.style.setProperty('--toast-lift', onScreen && !blank ? '112px' : '52px'); return () => document.documentElement.style.removeProperty('--toast-lift'); }, [active, narrowNow, onScreen, blank]); // (over the buttons at its corners as well)

  // ---------------------------------------------------------------------------
  // Text and layout (HarfBuzz on the compiled project)
  // ---------------------------------------------------------------------------
  const [shaper, setShaper] = useState(null);
  useEffect(() => {
    let live = true;
    import('../utils/hb').then(async (m) => { const hb = await m.getHarfBuzz(); if (live) setShaper({ hb, layoutLine: m.layoutLine }); }).catch(() => {});
    return () => { live = false; };
  }, []);
  const [textDraft, setTextDraft] = useState(tab.text || '');
  useEffect(() => { setTextDraft(tab.text || ''); }, [tab.text]);
  const names = useMemo(() => new Map(project.glyphs.map((gl, i) => [gl.name, i])), [project]);
  const runs = useMemo(() => parseEditText(tab.text || '', names, current), [tab.text, names, current]);
  const baseLayout = useMemo(() => {
    const features = tab.features || '';
    const layoutFn = shaper && buffer ? (t) => shaper.layoutLine(shaper.hb, buffer, t, { fontSize: project.upm, features }) : null;
    return layoutEditText(runs, project, layoutFn, /kern=0/.test(features) ? null : (a, b) => kernFor(project, project.glyphs[a]?.name, project.glyphs[b]?.name).value);
  }, [runs, project, shaper, buffer, tab.features]);

  // the line as plain characters for the vertical column (/name and /? as the glyphs' characters)
  const verticalText = useMemo(() => plainText(runs, project), [runs, project]);

  // the glyph being drawn: which occurrence in the line
  const activeIdx = useMemo(() => {
    const items = baseLayout.items;
    if (tab.activeIdx !== undefined && items[tab.activeIdx]?.gid === current) return tab.activeIdx;
    return items.findIndex(it => it.gid === current);
  }, [baseLayout, tab.activeIdx, current]);

  // ---------------------------------------------------------------------------
  // Live changes while dragging (one undo step when the pointer comes up)
  // ---------------------------------------------------------------------------
  const [draft, putDraft, draftNow] = useNow(null); // contours of the current glyph
  const [light] = useState(lightDrag); const [marksKept] = useState(contourMarks); // a drag in a heavy letter, drawn past React (lightDrag.js)
  const [pen, setPen, penNow] = useNow(null); // the shape the pen is drawing (penTool.js; `easy`: through knots, easyPenTool.js)
  const [penHeld] = useState(() => liveStore(null)); // that shape while a light drag pulls at it (PenMarks.jsx)
  const setDraft = useCallback((next) => { light.back(); if (penHeld.get()) { penHeld.set(null); setPen(p => p); } putDraft(next); }, [light, penHeld, setPen, putDraft]);
  const [spaceDraft, setSpaceDraft, spaceDraftNow] = useNow(null); // { gid, side: 'l'|'r'|'m', d }
  const [kernDraft, setKernDraft, kernDraftNow] = useNow(null); // { idx, d }
  // What only shows a gesture while it lasts is no state: it is painted on the draft (draft.js), and what the lift
  // needs of it is kept here. A move then draws the draft again and not the canvas of the letter
  const [ink] = useState(() => draftPainter({ away: strokesAway() }));
  const heard = useRef({}); // (the newest of what listeners and the draft call, set after each drawing)
  const marqueeNow = useRef(null); // screen rect
  const setMarquee = useCallback((next) => { marqueeNow.current = typeof next === 'function' ? next(marqueeNow.current) : next; const m = marqueeNow.current; const at = heard.current.toPage; if (at) ink.set({ box: m && [[m.x0, m.y0], [m.x1, m.y0], [m.x1, m.y1], [m.x0, m.y1]].map(([x, y]) => at(x, y)) }); else ink.set({ marquee: m }); }, [ink]);
  const [shapeNow] = useState(() => liveStore(null, Object.is)); const setShape = shapeNow.set; // { kind, a, b } glyph units: read by the small part that draws it
  const lineNow = useRef(null); // knife / measure: { a, b } glyph units
  const [measuredBy, setMeasuredBy] = useState(null); // the measure's line, once it stands
  const setLine = useCallback((next) => { lineNow.current = next; if (!next) setMeasuredBy(null); heard.current.showLine?.(); }, []);
  const [measured] = useState(() => liveStore(null, Object.is)); // what the Measure tool says along its line
  const [going] = useState(() => liveStore(null, Object.is)); // what the eraser will take, as paths: { gone, left }
  const [closing] = useState(() => liveStore(null)); // where a pencil line under way will close: the sign at its start hears of it
  const [says] = useState(() => liveStore(null)); // the note beside the pointer while a line is painted (its length, the tidy shape)
  const [strokeOn] = useState(() => liveStore(false, Object.is)); // whether a stroke is being drawn: the slim glyph bar of a phone is out of the way meanwhile
  const [edge] = useState(() => liveStore(null)); // the stretch of a ruler the pointer or the line under way lies on: only the sign hears of it (rulerGrip.js)
  const [rulerDraft, setRulerDraft, rulerDraftNow] = useNow(null); // a ruler while it is moved
  const [rulerPick, setRulerPick] = useState(null); const [again, setAgain] = useState(false); // the ruler in hand; whether the next tap lays the last stroke once more
  const penMode = penModeOf(tab); const lastKnot = useRef(null); // the knot the pen took hold of last: { i, fresh, t, touch } (a double click finishes on a new one, turns an old one)
  const tapped = useRef(-1e4); // when a tap last turned a Rapid point
  const [rapid, setRapid] = useState(null); // Rapid tool: clicked points [{ x, y, smooth }]
  const [warpNodes, setWarpNodes] = useState(null); // mesh nodes while one is dragged
  const setSnapGuide = useCallback((next) => ink.set({ guide: next }), [ink]); // { x, y } glyph units, either may be null
  const [imgDraft, setImgDraft, imgDraftNow] = useNow(null); // the picture while it is moved or resized
  const [guideDraft, setGuideDraft, guideDraftNow] = useNow(null); // { list: 'glyph'|'font', i, x?, y? } while a guide is dragged
  const [anchorDraft, setAnchorDraft, anchorDraftNow] = useNow(null); // { id, role, x, y } while an anchor is dragged
  // Where the pointer is and what is measured under it change with every move: they are kept beside React's
  // state (liveStore.js), so that a move draws only what shows them again and not the whole canvas
  const [pointer] = useState(() => liveStore(null)); const setCursorAt = pointer.set; // pointer on screen: { sx, sy, touch, shift, ctrl, turn }
  const [gauge] = useState(() => liveStore(null)); const setStem = gauge.set; // ink thickness under the pointer: { x, y, h, v } in glyph units
  const setLasso = useCallback((next) => ink.set({ lasso: next }), [ink]); // [{ x, y }] on screen
  const [ladderDraft, setLadderDraft, ladderNow] = useNow(null); // the nib ladder while it is dragged: { x, y }
  const [placeAsk, setPlaceAsk] = useState(null); // a guide whose place is typed: { list, i, axis, x, y }
  const [kinAt, setKinAt] = useState(0); // which of the related letters stands behind this one
  const [menu, setMenu] = useState(null); // right-click menu { x, y, rows }
  const [ways, setWays] = useState(null); // the ways to draw, opened or closed by hand: { gid, open }
  const [hoverBox, setHoverBox] = useState(null); // 'rotate' or a handle id over the selection box
  const [stemPick, setStemPick] = useState(null); // Stem tool: a point { x, y } inside the picked stroke
  const [stemHover, setStemHover] = useState(null); // …and in the one under the pointer
  const cursorAt = useLive(pointer, (tool === 'pen' && mode === 'draw' && !pen?.easy) || !!rapid || (tool === 'anchor' && mode === 'draw')); // the canvas itself follows the pointer only for what the Pen (with handles, or before a shape is begun) and the Rapid pen show at it; the Easy curve's next stretch is drawn by a small part of its own
  // the pen ends with the drawing it was in: another glyph, another master (`apply` is its own), another tab or page.
  // (a layout effect: it is done before the Studio, when that is left, saves the project)
  // (the way a change is applied is made anew while the tab is still a preview: that alone must not end the pen, or the first click in a new letter leaves a stray point and the pen with nothing in hand)
  const applyNow = useRef(applyTo); useLayoutEffect(() => { applyNow.current = applyTo; });
  useLayoutEffect(() => () => {
    const old = penNow.current; if (!old || current === null) return;
    setPen(null);
    applyNow.current((p) => outlineEdit(p, current, (cs, vg) => (cs[old.ci] ? penDone(cs, old, runInHand(vg, layerPick)).contours : null), { master, hand: layerPick }), stepName('Ended an unfinished contour'));
  }, [current, master, layerPick, penNow, setPen]); // eslint-disable-line react-hooks/exhaustive-deps -- (the pen ends with the layer it drew in, too)
  useEffect(() => {
    setDraft(null); setPen(null); setRapid(null); setStem(null); setMenu(null); setStemPick(null); setStemHover(null); setSimplify(null);
  }, [current]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setLine(null); setAgain(false); }, [current, tool, mode, setLine]);

  const contours = useMemo(() => draft || g?.contours || [], [draft, g]); const shownDraft = draft;
  // (while a shape is being added, the list is longer by what is new: that stands at the end of the layer in hand)
  const grown = g ? contours.length - g.contours.length : 0;
  const inSet = (set, ci) => { if (!set) return true; if (!grown) return set.has(ci); const end = hand?.kind === 'ink' ? hand.end : g.contours.length; return ci < end ? set.has(ci) : ci < end + grown || set.has(ci - grown); };
  /** The list with only what `set` holds, each contour at its own number: for the hit tests. */
  const masked = (list, set) => (set && !grown ? only(list, set) : set ? list.map((c, i) => (inSet(set, i) ? c : [])) : list);
  const toolSet = tool === 'pen' ? drawSet : pick; // a tool that draws takes hold only of its own layer
  // points of a layer that was hidden or locked meanwhile are no longer held
  useEffect(() => { if (!pick || draft || !pointSel.size) return; const kept = heldKeys(pointSel, pick); if (kept !== pointSel) setPointSel(kept); }, [pick]); // eslint-disable-line react-hooks/exhaustive-deps
  const usualStems = useMemo(() => (stemsOf ? commonStems(stemsOf) : { x: [], y: [] }), [stemsOf]);
  const stemLines = useMemo(() => (tool === 'stem' && mode === 'draw' ? explicitContours(contours) : null), [tool, mode, contours]);
  const pickedStem = useMemo(() => (stemLines && stemPick ? stemAt(stemLines, stemPick.x, stemPick.y) : null), [stemLines, stemPick]);
  const hoverStem = useMemo(() => (stemLines && stemHover ? stemNear(stemLines, stemHover.x, stemHover.y, stemHover.reach) : null), [stemLines, stemHover]);
  const heldAs = useMemo(() => (display.thick && mode === 'draw' && g?.meta?.live?.length && !g.components?.length ? strokesOf(g).flatMap(x => nibLines(x.item, project.upm / 32)) : []), [display.thick, mode, g, project.upm]); // (how the nib was held, over the map)
  const thick = useMemo(() => (display.thick && mode === 'draw' && g ? thicknessMap(g.components?.length ? resolveContours(project, current) : contours, Math.max(4, project.upm / 90)) : null), [display.thick, mode, g, contours, project, current]);
  // the mesh covers the selected points, or the whole outline
  const warpBox = useMemo(() => {
    if (tool !== 'warp' || !g?.contours.length) return null;
    const base = g.contours; // a drag changes only the draft, so the mesh stays where it started
    const b = boundsOfKeys(base, pointSel.size > 1 ? pointSel : keysIn(base, pick));
    if (!b) return null;
    const box = { x0: b.xMin, y0: b.yMin, x1: b.xMax, y1: b.yMax };
    return box.x1 > box.x0 && box.y1 > box.y0 ? box : null;
  }, [tool, g, pointSel, pick]);
  // The pale letter to write over. A new glyph takes its width, so the letter fits between the lines
  const conjunct = g?.meta?.conjunct || null;
  const ghost = g ? ghostText(project, g) : ''; const modelsNow = useModels();
  const empty = !!g && !contours.length && !g.components?.length;
  const behind = useMemo(() => paleOf(project, g), [project, g, modelsNow]); /* eslint-disable-line react-hooks/exhaustive-deps -- (modelsNow: a font has come) */ const pale = behind?.box || null;
  const isMark = /^\p{M}/u.test(ghost);
  const takesWidth = !!g && !!pale && !isMark && !g.contours.length && !g.components?.length && hasStartWidth(project, g);
  const shownWidth = takesWidth && mode === 'draw' ? pale.advance : null; const wide0 = shownWidth ?? g?.advance ?? 0; // (the width the canvas shows)
  const layout = useMemo(() => {
    // items with live spacing and kerning drafts applied
    const extra = new Map(); // per line, running shift
    return baseLayout.items.map((it, i) => {
      let shift = extra.get(it.line) || 0;
      let glyphShift = 0;
      let adv = shownWidth !== null && it.gid === current ? shownWidth : it.advance;
      if (kernDraft && i === kernDraft.idx && baseLayout.items[i - 1]?.line === it.line) shift += kernDraft.d;
      if (spaceDraft && it.gid === spaceDraft.gid) {
        if (spaceDraft.side === 'l') { glyphShift = spaceDraft.d; adv += spaceDraft.d; }
        else if (spaceDraft.side === 'r') adv += spaceDraft.d;
        else glyphShift = spaceDraft.d;
      }
      const x = it.x + shift;
      extra.set(it.line, shift + (adv - it.advance));
      return { ...it, x, ox: x + glyphShift, advance: adv, by: -it.line * lineGap - (it.y || 0) };
    });
  }, [baseLayout, kernDraft, spaceDraft, lineGap, shownWidth, current]);
  const act = activeIdx >= 0 ? layout[activeIdx] : null;
  // guides of this glyph, and the font's upright ones (its level ones are among the metric lines)
  const glyphGuides = useMemo(() => (guidesOff.hide ? [] : g?.meta?.guides || []), [g, guidesOff.hide]); // (hidden with their layer)
  const fontGuides = useMemo(() => (sourceOf(project).settings?.guides || []), [project]);
  // rulers to draw along lie in the font, the axis of a mirror in the letter
  const keptRulers = sourceOf(project).settings?.rulers; const laidAll = useMemo(() => readRulers(keptRulers), [keptRulers]); const letterName = project.glyphs[current]?.name || '';
  const laid = useMemo(() => laidAll.filter(q => !q.of || q.of === letterName), [laidAll, letterName]); // (a ruler belongs to the letter it was laid in; one without a letter lies in every letter)
  const rulers = useMemo(() => (rulerDraft ? laid.map(q => (q.id === rulerDraft.id ? rulerDraft : q)) : laid), [laid, rulerDraft]); const ruler = rulers.find(q => q.id === rulerPick) || null;
  const saveRulers = (list, label, merge = false, every = false) => apply((p) => {
    const all = readRulers(sourceOf(p).settings?.rulers); const known = new Set(all.map(q => q.id)); const here = p.glyphs[current]?.name || '';
    // (what lies in other letters stays; a ruler that is new belongs to this letter unless it is one of the font's lines)
    const mine = list.map(q => (known.has(q.id) || every || !here ? q : { ...q, of: here }));
    return setSource(p, { settings: { ...(sourceOf(p).settings || {}), rulers: [...all.filter(q => q.of && q.of !== here), ...mine].map(packRuler) } });
  }, label, { merge });
  const axis = useMemo(() => (hasMirror(g?.meta?.mirror) ? { x: g.meta.mirror.x ?? null, y: g.meta.mirror.y ?? null } : null), [g]);
  const img = imgDraft || (pic && !pic.hide && pic.src ? pic : null); // the picture in hand
  // anchors on this glyph (places where marks attach), from the font's anchor groups
  const glyphAnchors = useMemo(() => {
    if (!g) return [];
    const out = [];
    (project.anchors || []).forEach(c => ['bases', 'marks'].forEach(role => { const at = c[role]?.[g.name]; if (at) out.push({ id: c.id, name: c.name, role, x: at[0], y: at[1] }); }));
    if (tool === 'anchor' && isNastaliq(project)) ['entry', 'exit'].forEach((role) => { const at = g.meta?.curs?.[role]; if (at) out.push({ id: 'curs', name: role === 'entry' ? 'Entry' : 'Exit', role, x: at[0], y: at[1] }); });
    return out;
  }, [project, g, tool]);

  // ---------------------------------------------------------------------------
  // View: font units → screen pixels
  // ---------------------------------------------------------------------------
  const wrapRef = useRef(null); const [rowSlot, setRowSlot] = useState(null);
  const svgRef = useRef(null);
  const [size, setSize] = useState({ w: 800, h: 500 }); const sized = useRef(false); useEffect(() => { sized.current = size.w !== 800 || size.h !== 500; }); // whether that is the size of the window yet
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const phone = useNarrow(640); const [coarse] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches);
  const [rem] = useState(() => (typeof document === 'undefined' ? 1 : (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16) / 16)); // larger browser text takes more of the room
  const low = lowCanvas(size, { docked, coarse, rem }); const under = low && !docked ? 6 : 26; // low: a phone on its side. `under`: what floats at the top stands under the rulers
  const roomAbove = low && !docked ? 8 : Math.min(docked ? 34 : 28, size.h / 6); // (the options stand outside the canvas, in a row of one height)
  const roomBelow = low ? 10 : Math.min(62, size.h / 4); // (on a low canvas the bar at the foot stands in the corner)
  // A glyph on its own fills the window. What it is fitted to is read when it opens (or on Fit),
  // so the view holds still while it is drawn
  const alone = mode === 'draw' && layout.length === 1 && !isMark && !!g;
  // (the ways to begin stand at the right of an empty letter while Select is in hand: the room for them follows the tool until something is drawn, then it holds)
  const begins = ['points', 'select'].includes(tool); const [aside, setAside] = useState(begins); if (aside !== begins && alone && !g.contours.length && !g.components?.length) setAside(begins);
  const fitBox = useMemo(() => {
    if (!alone) return null;
    const ink = exactBounds(g.components?.length ? resolveContours(project, current) : g.contours);
    const top = sourceOf(project).settings?.headline || project.os2.sCapHeight || project.upm * 0.7;
    const gx = g.meta?.guide?.x || 0; const over = pale && (!ink || g.meta?.guide) ? { xMin: gx + pale.xMin, xMax: gx + pale.xMax, yMin: pale.yMin, yMax: pale.yMax } : null;
    const all = [{ xMin: 0, xMax: ink ? g.advance : shownWidth ?? g.advance, yMin: 0, yMax: top }, ink, over].filter(Boolean);
    const pad = project.upm * 0.09;
    return { x0: Math.min(...all.map(b => b.xMin)) - pad, x1: Math.max(...all.map(b => b.xMax)) + pad, y0: Math.min(...all.map(b => b.yMin)) - pad, y1: Math.max(...all.map(b => b.yMax)) + pad, side: !ink && !pic && aside ? 290 : ink && hasMasters(base) ? 240 : 0 };
  }, [alone, current, tab.fitAt, project.upm, aside]); // eslint-disable-line react-hooks/exhaustive-deps
  // the middle of the letter at hand when the line is fitted
  // a line written from the right begins at the right: with no letter at hand that end is kept in the window
  const fromRight = /^[^\p{L}]*[\u0590-\u08FF\uFB1D-\uFEFC]/u.test(tab.text || '');
  const midAt = useMemo(() => (act ? act.x + act.advance / 2 : fromRight ? 1e9 : 0), [mode, tab.fitAt, tab.text, size.w]); // eslint-disable-line react-hooks/exhaustive-deps
  const T = useMemo(() => turnView(turn, size), [turn, size]);
  const fitView = useCallback(() => {
    if (T.on) {
      // what lies on the page, as wide and as high as it is once it is turned, in the same room as an upright letter has
      const wide = Math.max(project.upm, ...layout.map(it => it.x + it.advance)); const far = lineGap * (baseLayout.lines - 1);
      const b = fitBox || { x0: 0, x1: wide, y0: frame.bottom - Math.max(0, far), y1: frame.top - Math.min(0, far) }; const [x0, x1] = [40, size.w - 50]; const [y0, y1] = mode === 'draw' ? [roomAbove, size.h - roomBelow] : [30, size.h - 30];
      const a = (T.deg * Math.PI) / 180; const [c, n] = [Math.abs(Math.cos(a)), Math.abs(Math.sin(a))]; const bw = b.x1 - b.x0; const bh = b.y1 - b.y0; const room = (x1 - x0) * c + (y1 - y0) * n;
      const whole = Math.min((x1 - x0) / (bw * c + bh * n), (y1 - y0) / (bw * n + bh * c), fitBox ? 2 : 1.2); const s = Math.max(0.01, fitBox ? whole : Math.max(whole, Math.min(room / (project.upm * (tab.fitWhole ? 14 : 4.5)), (x1 - x0) / (bw * c + bh * n) || 1))); // (a long line runs on, as it does upright)
      const mid = T.toView((x0 + x1) / 2, (y0 + y1) / 2); const over = !fitBox && bw * s > room; const at = over ? Math.min((b.x0 + b.x1) / 2, Math.max(Math.min(midAt, bw), room / 2 / s)) : (b.x0 + b.x1) / 2;
      return { s, ox: mid.x - at * s, oy: mid.y + ((b.y0 + b.y1) / 2) * s };
    }
    if (fitBox) {
      // beside the panel at the right (how to begin, or the variations), when there is room
      const right = fitBox.side && size.w > 640 ? fitBox.side : 50; const w = size.w - 40 - right; const h = size.h - roomAbove - roomBelow;
      const s = Math.max(0.01, Math.min(w / (fitBox.x1 - fitBox.x0), h / (fitBox.y1 - fitBox.y0), 2));
      return { s, ox: 40 + (w - (fitBox.x0 + fitBox.x1) * s) / 2, oy: roomAbove + (h + (fitBox.y0 + fitBox.y1) * s) / 2 };
    }
    const width = Math.max(project.upm, ...layout.map(it => it.x + it.advance));
    const height = lineGap * baseLayout.lines;
    const [above, below] = mode === 'draw' ? [roomAbove, roomBelow] : low ? [10, 30] : [30, 40];
    const high = (size.h - above - below) / height;
    // a long line is not shrunk until nobody can read it: it runs on past the window, with the letter at hand in the middle
    const s = Math.max(0.01, Math.min(Math.max((size.w - 130) / width, Math.min(high, (size.w - 130) / (project.upm * (tab.fitWhole ? 14 : 4.5)))), high, 1.2)); // (a line the user wrote or chose is fitted whole up to fourteen ems; the line a font begins with stays large)
    const over = width * s > size.w - 80;
    return { s, ox: over ? Math.min(40, Math.max(size.w - 40 - width * s, size.w / 2 - midAt * s)) : Math.max(40, (size.w - width * s) / 2), oy: above + frame.top * s + Math.max(0, (size.h - above - below - height * s) / 2) };
  }, [project.upm, layout, lineGap, baseLayout.lines, size, frame.top, frame.bottom, mode, fitBox, midAt, roomAbove, roomBelow, low, tab.fitWhole, T]);
  const fitNow = () => setTab({ view: null, fitAt: Date.now() });
  // The fit is worked out when a letter is opened, when Fit is asked for, and when the window or the line of text
  // changes. Then it holds: what is drawn (ink past the width, a letter grown wider, the first stroke in an empty one)
  // never moves the page under the hand. Kept by the Studio (`fits`), so coming back to the tab does not fit again either
  const fitKey = [current, tab.fitAt, mode, tab.text, !!tab.vertical, size.w, size.h, roomAbove, roomBelow, low, project.upm, frame.top, fitBox?.side || 0, ...(T.on ? [T.deg] : [])].join('|');
  const held = fits?.get(tab.id); const fitted = held?.key === fitKey ? held.view : fitView();
  useEffect(() => { if (sized.current) fits?.set(tab.id, { key: fitKey, view: fitted }); }); // (not before the window was measured: the fit that is held would be lost to a size nobody sees)
  const view = tab.view || fitted;
  const formSeen = useRef(false); useEffect(() => { if (formSeen.current || size.w < 50) return; formSeen.current = true; const v = tab.view; if (v?.vw && Math.abs(v.vw / v.vh - size.w / size.h) > 0.35 * (v.vw / v.vh)) setTab({ view: null }); }, [size.w, size.h]); // eslint-disable-line react-hooks/exhaustive-deps
  const paleX = !pale ? 0 : g.meta?.guide && !empty ? g.meta.guide.x : takesWidth ? 0 : (g.advance - pale.advance) / 2;
  const bare = !!tab.glyphWindow && mode === 'draw' && (tab.text || '').trim() === '/?' && !tab.showText;
  const setView = (v) => setTab({ view: typeof v === 'function' ? v(view) : v });
  const { s } = view; const ox = view.ox + T.pad.x; const oy = view.oy + T.pad.y; // (the page: see viewTurn.js. Where the page is not turned it is the window)
  /** The page at another angle, about the middle of the window; null: as the script has it. */
  const setTurn = (deg) => { heard.current.flushView?.(); if (deg === null) { setTab({ turn: undefined, view: null, fitAt: Date.now() }); return; } setTab({ turn: wholeTurn(deg), view: { s, ox: view.ox, oy: view.oy, vw: size.w, vh: size.h } }); };
  // While the page is moved or zoomed nothing of the letter is drawn again: the page as it was last drawn is carried along as one
  // picture (`showView`), and it is drawn anew when the hand rests or does something else (`flushView`). `moving`: where it is meanwhile
  useEffect(() => strokeOn.subscribe(() => { const el = wrapRef.current; if (el) { if (strokeOn.get()) el.dataset.drawing = ''; else delete el.dataset.drawing; } }), [strokeOn]);
  const pageRef = useRef(null); const [moving] = useState(() => liveStore(null)); const viewTimer = useRef(0);
  const viewNow = () => moving.get() || { ...view, turn };
  const namesRef = useRef(null); // the names of the lines, a sheet of their own: they go up and down with the page and stay at the left edge
  const carried = (v) => {
    const el = pageRef.current; const names = namesRef.current; if (!el) return;
    if (!v) { [el, names].forEach((x) => { if (x) { x.style.transform = ''; x.style.willChange = ''; x.style.opacity = ''; } }); return; }
    // (each a layer of its own meanwhile, so that a move paints nothing again. No custom property here: setting one has every element inside styled anew, some 40 ms a move)
    const k = v.s / s; const dy = v.oy - view.oy * k; const to = carryTo({ s, ox: view.ox, oy: view.oy, turn }, v, size); const turned = T.on || wholeTurn(v.turn ?? turn) !== 0;
    el.style.willChange = 'transform'; el.style.transform = to; if (names) names.style.opacity = turned ? 0 : ''; if (names && !turned) { names.style.willChange = 'transform'; names.style.transform = k === 1 ? `translate(0,${dy}px)` : to; }
  };
  const flushView = () => { clearTimeout(viewTimer.current); const v = moving.get(); if (!v) return; const { turn: to = turn, ...at } = v; flushSync(() => setTab({ view: { ...at, vw: size.w, vh: size.h }, ...(to !== turn ? { turn: to } : {}) })); moving.set(null); heard.current.carried?.(null); };
  const showView = (to) => {
    const v = to.turn === undefined ? { ...to, turn } : to; moving.set(v); clearTimeout(viewTimer.current); const k = v.s / s; const far = Math.max(Math.abs(v.ox - view.ox * k) / size.w, Math.abs(v.oy - view.oy * k) / size.h);
    if (k < 0.6 || k > 1.7 || far > 0.9) { heard.current.flushView(); return; } // (further than what was drawn reaches)
    carried(v); viewTimer.current = setTimeout(() => heard.current.flushView?.(), ['pan', 'spin'].includes(drag.current?.kind) || pinch.current ? 400 : 150);
  };
  useLayoutEffect(() => { clearTimeout(viewTimer.current); moving.set(null); carried(null); }, [s, ox, oy, turn]); // eslint-disable-line react-hooks/exhaustive-deps -- (drawn anew, by whatever: the picture stands at its place again)
  useEffect(() => () => clearTimeout(viewTimer.current), []);
  useEffect(() => { onZoom?.(s); }, [s]); // eslint-disable-line react-hooks/exhaustive-deps
  // the toolbar asked for a zoom (one asked for before this tab was opened again is done with)
  const zoomed = useRef(zoomTo);
  useEffect(() => {
    if (!zoomTo || zoomed.current === zoomTo) return;
    zoomed.current = zoomTo;
    if (zoomTo.z === 'fit') { fitNow(); return; }
    const k = zoomTo.z / s; const cx = size.w / 2; const cy = size.h / 2;
    setTab({ view: { s: zoomTo.z, ox: cx - (cx - view.ox) * k, oy: cy - (cy - view.oy) * k } });
  }, [zoomTo]); // eslint-disable-line react-hooks/exhaustive-deps
  const textRef = useRef(null); const unsaid = useRef(false); // Esc: what was typed is not taken over
  useEffect(() => { if (focusText) { textRef.current?.focus(); textRef.current?.select(); onTextFocused?.(); } }, [focusText]); // eslint-disable-line react-hooks/exhaustive-deps
  const SX = (x) => ox + x * s;
  const SY = (y) => oy - y * s;
  const local = (e) => {
    if (T.on) { // the one place where a pointer is turned back; px, py: where it is in the window
      const b = wrapRef.current.getBoundingClientRect(); const px = e.clientX - b.left; const py = e.clientY - b.top; const v = viewNow(); const q = (v.turn === turn ? T : turnView(v.turn, size)).toView(px, py);
      const wx = (q.x - v.ox) / v.s; const wy = (v.oy - q.y) / v.s; return { wx, wy, sx: SX(wx), sy: SY(wy), px, py, gx: act ? wx - act.ox : wx, gy: act ? wy - act.by : wy, touch: e.pointerType === 'touch' };
    }
    const rect = svgRef.current.getBoundingClientRect();
    const wx = (e.clientX - rect.left - ox) / s; const wy = (oy - (e.clientY - rect.top)) / s;
    return { wx, wy, sx: e.clientX - rect.left, sy: e.clientY - rect.top, px: e.clientX - rect.left, py: e.clientY - rect.top, gx: act ? wx - act.ox : wx, gy: act ? wy - act.by : wy, touch: e.pointerType === 'touch' };
  };
  // zoom at the pointer with Ctrl+wheel (and pinch); scroll pans
  // (the listeners below are put on once and call the newest of their kind, kept in `heard`)
  const onWheel = (e) => {
    e.preventDefault(); gesturePulse();
    const rect = wrapRef.current.getBoundingClientRect();
    const px = e.clientX - rect.left; const py = e.clientY - rect.top;
    showView((() => {
      const v = viewNow();
      if (e.ctrlKey || e.metaKey) {
        const step = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY; const k = Math.exp(-(Math.abs(step) < 30 ? step * 0.006 : Math.max(-300, Math.min(300, step)) * 0.0012)); // (a notch of the wheel: an eighth more or less; the pinch of a trackpad comes in small steps)
        const at = T.toView(px, py); return { ...zoomAt(v, v.s * k, at.x, at.y), turn: v.turn };
      }
      const by = T.way(e.shiftKey ? e.deltaY : e.deltaX, e.shiftKey ? 0 : e.deltaY); return { ...v, ox: v.ox - by.x, oy: v.oy - by.y };
    })());
  };
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return undefined;
    const wheel = (e) => heard.current.onWheel(e);
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, []);

  // ---------------------------------------------------------------------------
  // Hit testing on the current glyph
  // ---------------------------------------------------------------------------
  // (a finger in the Element tool is after the whole shape)
  const pointHit = (L, reach = reachOf(L, HIT, tool === 'select' ? HIT : tool === 'pen' ? 12 : 20)) => {
    if (!act) return null;
    let best = null;
    contours.forEach((c, ci) => inSet(toolSet, ci) && c.forEach((p, pi) => {
      const d = Math.hypot(SX(act.ox + p.x) - L.sx, SY(act.by + p.y) - L.sy);
      if (d <= reach && (!best || d < best.d || (best.on === false && p.on))) best = { key: keyOf(ci, pi), d, on: p.on };
    }));
    return best;
  };
  const pointAt = (L) => pointHit(L)?.key || null;
  const itemAt = (wx, wy) => {
    // signs without a width are taken by their ink, over the letter they stand on (not while drawing on that letter)
    const zero = (it) => !(it.advance > 0) && project.glyphs[it.gid];
    if (mode !== 'draw' || ['select', 'points'].includes(tool)) {
      for (let i = layout.length - 1; i >= 0; i--) { const it = layout[i]; if (zero(it) && shapeAt(resolveContours(project, it.gid), wx - it.ox, wy - it.by).length) return i; }
    }
    // the glyph under the pointer: inside its advance box on its line
    for (let i = layout.length - 1; i >= 0; i--) {
      const it = layout[i];
      if (wx >= it.x && wx <= it.x + it.advance && wy <= it.by + frame.top && wy >= it.by + frame.bottom) return i;
    }
    // …or near it, where no letter stands
    for (let i = layout.length - 1; i >= 0; i--) {
      const it = layout[i]; const b = zero(it) ? inkBounds(project, it.gid) : null; const near = HIT / s;
      if (b && wx - it.ox >= b.xMin - near && wx - it.ox <= b.xMax + near && wy - it.by >= b.yMin - near && wy - it.by <= b.yMax + near) return i;
    }
    return -1;
  };
  // `own`: the guide being dragged, which must not catch itself
  const hoverCatch = useRef(false); // the lines that would catch the next point are shown under a pointer that has not clicked yet
  useEffect(() => { if (hoverCatch.current) { hoverCatch.current = false; setSnapGuide(null); } }, [tool, mode, current, setSnapGuide]);
  const stemsKept = useRef(null); const snapOff = useRef(false); // Ctrl held in a drag: nothing catches it
  const snapLists = (exclude = null, own = null) => {
    const { pts } = restOf(contours, exclude);
    const other = (list) => (_, i) => own?.list !== list || own.i !== i;
    const mine = glyphGuides.filter(other('glyph'));
    const gx = [...mine, ...fontGuides.filter(other('font'))].filter(gd => Number.isFinite(gd?.x)).map(gd => gd.x);
    const gy = mine.filter(gd => Number.isFinite(gd?.y)).map(gd => gd.y);
    const level = lines.filter(l => !(l.guide && own?.list === 'font' && own.i === l.i)).map(l => l.y);
    // what else belongs to this letter: its middle, the pale letter's edges, the related letter's points, and an upright edge one usual stem from another
    const { xs, names } = own ? { xs: [], names: new Map() } : moreCatch(exclude);
    const bowls = own ? [] : bowlsNow().filter(b => ![...level, ...gy].some(y => Math.abs(y - b.y) < 2)); bowls.forEach(b => names.set(`y${b.y}`, b.top ? 'Top of the round letters' : 'Foot of the round letters'));
    return { xs: [0, wide0, ...gx, ...xs], ys: [...level, ...gy, ...bowls.map(b => b.y)], points: kin && !own ? [...pts, ...kinPts] : pts, names };
  };
  /** The font's most usual stems, worked out once for the font as it stands, when a drag first asks. */
  const stemsNow = () => { if (stemsKept.current?.p !== project) stemsKept.current = { p: project, w: [...commonStems(project).x].sort((a, b) => b.n - a.n).slice(0, 2).map(q => q.w) }; return stemsKept.current.w; };
  const bowlsKept = useRef(null); const bowlsNow = () => { if (bowlsKept.current?.p !== project) bowlsKept.current = { p: project, w: bowlHeights(project) }; return bowlsKept.current.w; };
  const caughtAt = useRef('');
  const moreCatch = (exclude) => {
    const names = new Map(); const put = (v, name) => { const k = r(v); if (Number.isFinite(v) && !names.has(k)) names.set(k, name); };
    if (wide0) put(wide0 / 2, 'Middle of the letter');
    if (exclude?.size) { const { edges } = restOf(contours, exclude); if (edges.size <= 24) stemsNow().forEach(w => edges.forEach((x) => { put(x + w, `${tr('A stem of {n}', { n: w })}`); put(x - w, `${tr('A stem of {n}', { n: w })}`); })); }
    if (showPale) [pale.xMin, pale.xMax].forEach(v => put(paleX + v, 'The pale letter'));
    return { xs: [...names.keys()], names };
  };
  // The grid holds every place that no line, guide, ruler or point near it has caught (Ctrl in a drag lets go of it as of them)
  const cell = gridCellOf(aids, project.upm); const gridOn = gridHolds(aids, display) && mode === 'draw';
  const toGrid = (x, y, caught = {}, way = null) => {
    if (!gridOn || snapOff.current) return { x, y };
    const at = caught.sy || way === 'x' ? y : onGrid(x, y, cell).y; return { x: caught.sx || way === 'y' ? x : onGrid(x, at, cell, v => leanAt(project, v)).x, y: at };
  };
  const snapPoint = (x, y, exclude, own = null, way = null) => { // (`way`: it goes only across ('x') or only up ('y'))
    // a point set beside a ruler goes to its edge, unless something else is nearer
    const ruled = aids.rulers && !own && !way && ['pen', 'rapid', 'points'].includes(tool) ? nearestEdge(rulers, { x, y }, 8 / s) : null;
    const slanting = snap && !own && !way ? nearestSlanted([...glyphGuides, ...(guidesOff.hide ? [] : fontGuides)], { x, y }, 6 / s) : null; // (and to a guide at an angle)
    const edge = slanting && (!ruled || slanting.d < ruled.d) ? slanting : ruled;
    if (!snap || snapOff.current) { if (edge && !snapOff.current) return { x: edge.x, y: edge.y }; const q = toGrid(x, y, {}, way); if (gridOn && !snapOff.current) setSnapGuide({ x: null, y: null, dot: q }); return q; }
    const near = snapLists(exclude, own); const res = caughtAlong(snapTo(x, y, near, 6 / s), way, x, y);
    if (edge && !(res.sx && res.sy && Math.hypot(res.x - x, res.y - y) < edge.d)) { setSnapGuide(null); return { x: edge.x, y: edge.y }; }
    const to = toGrid(res.x, res.y, res, way);
    const line = res.sy === 'line' ? lines.find(l => l.y === res.y)?.label || glyphGuides.find(q => q.y === res.y)?.name || near.names.get(`y${res.y}`) || 'Guide' : res.sy ? 'Level with a point' : null;
    const side = res.sx === 'guide' ? (res.x === 0 ? 'Left side' : res.x === wide0 ? 'Right side' : [...glyphGuides, ...fontGuides].find(q => q?.x === res.x)?.name || near.names.get(res.x) || 'Guide') : res.sx ? 'In line with a point' : null;
    { const at = `${res.sx ? res.x : ''}/${res.sy ? res.y : ''}`; if (at !== caughtAt.current) { caughtAt.current = at; if (at !== '/' && drag.current?.touch) navigator.vibrate?.(5); } } // (a finger feels that something caught it)
    setSnapGuide(res.sx || res.sy ? { x: res.sx ? res.x : null, y: res.sy ? res.y : null, nx: side && tr(side), ny: line && tr(line), at: { x: res.x, y: res.y } } : gridOn ? { x: null, y: null, dot: to } : null);
    return to;
  };

  // guides, anchors, the selection box and the picture under the pointer
  const slantMoved = (list, i, gd) => (guideDraft && guideDraft.list === list && guideDraft.i === i && guideDraft.to ? guideDraft.to : gd);
  const TURN = 70; // px from its place to the knob it is turned by
  const guideAt = ({ sx, sy, touch }, locked = false) => { // (`locked`: the locked ones as well, for the menu)
    if (!act || guidesOff.lock) return null;
    const near = (v) => Math.abs(v) <= (touch ? 12 : 4);
    const p = { x: (sx - SX(act.ox)) / s, y: (SY(act.by) - sy) / s };
    for (const [list, all] of [['glyph', glyphGuides], ['font', fontGuides]]) {
      const mine = all.map(gd => (gd?.locked && !locked ? null : gd));
      const knob = mine.findIndex((gd) => { if (!isSlanted(gd)) return false; const [dx, dy] = alongOf(gd); return Math.hypot(p.x - gd.through[0] - dx * TURN / s, p.y - gd.through[1] - dy * TURN / s) * s <= (touch ? 18 : 7); });
      if (knob >= 0) return { list, i: knob, axis: 'turn' };
      const on = nearestSlanted(mine, p, (touch ? 12 : 4) / s); if (on) return { list, i: on.i, axis: 'slant', grab: p };
    }
    for (let i = glyphGuides.length - 1; i >= 0; i--) {
      const gd = glyphGuides[i]; if (gd.locked && !locked) continue;
      if (Number.isFinite(gd.y) && near(SY(act.by + gd.y) - sy)) return { list: 'glyph', i, axis: 'y' };
      if (Number.isFinite(gd.x) && near(SX(act.ox + gd.x) - sx)) return { list: 'glyph', i, axis: 'x' };
    }
    for (let i = fontGuides.length - 1; i >= 0; i--) {
      const gd = fontGuides[i]; if (gd?.locked && !locked) continue;
      if (Number.isFinite(gd?.x) && near(SX(act.ox + gd.x) - sx)) return { list: 'font', i, axis: 'x' };
      if (display.metrics !== false && Number.isFinite(gd?.y) && near(SY(act.by + gd.y) - sy) && sx > 60) return { list: 'font', i, axis: 'y' };
    }
    return null;
  };
  const farFrom = (L) => (q) => Math.hypot(SX(act.ox + q.x) - L.sx, SY(act.by + q.y) - L.sy);
  const anchorAt = (L) => (act ? nearestOf(glyphAnchors, farFrom(L), reachOf(L, 7)) : null);
  const addAnchorAt = (pt) => {
    const { role, kind, cls, where } = anchorPlan(project, g, pt, tab.anchorRole); const over = tab.anchorMiddle && inkBox; const at = [r(over ? (over.xMin + over.xMax) / 2 : pt.x), r(pt.y)];
    const fresh = cls ? null : newAnchorClass(where, kind);
    if (cls) apply((p) => setAnchors(p, cls.id, role, [[g.name, at]]), `Placed the ${cls.name} anchor on ${g.name}`);
    else apply((p) => setAnchors(addAnchorClass(p, fresh), fresh.id, role, [[g.name, at]]), `Placed the ${where} anchor on ${g.name}`);
    if (role !== 'bases' || Object.keys(cls?.marks || {}).length) return;
    let own = false; try { own = readFontAnchors(project.raw.GPOS).some(s => s.bases.get(current)?.some(Boolean)); } catch { /* a damaged table */ }
    toast(own ? tr('The font places marks on this glyph itself. Change them here, in the Anchors panel, takes those places over.') : tr('No mark uses “{n}” yet. Open the mark (ঁ, ু…) and click where it attaches.', { n: (cls || fresh).name }), { id: 'anchor-idle', duration: 7000 });
  };
  const selBox = tool === 'select' && mode === 'draw' && !pen ? selectionBox(contours, pointSel) : null;
  const boxHit = ({ sx, sy, touch }) => {
    if (!selBox || !act) return null;
    const hs = boxHandles(selBox).map(([id, x, y]) => [id, SX(act.ox + x), SY(act.by + y)]);
    // (a small box keeps its middle for moving it)
    const grip = touch ? Math.max(5, Math.min(18, Math.max(selBox.xMax - selBox.xMin, selBox.yMax - selBox.yMin) * s / 4)) : 5;
    const on = nearestOf(hs, ([, x, y]) => Math.max(Math.abs(x - sx), Math.abs(y - sy)), grip);
    if (on) return on[0];
    const corner = hs.filter(([id]) => id.length === 2).find(([, x, y]) => { const d = Math.hypot(x - sx, y - sy); return d > grip && d <= (touch ? 36 : 20); });
    if (!corner) return null;
    // only outside the box
    const X0 = SX(act.ox + selBox.xMin); const X1 = SX(act.ox + selBox.xMax); const Y0 = SY(act.by + selBox.yMax); const Y1 = SY(act.by + selBox.yMin);
    return sx < X0 || sx > X1 || sy < Y0 || sy > Y1 ? 'rotate' : null;
  };
  const imageCorner = (L) => {
    if (!img || !act || img.lock) return null;
    const cs = [['nw', img.x, img.y], ['ne', img.x + img.w, img.y], ['sw', img.x, img.y - img.h], ['se', img.x + img.w, img.y - img.h]];
    const hit = nearestOf(cs, ([, x, y]) => farFrom(L)({ x, y }), reachOf(L, 8));
    return hit ? hit[0] : null;
  };
  // Shapes stay shapes (shapeLive.js): what a shape tool draws is kept as a recipe beside its contour, and can be changed again
  // a round shape drawn from line to line gets its overshoot where the script has such lines; Shift: it stays a circle
  const hangLine = sourceOf(project).settings?.headline || null; // (Bangla, Devanagari: round letters go past the baseline and, where they stand free of it, past the headline)
  const roundLines0 = hasCaps(project); const roundLines = snap && roundLines0 ? project : null;
  const ringWide = tab.ringWide || roundSide(usualStems.x[0]?.w || Math.round(project.upm * 0.08));
  const recipeOf = (sh) => recipeFromDrag({ ...sh, thickness: ringWide }, tab, { lines: roundLines, reach: 2 / s, round: !!sh.round });
  const shapesDrawn = (sh) => shapeContours(recipeOf(sh));
  const SHAPE_TOOLS = ['rect', 'ellipse', 'polygon'];
  const MENU_BY_HOLD = ['points', 'select', 'stroke', 'rect', 'ellipse', 'polygon', 'brush']; // the tools a still finger means nothing else to (a pen makes a point, a pencil waits for its line; a brush makes a dot when it is held for a moment and lifted, the menu when it stays)
  const RUB_BY = 0.15; // how much thicker or thinner one pass of the hand makes a stroke
  const liveShapes = useMemo(() => (g && SHAPE_TOOLS.includes(tool) ? liveShapesOf(g).filter(x => !pick || pick.has(x.ci)) : []), [g, tool, pick]); // eslint-disable-line react-hooks/exhaustive-deps
  const [shapePick, setShapePick] = useState(null); const [shapeEdit] = useState(() => liveStore(null, Object.is)); // the shape in hand (its place in the letter's list); its recipe while a handle is dragged
  const pickedShape = liveShapes.find(x => x.id === shapePick) || null;
  useEffect(() => { setShapePick(null); }, [current]);
  const gripsOf = (recipe) => shapeHandles(recipe, { reach: (phone ? 34 : 26) / s });
  const extraHand = useRef(null); const [extraPick, setExtraPick] = useState(null); // Push, Line and arc, Bricks (ExtraCanvas.jsx): the hand that takes the drag, the line in hand
  const putShape = (id, recipe, label = 'Changed a shape') => {
    const res = changeShape(g, id, recipe); if (!res || refuse()) return;
    setPointSel(new Set()); commitOutline(res.contours, label, q => setMeta(q, [current], { shapes: res.shapes })); setShapePick(res.id);
  };
  const shapePlain = (it = pickedShape) => { if (!it) return; apply((p) => setMeta(p, [current], { shapes: plainShape(p.glyphs[current], it.id) }), 'Made a shape plain points'); setShapePick(null); onSay?.(tr('Plain points now: the Contour tool changes them')); };
  const boolHover = useRef(null);
  /** The shape in hand added to, cut from or crossed with the rest of the layer; `preview`: only shown, while the pointer rests on the button. */
  const shapeBool = (op, label, preview = false, of = null) => {
    boolHover.current = preview ? op : null; if (!op) { setDraft(null); return; }
    const it = of || pickedShape; if (!it) return;
    const idx = boolPick(g.contours, it.ci, grown ? null : drawSet, it.hole); const mine = it.hole === undefined ? 1 : 2; // (a ring is cut or kept with its hole)
    if (idx.length <= mine) { if (!preview) toast(tr('Nothing else is drawn here to combine the shape with.'), { id: 'shape-bool' }); return; }
    loadPathOps().then(() => {
      const next = combineContours(g.contours, idx, op, mine); if (!next) return;
      if (preview) { if (boolHover.current === op) setDraft(next); return; }
      setDraft(null); setPointSel(new Set()); setShapePick(null);
      commitOutline(next, label, q => setMeta(q, [current], { shapes: aliveRecipes(q.glyphs[current]) }));
    }).catch(() => toast.error('The shape tools could not load.'));
  };
  const tensions = useMemo(() => (tool === 'points' && mode === 'draw' && g ? tensionLines(contours, pointSel, { set: grown ? null : pick }) : []), [tool, mode, g, contours, pointSel, pick, grown]);
  // the weak spots: worked out anew when a drag has ended, not at every move
  const weakOn = mode === 'draw' && !!g && !!display.weak && !g.components?.length;
  const weak = useMemo(() => {
    if (!weakOn) return null; const w = weakSpots(g.contours, { upm: project.upm, set: pick }); const odd = pick ? [] : oddPlaces(project, current, g.contours);
    return odd.length ? { spots: [...w.spots.slice(0, 3 - Math.min(2, odd.length)), ...odd].slice(0, 3).map((q, k) => ('ci' in q ? q : { ...q, ci: 'odd', i: k })), all: w.all + odd.length } : w; // (what does not agree with the rest of the font as well)
  }, [weakOn, g, project, current, pick]);
  const leaning = mode === 'draw' && display.metrics !== false && !!leanAt(project, 1e4); // an italic: its room leans with it
  const gaugeModel = useMemo(() => (mode === 'draw' && display.stems !== false && current !== null ? modelStem(project, current) : null), [mode, display.stems, project, current]);
  const mend = (spot) => { const next = spot.ci === 'odd' ? mendOdd(g.contours, spot) : mendSpot(g.contours, spot); if (!next) { toast(tr('This place is as good as whole units allow.'), { id: 'mend' }); return; } setPointSel(new Set()); commitOutline(next, `Mended: ${tr(spot.label, spot.vars).toLowerCase()}`); };
  const flipChosen = (axis) => { const b = boundsOfKeys(g.contours, pointSel); if (!b || refuse()) return; const m = makeMatrix(axis === 'x' ? { sx: -1, ox: (b.xMin + b.xMax) / 2, oy: 0 } : { sy: -1, ox: 0, oy: (b.yMin + b.yMax) / 2 }); const next = transformShapes(g.contours, movingSet(g.contours, pointSel), m); setPointSel(mirroredKeys(g.contours, pointSel, m)); commitOutline(next, axis === 'x' ? 'Flipped across' : 'Flipped up and down'); };
  const deleteChosen = () => { const whole = wholeChosen(g.contours, pointSel); if (!whole) { onCommand?.('delete'); return; } setPointSel(new Set()); commitOutline(g.contours.filter((_, i) => !whole.has(i)), whole.size > 1 ? 'Deleted shapes' : 'Deleted a shape'); };
  const pillBox = useMemo(() => (pillOn(display) && mode === 'draw' && ['select', 'points'].includes(tool) && pointSel.size > 1 && g && !g.components?.length ? selectionBox(g.contours, pointSel) : null), [display, mode, tool, pointSel, g]);
  /** Where the point in hand is now, for the tag beside it; several at once: how far they went. */
  const placeTag = (now = null) => { const tag = tagOf(now); if (!tag || !T.on) return tag; return { ...tag, ...T.toWin(tag.x, tag.y) }; };
  const tagOf = (now) => {
    const d = drag.current; const draft = now || shownDraft; if (!draft || !d || !act) return null;
    const say = (p, text = `${r(p.x)}, ${r(p.y)}`) => ({ x: SX(act.ox + p.x), y: SY(act.by + p.y), text });
    if (d.tip) return d.tip; // (sized or turned: by how much)
    if (d.kind === 'points' && tool !== 'select') {
      const [a] = d.keys; const [ci, pi] = parseKey(pointSel.size === 1 ? [...pointSel][0] : a); const p = draft[ci]?.[pi]; const was = d.base[ci]?.[pi]; if (!p || !was) return null;
      if (pointSel.size > 1) return say(p, `${p.x - was.x >= 0 ? '+' : ''}${r(p.x - was.x)}, ${p.y - was.y >= 0 ? '+' : ''}${r(p.y - was.y)}`);
      if (p.on) return say(p);
      const c = draft[ci]; const n = c.length; const node = [c[(pi + n - 1) % n], c[(pi + 1) % n]].find(q => q.on); return say(p, node ? `${r(p.x)}, ${r(p.y)} · ${r(Math.hypot(p.x - node.x, p.y - node.y))} at ${r((Math.atan2(p.y - node.y, p.x - node.x) * 180) / Math.PI)}°` : undefined);
    }
    if (d.kind === 'slide') { const [ci, pi] = parseKey(d.to || d.key); const p = draft[ci]?.[pi]; return p ? say(p) : null; }
    if (d.kind === 'knot') { const p = draft[d.pen.ci]?.filter(q => q.on)[d.i]; return p ? say(p) : null; }
    if (d.kind === 'pen') { const p = draft[d.pen.ci]?.[d.at]; return p?.on ? say(p) : null; }
    return null;
  };
  /** The marks of a heavy letter's points, as a path for each look. `only`: the numbers of the contours they are wanted of; `lined`: only the marks of points on a line. */
  const heavyMarks = (cs, only = null, lined = false) => {
    const at = display.metrics === false ? [] : [...lines.map(l => l.y), ...glyphGuides.map(q => q.y).filter(Number.isFinite)]; const few = tool === 'pen' && phone; const chosen = (ci, pi) => pointSel.has(keyOf(ci, pi));
    const how = { chosen, X: u => SX(act.ox + u), Y: u => SY(act.by + u), s, onLine: y => at.includes(y), shows: (ci, pi, n) => !few || [-1, 0, 1].some(k => chosen(ci, (pi + k + n) % n)) };
    const all = `${s} ${SX(act.ox)} ${SY(act.by)} ${few} ${at.join()}`; const skips = (ci) => (pen?.easy && ci === pen.ci) || !inSet(pick, ci); // (the first is drawn larger, without handles; a layer that is hidden or locked shows no points)
    if (lined) return linePaths([...only].filter(ci => !skips(ci)).map(ci => [ci, cs[ci]]), how);
    const picks = new Map(); pointSel.forEach((k) => { const [ci, pi] = parseKey(k); picks.set(ci, `${picks.get(ci) || ''},${pi}`); });
    const made = marksKept(cs, (ci) => `${all} ${skips(ci) ? '-' : picks.get(ci) || ''}`, (ci, c) => (skips(ci) ? null : markPaths([[ci, c]], how)));
    return joinPaths(only ? made.filter((_, ci) => only.has(ci)) : made);
  };
  /** The letter as a drag has it now: drawn by React, or in a heavy letter from the drag's second move on past it (lightDrag.js). */
  const showDraft = (next) => {
    const slow = display.comb || display.directions || display.inflections || display.parts || display.thick || seen || apart;
    if (!shownDraft || !drag.current || slow || pointsOf(next) < HEAVY || next.length !== shownDraft.length) { setDraft(next); return false; }
    draftNow.current = next; light.show({ contours: next, from: shownDraft, marks: display.points === false ? null : heavyMarks, s, tag: placeTag(next) }); return true;
  };
  /** The same while the pen pulls at its line: `res` = { contours, pen }. */
  const showPen = (res) => { if (showDraft(res.contours)) { penNow.current = res.pen; penHeld.set(res); } else setPen(res.pen); };
  const addGuide = (gd) => { if (current !== null) apply((p) => setMeta(p, [current], { guides: [...(p.glyphs[current].meta?.guides || []), gd] }), 'Added a guide'); };
  // the control bar edits the glyph's outline with these
  const editFromBar = (fn, label, { pathOps = false, moved = false, m = null, turn = 0 } = {}) => {
    if (current === null || !g) return;
    const live = m ? wholeStrokes(movingSet(g.contours, pointSel)) : null; if (live?.ids.size) { const next = fn(g.contours); if (next) commitSized(next, live, m, turn, label); return; }
    // from the outline as it is by then: the shape tools may still have been loading
    const go = () => applyTo((p) => outlineEdit(p, current, (was) => { const next = fn(was); if (next && next !== was && moved) setPointSel(sel => pickAgain(was, next, sel)); return next; }, { master, hand: layerPick, refused: (l) => refuse(l) }), stepName(label));
    if (pathOps) loadPathOps().then(go).catch(() => toast.error('The shape tools could not load.'));
    else go();
  };
  const patchGlyph = (patch, label, live = false) => { if (current !== null) apply((p) => setMeta(p, [current], patch), label, { merge: live }); };
  /** Set the picture in hand (opacity, lock, hide), or take it away (no patch). */
  const patchPicture = (patch, label, live = false) => { if (!patch && pic?.lock && refuse(pic)) return; if (current !== null && pic) applyTo((p) => onGlyph(p, current, x => (patch ? setLayer(x, pic.id, patch) : removeLayer(x, pic.id))), label, { merge: live }); };

  // ---------------------------------------------------------------------------
  // Pointer
  // ---------------------------------------------------------------------------
  const drag = useRef(null);
  // `next` is the new outline, or how to make it from the one there is by then: strokes painted
  // quickly one after the other each add to the last
  // A letter of one ink layer is changed as it always was. With more layers a tool that draws (`next` is a way to make
  // the outline) is given the contours of the layer in hand and changes only that; a whole outline (`next` is a list:
  // points moved, the pen's shape, something deleted) is taken apart into its layers (layerEdit.js)
  // `lines`: `next(contours, open)` gives { contours, open } (the Eraser: `open` are the numbers of a sketch's lines that are not closed)
  const commitOutline = (given, label, after = null, { lines = false } = {}) => {
    const next = typeof given === 'function' ? pastHidden(given, hidden, lines) : given;
    setDraft(null);
    if (current === null || next === g.contours) return;
    // drawing begins: the pale letter stays where it is until the letter is done
    const begun = (was, q0) => { let q = q0; if (!was.contours.length && !was.components?.length && pale) { if (takesWidth) q = setSpacing(q, current, { advance: pale.advance }); q = setMeta(q, [current], { guide: { x: r(paleX) } }); } return after ? after(q) : q; };
    if (plain) {
      if (refuse()) return;
      apply((p) => {
        const was = p.glyphs[current]; const to = typeof next !== 'function' ? next : lines ? next(was.contours, [])?.contours : next(was.contours);
        if (!to || to === was.contours) return p;
        return begun(was, setOutline(p, current, { contours: to }));
      }, label);
      return;
    }
    const inView = (p, fn) => (master ? editMaster(p, master, fn).project : fn(p)); // what belongs to the master in view is set there
    if (typeof next === 'function') {
      if (refuse()) return;
      applyTo((p) => { const was = viewOf(p, current, master); return editInHand(p, current, hand, next, v => begun(was, v), { lines, master }); }, stepName(label));
      return;
    }
    const lists = spreadOutline(g, g.contours, next, hand?.id);
    if (!lists.size || refuse(closedAmong(g, [...lists.keys()]))) return;
    applyTo((p) => { const was = viewOf(p, current, master); const q = editLayers(p, current, lists, { master }); return q === p ? p : inView(q, v => begun(was, v)); }, stepName(label));
  };
  /** The live strokes that a choice of points holds whole: { ids, idx }: they are sized by their lines (strokeEdit.js), not by their outlines. */
  const wholeStrokes = (keys) => { const ids = new Set(); const idx = new Set(); if (master || !keys?.size || !g) return { ids, idx }; livePieces(g).forEach((x) => { if (['stroke', 'join'].includes(x.item.kind) && x.idx.every(ci => g.contours[ci].every((_, pi) => keys.has(keyOf(ci, pi))))) { ids.add(x.item.id); x.idx.forEach(i => idx.add(i)); } }); return { ids, idx }; };
  const sizesStrokes = useMemo(() => ['select', 'scale', 'points', 'rotate'].includes(tool) && !!g?.meta?.live?.length && wholeStrokes(pointSel.size ? pointSel : allKeys(g.contours)).ids.size > 0, [tool, g, pointSel]); // eslint-disable-line react-hooks/exhaustive-deps -- (once for the letter as it stands, not for a move of the view)
  const sizedPiece = (it, m, turn) => (it.kind === 'join' ? transformJoined : transformStroke)(it, m, { keepPen: tab.keepPen !== false, turn });
  /** An outline sized or turned by `m` (`next`: as its points say): the strokes in it are made again from their lines. While the hand is at it (`show`) only seen. */
  const withPens = (next, live, m, turn) => {
    if (!live.ids.size || !pathOpsReady() || live.ids.size > 24) return next;
    const made = new Map(); livePieces(g).filter(x => live.ids.has(x.item.id)).forEach((x) => { const it = sizedPiece(pieceNow(x), m, turn); made.set(x.idx[0], drawPiece(project, it, minds(it.brush) ? strokesAround(g) : null)); });
    return next.map((c, i) => (made.has(i) || !live.idx.has(i) ? c : null)).flatMap((c, i) => made.get(i) || (c ? [c] : []));
  };
  const takeUp = useRef(null); // what was sized stays chosen: its strokes have new outlines by then
  useEffect(() => { const t = takeUp.current; if (!t || !g) return; takeUp.current = null; const cis = t.all ? g.contours.map((_, i) => i) : livePieces(g).filter(x => t.ids.has(x.item.id)).flatMap(x => x.idx); setPointSel(new Set(cis.flatMap(ci => g.contours[ci].map((_, pi) => keyOf(ci, pi))))); }, [g]); // eslint-disable-line react-hooks/exhaustive-deps
  /** An outline changed by hand on the canvas, with what is asked to follow every such change (Keep curves even, Keep the outline tidy). */
  const commitByHand = (was, next, label) => { const out = pen ? next : settled(was, next, { even: aids.even, neat: aids.neat, upm: project.upm }); if (out !== next) setPointSel(sel => pickAgain(next, out, sel)); commitOutline(out, label); };
  const commitSized = (next, live, m, turn, label) => {
    if (!live.ids.size || !m || (m[0] * m[3] - m[1] * m[2]) <= 0) { commitOutline(next, label); return; }
    loadPathOps().then(() => {
      if (refuse()) { setDraft(null); return; }
      const pens = (q) => changePieces(q, [current], it => (live.ids.has(it.id) ? sizedPiece(it, m, turn) : it)); const rest = next.map((c, i) => (live.idx.has(i) ? g.contours[i] : c));
      const all = pointSel.size === 0 || g.contours.every((c, ci) => c.every((_, pi) => pointSel.has(keyOf(ci, pi)))); takeUp.current = pointSel.size ? { ids: live.ids, all } : null; setPointSel(new Set());
      if (rest.every((c, i) => c === g.contours[i] || sameOutline([c], [g.contours[i]]))) { setDraft(null); apply(pens, label); } else commitOutline(rest, label, pens);
    }).catch(tellFault);
  };
  /** Where the layer in hand lies in a list that may be longer by what is being drawn: for shapes that look only at their own layer. */
  const runIn = (list) => (plain || hand?.kind !== 'ink' ? null : { start: hand.start, end: hand.end + list.length - g.contours.length });
  /** What a tool that begins a shape made (`res.contours` with the new one last, `res.pen` on it): the new contour is put at the end of the layer in hand. */
  const inHand = (res) => {
    const n = res.contours.length - 1; const end = !plain && hand?.kind === 'ink' ? hand.end : n;
    if (end >= n || res.pen?.ci !== n) return res;
    return { ...res, contours: [...res.contours.slice(0, end), res.contours[n], ...res.contours.slice(end, n)], pen: { ...res.pen, ci: end } };
  };
  // a stroke of the letter drawn again (the Stroke tool's "Draw it again"): the next line of the brush takes its place, with the brush and width it has
  const [redoing, setRedoing] = useState(null); const redoItem = redoing && redoing.gid === current && tool === 'brush' && mode === 'draw' && g ? strokesOf(g).find(x => x.item.id === redoing.id)?.item || null : null;
  const tabBrush = brushInHand(tab, project, g); const fontJoins = Number(sourceOf(project).settings?.thinJoins) || 0; const ownTip = useMemo(() => (fontJoins && isNewBrush(tabBrush.brush) && tabBrush.brush.thinJoins === undefined ? { ...tabBrush.brush, thinJoins: fontJoins } : tabBrush.brush), [tabBrush.brush, fontJoins]); const [barrel, setBarrel] = useState(knowsBarrel); const letterTip = useMemo(() => forLetter(ownTip, g), [ownTip, g?.unicodes?.[0]]); // eslint-disable-line react-hooks/exhaustive-deps
  const heldTip = redoItem ? redoItem.brush : letterTip; const brushTip = useMemo(() => forBarrel(heldTip, barrel), [heldTip, barrel]); const brushWidth = redoItem ? redoItem.size : tabBrush.size;
  /** A stroke as the brush paints it by itself: straight with Shift, or when it was as good as straight. */
  const plainLine = (pts, shift, straighten = true) => {
    const opts = { ys: snap ? [...lines.map(l => l.y), ...glyphGuides.filter(gd => Number.isFinite(gd.y)).map(gd => gd.y)] : [], reach: 14 / s };
    if (pts.length > 1 && shift) return { straight: true, pts: straightStroke(pts[0], pts[pts.length - 1], brushWidth, opts) };
    if (straighten && tab.brushStraight !== false && meantStraight(pts, brushWidth)) return { straight: true, pts: straightStroke(pts[0], pts[pts.length - 1], brushWidth, { ...opts, within: 0.09 }) };
    return { straight: false, pts };
  };
  // what a tidy shape is caught by: the lines, guides and points of the page, the letter's own angles
  const usedAngles = useMemo(() => (STROKES.includes(tool) && mode === 'draw' ? [...anglesOf(contours), ...(Math.abs(project.post?.italicAngle || 0) >= 1 ? [90 + project.post.italicAngle] : [])] : []), [tool, mode, contours, project.post?.italicAngle]);
  const caught = () => {
    if (!snap) return { scale: s, angles: usedAngles, tol: 0 };
    const near = snapLists(); const ends = g ? strokesOf(g).flatMap((x) => { const l = x.item.line; return [l[0], l[l.length - 1]].map(([x1, y1]) => ({ x: x1, y: y1 })); }) : [];
    return { scale: s, angles: usedAngles, tol: 8 / s, ...near, points: tool === 'brush' ? ends : near.points };
  };
  const capOf = () => (brushTip.cap === 'butt' ? 0 : brushWidth / 2);
  /** How firmly the rulers hold this hand (Light, Firm or Locked, by the kind of pointer). */
  const holdOf = (d) => gripHold(gripOf(aids), d.pointerType || (d.touch ? 'touch' : 'mouse'), s);
  /** The line a stroke is painted along, as it is drawn (`lifted`: once the hand is off): on a ruler, straight, tidy or as the hand went. */
  const strokeLine = (d, lifted = false) => {
    const brush = d.kind === 'brush'; const width = brush ? brushWidth : d.kind === 'eraser' ? rubWide : 0;
    return lineFor(d.pts, {
      hold: holdOf(d), aids: brush ? aids : { ...aids, steps: false, ...(d.kind === 'eraser' ? { tidy: 'off', square: 'off' } : {}) }, rulers: d.kind === 'eraser' ? NO_RULERS : rulers, reach: (d.touch ? 14 : 8) / s, width, caught: lifted ? { ...caught(), cap: brush ? capOf() : 0 } : {}, angles: usedAngles, shift: brush && !!d.shift, lifted, lean: -(project.post?.italicAngle || 0),
      plain: (pts, shift, straighten) => (brush && (shift || lifted) ? plainLine(pts, shift, straighten) : { straight: false, pts: [...pts] }),
    });
  };
  /** What the aids will make of the line when the hand lifts, said beside the pointer while it is drawn; before the line has a form, which aids wait for it. Looked at now and then, never at every move. */
  const coming = (d) => {
    if (d.on || d.held || d.shift || d.led || d.kind === 'eraser') return null; const now = performance.now();
    const a = d.pts[0]; const b = d.pts[d.pts.length - 1];
    if (Math.hypot(b.x - a.x, b.y - a.y) * s < 14 && d.pts.length < 12) return d.waits ??= waitingAids(aids, d.kind)?.map(x => tr(x)).join(' · ') || null;
    // (what the Brush does by itself to a shaky line is said to a finger and a pen; a mouse has the ring and a steadier line)
    const own = d.kind === 'brush' && tab.brushStraight !== false && d.pointerType !== 'mouse'; if (aids.tidy === 'off' && aids.square === 'off' && !own) return null;
    if (now < (d.lookAt || 0)) return d.comes || null;
    const word = comingShape(strokeLine(d, true), aids); d.lookAt = now + lookAgainIn(performance.now() - now); d.comes = word ? tr('When you lift: {what}', { what: tr(word) }) : null; return d.comes;
  };
  /** Show the line under way; `d.on`: the ruler it lies on. */
  const showStroke = (d) => {
    const got = d.held ? { straight: true, pts: d.held.pts, tidy: d.held } : strokeLine(d); const was = d.on; d.on = got.on || null;
    // the sign that the line lies on a ruler: its edge lights up along the stretch in use, and a word says so; another when it comes off
    if (d.on) { edge.set(signOf(d.on, heldOnRuler(rulers, d.pts, holdOf(d)))); if (!was) { if (d.touch) navigator.vibrate?.(8); onSay?.(tr('On the ruler')); } } else if (was) { edge.set({ left: was.ruler.id }); if (d.touch) navigator.vibrate?.([4, 50, 4]); onSay?.(tr('Off the ruler')); } else if (edge.get() && !edge.get().left) edge.set(null);
    says.set((got.on || d.held || (aids.steps && d.kind === 'brush' && d.pts.length > 1) ? lineNote(got) : null) || coming(d));
    // the hand's own line grows by its end and is painted so; a line made straight, laid on a ruler, made tidy or mirrored is painted whole
    const own = !d.held && !got.on && !got.straight && !axis && !d.straights; const brush = d.kind === 'brush'; const exact = !!(got.on || d.held);
    if (d.kind === 'pencil' && act) {
      // the sign that the ends meet: lifted here, the line closes by itself
      const a = d.pts[0]; const b = d.pts[d.pts.length - 1]; const meets = d.pts.length > 12 && !d.held && Math.hypot(a.x - b.x, a.y - b.y) * s < 10 && d.pts.some(p => Math.hypot(p.x - a.x, p.y - a.y) * s > 30);
      closing.set(meets ? { x: Math.round(SX(act.ox + a.x)), y: Math.round(SY(act.by + a.y)) } : null);
    }
    const lines = own ? null : sidesOf(got.pts, d.pts, axis, 10 / s).map(l => (d.held && l.pts.length > 2 ? { pts: l.pts, raw: l.pts } : l));
    if (d.led) return;
    const nib = d.kind === 'eraser' && !!rubTip; ink.set({ stroke: { id: d, kind: nib ? 'brush' : d.kind, rub: nib, pts: d.pts, ahead: own ? d.ahead : null, lines, grow: own, size: brush ? brushWidth : rubWide, brush: nib ? rubTip : d.tip || brushTip, steadyBy: brush && got.pts.length > 2 && !exact ? steadyOf(d, false) : 0, shapeOf: shapesOf(project) } });
  };
  // under a finger the change comes when it lifts: a word at that place says what was done to the line, for a moment
  const [liftedAt] = useState(() => liveStore(null)); const [liftedSays] = useState(() => liveStore(null)); const liftedFor = useRef(0); useEffect(() => () => clearTimeout(liftedFor.current), []);
  const sayLifted = (d, got) => {
    if (!d.touch || !d.pts.length) return; const word = got.on ? 'On the ruler' : got.tidy && got.tidy.kind !== 'line' ? got.tidy.label : got.straight || got.tidy ? 'Made straight' : null; if (!word) return;
    const p = d.pts[d.pts.length - 1]; clearTimeout(liftedFor.current); const spot = T.toWin(SX(act.ox + p.x), SY(act.by + p.y)); liftedAt.set({ sx: spot.x, sy: spot.y, touch: true }); liftedSays.set(tr(word)); liftedFor.current = setTimeout(() => { liftedAt.set(null); liftedSays.set(null); }, 1400);
  };
  /** How far the shake is taken out of this line, in units along it. */
  const steadyOf = (d, done = true) => strokeSteady(tab.brushSteady ?? 3, s, { pointerType: d?.pointerType || (d?.touch ? 'touch' : 'mouse'), pts: done ? d?.pts : null, follow: aids.follow !== false });
  // the eraser: as wide as was set in the letter, or on the screen; round, or with the brush's nib
  const rubFixed = tab.eraserFixed ?? noKeys(); const rubPx = tab.eraserPx || 28; const rubWide = rubFixed ? Math.max(1, rubPx / s) : Math.max(4, tab.eraser || 40); const rub = useMemo(() => rubOf(tab, brushTip), [tab, brushTip]); const rubTip = rub.brush;
  const rubbedOut = useRef(null); // the drawing before the first rub and after the last: { gid, hand, before, after }, for "Bring back"
  const hadRubbed = () => { const h = rubbedOut.current; return h && h.gid === current && h.hand === (hand?.id ?? null) ? h : null; };
  /** What can be brought back, in pale red over the letter, while the eraser is set to that. */
  const showMissing = () => {
    if (!(active && mode === 'draw' && tool === 'eraser' && rub.way === 'back')) { if (going.get()?.pale) going.set(null); return; }
    const h = hadRubbed(); if (!h || !sameOutline(h.after, own)) { if (going.get()?.pale) going.set(null); return; }
    missingOf(shapes, h, 'missing').then((cs) => { if (rubbedOut.current === h && !drag.current) going.set(cs.length ? { gone: contoursToPath(cs, 1), pale: true } : null); }, () => {});
  };
  useEffect(() => { showMissing(); }, [active, mode, tool, rub.way, own, current]); // eslint-disable-line react-hooks/exhaustive-deps -- (when the drawing or the choice changes)
  /** The end of a stroke of the same brush and width under the pointer, for a stroke that goes on from there; `wide`: seen from a little further off. */
  const endAt = (L, wide = 1) => (tab.brushSnap && !axis && !tab.brushAdd && !master && g?.meta?.live?.length && hand?.kind !== 'sketch' ? endNear(strokesOf(g).filter(x => x.idx.every(i => !drawSet || drawSet.has(i))).map(x => x.item), { x: L.gx, y: L.gy }, (reachOf(L, 9, 18) * wide) / s, { brush: brushTip, size: brushWidth }) : null);
  const flatPen = useRef(false); const handHere = (e) => { const h = handOf(e, isNewBrush(brushTip) ? nibAngle(brushTip) : brushTip.angle ?? 45); if (!barrel && knowsBarrel()) setBarrel(true); if (T.on && h.turn !== undefined) h.turn = wholeTurn(h.turn + T.deg); return h; }; /* (a pen leans over the paper as it lies) */ const pressOf = (e) => { const h = handHere(e); if (flatPen.current && e.pointerType === 'pen') delete h.p; return h; };
  /** A stroke begins: its first place is shown at once. */
  const beginStroke = (kind, L, e) => {
    // a pen that tells how hard it is pressed, in a brush of one thickness: the brush that answers to it is offered, once
    if (kind === 'brush' && e.pointerType === 'pen' && e.pressure > 0 && e.pressure !== 0.5 && !answersPressure(brushTip) && !pressureOffered.current) {
      pressureOffered.current = true; const to = scriptFirst(BRUSH_SET.filter(answersPressure))[0] || brushById('brush-pen');
      if (to) toast((tt) => <span className="flex items-center gap-3">{tr('Your pen has pressure. This brush has one thickness.')}<button type="button" className="font-semibold text-brand-600 hover:underline whitespace-nowrap" onClick={() => { toast.dismiss(tt.id); setTab({ brushTip: to }); rememberBrush(to, brushWidth, project.upm); }}>{tr('Use the {n}', { n: to.name })}</button></span>, { id: 'pen-pressure', duration: 8000 });
    }
    const first = kind === 'brush' || (kind === 'eraser' && rub.pressure) ? { x: L.gx, y: L.gy, ...pressOf(e) } : { x: L.gx, y: L.gy, t: e.timeStamp };
    // a stroke of the same pen that ends here is gone on with (where ends snap to strokes); or a stroke is being drawn again
    const on = kind === 'brush' && !redoItem ? endAt(L) : null; if (on) { first.x = on.x; first.y = on.y; if (L.touch) navigator.vibrate?.(8); ink.set({ mark: null }); }
    drag.current = { kind, pts: [first], ...(on ? { goOn: on } : {}), ...(kind === 'brush' && redoItem ? { redo: redoItem } : {}), touch: L.touch, pointerType: L.touch ? 'touch' : e.pointerType }; says.set(coming(drag.current)); strokeOn.set(true);
    if (kind === 'eraser' && !['free', 'line'].includes(rub.lead)) { drag.current.led = true; ink.set({ dots: null }); showGoing(drag.current); return; } // (a box, a loop or a gap: shown as what it covers)
    const nib = kind === 'eraser' && !!rubTip; ink.set({ dots: null, stroke: { id: drag.current, kind: nib ? 'brush' : kind, rub: nib, pts: drag.current.pts, grow: !axis, lines: axis ? mirrorLine(drag.current.pts, axis, { reach: 10 / s }).map(l => ({ pts: l.pts, raw: l.pts })) : null, size: kind === 'brush' ? brushWidth : rubWide, brush: nib ? rubTip : (drag.current.tip = brushTip.serif && g ? serifFrom(brushTip, brushWidth, [L.gx, L.gy], strokesAround(g)) : brushTip), steadyBy: 0, shapeOf: shapesOf(project) } });
    if (ways?.open) setWays({ gid: current, open: false }); // (the card was asked for and the hand has chosen)
    if (kind !== 'eraser') watchHold(drag.current);
    if (kind === 'brush' && L.touch) { const d = drag.current; ink.set({ print: { kind: 'brush', sx: L.sx, sy: L.sy, turn: first.turn, held: true, size: brushWidth, brush: brushTip } }); setTimeout(() => { ink.set({ print: null }); if (drag.current === d) ink.paint(); }, 350); }
  };
  // A stroke that is let go stays on the draft as it was last painted until its outline is on the canvas, so nothing
  // flickers between the two. `draftGoes`: the outline is on its way (the next drawing of the canvas has it) or will not come
  const leaving = useRef(0);
  // The outline is made away from the page (shapeWorker.js) and may take a while on a slow device with a quick hand: the time given to `keep` is only a net for an answer that never comes
  const leaveDraft = (d) => { d.ahead = null; showStroke(d); ink.paint(); says.set(null); edge.set(null); closing.set(null); ink.keep(30000); ink.set({ dots: null }); };
  const draftGoes = () => { going.set(null); leaving.current++; requestAnimationFrame(() => requestAnimationFrame(() => { if (leaving.current > 0) { leaving.current--; ink.release(); } })); };
  useLayoutEffect(() => { while (leaving.current > 0) { leaving.current--; ink.release(); } });
  // What is let go lands in the order it was let go (lifts.js), into the letter it was drawn in: these are called with the
  // letter of the lift in their reach, whatever is on the canvas by then
  /** The pieces the eraser will take as it stands (Whole shape, Up to the crossing), in red over the letter; asked again as soon as the last answer is there. */
  const showGoing = (d) => {
    const way = rub.way; const now = own; const path = ledPoints(rub, d).map(q => ({ x: q.x, y: q.y })); const band = ledBand(rub, d, now, rubWide, axis, s);
    const lines = () => (axis ? mirrorLine(path, axis, { reach: 10 / s }).map(l => l.pts.map(q => ({ x: q.x, y: q.y }))) : [path]);
    if (way === 'points') { const keys = band ? pointsUnder(now, [], 0, band) : new Set(lines().flatMap(l => [...pointsUnder(now, l, rubWide)])); const box = band?.length ? contoursToPath(band, 1) : ''; going.set(keys.size || box ? { gone: rubMarks(now, keys, 5 / s) + box, soft: !!box } : null); return; }
    if (band && way !== 'stroke') { going.set(band.length ? { gone: contoursToPath(band, 1), soft: true } : null); return; }
    if (way === 'area' || way === 'back' || d.asking || performance.now() - (d.asked || 0) < 60 || (band && !band.length)) return; d.asking = true; d.asked = performance.now();
    shapes.erase(now, band ? [] : axis ? lines() : path, rubWide, { mode: way, band, open: hand?.kind === 'sketch' ? hand.open : [] }, { key: 'going' }).then((res) => {
      d.asking = false; if (drag.current !== d) return; const out = res.changed ? res.put(now, hand?.kind === 'sketch' ? hand.open : [])?.contours : null; if (!out) { going.set(null); return; }
      const left = new Set(out); const was = new Set(now); going.set({ gone: contoursToPath(now.filter(c => !left.has(c)), 1) + (band ? contoursToPath(band, 1) : ''), soft: !!band, left: contoursToPath(out.filter(c => !was.has(c)), 1) });
    }, () => { d.asking = false; });
  };
  /** Whether the letter of this drawing of the canvas is still the one in view. */
  const stillHere = () => heard.current.gid === current;
  const tellFault = (err) => { if (err?.name !== 'AbortError') toast.error('The shape tools could not load.'); };
  /** The layer in hand as it is this moment, not as it was last drawn: its contours and, for a sketch, the numbers of its lines that are not closed. */
  const handNow = () => {
    let out = { contours: own, open: hand?.kind === 'sketch' ? hand.open : [] };
    applyTo((p) => {
      const mg = p.glyphs[current]; if (!mg) return p;
      if (plain) { const vg = viewOf(p, current, master); if (vg) out = { contours: vg.contours, open: [] }; return p; }
      const l = layersOf(mg).find(x => x.id === hand?.id); if (l) out = { contours: inkOf(mg, l.id, { master }), open: l.kind === 'sketch' ? l.open : [] };
      return p;
    });
    out.contours = inSight(out.contours, hidden);
    return out;
  };
  /**
   * The live strokes of the layer in hand as `part(stroke)` leaves them: the same stroke (not touched), the strokes it falls into,
   * or null (only its outline is changed). → { cuts: id → strokes, held: their contours, which the outline tools then leave alone }
   */
  const partLines = (part, among = null) => {
    const cuts = new Map(); const held = new Set(); if (hand?.kind === 'sketch') return { cuts, held };
    const here = new Set(handNow().contours); let mg = null; applyTo((p) => { mg = p.glyphs[current]; return p; });
    (mg ? livePieces(mg) : []).forEach((x) => {
      const cs = x.idx.map(i => mg.contours[i]); if (!cs.every(c => here.has(c)) || !['stroke', 'join'].includes(x.item.kind) || (among && !cs.some(c => among.has(c)))) return;
      const now = pieceNow(x); const got = (now.items || [now]).map(it => [it, part(it)]); if (got.some(([, to]) => to === null) || got.every(([it, to]) => to === it)) return;
      got.forEach(([it, to]) => { if (to !== it) cuts.set(it.id, to); }); cs.forEach(c => held.add(c));
    });
    return { cuts, held };
  };
  /** The project with those strokes in the place of the old ones. */
  const withParts = (lines) => (q) => (lines.cuts.size ? changePieces(q, [current], it => lines.cuts.get(it.id) ?? it) : q);
  /** `next(contours)` done to what is not held, with what is held where it was. */
  const pastHeld = (cs, held, next) => { const rest = held.size ? cs.filter(c => !held.has(c)) : cs; const out = next(rest); if (!held.size || !out) return out; if (out === rest) return cs; const k = cs.findIndex(c => held.has(c)); const mine = cs.filter(c => held.has(c)); return [...out.slice(0, k), ...mine, ...out.slice(k)]; };
  /** Shapes made one, away from the page: for a hole drawn where shapes lie on one another (commands.js). */
  const joinAway = (list) => shapes.run('removeOverlaps', { contours: list }, { key: current });
  // a drag that puts back the whole outline it took when it began would wipe what landed meanwhile: that waits for its end
  useEffect(() => { const free = lifts.hold(() => ['points', 'resize', 'scale', 'turn', 'knot', 'pen', 'penclose', 'warp', 'stem', 'curve', 'slide', 'tension'].includes(drag.current?.kind)); return () => { free(); lifts.go(); }; }, []);
  // the worker that makes the outlines starts when a tool that needs it is taken up, not at the first lift
  useEffect(() => { if (active && mode === 'draw' && (tool === 'brush' || tool === 'pencil' || tool === 'eraser')) shapes.warm(); }, [active, mode, tool]);

  // Held still at its end, a line becomes a tidy shape; the hand then sizes and turns it until it is lifted
  const holdBeat = useRef(0); const holdFrame = useRef(0); const stopHold = () => { clearInterval(holdBeat.current); holdBeat.current = 0; cancelAnimationFrame(holdFrame.current); };
  useEffect(() => stopHold, []);
  const watchHold = (d) => {
    const rests = d.kind === 'brush' ? aids.pause !== false : d.kind === 'pencil' && tab.pencilPause !== false;
    stopHold(); if ((!aids.hold && !rests) || keyAtNow.current) return; // (with the keys every pause is only the time to press the next one)
    const looks = []; // when this looked and how many places the line had: a hand is not at rest because the page was slow to hear of it (assist.js)
    let frames = 0; const tick = () => { frames++; holdFrame.current = requestAnimationFrame(tick); }; holdFrame.current = requestAnimationFrame(tick);
    holdBeat.current = setInterval(() => {
      if (drag.current !== d || d.held) { stopHold(); return; }
      looks.push({ at: performance.now(), n: d.pts.length, f: frames }); if (looks.length > 12) looks.shift();
      if (rests && !d.shift && !d.on && d.rested !== d.pts.length && d.pts.length > 3 && restsAt(d.pts, looks, { scale: s, beat: 80, ms: 300, px: 4 })) { d.rested = d.pts.length; const z = d.pts[d.pts.length - 1]; if (Math.hypot(z.x - d.pts[0].x, z.y - d.pts[0].y) * s > 12) { d.dots = [...(d.dots || []), { x: z.x, y: z.y }]; ink.set({ dots: d.dots }); ink.paint(); navigator.vibrate?.(6); } }
      if (!aids.hold || d.shift || d.on || d.tried === d.pts.length || !restsAt(d.pts, looks, { scale: s, beat: 80, ms: rests && d.kind === 'brush' ? 700 : 500 })) return; // (a shorter rest is a corner)
      d.tried = d.pts.length; const width = d.kind === 'brush' ? brushWidth : 0;
      const got = tidyLine(d.pts, { mode: 'exact', width, ...caught(), cap: width ? capOf() : 0 }); if (!got || (d.kind === 'pencil' && !got.closed && got.kind === 'line')) return;
      d.held = got; d.grip = d.pts[d.pts.length - 1]; d.first = got.figure; navigator.vibrate?.(10); showStroke(d);
    }, 80);
  };
  /** The shape as it is let go: caught once more by what is there, when it was sized or turned. */
  const heldAtEnd = (d) => { const width = d.kind === 'brush' ? brushWidth : 0; const got = d.turned ? figureLine(catchFigure(d.held.figure, { ...caught(), width, cap: width ? capOf() : 0, exact: true })) : d.held; return { straight: true, pts: withHandOf(got.pts, d.pts), tidy: got }; };
  /** Paint a stroke: on every side of the mirror, and in two steps when it was made tidy, so that Undo gives the hand's own line first. */
  const pressureOffered = useRef(false); const [lastLine, setLastLine] = useState(null); // the hand's last line, as long as "Keep as drawn" can put it back
  useEffect(() => { setLastLine(null); }, [current, tool]);
  const paintStrokes = (drawn, line) => {
    let d = drawn; let got = line; const sketch = hand?.kind === 'sketch'; const free = got.pts === d.pts || (!got.straight && !got.tidy && !got.on);
    const ringWidth = d.goOn || d.redo || !ringsClose(brushTip) ? 0 : brushWidth; // (a stroke that comes back to its beginning closes)
    // the hand's own line: its ends calmed, a corner where it rested (brushLine.js)
    if (free && d.kind === 'brush' && !d.flat) { const ready = readyStroke(got.pts, s, { pause: aids.pause !== false, size: ringWidth }); if (ready !== got.pts) got = { ...got, pts: ready }; }
    // the letter's other strokes: a brush that thins its joins is painted with them in view, and an end let go near one is carried onto it
    const around = g && !sketch && (minds(brushTip) || tab.brushSnap) ? strokesAround(g) : [];
    if (tab.brushSnap && around.length && !got.tidy && !axis) {
      const whole = got.pts === d.pts; const hit = snapEnd(d.pts, around, { reach: 10 / s });
      if (hit.snaps.some(q => q.moved)) { d = { ...d, pts: hit.pts }; got = { ...got, pts: whole ? hit.pts : snapEnd(got.pts, around, { reach: 10 / s }).pts }; onSay?.(tr(hit.snaps.length > 1 ? 'Both ends joined to strokes' : 'The end joined to a stroke')); }
    }
    const thin = minds(brushTip) && around.length > 0; const adding = !!tab.brushAdd && !sketch && own.length > 0;
    const steady = steadyOf(d); const tolerance = Math.max(1, Math.min(1.2 / s, brushWidth * 0.05));
    const make = (pts, straight, exact) => sidesOf(pts, d.pts, axis, 10 / s).map(l => strokePiece({ line: l.pts, raw: l.raw, size: brushWidth, brush: brushTip, steadyBy: straight ? 0 : steady, tolerance: exact ? 1 : tolerance, exact }));
    // in the place of a stroke that is there: the one gone on with from its end, or the one drawn again
    const old = d.redo || (d.goOn && d.pts.length > 1 ? d.goOn.item : null);
    if (old && !sketch) {
      const turn = lifts.begin(current); const straight = got.straight || !!got.tidy; const back = d.redo && d.pts.length < 2;
      loadPathOps().then(() => turn.land(() => {
        draftGoes(); if (back) return; if (stillHere()) setLastLine(null); // (what was drawn before is a part of it now: that alone is not to be put back)
        const made = d.redo ? (it) => drawnAgain(it, got.pts, { reach: (d.touch ? 24 : 14) / s, steadyBy: straight ? 0 : steady, tolerance, raw: d.pts }) : it => goOn(it, d.goOn.end, got.pts, { steadyBy: straight ? 0 : steady, raw: d.pts });
        apply(p => changePieces(p, [current], it => (it.id === old.id ? made(it) : it)), d.redo ? 'Drew a stroke again' : 'Went on with a stroke');
        if (d.redo && stillHere()) { setRedoing(null); setStrokePick(old.id); onTool?.('stroke'); }
      }), err => turn.land(() => { draftGoes(); tellFault(err); }));
      return;
    }
    // the stroke stays live: its line is kept beside the outline (live.js). The outline itself is made away from the page
    const twice = !!got.tidy && !sketch && !adding; // (a sketch keeps no strokes to change later: the tidy line is painted at once)
    const items = twice ? make(readyStroke(d.pts, s, { pause: aids.pause !== false, size: ringWidth }), false, false) : make(got.pts, got.straight || !!got.tidy, !!got.on || !!got.tidy);
    const tidied = twice ? make(got.pts, true, true) : []; // (the hand's own line first, the tidy one as a second step)
    const of = shapesOf(project); const turn = lifts.begin(current);
    Promise.all([Promise.all([...items, ...tidied].map(it => shapes.paint(it, of, { key: current, around: thin ? around : null }))), thin ? loadPathOps() : null]).then(([bands]) => turn.land(() => {
      rememberBrush(tabBrush.brush, brushWidth, project.upm); draftGoes();
      const first = items.map((it, i) => ({ it, band: bands[i] })).filter(x => x.band.length);
      if (!first.length) return;
      if (stillHere()) setPointSel(new Set()); // the shape chosen before is not what Scale and the like mean now
      const all = first.flatMap(x => x.band); const label = d.pts.length < 2 ? 'Made a dot' : 'Painted with the brush';
      if (!sketch && !d.flat && !adding) showRaw(drawn.pts, first[0].it, got, drawnSides(items, tidied, mirrorLine(drawn.pts, axis, { reach: 10 / s }).map(l => l.pts))); else if (stillHere()) setLastLine(null);
      // (the older strokes thin where the new one meets them: they were painted before it was there)
      const live = () => commitOutline(cs => [...cs, ...all], label, q => { const more = first.reduce((a, x) => addPiece(a, current, x.it, x.band), q); return thin ? rejoin(more, [current]) : more; });
      if (adding) {
        // "Paint to add": the stroke becomes one shape with the ink it touches (paintAdd.js, away from the page); in white it stays a stroke
        const asked = handNow().contours;
        return shapes.run('paintAdd', { contours: asked, stroke: all }, { key: current }).then((patch) => {
          if (patch.inside) { toast(tr('Already ink there'), { id: 'paint-add' }); return; }
          if (!patch.joined?.length) { live(); return; }
          commitOutline(cs => (cs.length === asked.length && sameOutline(cs, asked) ? applyErasePatch(cs, patch) : [...cs, ...all]), 'Painted onto the shape');
        }, (err) => { tellFault(err); });
      }
      live();
      if (twice) { apply(p => swapDrawn(p, current, all, first.map(x => x.it.id), tidied, bands.slice(items.length)), `Tidied: ${got.tidy.label}`); onSay?.(got.tidy.label); } else if (got.tidy) onSay?.(got.tidy.label); else if (got.on) onSay?.(lineNote(got));
    }), err => turn.land(() => { draftGoes(); tellFault(err); }));
  };
  /** What the hand really drew, shown for a moment under the line that was made of it, and kept: "Keep as drawn" puts it back. */
  const showRaw = (raw, item, got, sides) => {
    if (raw.length < 3) return; const far = changedBy(raw, got.tidy || got.straight ? got.pts : item.steady ? nibLine(item) : got.pts) * s; if (far < 1.6 || !stillHere()) { setLastLine(null); return; }
    setLastLine({ gid: current, sides, at: performance.now(), d: raw.map((p, i) => `${i ? 'L' : 'M'}${r(p.x * 10) / 10} ${r(p.y * 10) / 10}`).join('') });
  };
  const keepDrawn = () => {
    const l = lastLine; if (!l) return; setLastLine(null);
    if (l.pencil) { const was = tab.pencilTrue; pencilRefit(100); pencilRefitEnd(); setTab({ pencilTrue: was }); return; } // (the next line is fitted as before)
    restroke((x) => { const side = l.sides.find(q => q.ids.includes(x.id)); return side ? { ...x, line: strokePiece({ line: side.raw, raw: side.raw, size: x.size, brush: x.brush }).line, raw: undefined, steady: undefined, bends: undefined, curled: undefined } : x; }, 'Kept the line as drawn');
  };
  /** The brush as wide as the stems the font has most of; again for the next width. */
  const usualStem = () => {
    const widths = [...commonStems(project).x].sort((a, b) => b.n - a.n).map(q => q.w); if (!widths.length) { toast(tr('No upright stems yet. Draw a letter with one first.'), { id: 'stems-none' }); return; }
    setTab({ brush: widths[(widths.indexOf(brushWidth) + 1) % widths.length] });
  };
  const lastStroke = () => (g ? strokesOf(g).pop()?.item || null : null);
  const lastLive = useMemo(() => (tool === 'brush' && mode === 'draw' && g?.meta?.live?.length ? lastStroke() : null), [tool, mode, g]); // eslint-disable-line react-hooks/exhaustive-deps -- (the stroke painted last, while it can still be changed)

  /** Take a changed stem over; the white beside the letter stays unless switched off. */
  const commitStem = (next, label, inside, opts = {}) => {
    setDraft(null);
    if (!g || next === g.contours) return;
    const was = exactBounds(g.contours); const now = exactBounds(next);
    const keep = tab.stemKeep !== false && was && now && r(now.xMax - now.xMin) !== r(was.xMax - was.xMin); // moving the whole drawing is just that
    const dx = keep ? r(was.xMin - now.xMin) : 0; const grow = keep ? r((now.xMax - now.xMin) - (was.xMax - was.xMin)) : 0;
    const moved = dx ? next.map(c => c.map(p => ({ ...p, x: p.x + dx }))) : next;
    if (!plain) { // (a stem's edges stay where they stand in the list: each layer takes its own)
      const lists = spreadOutline(g, g.contours, moved, hand?.id); if (!lists.size || refuse(closedAmong(g, [...lists.keys()]))) return;
      applyTo((p) => { const q = editLayers(p, current, lists, { master }); const wide = (v) => setSpacing(v, current, { advance: v.glyphs[current].advance + grow }); return !grow || q === p ? q : master ? editMaster(q, master, wide).project : wide(q); }, stepName(label), opts);
      if (inside) setStemPick({ x: inside.x + dx, y: inside.y });
      return;
    }
    if (refuse()) return;
    apply((p) => { const q = setOutline(p, current, { contours: moved }); return grow ? setSpacing(q, current, { advance: p.glyphs[current].advance + grow }) : q; }, label, opts);
    if (inside) setStemPick({ x: inside.x + dx, y: inside.y });
  };
  const middleOf = (st, dLo = 0, dHi = 0) => { const m = (st.lo + dLo + st.hi + dHi) / 2; return st.axis === 'x' ? { x: m, y: st.at } : { x: st.at, y: m }; };
  const widenStem = (w, label = `Stem ${r(w)}`, opts = {}) => { if (pickedStem) commitStem(setStemWidth(stemLines, pickedStem, w, tab.stemFrom || 'centre'), label, middleOf(pickedStem), opts); };
  /** The other stems of the letter get the thickness of the one in hand. */
  const evenOthers = () => { if (!pickedStem) return; const got = evenStems(stemLines, pickedStem, r(pickedStem.width), tab.stemFrom || 'centre'); if (!got.n) { toast(tr('The other stems are as thick as this one already, or too different to be meant.'), { id: 'stems' }); return; } commitStem(got.contours, got.n === 1 ? 'One more stem as thick' : `${got.n} more stems as thick`, middleOf(pickedStem)); };

  // what the Rotate, the Scale and the Mesh tool do by a button (ToolMore.jsx)
  const chosenHere = () => (pointSel.size ? movingSet(contours, pointSel) : keysIn(contours, pick));
  /** The place the Rotate and the Scale tool turn and size about: one of nine of the box of what is chosen. */
  const aboutAt = (b) => { const o = aboutOf(tab); return { x: o[1] === 'l' ? b.xMin : o[1] === 'r' ? b.xMax : (b.xMin + b.xMax) / 2, y: o[0] === 't' ? b.yMax : o[0] === 'b' ? b.yMin : (b.yMin + b.yMax) / 2 }; };
  const byButton = (turn, size, label) => {
    const keys = chosenHere(); const b = boundsOfKeys(contours, pointSel.size ? pointSel : keys); if (!b || refuse()) return; const o = aboutAt(b); const m = makeMatrix({ rotate: turn, sx: size, sy: size, ox: o.x, oy: o.y }); const next = transformPoints(contours, keys, m); const live = wholeStrokes(keys);
    if (live.ids.size) commitSized(next, live, m, turn, label); else commitOutline(next, label);
  };
  const copyRound = (n) => {
    const b = boundsOfKeys(contours, pointSel.size ? pointSel : chosenHere()); if (!b || refuse()) return; const o = aboutAt(b); const which = contours.map((_, i) => i).filter(i => (pointSel.size ? contours[i].some((_, k) => pointSel.has(keyOf(i, k))) : inSet(pick, i)));
    commitOutline((cs) => copiesRound(cs, which.map(i => cs.indexOf(contours[i])).filter(i => i >= 0), { count: n, x: o.x, y: o.y }), `Made ${n - 1} copies all round`);
  };
  // a ready bend is made from the drawing before the last one, so its strength can be changed and another tried in its place
  const bentFrom = useRef(null);
  const readyBend = tool === 'warp' && bentFrom.current?.gid === current && bentFrom.current.out && g && sameOutline(bentFrom.current.out, g.contours) ? bentFrom.current : null;
  const bendBy = (kind, amount, done) => {
    if (done && readyBend?.kind === kind && readyBend.amount === amount) { setDraft(null); return; }
    const from = readyBend || { base: g.contours, keys: bendKeys(g.contours, pointSel) }; const box = bendBox(from.base, from.keys || (pick ? keysIn(from.base, pick) : null)); if (!box) return;
    const next = bendShape(from.base, from.keys || (pick ? keysIn(from.base, pick) : null), box, kind, amount);
    if (!done) { setDraft(next); return; }
    bentFrom.current = { gid: current, base: from.base, keys: from.keys, kind, amount, out: next }; if (next.some((c, i) => c.length !== g.contours[i]?.length)) setPointSel(new Set());
    commitOutline(next, amount ? 'Bent the shape' : 'Took the bend away');
  };

  /** Where the nib ladder stands: at the margin, or where it was dragged to. */
  const ladderHome = (v) => (Number.isFinite(v.ladderX) ? { x: v.ladderX, y: v.ladderY || 0 } : { x: -v.nib * 2.5, y: 0 });
  const onLadder = (L) => { if (mode !== 'draw' || !act || !display.writing?.on || !['points', 'select', 'hand', 'measure'].includes(tool)) return null; const v = guidesOf(display.writing, project.upm); if (!v.ladder) return null; const at = ladderHome(v); const pad = (L.touch ? 10 : 2) / s; return L.gx >= at.x - pad && L.gx <= at.x + 2 * v.nib + pad && L.gy >= at.y - v.down * v.nib - pad && L.gy <= at.y + v.up * v.nib + pad ? { v, at } : null; };
  const onDown = (e) => {
    // the button on the side of a pen, with the job it was given (the menu comes by itself, from the browser)
    if (e.pointerType === 'pen' && (e.button === 2 || (e.buttons & 2)) && hands.barrel !== 'menu') {
      if (hands.barrel === 'undo') { history?.onUndo(); return; }
      if (hands.barrel === 'move') { startPan(e); return; }
      if (mode === 'draw' && g && act && !g.components?.length && !refuse()) { svgRef.current.setPointerCapture?.(e.pointerId); beginStroke('eraser', local(e), e); }
      return;
    }
    if (e.button === 1 || (e.button === 0 && (tool === 'hand' || e.spaceHand))) { startPan(e); return; }
    // the other end of a stylus rubs out, whatever tool is in hand, for this one stroke
    if (e.pointerType === 'pen' && (e.button === 5 || (e.buttons & 32)) && mode === 'draw' && g && act && !g.components?.length) { if (refuse()) return; svgRef.current.setPointerCapture?.(e.pointerId); beginStroke('eraser', local(e), e); return; }
    if (e.button !== 0) return;
    const L = local(e);
    svgRef.current.setPointerCapture?.(e.pointerId);
    const hitIdx = itemAt(L.wx, L.wy);

    if (mode === 'space') {
      if (hitIdx < 0) return;
      const it = layout[hitIdx];
      const fx = (L.wx - it.x) / Math.max(1, it.advance);
      const side = e.altKey ? 'm' : fx < 0.33 ? 'l' : fx > 0.67 ? 'r' : 'm';
      selectItem(hitIdx);
      drag.current = { kind: 'space', gid: it.gid, side, x0: L.wx };
      return;
    }
    if (mode === 'kern') {
      if (hitIdx <= 0) { if (hitIdx === 0) selectItem(0); return; }
      selectItem(hitIdx);
      if (layout[hitIdx - 1].line !== layout[hitIdx].line) return;
      drag.current = { kind: 'kern', idx: hitIdx, x0: L.wx };
      return;
    }

    // Draw mode
    if (tool === 'zoom') {
      const k = e.altKey ? 1 / 1.6 : 1.6;
      setView(v => zoomAt(v, v.s * k, L.sx - T.pad.x, L.sy - T.pad.y));
      return;
    }
    // a click on another glyph in the line makes it current (except while drawing with the pen)
    if (hitIdx >= 0 && hitIdx !== activeIdx && !(tool === 'pen' && pen)) {
      const hitPoint = pointHit(L, HIT); // (a finger on the next letter means that letter)
      if (!hitPoint) { selectItem(hitIdx); return; }
    }
    if (current === null || !g) return;
    if (!act) { toast(tr('“{n}” is not in this text, so it can’t be drawn on here. Pick a letter of the text, or put /? in it.', { n: g.name }), { id: 'not-here' }); return; }
    // the nib ladder: taken along over the drawing, to count with
    { const lad = tool === 'hand' ? null : onLadder(L); if (lad && !pointAt(L)) { drag.current = { kind: 'ladder', start: L, at: lad.at, v: lad.v }; return; } }
    // guides: drag one to move it; drop it on a ruler to remove it
    if (['select', 'points', 'image', 'anchor'].includes(tool) && act) {
      const gh = guideAt(L);
      const over = gh && (L.touch || tool === 'select' || tool === 'points') && (pointAt(L) || !['rotate', null].includes(boxHit(L))); // (a point, or a handle of the box, that stands on a guide goes before it)
      if (gh && !over) { drag.current = { kind: 'guide', ...gh }; setGuideDraft(gh); return; }
    }
    // anchors: drag to move, Alt-click (anchor tool) to remove, click (anchor tool) to add
    if (act && ['select', 'points', 'anchor'].includes(tool)) {
      let an = anchorAt(L); if (an && tool === 'select' && (boxHit(L) || pointHit(L, HIT) || shapeAt(masked(contours, pick), L.gx, L.gy).length)) an = null;
      const pt = tool !== 'anchor' && an && pointHit(L); if (pt && pt.d < farFrom(L)(an)) an = null;
      if (an?.id === 'curs' && e.altKey) { apply((p) => moveEnd(p, current, an.role, null), `Put the ${an.role} back`); return; }
      if (an && tool === 'anchor' && e.altKey) { apply((p) => setAnchors(p, an.id, an.role, [[g.name, null]]), `Removed the ${an.name} anchor`); return; }
      if (an) { drag.current = { kind: 'anchor', an }; setAnchorDraft(an); return; }
      if (tool === 'anchor') {
        const m = cloud.findLast(x => shapeAt(resolveContours(project, x.gid), L.gx - x.dx, L.gy - x.dy).length); // a pale mark: taken hold of, its anchor goes along
        if (m) { drag.current = { kind: 'anchor', an: m.a, off: [m.a.x - L.gx, m.a.y - L.gy] }; setAnchorDraft(m.a); return; }
        addAnchorAt(snapPoint(L.gx, L.gy)); return;
      }
    }
    // the selection's box: its handles resize, just outside a corner turns
    if (tool === 'select' && selBox) {
      const h = boxHit(L);
      if (h) { drag.current = { kind: h === 'rotate' ? 'turn' : 'resize', handle: h, start: L, base: contours, keys: movingSet(contours, pointSel), box: selBox }; return; }
    }
    // the picture to trace: drag to move it, its corners to resize it
    if (tool === 'image') {
      if (!img && pic) {
        toast((tt) => (
          <span className="flex items-center gap-3">
            {tr('The picture of this letter is hidden.')}
            <button type="button" className="font-semibold text-brand-600 dark:text-brand-400 hover:underline" onClick={() => { toast.dismiss(tt.id); applyTo((p) => onGlyph(p, current, x => setLayer(x, pic.id, { hide: false })), 'Showed the picture'); }}>{tr('Show it')}</button>
          </span>
        ), { id: 'img-hidden' });
        return;
      }
      if (!img) { onPlaceImage?.(); return; }
      const corner = imageCorner(L);
      const inside = L.gx >= img.x && L.gx <= img.x + img.w && L.gy <= img.y && L.gy >= img.y - img.h;
      if (img.lock) { if (inside) toast(tr('The picture is locked. Unlock it in Layers to move it.'), { id: 'img-lock' }); return; }
      if (corner || inside) { drag.current = { kind: 'image', corner, start: L, base: img }; setImgDraft(img); }
      return;
    }
    if (tool === 'ruler') { rulerDown(L); return; }
    if (g.components?.length && !['select', 'points'].includes(tool)) { toast((t) => <span className="flex items-center gap-3"><span>{tr('This glyph is built from parts. Decompose it first (Glyph menu) to draw on it.')}</span><button type="button" className="shrink-0 h-8 px-2.5 rounded-md border border-current text-xs font-semibold" onClick={() => { toast.dismiss(t.id); setPointSel(new Set()); apply(p => setMeta(setOutline(p, current, { contours: [], components: [] }), [current], { live: undefined, built: undefined }), `Cleared the parts of ${g.name}`); }}>{tr('Draw my own')}</button></span>, { id: 'composite', duration: 8000 }); return; }

    if (DRAWS.includes(tool) && refuse()) return;
    if (hand?.kind === 'sketch' && INK_ONLY.includes(tool)) { toast(tr('This tool works in a drawing layer. Pick one in Layers.'), { id: 'layer-closed' }); return; }
    const held = tool === 'pen' && (e.ctrlKey || e.metaKey); // Ctrl: change points for a moment
    if (tool === 'select' || tool === 'points' || held) {
      const key = pointAt(L);
      if (key) {
        let sel = pointSel;
        if (e.shiftKey) { sel = new Set(pointSel); if (sel.has(key)) sel.delete(key); else sel.add(key); }
        else if (!pointSel.has(key)) sel = new Set([key]);
        setPointSel(sel);
        // Alt on a point of the curve (or "Slide along the curve" chosen for it): it slides along its own curve
        const [kc, kp] = parseKey(key); const sliding = tool === 'points' && (e.altKey || slideArm.current === key) && g.contours[kc]?.[kp]?.on && cubicOnly(g.contours[kc]);
        slideArm.current = null;
        if (sliding) { setPointSel(new Set([key])); drag.current = { kind: 'slide', start: L, ci: kc, pi: kp, base: g.contours, key }; return; }
        const moving = e.altKey ? new Set([...sel].filter(k => !g.contours[parseKey(k)[0]]?.[parseKey(k)[1]]?.on)) : movingSet(contours, sel);
        drag.current = { kind: 'points', start: L, keys: moving, base: contours, anchor: g.contours[parseKey(key)[0]][parseKey(key)[1]] };
        return;
      }
      // the line between the two handles of a chosen curve: pulled, the curve gets rounder or squarer
      const line = tool === 'points' && !e.shiftKey ? nearestOf(tensions.map(l => ({ ...l, x: l.mid.x, y: l.mid.y })), farFrom(L), reachOf(L, 8)) : null;
      if (line) { drag.current = { kind: 'tension', start: L, line, base: g.contours }; return; }
      // on the outline: Select picks the whole contour, Points the segment's two ends
      const near = contours.length ? nearestSegment(masked(contours, toolSet), L.gx, L.gy) : null;
      // Contour: a curve is bent by a drag on the curve itself; Alt pulls a curve out of a straight stretch (a click with Alt: as it was, the stretch gets handles)
      const bend = tool === 'points' && near && near.dist * s <= HIT && !e.shiftKey && (near.seg.kind !== 'line' || e.altKey) ? nearestOnOutline(g.contours, { x: L.gx, y: L.gy }, HIT / s + 1, new Set([near.ci])) : null;
      if (bend && (e.ctrlKey || e.metaKey) && near.seg.kind !== 'line') {
        const of = tensionLines(g.contours, new Set([keyOf(bend.ci, bend.i), keyOf(bend.ci, (bend.i + 1) % g.contours[bend.ci].length)]), { most: 9 }).find(q => q.ci === bend.ci && q.i === bend.i); setPointSel(new Set(near.seg.pts.filter((_, k) => k === 0 || k === near.seg.pts.length - 1).map(pi => keyOf(near.ci, pi))));
        if (of) { drag.current = { kind: 'tension', start: L, line: of, base: g.contours }; return; }
      }
      if (bend) {
        const ends = new Set([near.seg.pts[0], near.seg.pts[near.seg.pts.length - 1]].map(pi => keyOf(near.ci, pi))); setPointSel(ends);
        drag.current = { kind: 'curve', start: L, ...bend, base: g.contours, near: near.seg.kind === 'line' ? near : null }; return;
      }
      if (near && near.dist * s <= HIT && e.altKey && tool === 'points' && near.seg.kind === 'line') { bendSegment(near); return; }
      if (near && near.dist * s <= HIT) {
        const raw = contours[near.ci];
        const sameShape = explicitImplied(raw).length === raw.length;
        let keys;
        if (tool === 'select' || !sameShape) keys = new Set(raw.map((_, pi) => keyOf(near.ci, pi)));
        else keys = new Set([near.seg.pts[0], near.seg.pts[near.seg.pts.length - 1]].map(pi => keyOf(near.ci, pi)));
        const sel = e.shiftKey ? new Set([...pointSel, ...keys]) : keys;
        setPointSel(sel);
        drag.current = { kind: 'points', start: L, keys: tool === 'select' ? sel : movingSet(contours, sel), base: contours };
        return;
      }
      // Element: anywhere in the ink takes hold of the shape, holes and all
      const shape = tool === 'select' && !e.altKey ? shapeAt(masked(contours, pick), L.gx, L.gy) : [];
      if (shape.length) {
        const keys = shape.flatMap(ci => contours[ci].map((_, pi) => keyOf(ci, pi)));
        const held2 = keys.every(k => pointSel.has(k));
        const sel = e.shiftKey ? new Set(held2 ? [...pointSel].filter(k => !keys.includes(k)) : [...pointSel, ...keys]) : held2 ? pointSel : new Set(keys);
        setPointSel(sel);
        drag.current = { kind: 'points', start: L, keys: sel, base: contours };
        return;
      }
      if (e.altKey) { drag.current = { kind: 'lasso', add: e.shiftKey, prev: pointSel, pts: [{ x: L.sx, y: L.sy }] }; setLasso([...drag.current.pts]); return; }
      drag.current = { kind: 'marquee', start: L, add: e.shiftKey, prev: pointSel };
      setMarquee({ x0: L.px, y0: L.py, x1: L.px, y1: L.py });
      return;
    }
    if (tool === 'pen') { penDown(e, L); return; }
    if (tool === 'stem') {
      // the edges of the picked stroke are caught a little outside it too
      const v = pickedStem && (pickedStem.axis === 'x' ? L.gx : L.gy); const across = pickedStem && (pickedStem.axis === 'x' ? L.gy : L.gx);
      const near = pickedStem && Math.abs(across - pickedStem.at) * s < 60 && Math.min(Math.abs(v - pickedStem.lo), Math.abs(v - pickedStem.hi)) * s < reachOf(L, 6, 16);
      const st = near ? pickedStem : stemNear(stemLines, L.gx, L.gy, reachOf(L, 6, 16) / s);
      if (!st) { setStemPick(null); return; }
      const at = st.axis === 'x' ? L.gx : L.gy; const edge = Math.min(st.width * 0.3, 14 / s);
      const part = Math.abs(at - st.lo) <= edge ? 'lo' : Math.abs(at - st.hi) <= edge ? 'hi' : 'move';
      setStemPick(middleOf(st));
      drag.current = { kind: 'stem', st, part, at, base: stemLines };
      return;
    }
    if (tool === 'rect' || tool === 'ellipse' || tool === 'polygon') {
      // a handle of the shape in hand: its size, its corner radius, its turn
      const grip = pickedShape && nearestOf(gripsOf(pickedShape.recipe), farFrom(L), reachOf(L, 9, 20));
      if (grip) { drag.current = { kind: 'shapeedit', start: L, id: grip.id, item: pickedShape.id, base: pickedShape.recipe, g }; shapeEdit.set(pickedShape.recipe); return; }
      drag.current = { kind: 'shape', a: snapPoint(L.gx, L.gy) }; setShape({ kind: tool === 'polygon' ? formOf(tab) : tool, a: drag.current.a, b: drag.current.a }); return;
    }
    if (EXTRA.includes(tool)) { if (extraHand.current?.down(L, e)) drag.current = { kind: 'extra' }; return; }
    if (tool === 'rotate' || tool === 'scale') {
      // one point has no size: its whole contour is meant
      const some = pointSel.size ? boundsOfKeys(contours, pointSel) : null;
      const flat = some && some.xMax - some.xMin < 1 && some.yMax - some.yMin < 1;
      const cis = flat ? new Set([...pointSel].map(k => parseKey(k)[0])) : null;
      const keys = !pointSel.size ? keysIn(contours, pick) : flat ? new Set([...allKeys(contours)].filter(k => cis.has(parseKey(k)[0]))) : pointSel;
      if (flat) setPointSel(keys);
      const b = boundsOfKeys(contours, keys);
      if (!b) return;
      drag.current = { kind: tool === 'rotate' ? 'turn' : 'scale', start: L, base: contours, keys: movingSet(contours, keys), box: b, about: aboutAt(b) }; // (the handles of the chosen points go along)
      return;
    }
    // Ctrl and a drag up or down: a wider or a thinner tip
    if ((tool === 'brush' || tool === 'eraser') && (e.ctrlKey || e.metaKey) && !redoItem) { drag.current = { kind: 'tipsize', start: L, of: tool, size: tool === 'brush' ? brushWidth : rubWide, back: tool === 'brush' ? { brush: tab.brush } : { eraser: tab.eraser, eraserPx: tab.eraserPx } }; return; }
    if (tool === 'brush' && again) { const it = lastStroke(); if (it) { drag.current = { kind: 'again', it: strokeAgain(it, L.gx, L.gy) }; setBent(drag.current.it); return; } setAgain(false); }
    if (tool === 'brush') { beginStroke('brush', L, e); return; }
    if (tool === 'stroke') {
      const far = farFrom(L); const showOn = tab.strokeShow || 'both'; const knots = picked && showOn !== 'nib' ? strokeKnots(picked) : []; const knot = nearestOf(knots, far, reachOf(L, 9)); const k = knots.indexOf(knot);
      // the ends of a node's bar make the stroke thicker or thinner there; of a bar's end and a dot the nearer is meant
      const marks = picked && showOn !== 'dots' ? widthMarks(picked) : []; const h = nearestOf(marks.flatMap(m => handlesOf(m, HANDLE_OFF / s)), far, reachOf(L, 9));
      const rub = tab.strokeDo === 'thick' || tab.strokeDo === 'thin';
      if (rub) {
        const it = strokeAt(L); setStrokePick(it?.id || null); if (!it) return;
        if (!takesWidths(it)) { toast(tr('A stroke of this brush keeps one width. Give the stroke another brush first.'), { id: 'rub' }); return; }
        drag.current = { kind: 'rub', item: it, path: [{ x: L.gx, y: L.gy }], thin: (tab.strokeDo === 'thin') !== e.altKey }; return;
      }
      const dotAt = !rub && nodePick?.id === picked?.id ? knots.findIndex(q => q.i === nodePick.i) : -1; const curl = dotAt >= 0 ? nearestOf(curlHandles(picked, knots, dotAt), far, reachOf(L, 9)) : null;
      if (curl && (!knot || far(curl) < far(knot)) && (!h || far(curl) <= far(h))) { drag.current = { kind: 'curl', side: curl.side, k: dotAt, knots, item: picked, start: L, off: [curl.x - L.gx, curl.y - L.gy] }; return; }
      if (h && (!knot || far(h) < far(knot))) { drag.current = { kind: 'width', h, marks, item: picked, start: L }; return; }
      if (k >= 0) { drag.current = { kind: 'bend', k, knots, item: picked, start: L }; return; }
      const hit = strokeAt(L); setStrokePick(hit?.id || null);
      if (hit) drag.current = { kind: 'bend', k: -1, item: hit, start: L };
      return;
    }
    if (tool === 'knife' || tool === 'measure') { const a = { x: L.gx, y: L.gy }; drag.current = { kind: tool, a }; setLine({ a, b: a }); return; }
    if (tool === 'pencil' || tool === 'eraser') { beginStroke(tool, L, e); return; }
    if (tool === 'rapid') {
      const pt = snapPoint(L.gx, L.gy);
      if (rapid?.length >= 3 && Math.hypot(rapid[0].x - pt.x, rapid[0].y - pt.y) * s < reachOf(L, 9)) { closeRapid(rapid); return; }
      const last = rapid?.[rapid.length - 1];
      // a finger has no Alt: a second tap on the point just set makes it smooth, and a third a corner again
      if (last && L.touch && Math.hypot(last.x - pt.x, last.y - pt.y) * s < reachOf(L, 9)) { tapped.current = performance.now(); setRapid([...rapid.slice(0, -1), { ...last, smooth: !last.smooth }]); return; }
      if (last && Math.hypot(last.x - pt.x, last.y - pt.y) * s < 5) return; // the second click of a double click
      setRapid([...(rapid || []), { x: pt.x, y: pt.y, smooth: (e.altKey || e.shiftKey) !== !!tab.rapidSmooth }]);
      return;
    }
    if (tool === 'warp' && warpBox) {
      const nodes = meshNodes(warpBox);
      const ni = nodes.indexOf(nearestOf(meshStands(warpBox, phone || coarse ? 26 / s : 0).map(i => nodes[i]), farFrom(L), reachOf(L, 9)));
      if (ni >= 0) { drag.current = { kind: 'warp', ni, nodes, start: L, base: contours }; setWarpNodes(nodes); }
    }
  };

  // Rulers tool: a handle of the ruler in hand, then the edge of any; on the outline it chooses the contour to make one from
  const rulerDown = (L) => {
    const it = ruler && !ruler.hide ? ruler : null; const h = it && nearestOf(rulerHandles(it), farFrom(L), reachOf(L, 9, 22));
    if (h) { drag.current = { kind: 'ruler', base: it, handle: h.id, start: L }; return; }
    const hit = it && !it.lock && farFrom(L)(it) <= reachOf(L, 8, 18) ? it : nearestEdge(rulers, { x: L.gx, y: L.gy }, reachOf(L, 9, 22) / s)?.ruler || null;
    setRulerPick(hit?.id || null);
    if (hit) { drag.current = { kind: 'ruler', base: hit, start: L }; return; }
    const near = contours.length ? nearestSegment(masked(contours, pick), L.gx, L.gy) : null;
    if (near && near.dist * s <= reachOf(L, HIT, 14)) setPointSel(new Set(contours[near.ci].map((_, pi) => keyOf(near.ci, pi))));
  };
  const rulerDone = () => { const to = rulerDraftNow.current; setRulerDraft(null); if (to) saveRulers(laid.map(q => (q.id === to.id ? to : q)), 'Moved a ruler'); };
  /** A ruler from what is chosen in the letter: a contour, or the line of the stroke in hand. */
  const takenRuler = () => {
    const ci = pointSel.size ? parseKey([...pointSel][0])[0] : -1; if (contours[ci]) return rulerFromContour(contours[ci]);
    const it = lastStroke(); return it ? rulerFromLine(openLine(it.line)) : rulerFromContour(contours[contours.length - 1]);
  };

  const setSides = (v) => apply((p) => typedSides(p, current, v), `Spacing of ${g.name}`);
  /** Lay a ruler in one action, with the tool in hand kept: on a line of the font, upright through the letter, or along the stroke painted last. */
  const layList = layChoices({ headline: lines.find(l => l.headline)?.y, xHeight: project.os2.sxHeight, capHeight: project.os2.sCapHeight, stroke: !!g?.meta?.live?.length, own: hasCaps(project) ? null : scriptLines(project).filter(l => l.id !== 'base' && l.y !== 0).slice(0, 3) });
  // a line drawn along a ruler has the pen's middle on it: for its outer side to meet the line of the font the ruler lies half the bar's thickness inside
  const inward = (id) => { if (aids.side === 'outside' || tool === 'pencil') return 0; const tip = tipRing(brushTip, brushWidth, null).flat(); if (!tip.length) return 0; const half = (Math.max(...tip.map(q => q.y)) - Math.min(...tip.map(q => q.y))) / 2; return id === 'baseline' ? r(half) : -r(half); };
  const layRuler = (id) => {
    const wide = shownWidth ?? g?.advance ?? project.upm / 2; const box = { x0: 0, x1: wide, y0: project.hhea.descender, y1: project.hhea.ascender }; const last = id === 'stroke' ? lastStroke() : null;
    const y = { headline: lines.find(l => l.headline)?.y, xheight: project.os2.sxHeight, baseline: 0, cap: project.os2.sCapHeight }[id] ?? (String(id).startsWith('y:') ? Number(id.slice(2)) : undefined);
    const made = id === 'stroke' ? (last ? rulerFromLine(openLine(last.line)) : null) : id === 'upright' ? laidRuler({ x: r(wide / 2) }, box, project.upm) : Number.isFinite(y) ? laidRuler({ y: y + inward(id) }, box, project.upm) : null;
    if (!made) return;
    const same = id === 'stroke' ? null : laid.find(q => q.shape === 'straight' && q.x === made.x && q.y === made.y && q.turn === made.turn);
    if (same) { setRulerPick(same.id); if (!aids.rulers) onAids({ rulers: true }); toast(tr('A ruler lies there already.'), { id: 'ruler-laid' }); return; }
    saveRulers([...laid, made], 'Laid a ruler', false, Number.isFinite(y)); setRulerPick(made.id); if (!aids.rulers) onAids({ rulers: true }); // (on a line of the font: for every letter)
    toast(tr(tool === 'ruler' ? 'The ruler is laid.' : noKeys() ? 'The ruler is laid: draw along it. The Rulers tool moves it.' : keyText('The ruler is laid: draw along it. The Rulers tool (E) moves it.')), { id: 'ruler-laid' });
  };

  const startPan = (e) => {
    svgRef.current.setPointerCapture?.(e.pointerId);
    drag.current = { kind: 'pan', x: e.clientX, y: e.clientY, v: viewNow() };
  };

  /** The page goes round the middle of the window with the hand (the 4 held). */
  const [turnShown] = useState(() => liveStore(null)); // the turn meanwhile, for the button that says it
  const spinHeld = useRef(false); const [spinning, setSpinning] = useState(false); const holdSpin = (on) => { if (spinHeld.current !== on) { spinHeld.current = on; setSpinning(on); } };
  useEffect(() => { const off = () => holdSpin(false); window.addEventListener('blur', off); return () => window.removeEventListener('blur', off); }, []);
  const startSpin = (e) => { svgRef.current.setPointerCapture?.(e.pointerId); const b = wrapRef.current.getBoundingClientRect(); drag.current = { kind: 'spin', at: { x: e.clientX - b.left, y: e.clientY - b.top }, v: viewNow() }; };

  // One pointer draws at a time: a palm, or a second finger, does not run into its stroke. Two
  // fingers move and zoom the page, and take back what the first had begun. A stylus goes before any
  // touch: the hand rests on the screen first and draws nothing until it is lifted
  const touches = useRef(new Map()); const pinch = useRef(null); const palmMark = useRef(null); const historyNow = useRef(null); useEffect(() => { historyNow.current = history; }); const before = useRef(null); const stylus = useRef(null); const palms = useRef(new Set());
  /** Drop a drag half-way, leaving everything as it was. */
  const cancelDrag = () => {
    strokeOn.set(false);
    const d = drag.current; drag.current = null; stopHold(); if (d?.kind === 'extra') extraHand.current?.cancel();
    shapeEdit.set(null);
    [setRulerDraft, setSnapGuide, setDraft, setSpaceDraft, setKernDraft, setMarquee, setShape, setWarpNodes, setImgDraft, setGuideDraft, setAnchorDraft, setLadderDraft, setLasso].forEach(clear => clear(null));
    ink.set({ stroke: null, mark: null }); says.set(null); closing.set(null); going.set(null); edge.set(null);
    if (d?.kind === 'knife' || d?.kind === 'measure') setLine(null);
    if (d?.kind === 'bend' || d?.kind === 'again' || d?.kind === 'width' || d?.kind === 'rub' || d?.kind === 'curl') setBent(null);
    if (d?.kind === 'stem') setStemPick(middleOf(d.st));
    const was = before.current; before.current = null;
    if (was && was.gid === current) { setPen(was.pen); setRapid(was.rapid); if (d?.kind === 'pen' || d?.kind === 'knot') setPointSel(was.sel); }
    if (d?.back) setTab(d.back); // (the width the tip had)
    lifts.go(); // (what was let go before it and waited for its end)
  };
  /** Esc in the middle of a drag: it is dropped, and nothing else happens. False when none is under way (or it only moves the page). */
  const dropDrag = () => { if (!drag.current || ['pan', 'spin'].includes(drag.current.kind)) return false; cancelDrag(); if (keyAtNow.current?.down) putKeyAt({ ...keyAtNow.current, down: false }); tellGesture(); return true; };
  const fingers = () => {
    const rect = wrapRef.current.getBoundingClientRect(); const [a, b] = [...touches.current.values()];
    return { x: (a.x + b.x) / 2 - rect.left, y: (a.y + b.y) / 2 - rect.top, far: Math.max(10, Math.hypot(a.x - b.x, a.y - b.y)), angle: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI };
  };
  // which touches are meant (touchGuard.js)
  const guard = useRef(newGuard()); const told1 = useRef(false); const told2 = useRef(false); const told3 = useRef(false);
  const touchOf = (e) => ({ id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, type: e.pointerType || 'mouse', size: Math.max(e.width || 0, e.height || 0) });
  const twoPlaces = () => [...touches.current.values()].slice(0, 2).map((q) => { const at = local({ clientX: q.x, clientY: q.y }); return { x: at.gx, y: at.gy }; });
  // A finger held still asks for the menu of what lies under it. Not every browser says so by itself (a phone's long press
  // is its own affair), so the canvas counts the time: 600 ms without a move of more than 8 px, one finger, nothing being drawn
  const still = useRef({}); const stillGoes = () => { clearTimeout(still.current.timer); still.current = {}; };
  useEffect(() => stillGoes, []);
  // Several fingers tapped at once: two take a step back, three make it again (touchGuard.js). A second finger held while the first
  // drags is what Shift is to a mouse: straight, level, a square (`d.two`)
  const taps = useRef(null); const penLeft1 = useRef(-1e4); const lastMove = useRef(null);
  const straight2 = (d) => !!d && (!!d.two || performance.now() - (d.twoOff ?? -1e4) < 250); // (fingers lifted together come up one after the other: what was straight stays so)
  const held2 = (e) => (straight2(drag.current) && !e.shiftKey ? Object.create(e, { shiftKey: { value: true } }) : e);
  const heldAgain = () => { const d = drag.current; if (!d) return; if (d.kind === 'brush') { d.shift = straight2(d); showStroke(d); ink.paint(); } else if (!STROKES.includes(d.kind) && lastMove.current) moves.ask(held2(lastMove.current)); };
  const tapped2 = (n) => {
    if (!hands.taps || !history) return; const can = n === 2 ? history.undo : n === 3 ? history.redo : null; if (can === null) return;
    if (!can) { toast(tr(n === 2 ? 'Nothing to undo' : 'Nothing to redo'), { id: 'finger-tap', duration: 1500, style: PASSING }); return; }
    navigator.vibrate?.(8); toast.dismiss('finger-taps'); toast(`${tr(n === 2 ? 'Undone' : 'Redone')}: ${can}`, { id: 'finger-tap', duration: 1500, style: PASSING }); if (n === 2) history.onUndo(); else history.onRedo();
  };
  // while a pen writes, the hand that rests on a bar or a panel presses nothing there
  useEffect(() => {
    if (!active) return undefined;
    const rest = (e) => { if (e.pointerType !== 'touch' || (stylus.current === null && performance.now() - penLeft1.current > 400) || svgRef.current?.contains(e.target)) return; e.preventDefault(); e.stopImmediatePropagation(); };
    const kinds = ['pointerdown', 'pointerup', 'click']; kinds.forEach(k => window.addEventListener(k, rest, true)); return () => kinds.forEach(k => window.removeEventListener(k, rest, true));
  }, [active]);
  const pointerDown = (e) => {
    stillGoes(); if (e.pointerType === 'touch' && stylus.current === null) { const was = taps.current; taps.current = tapDown(was && Object.keys(was.down).length ? was : null, touchOf(e)); }
    if (e.pointerType === 'touch' && e.isPrimary !== false && mode === 'draw' && MENU_BY_HOLD.includes(tool) && !pen) {
      const at = { x: e.clientX, y: e.clientY, id: e.pointerId };
      still.current = { ...at, timer: setTimeout(() => {
        if (still.current.id !== at.id) return; still.current = {};
        if (touches.current.size > 1 || pinch.current) return;
        heard.current.openMenu({ preventDefault() {}, clientX: at.x, clientY: at.y, pointerType: 'touch', nativeEvent: { pointerType: 'touch', pointerId: at.id } }); heard.current.tellGesture();
      }, 600) };
    }
    if (drag.current && drag.current.pointer === e.pointerId) cancelDrag(); // its end was never heard of
    if (e.pointerType === 'pen') {
      sawPen(); taps.current = null;
      // the side of the hand came down a moment before the pen and was taken for a finger: what it drew goes
      const mark = palmMark.current; palmMark.current = null; if (mark && hands.finger !== 'draw' && performance.now() - mark.t < 450 && mark.gid === current && mark.far * s < 60) lifts.after(() => { const h = historyNow.current; if (stylus.current === e.pointerId && /^(Painted|Made a dot|Drew|Erased)/.test(h?.undo || '')) h.onUndo(); }); // (only while the pen is still down: later its own stroke would be the last step)
      if (pinch.current || drag.current?.touch) cancelDrag();
      svgRef.current.setPointerCapture?.(e.pointerId); // (its end is heard of wherever it lifts)
      pinch.current = null; stylus.current = e.pointerId; touches.current.forEach((_, id) => palms.current.add(id)); touches.current.clear();
    }
    if (e.pointerType === 'touch') {
      if (stylus.current !== null) { palms.current.add(e.pointerId); return; }
      palms.current.delete(e.pointerId);
      const at = touchOf(e);
      // a second finger put down while the first one is well under way: straight, level, a square, as long as it stays
      if (hands.second && drag.current?.touch && !drag.current.two && at.size <= GUARD.palm && !['pan', 'spin', 'marquee', 'lasso', 'image', 'eraser', 'guide', 'anchor', 'space', 'kern'].includes(drag.current.kind) && secondTouch(guard.current, at) === 'palm') { drag.current.two = e.pointerId; taps.current = null; palms.current.add(e.pointerId); navigator.vibrate?.(8); onSay?.(tr('Held straight')); heldAgain(); return; }
      // the side of a hand that comes down while a finger draws leaves the stroke alone
      if (STROKES.includes(drag.current?.kind) && drag.current.touch && secondTouch(guard.current, at) === 'palm') { palms.current.add(e.pointerId); return; }
      touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touches.current.size === 1) guard.current = { ...guard.current, down: {} }; // (the end of an earlier one may never have been heard of)
      guard.current = guardDown(guard.current, at);
      if (touches.current.size > 1) {
        svgRef.current.setPointerCapture?.(e.pointerId);
        if (touches.current.size > 2 || (drag.current && !drag.current.touch)) return;
        const turned = drag.current?.kind === 'ruler' && !drag.current.base.lock ? drag.current.base : null; // two fingers on a ruler move, turn and size it
        cancelDrag(); guard.current = guardPinch(guard.current); const two = fingers(); pinch.current = { ...two, twist: twist(null, two.angle, viewNow().turn), t0: performance.now(), v: viewNow(), kept: tab.view, ...(turned ? { ruler: turned, at: twoPlaces() } : {}) };
        return;
      }
    }
    if (drag.current) return;
    before.current = { gid: current, pen: penNow.current, rapid, sel: pointSel };
    // a pen is there: the fingers are for the page
    if (e.pointerType === 'touch' && mode === 'draw' && fingerMoves(hands)) {
      startPan(e); Object.assign(drag.current, { pointer: e.pointerId, touch: true, from: { x: e.clientX, y: e.clientY } });
      if (hands.finger === 'auto' && penSeen() && !told2.current) { told2.current = true; toast((tt) => <span className="flex items-center gap-3">{tr('You use a pen: fingers now move the page.')}<button type="button" className="font-semibold text-brand-600 dark:text-brand-400 hover:underline whitespace-nowrap" onClick={() => { toast.dismiss(tt.id); onHands?.(); }}>{tr('Change this')}</button></span>, { id: 'pen-fingers', duration: 6000 }); }
      return;
    }
    if (spaceHeld) e.spaceHand = true;
    if (spinHeld.current && e.button === 0) startSpin(e); else onDown(e);
    if (drag.current) { drag.current.pointer = e.pointerId; drag.current.touch = e.pointerType === 'touch'; drag.current.from = { x: e.clientX, y: e.clientY }; }
  };
  // The screen is drawn once a frame, so the moves of one frame are handled once, with the last of
  // them (`moves`); every place of a stroke under way is kept as it comes (`sample`). Whatever must
  // come after a move (a press, a lift, a key) has the waiting one done first: `moves.flush()`
  /** What waits is done before something else begins: the last move, and the page drawn where it was carried to. */
  const settle = () => { moves.flush(); heard.current.flushView?.(); };
  const [moves] = useState(() => perFrame((e) => { flushSync(() => heard.current.moveNow?.(e)); ink.paint(); })); // (the draft in the same frame as the move)
  useEffect(() => () => { moves.drop(); gestureEnded(); }, [moves]);
  // What is held is not state, but the canvas shows it (the Hand's closed fist, what hides during a drag): it is drawn again when a drag begins or ends
  const [heldKind, setHeldKind] = useState(null);
  /** Tell the rest of the Studio whether the hand is at work: building the preview and saving wait for it (gesture.js). */
  const tellGesture = () => { if (drag.current || pinch.current) gestureBegan(); else gestureEnded(); const k = drag.current?.kind || null; setHeldKind(STROKES.includes(k) && !phone ? null : k); }; // (a stroke is on the draft: nothing of the canvas changes for it, but on a phone the button it could run under goes)
  const sample = (e) => {
    const d = drag.current; if (!d) return;
    if (d.kind === 'lasso') { const L = local(e); d.pts.push({ x: L.sx, y: L.sy }); return; }
    if (d.held && d.grip) return; // the hand sizes a tidy shape: no more places
    if (!STROKES.includes(d.kind)) return;
    // a stylus reports more places than the screen redraws: all are kept. Where it expects to be next is shown and never kept
    const brush = d.kind === 'brush'; const place = (q) => { const at = local(q); return brush || (d.kind === 'eraser' && rub.pressure) ? { x: at.gx, y: at.gy, ...pressOf(q) } : { x: at.gx, y: at.gy, t: q.timeStamp }; };
    const all = e.nativeEvent?.getCoalescedEvents?.() || [];
    if (d.kind === 'pencil') {
      // Shift holds a straight stretch: from where it went down to where the hand is, with a corner at both ends
      d.shift = e.shiftKey;
      if (e.shiftKey) {
        if (d.shiftFrom == null) { d.shiftFrom = d.pts.length - 1; d.pts[d.shiftFrom] = { ...d.pts[d.shiftFrom], corner: true }; d.straights = true; }
        d.pts.length = d.shiftFrom + 1; d.pts.push({ ...place(e), corner: true }); d.ahead = []; return;
      }
      d.shiftFrom = null;
    }
    if (d.kind === 'eraser') {
      // a straight rub, a box and a gap know only where they began and where the hand is; Shift makes a free rub straight
      d.shift = e.shiftKey; d.straight = rub.lead === 'line' || (rub.lead === 'free' && e.shiftKey && (d.straight || d.pts.length < 4 || d.pts.every(p => Math.hypot(p.x - d.pts[0].x, p.y - d.pts[0].y) * s < 12)));
      if (d.straight || rub.lead === 'box' || rub.lead === 'gap') { d.straights = true; d.pts.length = 1; d.pts.push(place(e)); d.ahead = []; if (d.straight) d.pts = ledPoints(rub, d); return; }
    }
    (all.length ? all : [e]).forEach(q => d.pts.push(place(q)));
    d.ahead = (e.nativeEvent?.getPredictedEvents?.() || []).map(place);
    if (brush) d.shift = e.shiftKey;
  };
  const pointerMove = (e0) => {
    if (e0.pointerType === 'touch' && taps.current) taps.current = tapMove(taps.current, touchOf(e0));
    if (palms.current.has(e0.pointerId)) return; const e = held2(e0); if (drag.current?.pointer === e.pointerId) lastMove.current = e0;
    if (stylus.current === e.pointerId && !e.buttons) stylus.current = null;
    if (touches.current.has(e.pointerId)) { touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); guard.current = guardMove(guard.current, touchOf(e)); }
    if (pinch.current) { if (touches.current.size >= 2) moves.ask(e); return; }
    if (drag.current && drag.current.pointer !== e.pointerId) return;
    if (drag.current?.from && Math.hypot(e.clientX - drag.current.from.x, e.clientY - drag.current.from.y) > 8) drag.current.moved = true;
    sample(e); moves.ask(e);
    if (!drag.current) gestureEnded(); // (a drag dropped with Esc ends no other way)
  };
  /** What a move asks for, done once a frame. */
  const moveNow = (e) => {
    if (still.current.timer && (e.pointerId !== still.current.id || Math.hypot(e.clientX - still.current.x, e.clientY - still.current.y) > 8)) stillGoes();
    if (pinch.current) {
      if (touches.current.size < 2) return;
      if (pinch.current.ruler) { const [a, b] = twoPlaces(); setRulerDraft(pinchRuler(pinch.current.ruler, ...pinch.current.at, a, b)); return; }
      const p0 = pinch.current; const now = fingers(); const at = turnView(p0.v.turn, size).toView(p0.x, p0.y); const v = zoomAt(p0.v, p0.v.s * (now.far / p0.far), at.x, at.y);
      p0.twist = twist(p0.twist, now.angle, p0.v.turn, Math.min(now.far, p0.far)); if (p0.twist.off !== null) turnShown.set(p0.twist.turn);
      showView(turnedAt(v, p0.twist.turn, at, now, size)); // (what was between the fingers stays between them, zoomed and turned)
      return;
    }
    if (drag.current && drag.current.pointer !== e.pointerId) return;
    onMove(e);
  };
  /** Whether this pointer's end is nobody else's business (a finger of the two, or one that was ignored). */
  const letGo = (e) => {
    touches.current.delete(e.pointerId); if (stylus.current === e.pointerId) { stylus.current = null; penLeft1.current = performance.now(); }
    if (palms.current.delete(e.pointerId)) { if (drag.current?.two === e.pointerId) { const d = drag.current; d.two = null; d.twoOff = performance.now(); setTimeout(() => { if (drag.current === d && !d.two) heldAgain(); }, 260); } return true; }
    if (pinch.current) { if (touches.current.size < 2) { const p0 = pinch.current; const v = moving.get(); const wound = p0.twist?.off != null; turnShown.set(null); const quick = !p0.ruler && !wound && v && performance.now() - p0.t0 < 320 && v.s / p0.v.s < 0.75; if (p0.ruler) rulerDone(); pinch.current = null; const tall = (frame.top - frame.bottom) * p0.v.s; const out = !quick && !wound && bare && onOut && !p0.ruler && v && leavesLetter(tall, tall * v.s / p0.v.s); if (quick || out) { clearTimeout(viewTimer.current); moving.set(null); carried(null); if (out) onOut(); else fitNow(); } else heard.current.flushView?.(); } return true; } // (two fingers brought together quickly: the whole letter)
    return !!drag.current && drag.current.pointer !== e.pointerId;
  };
  const pointerUp = (e) => {
    stillGoes();
    if (e.pointerType === 'touch') { const got = tapUp(taps.current, touchOf(e)); taps.current = got.state; if (got.fingers) { const p0 = pinch.current; guardUp(guard.current, touchOf(e)); letGo(e); pinch.current = null; touches.current.clear(); guard.current = newGuard(); if (drag.current?.touch) cancelDrag(); clearTimeout(viewTimer.current); moving.set(null); carried(null); if (p0) setTab({ view: p0.kept || null, ...(p0.v.turn !== turn ? { turn: p0.v.turn } : {}) }); tapped2(got.fingers); return; } }
    const known = guard.current.down[e.pointerId]; const tapWas = guard.current.tap; const up = touchOf(e); const { state, mark, why } = guardUp(guard.current, up, NO_TWICE); guard.current = state;
    const tappedTwice = why === 'short' && !!tapWas && !!state.tap && up.t - tapWas.t <= GUARD.again && Math.hypot(state.tap.x - tapWas.x, state.tap.y - tapWas.y) <= GUARD.near;
    if (letGo(e)) return;
    const kind = drag.current?.kind; if (kind === 'pan' && tappedTwice) { cancelDrag(); guard.current = { ...guard.current, tap: null }; fitNow(); return; }
    if (e.pointerType === 'touch' && known && mark && kind === 'brush' && hands.taps && history && !(phone && firstStrokes()) && !getPref('gsx-finger-taps-told', false)) { setPref('gsx-finger-taps-told', true); tip('finger-taps', tr('Tap with two fingers to undo, with three to redo.')); }
    if (known && !mark && STROKES.includes(kind) && !(why === 'short' && kind === 'eraser' && (rub.way === 'gap' || rub.way === 'to-crossing'))) { // (a tap is the whole of these two)
      cancelDrag();
      if (tappedTwice) { guard.current = { ...guard.current, tap: null }; fitNow(); return; }
      if (why === 'short' && kind === 'brush' && !told1.current) { told1.current = true; tip('dot', tr('For a dot, hold a moment. Two taps fit the letter in the window.')); }
      if (why === 'short' && kind === 'eraser' && !told3.current) { told3.current = true; tip('rub', tr('To rub out, hold a moment or rub a little.')); }
      return;
    }
    if (STROKES.includes(kind)) { strokeMade(); const l = drag.current?.pts; palmMark.current = drag.current?.touch && l?.length ? { t: performance.now(), gid: current, far: Math.max(...l.map(q => Math.hypot(q.x - l[0].x, q.y - l[0].y))) } : null; }
    onUp(e); before.current = null;
  };
  useEffect(() => { drawingNow(active && mode === 'draw' && STROKES.includes(tool)); return () => drawingNow(false); }, [active, mode, tool]);
  // the system took the pointer away: what was half done is not kept
  const pointerCancel = (e) => { stillGoes(); taps.current = null; guard.current = guardCancel(guard.current, e.pointerId); if (!letGo(e) && drag.current) cancelDrag(); };

  const outAt = (L) => L.py < 18 || L.px < 18 || (T.on && (L.px > size.w - 18 || L.py > size.h - 18));
  const onMove = (e) => {
    const L = local(e); const free = !!drag.current && (e.ctrlKey || e.metaKey) && !(tool === 'pen'); if (free !== snapOff.current) { snapOff.current = free; if (free) setSnapGuide(null); }
    onStatus?.({ x: r(L.gx), y: r(L.gy) });
    if (!drag.current) nearRuler(L, e);
    setCursorAt({ sx: L.sx, sy: L.sy, px: L.px, py: L.py, touch: L.touch, shift: e.shiftKey, alt: e.altKey, ctrl: e.ctrlKey || e.metaKey, turn: tool === 'brush' ? handHere(e).turn : undefined }); showRing();
    const d = drag.current;
    if (!d) { measureAt(L); if (CATCHES.includes(tool) && mode === 'draw' && (snap || gridOn) && !L.touch && g && act && !g.components?.length && !solid) { if (e.ctrlKey || e.metaKey) setSnapGuide(null); else snapPoint(L.gx, L.gy); hoverCatch.current = true; } else if (hoverCatch.current) { hoverCatch.current = false; setSnapGuide(null); } }
    if (!d && tool === 'stem' && mode === 'draw') setStemHover({ x: L.gx, y: L.gy, reach: reachOf(L, 6, 16) / s });
    if (!d) { if (tool === 'select' && selBox) { const h = boxHit(L); if (h !== hoverBox) setHoverBox(h); } else if (hoverBox) setHoverBox(null); return; }
    if (d.kind === 'extra') { extraHand.current?.move(L, e); return; }
    if (d.kind === 'lasso') { setLasso([...d.pts]); return; } // (its places: `sample`)
    if (d.kind === 'ladder') { const x = d.at.x + L.gx - d.start.gx; const y = d.at.y + L.gy - d.start.gy; const line = snap && !snapOff.current ? lines.find(l => Math.abs(l.y - y) < 6 / s) : null; setLadderDraft({ x: r(x), y: line ? line.y : r(y) }); return; } // (its foot meets the font's lines)
    if (d.kind === 'guide') {
      if (d.axis === 'turn' || d.axis === 'slant') {
        const gd = (d.list === 'glyph' ? glyphGuides : fontGuides)[d.i]; if (!gd) return;
        const at = d.axis === 'slant' ? snapPoint(gd.through[0] + L.gx - d.grab.x, gd.through[1] + L.gy - d.grab.y, null, d) : null;
        const to = at ? { ...gd, through: [r(at.x), r(at.y)] } : turnTo(gd, { x: L.gx, y: L.gy }, e.shiftKey ? 15 : 0);
        if (!at) d.tip = { x: L.sx, y: L.sy, text: `${to.angle}°` };
        setGuideDraft({ ...d, to, gone: !!at && outAt(L) }); return;
      }
      const gone = T.on ? outAt(L) : d.axis === 'y' ? L.sy < 18 : L.sx < 18;
      const to = snapPoint(L.gx, L.gy, null, d);
      setGuideDraft({ ...d, v: r(to[d.axis]), gone });
      return;
    }
    if (d.kind === 'anchor') { const sp = snapPoint(L.gx + (d.off?.[0] || 0), L.gy + (d.off?.[1] || 0)); setAnchorDraft({ ...d.an, x: r(sp.x), y: r(sp.y) }); return; }
    if (d.kind === 'image') {
      const b = d.base;
      setImgDraft(d.corner ? resizeImage(b, d.corner, L.gx, L.gy) : { ...b, x: r(b.x + L.gx - d.start.gx), y: r(b.y + L.gy - d.start.gy) });
      return;
    }
    // (on the grid a click that trembles would carry a point as far as the next line: only a clear drag moves anything)
    if (gridOn && ['points', 'resize', 'shapeedit'].includes(d.kind)) { if (!d.far && Math.hypot(L.sx - d.start.sx, L.sy - d.start.sy) < (L.touch ? 8 : 3)) return; d.far = true; }
    if (d.kind === 'resize') { const at = toGrid(L.gx, L.gy); const res = scaleByHandle(d.base, d.keys, d.box, d.handle, at.x, at.y, { fromCentre: e.altKey, keepRatio: e.shiftKey }); d.m = res.m; d.live ||= wholeStrokes(d.keys); setDraft(res.m ? withPens(res.contours, d.live, res.m, 0) : res.contours); return; }
    if (d.kind === 'turn') {
      const cx = d.about ? d.about.x : (d.box.xMin + d.box.xMax) / 2; const cy = d.about ? d.about.y : (d.box.yMin + d.box.yMax) / 2;
      const res = rotateByDrag(d.base, d.keys, cx, cy, { x: d.start.gx, y: d.start.gy }, { x: L.gx, y: L.gy }, { step: e.shiftKey ? 15 : d.about ? tab.turnStep || 0 : 0 });
      d.m = res.m; d.live ||= wholeStrokes(d.keys); d.deg = res.deg; d.tip = { x: L.sx, y: L.sy, text: `${r(res.deg * 10) / 10}°` }; setDraft(withPens(res.contours, d.live, res.m, res.deg)); return;
    }
    if (d.kind === 'scale') {
      const res = scaleFromMiddle(d.base, d.keys, d.box, { x: d.start.gx, y: d.start.gy }, { x: L.gx, y: L.gy }, { keepRatio: (tab.lockRatio !== false) !== e.shiftKey, px: 1 / s, about: d.about, step: tab.sizeStep || 0 });
      const p = (v) => r(v * 100); d.tip = { x: L.sx, y: L.sy, text: `${p(res.sx) === p(res.sy) ? `${p(res.sx)}%` : `${p(res.sx)} × ${p(res.sy)}%`} · ${r((d.box.xMax - d.box.xMin) * Math.abs(res.sx))} × ${r((d.box.yMax - d.box.yMin) * Math.abs(res.sy))}` };
      d.m = res.m; d.live ||= wholeStrokes(d.keys); setDraft(withPens(res.contours, d.live, res.m, 0)); return;
    }
    if (d.held && d.grip) {
      if (!d.turned && Math.hypot(L.gx - d.grip.x, L.gy - d.grip.y) * s < 5) return; // a finger at rest trembles
      d.turned = true; d.held = figureLine(dragFigure(d.first, d.grip, { x: L.gx, y: L.gy })); showStroke(d); return;
    }
    if (d.kind === 'again') { d.it = strokeAgain(d.it, L.gx, L.gy); setBent(d.it); return; }
    if (d.kind === 'ruler') {
      const dx = L.gx - d.start.gx; const dy = L.gy - d.start.gy; if (!d.gone && Math.hypot(dx, dy) * s < (L.touch ? 6 : 2)) return; d.gone = true;
      const to = snapPoint(d.handle ? L.gx : d.base.x + dx, d.handle ? L.gy : d.base.y + dy);
      setRulerDraft(d.handle ? dragHandle(d.base, d.handle, to, { step: e.shiftKey ? 15 : 0 }) : moveRuler(d.base, to.x - d.base.x, to.y - d.base.y)); return;
    }
    if (d.kind === 'tipsize') { const to = inWidths(d.size * Math.exp(-(L.py - d.start.py) / 120), project.upm, d.of === 'brush' ? 2 : 4); if (to !== d.to) { d.to = to; setTab(d.of === 'brush' ? { brush: to } : rubFixed ? { eraserPx: Math.max(8, Math.min(96, r(to * s))) } : { eraser: to }); says.set(String(to)); } return; }
    if (d.kind === 'brush') { showStroke(d); return; }
    if (d.kind === 'curl') {
      if (!d.next && Math.hypot(L.gx - d.start.gx, L.gy - d.start.gy) * s < 3) return;
      const got = pullCurl(d.item, d.knots, d.k, d.side, L.gx + d.off[0], L.gy + d.off[1], { corner: e.altKey || !!d.two }); d.next = got.item; d.i = got.i; setBent({ ...got.item, dot: got.i }); return;
    }
    if (d.kind === 'bend') {
      const dx = L.gx - d.start.gx; const dy = L.gy - d.start.gy;
      if (!d.next && Math.hypot(dx, dy) * s < 3) return;
      d.next = d.k >= 0 ? bendStroke(d.item, d.knots, d.k, dx, dy) : { ...d.item, line: d.item.line.map(([x, y, ...more]) => [x + dx, y + dy, ...more]), raw: d.item.raw?.map(([x, y, ...more]) => [x + dx, y + dy, ...more]) };
      setBent(d.next); return;
    }
    if (d.kind === 'rub') {
      // one pass of the hand: thicker (or thinner) by a share along the stretch it went over, fading beside it (strokeWidths.js)
      const z = d.path[d.path.length - 1]; if (Math.hypot(L.gx - z.x, L.gy - z.y) * s < 3) return;
      d.path.push({ x: L.gx, y: L.gy }); const res = rubWidth(d.item, d.path, { by: d.thin ? -RUB_BY : RUB_BY, radius: Math.max(d.item.size / 2, (L.touch ? 18 : 12) / s) });
      d.next = res.changed ? res.item : null; setBent(d.next); return;
    }
    if (d.kind === 'width') {
      const pull = ((L.gx - d.start.gx) * d.h.mark.nx + (L.gy - d.start.gy) * d.h.mark.ny) * d.h.side; if (!d.next && Math.abs(pull) * s < 2) return;
      // one side only (Alt, or a second finger): half as much on each, and the line goes half the way along
      const one = (e.altKey || !!d.two) !== !!tab.oneSide; let by = one ? pull / 2 : pull; const thick = d.h.mark.hi - d.h.mark.lo; const near = snap && !snapOff.current ? stemsNow().find(w => Math.abs(thick + 2 * by - w) * s < 5) : null; if (near) by = (near - thick) / 2;
      d.next = widenAt(d.item, d.h.mark, by, d.marks); if (one) { const knots = strokeKnots(d.item); const k = knots.findIndex(q => q.i === d.h.mark.i); if (k >= 0) d.next = bendStroke(d.next, knots, k, d.h.mark.nx * by * d.h.side, d.h.mark.ny * by * d.h.side); }
      says.set(near ? tr('{n}: a stem of the font', { n: r(thick + 2 * by) }) : String(r(thick + 2 * by))); setBent(d.next === d.item ? null : d.next); return;
    }
    if (d.kind === 'pan') { const by = T.way(e.clientX - d.x, e.clientY - d.y); showView({ ...d.v, ox: d.v.ox + by.x, oy: d.v.oy + by.y }); return; }
    if (d.kind === 'spin') { const b = wrapRef.current.getBoundingClientRect(); const to = spun(d.v.turn || 0, d.at, { x: e.clientX - b.left, y: e.clientY - b.top }, size, e.shiftKey ? 15 : 0); if (to !== viewNow().turn) { showView({ ...d.v, turn: to }); turnShown.set(to); } return; }
    if (d.kind === 'stem') {
      const v = r((d.st.axis === 'x' ? L.gx : L.gy) - d.at); const most = r(d.st.width) - 1;
      if (d.part === 'move') { d.lo = v; d.hi = v; }
      else if (d.part === 'lo') { d.lo = Math.min(v, e.altKey ? r(most / 2) : most); d.hi = e.altKey ? -d.lo : 0; }
      else { d.hi = Math.max(v, e.altKey ? -r(most / 2) : -most); d.lo = e.altKey ? -d.hi : 0; }
      setDraft(moveEdges(d.base, d.st, d.lo, d.hi)); setStemPick(middleOf(d.st, d.lo, d.hi));
      return;
    }
    if (d.kind === 'space') { setSpaceDraft({ gid: d.gid, side: d.side, d: r((d.side === 'l' ? -1 : 1) * (L.wx - d.x0)) }); return; }
    if (d.kind === 'kern') { setKernDraft({ idx: d.idx, d: r(L.wx - d.x0) }); return; }
    if (d.kind === 'points') {
      let dx = L.gx - d.start.gx; let dy = L.gy - d.start.gy;
      const way = !e.shiftKey ? null : Math.abs(dx) > Math.abs(dy) ? 'x' : 'y'; if (way === 'x') dy = 0; else if (way) dx = 0;
      if (d.anchor) { const sp = snapPoint(d.anchor.x + dx, d.anchor.y + dy, d.keys, null, way); dx = sp.x - d.anchor.x; dy = sp.y - d.anchor.y; }
      else if (gridOn) { const b = d.corner ||= boundsOfKeys(d.base, d.keys); if (b) { const to = toGrid(b.xMin + dx, b.yMin + dy, {}, way); dx = to.x - b.xMin; dy = to.y - b.yMin; } } // (a whole shape: its foot and its left side)
      showDraft(keepSmooth(movePoints(d.base, d.keys, dx, dy), d.keys));
      return;
    }
    if (d.kind === 'marquee') { setMarquee(m => ({ ...m, x1: L.px, y1: L.py })); return; }
    if (d.kind === 'shape' && shapeNow.get()?.kind === 'polygon') { setShape(sh => ({ ...sh, b: { x: L.gx, y: L.gy }, upright: e.shiftKey })); return; }
    if (d.kind === 'shape') {
      let b = snapPoint(L.gx, L.gy); const mid = e.altKey !== !!tab.fromMiddle; // (from the centre: Alt, or the tick at the top)
      if (e.shiftKey) { const w = Math.max(Math.abs(b.x - d.a.x), Math.abs(b.y - d.a.y)); b = { x: d.a.x + Math.sign(b.x - d.a.x || 1) * w, y: d.a.y + Math.sign(b.y - d.a.y || 1) * w }; }
      // a rectangle near a stem width of the font takes it
      const like = {};
      if (shapeNow.get()?.kind === 'rect' && snap && !gridOn && !e.shiftKey) {
        ['x', 'y'].forEach((k) => {
          const full = Math.abs(b[k] - d.a[k]) * (mid ? 2 : 1); const hit = usualStems[k].find(q => Math.abs(q.w - full) <= 5 / s);
          if (hit) { b = { ...b, [k]: d.a[k] + (Math.sign(b[k] - d.a[k]) || 1) * (hit.w / (mid ? 2 : 1)) }; like[k] = true; }
        });
      }
      const a = mid ? { x: 2 * d.a.x - b.x, y: 2 * d.a.y - b.y } : d.a;
      setShape(sh => ({ ...sh, a, b, like, round: e.shiftKey }));
      return;
    }
    if (d.kind === 'knife' || d.kind === 'measure') {
      let b = { x: L.gx, y: L.gy };
      if (e.shiftKey) { const dx = b.x - d.a.x; const dy = b.y - d.a.y; const ang = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4); const len = Math.hypot(dx, dy); b = { x: d.a.x + Math.cos(ang) * len, y: d.a.y + Math.sin(ang) * len }; }
      setLine({ a: d.a, b: d.kind === 'measure' ? heldWay(d.a, b, tab.measureWay) : b });
      return;
    }
    if (d.kind === 'pencil' || d.kind === 'eraser') { showStroke(d); if (d.kind === 'eraser') showGoing(d); return; }
    if (d.kind === 'warp') {
      const nodes = d.nodes.map((n, i) => (i === d.ni ? { x: r(n.x + L.gx - d.start.gx), y: r(n.y + L.gy - d.start.gy) } : n));
      setWarpNodes(nodes);
      setDraft(meshWarp(d.base, pointSel.size > 1 ? movingSet(d.base, pointSel) : null, warpBox, nodes));
      return;
    }
    if (d.kind === 'shapeedit') {
      const to = d.id === 'turn' ? { x: L.gx, y: L.gy } : snapPoint(L.gx, L.gy);
      d.next = moveShapeHandle(d.base, d.id, to, { square: e.shiftKey, step: d.id === 'turn' ? (e.shiftKey ? 15 : 1) : 0 });
      const res = changeShape(d.g, d.item, d.next); if (res) { shapeEdit.set(d.next); setDraft(res.contours); }
      return;
    }
    if (d.kind === 'tension') { const next = pullTension(d.base, d.line, { x: d.start.gx, y: d.start.gy }, { x: L.gx, y: L.gy }); if (next) setDraft(next); return; }
    if (d.kind === 'curve' || d.kind === 'slide') {
      if (!d.far && Math.hypot(L.sx - d.start.sx, L.sy - d.start.sy) < (L.touch ? 8 : 3)) return;
      d.far = true;
      if (d.kind === 'curve') { const next = bendStretch(d.base, d.ci, d.i, d.t, L.gx - d.start.gx, L.gy - d.start.gy); if (next) showDraft(next); return; }
      const res = slidePoint(d.base, d.ci, d.pi, { x: L.gx, y: L.gy }); if (res) { d.to = res.key; setDraft(res.contours); }
      return;
    }
    if (d.kind === 'knot') {
      // a finger always slips a little, a mouse hardly: only a clear drag means one. The knot in hand follows it, the one just set as well
      if (!d.far && Math.hypot(L.sx - d.start.sx, L.sy - d.start.sy) < (L.touch ? (d.fresh ? 16 : 8) : 4)) return;
      d.far = true; const before = d.i > 0 ? knotsOf(d.base[d.pen.ci], d.pen)[d.i - 1] : null;
      const to = e.shiftKey && before ? at45(before, { x: L.gx, y: L.gy }) : snapPoint(d.move.x + L.gx - d.start.gx, d.move.y + L.gy - d.start.gy, new Set(contours[d.pen.ci].map((_, pi) => keyOf(d.pen.ci, pi))));
      const res = easyMove(d.base, d.pen, d.i, to); showPen(res); return;
    }
    if (d.kind === 'penclose') { if (d.pen.easy) return; if (d.pull || Math.hypot(L.sx - d.start.sx, L.sy - d.start.sy) > 5) { d.pull = { x: L.gx, y: L.gy }; setDraft(penClose(d.base, d.pen, d.pull)); } return; }
    if (d.kind === 'pen') {
      // a hand that shakes while clicking makes no handle
      if (!d.moved && Math.hypot(L.sx - d.start.sx, L.sy - d.start.sy) <= 5) return;
      d.moved = true;
      if (spaceHeld) {
        // Space: the point itself moves, then the drag goes on with its handle
        const from = d.at0 || L; const res = penShift(d.now || d.base, d.pen, d, L.gx - from.gx, L.gy - from.gy);
        const plain = penShift(d.base, d.pen, d, L.gx - from.gx, L.gy - from.gy);
        d.base = plain.contours; d.now = res.contours; d.pen = res.pen; d.at0 = L; d.last = d.last && { x: d.last.x + L.gx - from.gx, y: d.last.y + L.gy - from.gy };
        setDraft(res.contours); setPen(res.pen); return;
      }
      d.at0 = null;
      const node = d.base[d.pen.ci][d.at]; const raw = { x: L.gx, y: L.gy };
      const level = snap && !e.altKey ? levelHandle(node, raw) : raw; const to = e.shiftKey ? at45(node, raw) : toGrid(level.x, level.y, { sx: level.x !== raw.x, sy: level.y !== raw.y });
      const res = penPull(d.base, d.pen, d, to, { broken: e.altKey || d.alone, last: d.last });
      if (!e.altKey) d.last = to;
      d.pen = res.pen; d.now = res.contours;
      showPen(res);
    }
  };

  const onUp = (e) => {
    strokeOn.set(false);
    const d = drag.current;
    drag.current = null; stopHold();
    setSnapGuide(null);
    if (!d) return;
    const draft = draftNow.current; const pen = penNow.current; // as they are now, not as last drawn
    if (d.kind === 'extra') { extraHand.current?.up(); return; }
    if (d.kind === 'pan' || d.kind === 'spin') { turnShown.set(null); heard.current.flushView(); return; }
    if (d.kind === 'space') {
      const sd = spaceDraftNow.current; setSpaceDraft(null);
      if (sd && sd.d) {
        const gl = project.glyphs[sd.gid]; const b = inkBounds(project, sd.gid);
        const lsb = b ? r(b.xMin) : 0; const rsb = b ? r(gl.advance - b.xMax) : gl.advance;
        if (b && (sd.side === 'l' || sd.side === 'r') && askLinked(project, sd.gid, sd.side, (sd.side === 'l' ? lsb : rsb) + sd.d, apply)) return;
        if (!b) apply((p) => setOwnWidth(p, sd.gid, Math.max(0, gl.advance + sd.d)), `Width of ${gl.name}`);
        else if (sd.side === 'l') apply((p) => setSideValue(p, sd.gid, 'l', lsb + sd.d), `Left side of ${gl.name}`);
        else if (sd.side === 'r') apply((p) => setSideValue(p, sd.gid, 'r', rsb + sd.d), `Right side of ${gl.name}`);
        else apply((p) => setSpacing(p, sd.gid, { lsb: lsb + sd.d, rsb: rsb - sd.d }), `Moved ${gl.name} in its width`);
      }
      return;
    }
    if (d.kind === 'kern') {
      const kd = kernDraftNow.current; setKernDraft(null);
      if (kd && kd.d) kernPair(kd.idx, (v) => v + kd.d, e.altKey);
      return;
    }
    if (d.kind === 'stem') { if (d.lo || d.hi) commitStem(moveEdges(d.base, d.st, d.lo, d.hi), d.part === 'move' ? 'Moved a stem' : `Stem ${r(d.st.width + d.hi - d.lo)}`, middleOf(d.st, d.lo, d.hi)); else setDraft(null); return; }
    if (d.kind === 'points') {
      // the last point of a shape being drawn takes its open handle along
      const n = pen && d.base[pen.ci]?.length; const was = n && d.base[pen.ci][n - 1]; const now = n && draft?.[pen.ci]?.[n - 1];
      if (was && now && pen.handle && (was.x !== now.x || was.y !== now.y)) { const h = { x: pen.handle.x + now.x - was.x, y: pen.handle.y + now.y - was.y }; setPen({ ...pen, handle: h, handles: { ...pen.handles, [n]: h } }); }
      if (draft) commitByHand(d.base, draft, pointSel.size === 1 ? 'Moved a point' : 'Moved points');
      return;
    }
    if (d.kind === 'ladder') { const to = ladderNow.current; setLadderDraft(null); if (to) onDisplay?.('writing', { ...display.writing, ladderX: to.x, ladderY: to.y }); return; }
    if (d.kind === 'guide') {
      const gd = guideDraftNow.current; setGuideDraft(null);
      if (!gd || (gd.v === undefined && !gd.to && !gd.gone)) return;
      const list = gd.list === 'glyph' ? glyphGuides : fontGuides;
      const next = gd.gone ? list.filter((_, i) => i !== gd.i) : list.map((x, i) => (i === gd.i ? gd.to || { ...x, [gd.axis]: gd.v } : x));
      const label = gd.gone ? 'Removed a guide' : gd.axis === 'turn' ? 'Turned a guide' : 'Moved a guide';
      if (gd.list === 'glyph') apply((p) => setMeta(p, [current], { guides: next }), label);
      else apply((p) => setSource(p, { settings: { ...(sourceOf(p).settings || {}), guides: next } }), label);
      return;
    }
    if (d.kind === 'anchor') {
      const ad = anchorDraftNow.current; setAnchorDraft(null);
      if (ad?.id === 'curs') { if (ad.x !== d.an.x || ad.y !== d.an.y) apply((p) => moveEnd(p, current, ad.role, [ad.x, ad.y]), `Moved the ${ad.role}`); return; }
      if (ad && (ad.x !== d.an.x || ad.y !== d.an.y)) apply((p) => setAnchors(p, ad.id, ad.role, [[g.name, [ad.x, ad.y]]]), `Moved the ${ad.name} anchor`);
      return;
    }
    if (d.kind === 'image') {
      const im = imgDraftNow.current; setImgDraft(null);
      if (im && (im.x !== d.base.x || im.y !== d.base.y || im.w !== d.base.w)) applyTo((p) => onGlyph(p, current, x => setLayer(x, d.base.id, { x: im.x, y: im.y, w: im.w, h: im.h })), d.corner ? 'Resized the picture' : 'Moved the picture');
      return;
    }
    if (d.kind === 'resize' || d.kind === 'scale') { if (draft) { if (d.m && d.m[0] * d.m[3] > 0 && d.live?.ids.size) commitSized(transformPoints(d.base, d.keys, d.m), d.live, d.m, 0, 'Resized the selection'); else commitOutline(draft, 'Resized the selection'); } return; }
    if (d.kind === 'turn') { if (draft) { const label = d.deg ? `Turned by ${Math.round(d.deg)}°` : 'Turned the selection'; if (d.live?.ids.size) commitSized(transformPoints(d.base, d.keys, d.m), d.live, d.m, d.deg, label); else commitOutline(draft, label); } return; }
    if (d.kind === 'brush') {
      leaveDraft(d);
      // a pen whose pressure never moves has none: from here on its strokes live by their pace and their way, as a mouse's do
      if (d.pointerType === 'pen' && !d.held && deadPress(d.pts)) { flatPen.current = true; d.pts = pressless(d.pts); }
      const lifted1 = d.held ? heldAtEnd(d) : strokeLine(d, true); sayLifted(d, lifted1); paintStrokes(d, lifted1);
      return;
    }
    if (d.kind === 'again') {
      setAgain(false); const { it } = d; const turn = lifts.begin(current); const shown = () => { if (bentNow.get() === it) setBent(null); }; // (it is shown as it was laid until its outline is there)
      shapes.paint(it, shapesOf(project), { key: current }).then(band => turn.land(() => { shown(); if (band.length) commitOutline(cs => [...cs, ...band], 'Laid the last stroke again', q => addPiece(q, current, it, band)); }), err => turn.land(() => { shown(); tellFault(err); }));
      return;
    }
    if (d.kind === 'tipsize') { says.set(null); return; }
    if (d.kind === 'ruler') { rulerDone(); return; }
    if (d.kind === 'shapeedit') { shapeEdit.set(null); if (d.next) putShape(d.item, d.next, d.id === 'turn' ? 'Turned a shape' : d.id === 'size' ? 'Sized a shape' : 'Changed a shape'); else setDraft(null); return; }
    if (d.kind === 'tension') { const made = draftNow.current; if (made) commitByHand(d.base, made, 'Changed the tension of a curve'); return; }
    if (d.kind === 'curve') {
      const made = draftNow.current;
      if (made) { setPointSel(sel => pickAgain(d.base, made, sel)); commitByHand(d.base, made, d.near ? 'Pulled a curve out of a line' : 'Bent a curve'); } else if (d.near) bendSegment(d.near);
      return;
    }
    if (d.kind === 'slide') { const made = draftNow.current; if (made) { setPointSel(new Set([d.to || d.key])); commitOutline(made, 'Slid a point along its curve'); } return; }
    if (d.kind === 'knot') { const made = draftNow.current; if (made) commitOutline(made, d.fresh ? 'Drew with the pen' : 'Moved a point'); else if (penNow.current) setPen({ ...penNow.current, pick: d.i }); return; }
    if (d.kind === 'rub') { const { next, thin: thinner } = d; if (next) restroke(it => (it.id === next.id ? next : it), thinner ? 'Thinned a stroke' : 'Thickened a stroke').then(() => setBent(null)); else { setBent(null); if (d.path.length < 2) onSay?.(tr('Rub along the stroke')); } return; }
    if (d.kind === 'width') { says.set(null); const { next } = d; if (next && next !== d.item) restroke(it => (it.id === next.id ? next : it), 'Changed a stroke’s width').then(() => setBent(null)); else setBent(null); return; }
    if (d.kind === 'curl') { const { next, i } = d; if (next) restroke(it => (it.id === next.id ? next : it), 'Curved a stroke').then(() => { setNodePick({ id: next.id, i }); setBent(null); }); return; }
    if (d.kind === 'bend') { if (!d.next) setNodePick(d.k >= 0 ? { id: d.item.id, i: d.knots[d.k].i } : null); if (d.next) { const { next } = d; const was = d.item; restroke(it => (it.id === next.id ? next : endFollows(it, was, next)), d.k >= 0 ? 'Bent a stroke' : 'Moved a stroke').then(() => setBent(null)); } return; }
    if (d.kind === 'lasso') {
      setLasso(null);
      const sel = new Set(d.add ? d.prev : []);
      if (act && d.pts.length > 2) contours.forEach((c, ci) => inSet(pick, ci) && c.forEach((p, pi) => { if (inside(d.pts, SX(act.ox + p.x), SY(act.by + p.y))) sel.add(keyOf(ci, pi)); }));
      setPointSel(sel);
      return;
    }
    if (d.kind === 'marquee') {
      const m = marqueeNow.current; setMarquee(null);
      if (!m || !act) return;
      const [x0, x1] = [Math.min(m.x0, m.x1), Math.max(m.x0, m.x1)]; const [y0, y1] = [Math.min(m.y0, m.y1), Math.max(m.y0, m.y1)];
      if (x1 - x0 < 3 && y1 - y0 < 3) { if (!d.add) setPointSel(new Set()); return; }
      const sel = new Set(d.add ? d.prev : []);
      contours.forEach((c, ci) => inSet(pick, ci) && c.forEach((p, pi) => { const { x: X, y: Y } = T.toWin(SX(act.ox + p.x), SY(act.by + p.y)); if (X >= x0 && X <= x1 && Y >= y0 && Y <= y1) sel.add(keyOf(ci, pi)); }));
      setPointSel(sel);
      return;
    }
    if (d.kind === 'shape') {
      let sh = shapeNow.get(); setShape(null); const tap = e.pointerId !== KEYED && hardlyMoved(d.from, { x: e.clientX, y: e.clientY }, d.touch); // (the keys go a unit at a time and mean it)
      // a click with a size typed beforehand puts the shape there
      const sized = sh && tab.clickShape && (tap || Math.hypot(sh.b.x - sh.a.x, sh.b.y - sh.a.y) * s < 4); if (sized) { const w = tab.shapeW || 100; const h = tab.shapeH || 100; const { x, y } = d.a; const mid = !!tab.fromMiddle; sh = sh.kind === 'polygon' ? { ...sh, a: { x, y }, b: { x, y: y + h / 2 }, upright: true } : { ...sh, a: mid ? { x: r(x - w / 2), y: r(y - h / 2) } : { x, y }, b: mid ? { x: r(x - w / 2) + w, y: r(y - h / 2) + h } : { x: x + w, y: y + h } }; }
      // a click, not a drag: the shape under it is taken in hand, to be changed again
      if (!sh || (tap && !sized) || (sh.kind === 'polygon' ? Math.hypot(sh.b.x - sh.a.x, sh.b.y - sh.a.y) < 3 : Math.abs(sh.b.x - sh.a.x) < 2 || Math.abs(sh.b.y - sh.a.y) < 2)) { const under1 = sh && shapeUnder(g, sh.a); setShapePick(under1 && (!pick || pick.has(under1.ci)) ? under1.id : null); return; }
      const recipe = recipeOf(sh);
      if (recipe.kind === 'ring') {
        const pair = shapeContours(recipe); let id = null; setPointSel(new Set());
        commitOutline(cs => [...cs, ...pair], 'Drew a ring', hand?.kind === 'sketch' ? null : (q) => { const more = withShape(q.glyphs[current], recipe); id = more.id; return setMeta(q, [current], { shapes: more.shapes }); });
        setShapePick(id); return;
      }
      addDrawn(contourOf(recipe), sh.kind === 'rect' ? 'Drew a rectangle' : sh.kind === 'ellipse' ? 'Drew an ellipse' : `Drew ${sh.kind === 'arrow' ? 'an' : 'a'} ${FORMS.find(f => f[0] === sh.kind)[1].toLowerCase()}`, recipe);
      return;
    }
    if (d.kind === 'knife') {
      const ln = lineNow.current; setLine(null);
      if (!ln) return;
      loadPathOps().then(() => {
        let cut = false;
        const how = { gap: tab.knifeGap || 0, count: tab.knifeCount || 1, apart: tab.knifeApart || 40, keep: tab.knifeKeep || 'both' }; const plainCut = !how.gap && how.count < 2 && how.keep === 'both'; const all = cutLines(ln.a, ln.b, how);
        const lines = partLines(it => (plainCut && cutStroke(it, ln.a, ln.b)) || (all.some(l => crossesBand(it, l.a, l.b)) ? null : it)); // (a stroke cut right through is two strokes; one that is only nicked, or a plain shape, is cut as an outline)
        commitOutline((cs) => { const next = pastHeld(cs, lines.held, rest => knifeMore(rest, ln.a, ln.b, how)); cut = next !== cs || lines.cuts.size > 0; return cut && next === cs ? cs.slice() : next; }, 'Cut with the knife', withParts(lines));
        if (cut) setPointSel(new Set()); else toast('The line doesn’t cross the outline.', { id: 'knife' });
      }).catch(() => toast.error('The shape tools could not load.'));
      return;
    }
    if (d.kind === 'measure') { const ln = lineNow.current; setMeasuredBy(ln); return; } // the line stays until the next click
    if (d.kind === 'pencil') {
      leaveDraft(d);
      const got = d.held ? heldAtEnd(d) : strokeLine(d, true); sayLifted(d, got);
      const tidy = got.tidy && (got.tidy.closed || got.tidy.kind !== 'line') ? figureContours(got.tidy.figure)[0] : null;
      // the hand's line made ready once (pencilLine.js); the slider fits it again as long as it is the last one
      const raw = got.on || d.held ? got.pts.map(p => ({ x: p.x, y: p.y })) : readyLine(d.pts, s, { pause: tab.pencilPause !== false });
      const unit = got.on || d.held ? 1 / s : unitFor(raw, s, d.pointerType, tab.pencilFollow !== false); const clean = got.on || d.held ? 0.1 : cleanOf(tab);
      const sketch = hand?.kind === 'sketch'; const line = tab.pencilWay === 'line'; lastPencil.current = null; setPencilLast(null);
      // a line that begins and ends on an outline draws that piece of it anew
      const opts = { clean, unit, reach: (d.touch ? 22 : 14) / s };
      if (!d.held && !got.on && !axis && !sketch && redrawOn(own, raw, opts)) {
        lifts.begin(current).land(() => { draftGoes(); commitOutline((cs) => redrawOn(cs, raw, opts)?.contours || null, 'Redrew a piece of the outline'); if (stillHere()) { setPointSel(new Set()); onSay?.(tr('Redrew a piece of the outline')); } });
        return;
      }
      const res = pencilShape(raw, clean, { close: line ? 'near' : 'always', unit }); const c = res?.contour;
      const b = c && exactBounds([c]);
      if (!b || Math.max(b.xMax - b.xMin, b.yMax - b.yMin) * s <= 2 || (res.closed && Math.min(b.xMax - b.xMin, b.yMax - b.yMin) * s <= 2)) {
        // a touch and no line: the shape under it is chosen (or nothing), as with the arrow
        if (Math.max(...d.pts.map(q => Math.hypot(q.x - d.pts[0].x, q.y - d.pts[0].y))) * s < 5) { const at = d.pts[0]; const hit = regionAt(own, at.x, at.y); lifts.begin(current).land(draftGoes); setPointSel(keysOf(g.contours, hit && own[hit.ci])); return; }
        lifts.begin(current).land(draftGoes); toast(tr(line ? 'Too short for a line.' : 'The pencil draws the edge of a shape: go round it. For a line, choose Line at the top.'), { id: 'pencil' }); return;
      }
      if (res.closed) {
        if (!axis && !tidy) { lastPencil.current = { gid: current, raw, unit, close: line ? 'near' : 'always', made: c }; setPencilLast({ nodes: res.nodes }); const far = changedBy(d.pts, pencilPlaces(c)) * s; if (far >= 1.6) setLastLine({ gid: current, pencil: true, at: performance.now(), d: `${linePath(d.pts)}Z` }); else setLastLine(null); }
        addPencilled(c, tidy, got.tidy?.label); return;
      }
      // a line that stays open: in a sketch it is a line; in ink it gets the brush's width and stays a stroke that can be changed
      if (sketch) { lifts.begin(current).land(() => { draftGoes(); commitOutline((cs, open) => ({ contours: [...cs, c], open: [...(open || []), cs.length] }), 'Drew a line with the pencil', null, { lines: true }); }); return; }
      const flat = flatLine(c); paintStrokes({ ...d, kind: 'brush', pts: flat, flat: true }, { pts: flat, straight: true });
      return;
    }
    if (d.kind === 'penclose') { penFinish(d.pull || null); return; }
    if (d.kind === 'pen') { if (draft) commitOutline(draft, 'Drew with the pen'); }
    if (d.kind === 'warp') { setWarpNodes(null); if (draft && contoursToPath(draft, 1) === contoursToPath(d.base, 1)) setDraft(null); /* (nothing lies there to bend: no step to undo) */ else if (draft) { commitOutline(draft, 'Bent with the mesh'); if (pointSel.size) setPointSel(keysAfterWarp(d.base, draft, pointSel)); } }
    if (d.kind === 'eraser') {
      leaveDraft(d);
      const width = rubWide; const band = ledBand(rub, d, own, width, axis, s, true); const had = hadRubbed();
      if (rub.way === 'gap' && !band.length) toast(tr('Tap on a stroke to cut a gap in it.'), { id: 'rub-gap' });
      if (rub.way === 'back' && (!had || !sameOutline(had.after, own))) toast(tr('Nothing was rubbed out since the last change.'), { id: 'rub-back' });
      const rubbed = mirrorLine(d.led ? d.pts.slice(0, 1) : strokeLine(d, true).pts, axis, { reach: 10 / s }).map(l => l.pts); // (every side of the mirror in one rub)
      const turn = lifts.begin(current);
      // Asked with the layer as it is now (eraser.js, away from the page). The answer is put into the layer as it is when it lands;
      // when what the tip touched has changed by then (a stroke let go just before landed), it is asked once more
      // A live stroke that was rubbed right across is parted along its line and stays strokes (strokeEdit.js); the rest is rubbed as an outline
      const ask = () => {
        const now = handNow(); return askRub({ rub, rubbed, band, width, now, sketch: hand?.kind === 'sketch', shapes, shapeOf: shapesOf(project), partLines, loadTools: loadPathOps, had, key: current });
      };
      // a rub over a shape that is locked by itself: nothing goes, and it is said why
      const shut = g ? lockedShapes(g).filter(i => g.contours[i] && rubbed.some(l => l.some(q => regionAt([g.contours[i]], q.x, q.y) || nearestSegment([g.contours[i]], q.x, q.y)?.dist < width / 2))) : [];
      if (shut.length) toast(tr(shut.length === 1 ? 'Shape {n} is locked: it stays. Unlock it in Layers.' : 'Shapes {n} are locked: they stay. Unlock them in Layers.', { n: shut.map(i => i + 1).join(', ') }), { id: 'layer-closed' });
      const put = ({ res, lines, held }, tries) => {
        let stale = false;
        commitOutline((cs, open) => {
          let out = null; if ([...held].some(c => !cs.includes(c))) { stale = true; return null; }
          const list = pastHeld(cs, held, (rest) => { out = res.put(rest, open); return out ? out.contours : null; }); if (!out) { stale = true; return null; }
          if (!out.changed && !lines.cuts.size) return null;
          const to = list === cs ? cs.slice() : list; rubbedOut.current = { gid: current, hand: hand?.id ?? null, before: had && sameOutline(had.after, cs) ? had.before : cs, after: to }; return { contours: to, open: out.open };
        }, rub.way === 'back' ? 'Brought back what was rubbed out' : rub.way === 'gap' ? 'Cut a gap' : rub.way === 'points' ? 'Rubbed points out' : 'Erased', (q) => {
          // (what "Bring back" goes by is the drawing as it stands after the rub: a stroke that was parted has the outlines of its parts)
          const made = withParts(lines)(q); const now = lines.cuts.size ? followLayersIn(q.glyphs[current], made.glyphs[current]).glyph : null; const after = now && inSight(ownOf(now, layersOf(now).find(l => l.id === hand?.id)), hidden); if (after && rubbedOut.current) rubbedOut.current = { ...rubbedOut.current, after }; return made;
        }, { lines: true });
        return stale && tries < 3 ? ask().then(next => put(next, tries + 1)) : null;
      };
      ask().then(res => turn.land(() => { draftGoes(); if (stillHere()) setPointSel(new Set()); const more = put(res, 0)?.catch(tellFault); if (rub.way === 'back') showMissing(); return more; }), err => turn.land(() => { draftGoes(); tellFault(err); }));
    }
  };
  /** Add a shape just drawn and select it. In the middle of ink it is a hole. */
  const addDrawn = (c, label, recipe = null) => {
    // in the layer in hand. Joining the shapes under a hole is the long part of it: that is done away from the page, and once,
    // unless the letter changed meanwhile. Where nothing is to be joined the shape is there at once
    const base = own; const res = drawnInto(base, [c], joinAway); const turn = lifts.begin(current);
    const put = (here) => {
      let at = -1; let shapeId = null;
      // (a shape keeps its recipe beside the contour: it can be changed again as long as its points are not moved by hand)
      commitOutline((cs) => { const made = cs === base || sameOutline(cs, base) ? here : drawnShape([...cs, c], cs.length); at = made.at; return made.contours; }, here.hole ? 'Cut a hole' : label, recipe && hand?.kind !== 'sketch' ? (q) => { const more = withShape(q.glyphs[current], recipe); shapeId = more.id; return setMeta(q, [current], { shapes: more.shapes }); } : null);
      if (!stillHere()) return;
      if (recipe) setShapePick(shapeId);
      if (at >= 0 && hand?.kind !== 'sketch') setPointSel(new Set(c.map((_, pi) => keyOf(run0 + at, pi)))); else if (at >= 0) setPointSel(new Set());
    };
    if (typeof res.then !== 'function') turn.land(() => put(res)); else res.then(here => turn.land(() => put(here)), err => turn.land(() => tellFault(err)));
  };
  /** What the pencil drew, on every side of the mirror; made tidy in a second step, so that Undo gives the hand's own shape first. */
  const addPencilled = (c, tidy, name) => {
    const sides = (one) => (axis ? withMirror([one], axis, { reach: 10 / s }) : [one]);
    const base = own; const first = sides(c); const second = tidy ? sides(tidy) : null; const fresh = (cs) => cs === base || sameOutline(cs, base);
    const into = (cs, list) => list.reduce((acc, x) => drawnShape([...acc, x], acc.length).contours, cs); // (the letter changed meanwhile: worked out again, here)
    const turn = lifts.begin(current);
    const put = (a, b) => {
      draftGoes(); let was = null; let at = -1;
      commitOutline((cs) => { was = cs; if (fresh(cs)) { at = a.at; return a.contours; } if (axis) return into(cs, first); const made = drawnShape([...cs, c], cs.length); at = made.at; return made.contours; }, a.hole && !axis ? 'Cut a hole' : 'Drew with the pencil');
      if (stillHere()) setPointSel(!axis && !second && at >= 0 && hand?.kind !== 'sketch' ? new Set(c.map((_, pi) => keyOf(run0 + at, pi))) : new Set());
      if (second && was) { commitOutline(() => (fresh(was) ? b.contours : into(was, second)), `Tidied: ${name}`); onSay?.(name); }
    };
    const a = drawnInto(base, first, joinAway); const b = second ? drawnInto(base, second, joinAway) : null;
    if (typeof a.then !== 'function' && typeof b?.then !== 'function') turn.land(() => put(a, b));
    else Promise.all([a, b]).then(([ra, rb]) => turn.land(() => put(ra, rb)), err => turn.land(() => { draftGoes(); tellFault(err); }));
  };
  /** A straight segment becomes a curve, and a curve a straight line. */
  const bendSegment = (near, want = 'auto') => {
    const cs = g.contours.map((c, i) => (i === near.ci ? explicitImplied(c) : c));
    const ends = new Set([near.seg.pts[0], near.seg.pts[near.seg.pts.length - 1]].map(pi => keyOf(near.ci, pi)));
    const res = toggleCurves(cs, ends, want);
    if (res.changed) { setPointSel(new Set()); commitOutline(res.contours, near.seg.kind === 'line' ? 'Made a curve' : 'Made a straight line'); }
  };
  /** How thick the ink is under the pointer, across and up (FontLab's quick measurement). */
  const measureAt = (L) => {
    if (mode !== 'draw' || !act || !g || display.stems === false || !['points', 'select'].includes(tool)) { setStem(null); return; }
    const cs = g.components?.length ? resolveContours(project, current) : contours;
    const b = exactBounds(cs);
    if (!b || L.gx < b.xMin || L.gx > b.xMax || L.gy < b.yMin || L.gy > b.yMax) { setStem(null); return; }
    const span = (axis, at, v) => inkSpans(cs, axis, at).find(([lo, hi]) => v >= lo && v <= hi) || null;
    const h = span('x', L.gy, L.gx); const v = h && span('y', L.gx, L.gy);
    setStem(h && v ? { x: L.gx, y: L.gy, h, v } : null);
  };
  // Open by itself on an empty glyph with no way chosen yet; by hand on any glyph
  const waysOpen = ways?.gid === current ? ways.open : empty && !img && ['points', 'select'].includes(tool);
  const closeWays = useCallback(() => setWays({ gid: current, open: false }), [current]);
  const begin = (go) => { closeWays(); go?.(); };
  const tensionKept = useRef(null); // a curve's tension, copied to give to others
  const openMenu = (e) => {
    e.preventDefault(); if (e.nativeEvent.pointerType === 'pen' && hands.barrel !== 'menu') return;
    if (mode !== 'draw' || !g || !act) return;
    // a finger held still asks for it too, but not in the middle of drawing or moving something
    if (touches.current.size || e.nativeEvent.pointerType === 'touch') {
      if (palms.current.has(e.nativeEvent.pointerId) || !MENU_BY_HOLD.includes(tool) || pinch.current || drag.current?.moved || pen) return;
      if (drag.current) cancelDrag();
    }
    const L = { ...local(e), touch: touches.current.size > 0 || e.nativeEvent.pointerType === 'touch' };
    const key = g.components?.length ? null : pointAt(L);
    const near = !key && !g.components?.length && contours.length ? nearestSegment(masked(contours, pick), L.gx, L.gy) : null;
    const onSeg = near && near.dist * s <= HIT;
    // what lies under the pointer, the nearest thing first: a point, the outline, a painted stroke, a shape that is still a shape, any shape
    const strokeTool = tool === 'stroke' || tool === 'brush'; const shapeTool = SHAPE_TOOLS.includes(tool); const plainHand = !g.components?.length && hand?.kind !== 'sketch';
    const stroke = plainHand && !key && (strokeTool || !onSeg) ? strokeIn(strokesOf(g).filter(x => !pick || pick.has(x.idx[0])).map(x => x.item), L) : null;
    const lives = plainHand && !key && !stroke && (shapeTool || !onSeg) ? shapeUnder(g, { x: L.gx, y: L.gy }) : null; const live = lives && (!pick || pick.has(lives.ci)) ? lives : null;
    const body = !key && !onSeg && !stroke && !live && !g.components?.length ? shapeAt(masked(contours, pick), L.gx, L.gy) : [];
    let rows = []; const cmd = (label, id, off = false) => [label, () => onCommand?.(id), off];
    const bendAt = onSeg && near.seg.kind !== 'line' ? nearestOnOutline(g.contours, { x: L.gx, y: L.gy }, HIT / s + 1, new Set([near.ci])) : null; const tensionHere = bendAt ? tensionAt(g.contours, bendAt) : null;
    const line = !key && !onSeg ? guideAt(L, true) : null; const laidHere = !key && !line && aids.rulers ? nearestEdge(rulers, { x: L.gx, y: L.gy }, reachOf(L, 8, 18) / s)?.ruler || null : null;
    if (line) {
      const list = line.list === 'glyph' ? glyphGuides : fontGuides; const gd = list[line.i];
      const put = (next, label) => (line.list === 'glyph' ? apply((p) => setMeta(p, [current], { guides: next }), label) : apply((p) => setSource(p, { settings: { ...(sourceOf(p).settings || {}), guides: next } }), label));
      rows = [
        [gd.locked ? 'Unlock the guide' : 'Lock the guide', () => put(list.map((x, i) => (i === line.i ? { ...x, locked: !x.locked } : x)), gd.locked ? 'Unlocked a guide' : 'Locked a guide')],
        [isSlanted(gd) ? 'Set its angle…' : 'Set its place…', () => setPlaceAsk({ ...line, axis: isSlanted(gd) ? 'angle' : line.axis, x: L.px + 8, y: L.py + 8 }), !!gd.locked], ['Remove the guide', () => put(list.filter((_, i) => i !== line.i), 'Removed a guide')], '-',
      ];
    } else if (key) {
      const [ci, pi] = parseKey(key); const p = g.contours[ci][pi];
      const sel = pointSel.has(key) ? pointSel : new Set([key]); const n = [...sel].filter(k => g.contours[parseKey(k)[0]]?.[parseKey(k)[1]]?.on).length;
      setPointSel(sel);
      rows = [
        ...(p.on ? [n > 1 ? cmd(p.smooth ? 'Make them corners' : 'Make them smooth', p.smooth ? 'corner' : 'smooth') : [p.smooth ? 'Make it a corner' : 'Make it smooth', () => turnPoint(key)],
          ...(n === 1 && cubicOnly(g.contours[ci]) ? [['Slide along the curve', () => canvasDo?.current?.slide(key)]] : []),
          ...(n === 1 ? [['Start the contour here', () => { setPointSel(new Set()); commitOutline(setStartPoint(g.contours, new Set([key])), 'Set the start point'); }]] : [])] : []),
        [!p.on ? 'Remove the handles' : n > 1 ? 'Delete the points, keep the curve' : 'Delete the point, keep the curve', () => removeKept(sel)],
        ...(n === 2 ? [cmd('Split the shape between the two', 'split'), ['Guide through the two points', () => { const gd = guideOfTwo(...[...sel].map(k => g.contours[parseKey(k)[0]]?.[parseKey(k)[1]]).filter(q => q?.on)); if (gd) addGuide(gd); }]] : []),
        ...(n === 4 ? [cmd('Join the two shapes here', 'join-shapes')] : []),
        ...(n > 1 ? ['-', cmd('Align left', 'align-left'), cmd('Align right', 'align-right'), cmd('Align top', 'align-top'), cmd('Align bottom', 'align-bottom'), cmd('Space evenly', 'distribute', n < 3)] : []),
        '-', cmd('Harmonise curves', 'harmonize'), cmd('Rounder curves', 'rounder'), cmd('Squarer curves', 'squarer'), '-',
      ];
    } else if (stroke) {
      const it = stroke; const ends = taperOf(it.brush); const [l0, l1] = [it.line[0], it.line[it.line.length - 1]].map(([x, y]) => Math.hypot(x - L.gx, y - L.gy)); const endHere = isNewBrush(it.brush) && Math.min(l0, l1) < Math.max(it.size * 0.8, 24 / s) ? (l0 < l1 ? 'entry' : 'exit') : null; const one = (fn, label) => () => restroke(x => (x.id === it.id ? fn(x) : x), label); const trimmed = trimEnd(it, l0 < l1 ? 'start' : 'end', strokesOf(g).map(x => x.item));
      rows = [
        ['Adjust the stroke', () => { setStrokePick(it.id); onTool?.('stroke'); }],
        ...[['in', 'Ends: a wedge at the start'], ['out', 'Ends: a taper at the end'], ['both', 'Ends: pointed at both'], ['none', 'Ends: as the brush']].filter(q => q[0] !== ends).map(([id, label]) => [label, one(x => withTaper(x, id), 'Changed a stroke’s ends')]),
        ['Thicker stroke', one(x => restyled(x, { size: Math.round(x.size * 1.15) }), 'Made a stroke thicker')],
        ['Thinner stroke', one(x => restyled(x, { size: Math.max(2, Math.round(x.size / 1.15)) }), 'Made a stroke thinner')],
        ...(widthsSet(it) ? [['Even width', one(evenWidth, 'Gave a stroke its even width')]] : []),
        '-', ...(endHere ? [[tr('Another shape for this end (now: {n})', { n: tr(endName(endOf(it.brush, endHere))) }), one(x => ({ ...x, brush: withEnd(x.brush, endHere, nextEnd(endOf(x.brush, endHere))) }), 'Changed a stroke’s ends')]] : []), ...(trimmed ? [['Take this end back to the crossing', one(() => trimmed, 'Trimmed a stroke')]] : []), ['Draw it again', () => drawAgain(it)], ['Remove the stroke', () => dropStroke(it.id)], '-',
      ];
    } else if (live) {
      rows = [
        ['Change the shape', () => { onTool?.(live.recipe.kind === 'rect' ? 'rect' : ['ellipse', 'ring'].includes(live.recipe.kind) ? 'ellipse' : 'polygon'); setShapePick(live.id); }],
        ...SHAPE_BOOLS.map(([op, label]) => [label, () => shapeBool(op, label, false, live)]),
        ['Make it plain points', () => shapePlain(live)],
        '-', ['Delete the shape', () => { setPointSel(new Set()); setShapePick(null); commitOutline(g.contours.filter((_, i) => i !== live.ci && i !== live.hole), 'Deleted a shape'); }], '-',
      ];
    } else if (body.length) {
      const those = new Set(body);
      rows = [
        ['Select the shape', () => setPointSel(new Set(body.flatMap(ci => g.contours[ci].map((_, pi) => keyOf(ci, pi)))))],
        ['Reverse the shape', () => { const next = g.contours.map((c, i) => (those.has(i) ? reverseContour(c) : c)); setPointSel(pickAgain(g.contours, next, pointSel)); commitOutline(next, 'Reversed'); }],
        '-', ['Delete the shape', () => { setPointSel(new Set()); commitOutline(g.contours.filter((_, i) => !those.has(i)), 'Deleted a shape'); }], '-',
      ];
    } else if (onSeg) {
      rows = [
        ['Add a point here', () => { if (!addOnOutline(L)) { const res = insertPoint(g.contours, near.ci, near.seg, near.t); setPointSel(new Set([res.key])); commitOutline(res.contours, 'Added a point'); } }],
        [near.seg.kind === 'line' ? 'Make it a curve' : 'Make it straight', () => bendSegment(near)],
        ...(tensionHere !== null ? [[tr('Copy the tension of this curve ({n}%)', { n: r(tensionHere * 100) }), () => { tensionKept.current = tensionHere; onSay?.(tr('Copied')); }]] : []), ...(tensionHere !== null && tensionKept.current !== null ? [[tr('Give it the copied tension ({n}%)', { n: r(tensionKept.current * 100) }), () => { const next = giveTension(g.contours, bendAt, tensionKept.current, pointSel); if (next) commitOutline(next, 'Matched the tension of a curve'); else toast(tr('This curve has that tension already.'), { id: 'tension' }); }]] : []),
        ['Select the contour', () => setPointSel(new Set(g.contours[near.ci].map((_, pi) => keyOf(near.ci, pi))))],
        ['Reverse the contour', () => { const next = g.contours.map((c, i) => (i === near.ci ? reverseContour(c) : c)); setPointSel(pickAgain(g.contours, next, pointSel)); commitOutline(next, 'Reversed'); }],
        '-', cmd('Simplify…', 'simplify'), cmd('Tidy the curves', 'tidy'), cmd('Add points at extremes', 'extremes'), cmd('Harmonise curves', 'harmonize'), '-',
        ['Delete the contour', () => { setPointSel(new Set()); commitOutline(g.contours.filter((_, i) => i !== near.ci), 'Deleted a shape'); }], '-',
      ];
    }
    const spot = !key && !onSeg && !g.components?.length && plainHand ? regionAt(g.contours, L.gx, L.gy, pick) : null;
    if (spot && !spot.ink && spot.within) rows.push(['Fill this hole', () => { setPointSel(new Set()); commitOutline(fillHole(g.contours, L.gx, L.gy, pick), 'Filled a hole'); }], '-');
    else if (spot?.ink && spot.within && cutHole(g.contours, L.gx, L.gy, pick) !== g.contours) rows.push(['Make this shape a hole', () => { const next = cutHole(g.contours, L.gx, L.gy, pick); setPointSel(new Set()); commitOutline(next, 'Made a shape a hole'); }], '-');
    if (kin && !key && !stroke && !live && !body.length) {
      const part = shapeAt(resolveContours(project, kin.gid), L.gx, L.gy);
      if (part.length) rows.push([tr('Copy this part of “{n}”', { n: kin.ch }), () => { if (g.components?.length || refuse()) return; const cs = resolveContours(project, kin.gid); setPointSel(new Set()); commitOutline(own => [...own, ...part.map(i => cs[i].map(p => ({ ...p })))], tr('Copied a part of {n}', { n: kin.ch })); }]);
      if (kins.length > 1) rows.push([tr('Show “{n}” behind it instead', { n: kins[(kinAt + 1) % kins.length].ch }), () => setKinAt(n => n + 1)]);
      if (part.length || kins.length > 1) rows.push('-');
    }
    if (laidHere) {
      const it = laidHere; const put = (next, label) => saveRulers(laid.map(q => (q.id === it.id ? next : q)), label);
      rows = [['Move or change the ruler', () => { onTool?.('ruler'); setRulerPick(it.id); }], [it.lock ? 'Unlock the ruler' : 'Lock the ruler', () => put({ ...it, lock: !it.lock }, it.lock ? 'Unlocked a ruler' : 'Locked a ruler')],
        ...(it.shape === 'straight' && !it.lock ? [['Lay it level', () => put(setField(it, 'turn', 0), 'Turned a ruler')], ['Stand it upright', () => put(setField(it, 'turn', 90), 'Turned a ruler')], ['Two parallel lines', () => { const two = parallelTo(it, { gap: r(project.upm * 0.08), count: 2 }); if (two) put(two, 'Made parallel lines'); }]] : []),
        ['Hide the ruler', () => put({ ...it, hide: true }, 'Hid a ruler')], ['Remove the ruler', () => { saveRulers(laid.filter(q => q.id !== it.id), 'Removed a ruler'); setRulerPick(null); }], '-', ...rows];
    }
    if (L.touch) rows.push(['Zoom in', () => setView(v => zoomAt(v, v.s * 1.6, L.sx - T.pad.x, L.sy - T.pad.y))], ['Zoom out', () => setView(v => zoomAt(v, v.s / 1.6, L.sx - T.pad.x, L.sy - T.pad.y))], '-');
    rows.push(['Select all', () => setPointSel(keysIn(g.contours, pick)), !g.contours.length],
      ['Level guide here', () => addGuide({ y: r(L.gy) })], ['Upright guide here', () => addGuide({ x: r(L.gx) })], ['Slanted guide here', () => addGuide(guideThrough(L.gx, L.gy, startAngle(project.post?.italicAngle)))], '-',
      ['Ways to draw…', () => setWays({ gid: current, open: true })], ['Upload a picture', () => onPlaceImage?.()], cmd('Copy as SVG', 'copy-svg', !g.contours.length && !g.components?.length), cmd('Download as SVG', 'save-svg', !g.contours.length && !g.components?.length), cmd('Empty this glyph', 'empty-glyph', !g.contours.length && !g.components?.length), cmd('Versions of this glyph…', 'versions'), ['Fit in the window', fitNow]);
    const tall = rows.reduce((h, row) => h + (row === '-' ? 9 : L.touch ? 40 : 32), 12);
    setMenu({ x: Math.max(4, Math.min(L.px, size.w - 246)), y: Math.max(4, Math.min(L.py, size.h - tall)), rows, held: L.touch, tall: size.h - 8 });
  };
  const closeRapid = (pts) => {
    setRapid(null);
    const c = pts && roundedCorners(rapidContour(pts) || [], tab.rapidRadius || 0);
    if (c?.length) addDrawn(c, 'Drew with the rapid pen');
  };

  // Pen: click for a corner, drag for a smooth point, click the first point to close
  const PEN_HIT = 11; // a little wider than for points: closing must be easy to hit
  const near2 = (p, L, reach = reachOf(L, PEN_HIT, 22)) => Math.hypot(SX(act.ox + p.x) - L.sx, SY(act.by + p.y) - L.sy) <= reach;
  // The Easy curve and Straight lines: points are set and the curve goes through them by itself (easyPenTool.js), with any pointer
  const easyDown = (e, L, cs, on) => {
    const knots = knotsOf(cs[on.ci], on); const far = farFrom(L);
    if (knots.length > 2 && near2(knots[0], L, reachOf(L, PEN_HIT, 28)) && !e.altKey) { drag.current = { kind: 'penclose', start: L, pen: on, base: cs }; return; }
    const i = knots.indexOf(nearestOf(knots, far, reachOf(L, PEN_HIT, 22))); // a point that is there: take hold of it
    if (i >= 0) {
      if (e.altKey) { const res = easyRemove(cs, on, i); if (res) { setPen(res.pen); commitOutline(res.contours, 'Removed a point'); } else toast(tr('A line keeps two points. Backspace takes the last one back.'), { id: 'pen-two' }); return; }
      const was = lastKnot.current; lastKnot.current = { i, fresh: !!was?.fresh && was.i === i && e.timeStamp - was.t < 600, t: e.timeStamp, touch: L.touch };
      drag.current = { kind: 'knot', start: L, pen: on, base: cs, i, move: knots[i] }; return;
    }
    // on the curve itself a point is added to it
    const mid = knots.length > 1 ? easyInsert(cs, on, { x: L.gx, y: L.gy }, reachOf(L, 7, 18) / s) : null;
    if (mid) { lastKnot.current = { i: mid.pen.pick, fresh: false, t: e.timeStamp, touch: L.touch }; setPen(mid.pen); commitOutline(mid.contours, 'Added a point'); return; }
    const last = knots[knots.length - 1]; const at = e.shiftKey && last ? at45(last, { x: L.gx, y: L.gy }) : snapPoint(L.gx, L.gy);
    const res = easyAdd(cs, on, at, (penMode === 'lines') !== !!e.altKey); const mine = knotsOf(res.contours[on.ci], res.pen)[knots.length];
    setDraft(res.contours); setPen(res.pen); setPointSel(new Set()); lastKnot.current = { i: knots.length, fresh: true, t: e.timeStamp, touch: L.touch };
    drag.current = { kind: 'knot', start: L, pen: res.pen, base: res.contours, i: knots.length, move: e.shiftKey ? mine : { ...mine, x: L.gx, y: L.gy }, fresh: true }; // (dragged on, a new point follows the pointer, not the line that caught the click)
  };
  /** The point in hand of an Easy shape made a corner or smooth (`i`: another one). */
  const easyCorner = (corner, i = null) => {
    const on = pen?.easy && easyOn(g.contours, pen); if (!on) return;
    const k = Math.min(i ?? on.pick ?? Infinity, on.knots.length - 1); const res = easyTurn(g.contours, on, k, corner); setPen(res.pen); commitOutline(res.contours, corner ? 'Made a corner' : 'Made a smooth point');
  };
  /** Another way of the Pen: the shape in hand goes on that way where it can (one with handles of its own stays as it is). */
  const setPenMode = (to) => {
    keepPenMode(to); setTab({ penMode: to }); const on = pen && (pen.easy ? easyOn(g.contours, pen) : penOn(g.contours, pen)); if (!on) return;
    if (to === 'handles') { if (on.easy) setPen(penOn(g.contours, { ...on, easy: false, knots: null, handle: null, handles: {} })); return; }
    if (!on.easy && couldBeEasy(g.contours[on.ci])) setPen(easyOn(g.contours, { ...on, easy: true, knots: null, pick: null }));
  };
  const penDown = (e, L) => {
    const cs = g.contours; let on = penNow.current?.easy ? easyOn(cs, penNow.current) : penOn(cs, penNow.current);
    if (on?.easy && !stillEasy(cs, on)) { on = penOn(cs, { ...on, easy: false, knots: null, handle: null, handles: {} }); setPen(on); } // a handle of it was changed by hand: it goes on as a shape with handles
    if (on?.easy) { easyDown(e, L, cs, on); return; }
    if (on) {
      const c = cs[on.ci]; const last = c[c.length - 1];
      if (c.length > 1 && near2(c[0], L)) { drag.current = { kind: 'penclose', start: L, pen: on, base: cs }; return; }
      // on the last point: the next stretch starts afresh; dragging pulls a new handle out of it
      if (near2(last, L, reachOf(L, HIT, 12))) {
        const res = penSharp(cs, on);
        setDraft(res.contours); setPen(res.pen);
        drag.current = { kind: 'pen', start: L, pen: res.pen, at: c.length - 1, inIndex: null, base: res.contours, alone: true };
        return;
      }
      const res = penAdd(cs, on, e.shiftKey ? at45(last, { x: L.gx, y: L.gy }) : snapPoint(L.gx, L.gy));
      setDraft(res.contours); setPen(res.pen); setPointSel(new Set([keyOf(on.ci, res.at)]));
      drag.current = { kind: 'pen', start: L, pen: res.pen, at: res.at, inIndex: res.inIndex, base: res.contours };
      return;
    }
    // points that are there already: drag them; Alt-click takes one away and keeps the curve (a double click: corner or smooth)
    const key = pointAt(L);
    if (key) {
      const [ci, pi] = parseKey(key); const p = cs[ci][pi];
      if (e.altKey && p.on) { removeKept(new Set([key])); return; }
      setPointSel(new Set([key]));
      drag.current = { kind: 'points', start: L, keys: movingSet(cs, new Set([key])), base: contours, anchor: p };
      return;
    }
    // on an outline, the pen adds a point to it
    if (addOnOutline(L, drawSet)) return;
    if (penMode !== 'handles') {
      const res = inHand(easyStart(cs, snapPoint(L.gx, L.gy), (penMode === 'lines') !== !!e.altKey)); setDraft(res.contours); setPen(res.pen); setPointSel(new Set());
      lastKnot.current = { i: 0, fresh: true, t: e.timeStamp, touch: L.touch };
      drag.current = { kind: 'knot', start: L, pen: res.pen, base: res.contours, i: 0, move: knotsOf(res.contours[res.pen.ci], res.pen)[0], fresh: true }; return;
    }
    const res = inHand(penStart(cs, snapPoint(L.gx, L.gy)));
    setDraft(res.contours); setPen(res.pen); setPointSel(new Set([keyOf(res.pen.ci, 0)]));
    drag.current = { kind: 'pen', start: L, pen: res.pen, at: 0, inIndex: null, base: res.contours };
  };
  // The last line of the pencil, as long as it stands as it was made: the slider fits it again from the hand's own line
  const lastPencil = useRef(null); const [pencilLast, setPencilLast] = useState(null); // { gid, raw, unit, close, made } · what the bar says of it: { nodes }
  const pencilRefit = (v) => {
    setTab({ pencilTrue: v }); const last = lastPencil.current; if (!last || last.gid !== current || !g) return;
    const { at, turned } = findMade(g.contours, last.made); if (at < 0) { lastPencil.current = null; setPencilLast(null); return; }
    const res = pencilShape(last.raw, 1 - v / 100, { close: last.close, unit: last.unit }); if (!res || !res.closed) return;
    const c = turned ? reverseContour(res.contour) : res.contour; last.pending = { next: g.contours.map((x, i) => (i === at ? c : x)), c };
    setDraft(last.pending.next); setPencilLast({ nodes: res.nodes });
  };
  const pencilRefitEnd = () => { const last = lastPencil.current; const p = last?.pending; if (!p) return; last.pending = null; last.made = p.c; setPointSel(new Set()); commitOutline(p.next, 'Fitted the pencil line again'); };
  useEffect(() => { lastPencil.current = null; setPencilLast(null); }, [current]);
  const slideArm = useRef(null); // the point "Slide along the curve" was chosen for: the next drag on it slides it (a finger has no Alt)
  const [simplify, setSimplify] = useState(null); // "Simplify" as it stands: { amount, sel, before, after }
  const simplified = (amount, sel) => simplifyOutline(g.contours, sel, amount, { upm: project.upm, set: grown ? null : pick });
  const simplifyTo = (amount, sel = simplify?.sel || null) => { const res = simplified(amount, sel); setDraft(res.contours === g.contours ? null : res.contours); setSimplify({ amount, sel, before: res.before, after: res.after }); };
  const simplifyEnd = (keep) => {
    const now = simplify; setSimplify(null); if (!now || !g) { setDraft(null); return; }
    if (!keep) { setDraft(null); return; }
    const res = simplified(now.amount, now.sel); if (res.contours === g.contours) { setDraft(null); return; }
    setPointSel(new Set()); setTab({ simplify: now.amount }); commitOutline(res.contours, 'Simplified'); toast.success(tr('{a} → {b} points', { a: res.before, b: res.after }), { id: 'simplified' });
  };
  // the letter is not worked on under the outline that is only offered: a press on it, or another change of the letter, lets that go
  const dropOffer = () => { if (simplify) flushSync(() => simplifyEnd(false)); };
  useEffect(() => { if (simplify) simplifyEnd(false); }, [g, mode]); // eslint-disable-line react-hooks/exhaustive-deps
  // what the menus of the window ask of the canvas
  useEffect(() => {
    if (!canvasDo) return undefined;
    canvasDo.current = {
      simplify: () => { if (!g || !pointsMeant(g.contours, pointSel.size ? pointSel : null, grown ? null : pick)) return false; simplifyTo(tab.simplify ?? 30, pointSel.size ? pointSel : null); return true; },
      flash: (cs) => setWasShape({ d: contoursToPath(cs, 1), at: Date.now(), gid: current }),
      keys: () => keyPointer(),
      turn: (way) => setTurn(way === 0 ? (upright ? null : 0) : stepTurn(turn, way)),
      slide: (key) => { slideArm.current = key; toast(tr('Drag the point: it slides along its curve.'), { id: 'slide' }); },
    };
    return () => { canvasDo.current = null; };
  });
  const [wasShape, setWasShape] = useState(null); // the outline as it was before it was tidied: seen for a moment
  const justAdded = useRef(null); // the point a click put on the outline, and when: the second click of a double click does not turn it
  /** A point added where the pointer lies on the outline (the shape stays); false when it lies on none. */
  const addOnOutline = (L, set = pick) => {
    const cs = g.contours; const reach = reachOf(L, HIT, 18) / s;
    const hit = nearestOnOutline(cs, { x: L.gx, y: L.gy }, reach, grown ? null : set); const near = cs.length ? nearestSegment(masked(cs, set), L.gx, L.gy) : null;
    if (hit && (!near || hit.d <= near.dist + 0.5)) { const res = addPointAt(cs, hit.ci, hit.i, hit.t); if (res) { justAdded.current = { t: performance.now() }; setPointSel(new Set([res.key])); commitOutline(res.contours, 'Added a point'); return true; } }
    if (near && near.dist <= reach) { const res = insertPoint(cs, near.ci, near.seg, near.t); justAdded.current = { t: performance.now() }; setPointSel(new Set([res.key])); commitOutline(res.contours, 'Added a point'); return true; }
    return false;
  };
  /** Chosen points taken away with the curve kept (a contour of TrueType curves: as it always was). */
  const removeKept = (sel) => {
    const res = removePoints(g.contours, sel); setPointSel(new Set());
    if (res.contours === g.contours) { toast(tr('This point holds the shape: a shape keeps two points, one of straight lines three.'), { id: 'point-stays' }); return; }
    commitOutline(res.contours, !res.removed ? 'Drew handles in' : res.removed === 1 ? 'Removed a point' : 'Removed points');
  };
  /** Corner ↔ smooth for the point at `key`: a smooth one gets its handles in one line. */
  const turnPoint = (key) => { const res = togglePointAt(g.contours, key); if (res.contours === g.contours) return; setPointSel(new Set([res.key])); commitOutline(res.contours, res.smooth ? 'Made a smooth point' : 'Made a corner'); };
  // live strokes: the line a stroke was painted along, to bend it and to give it another brush
  const [strokePick, setStrokePick] = useState(null);
  const [bentNow] = useState(() => liveStore(null, Object.is)); const setBent = bentNow.set; // the stroke as it is while it is bent, moved, widened or laid again: read by the small part that draws it
  const shapeOfNow = useMemo(() => shapesOf(project), [project]);
  const strokes = useMemo(() => (tool === 'stroke' && mode === 'draw' && g ? strokesOf(g).filter(x => !pick || pick.has(x.idx[0])).map(x => x.item) : []), [tool, mode, g, pick]);
  const picked = strokes.find(x => x.id === strokePick) || (strokes.length === 1 ? strokes[0] : null);
  const strokeIn = (list, L) => {
    let best = null;
    list.forEach((it) => it.line.forEach(([x, y], i) => { const [nx, ny] = it.line[i + 1] || [x, y]; const l2 = (nx - x) ** 2 + (ny - y) ** 2 || 1; const t = Math.max(0, Math.min(1, ((L.gx - x) * (nx - x) + (L.gy - y) * (ny - y)) / l2)); const q = Math.hypot(x + (nx - x) * t - L.gx, y + (ny - y) * t - L.gy); if (q <= Math.max(it.size / 2, reachOf(L, 9, 16) / s) && (!best || q < best.q)) best = { q, it }; }));
    return best?.it || null;
  };
  const strokeAt = (L) => strokeIn(strokes, L);
  const restroke = (fn, label, gids = [current], opts = {}) => loadPathOps().then(() => { let n = 0; apply((p) => { const made = strokesOfMany(p, gids, fn); n = made.n; return made.project; }, label, opts); return n; }).catch(() => { toast.error('The shape tools could not load.'); return 0; }); // (in how many letters)
  /** The Brush's own settings, and with "Change the last stroke too" the stroke painted last goes along (strokeSets.js). */
  const setBrushTab = (patch) => { setTab(patch); const to = tool === 'brush' && tab.brushLast && lastLive && !redoItem ? strokePatch(patch, level => strokeSteady(level, s, { follow: aids.follow !== false })) : null; if (to) restroke(it => (it.id === lastLive.id ? restyled(it, to) : it), 'Changed the last stroke', [current], { merge: true }); };
  const smoothStrokes = (level, all) => restroke(it => (all ? smoothed(it, level, project.upm) : picked && it.id === picked.id ? smoothed(it, level, project.upm) : it), all ? 'Smoothed the strokes of the letter' : 'Smoothed a stroke', [current], { merge: true });
  const updateStrokes = (where, seen) => restroke(updated(seen.brush), 'Updated strokes to the brush', where === 'font' ? seen.gids : [current]).then(n => n && toast.success(tr(n !== 1 ? 'Strokes updated in {n} letters' : 'Strokes updated in 1 letter', { n }), { id: 'strokes' }));
  const asleep = useMemo(() => (tool === 'stroke' && mode === 'draw' && g?.meta?.asleep && !master ? asleepCount(g) : 0), [tool, mode, g, master]);
  const wake = () => { if (refuse()) return; loadPathOps().then(() => { setPointSel(new Set()); apply(p => wakeStrokes(p, current, inHandNow), 'Made strokes again'); }).catch(tellFault); };
  /** Take a stroke away (out of a joined shape as well, which is made again without it). */
  const dropStroke = (id) => loadPathOps().then(() => { apply(p => removePiece(p, current, id), 'Removed a stroke'); setStrokePick(null); }).catch(tellFault);
  const drawAgain = (it) => { setRedoing({ gid: current, id: it.id }); onTool?.('brush'); toast(tr(noKeys() ? 'Draw the stroke again: the new line takes the place of the coloured one.' : 'Draw the stroke again: the new line takes the place of the coloured one. Esc leaves it as it was.'), { id: 'redo-stroke' }); };
  useEffect(() => { if (!redoing) toast.dismiss('redo-stroke'); }, [redoing]);
  useEffect(() => { if (redoing && tool !== 'brush') setRedoing(null); }, [tool]); // eslint-disable-line react-hooks/exhaustive-deps -- (another tool: the stroke stays as it was)
  /** Whether a contour is of the layer in hand and in sight. */
  const inHandNow = (i) => (!drawSet || drawSet.has(i)) && !hidden?.has(g.contours[i]);
  const joinable = useMemo(() => (tool === 'brush' && g?.meta?.live?.length && !g.components?.length && !master && hand?.kind !== 'sketch' ? strokesOf(g).filter(x => x.idx.every(inHandNow)).length : 0), [tool, g, master, hand, drawSet, hidden]); // eslint-disable-line react-hooks/exhaustive-deps
  const joinLive = () => { if (refuse()) return; loadPathOps().then(() => { setPointSel(new Set()); apply(p => joinStrokes(p, current, inHandNow), 'Joined the strokes'); onSay?.(tr('One shape now. The Stroke tool still changes each stroke.')); }).catch(tellFault); };
  const partLive = () => { if (refuse()) return; loadPathOps().then(() => { setPointSel(new Set()); apply(p => partStrokes(p, current, inHandNow), 'Took the strokes apart'); }).catch(tellFault); };
  // the dot of a stroke that was clicked: how the nib is held there (strokeWidths.js)
  const [nodePick, setNodePick] = useState(null); const nodeMark = useMemo(() => (picked && nodePick?.id === picked.id && takesWidths(picked) ? widthMarks(picked).find(m => m.i === nodePick.i) || null : null), [picked, nodePick]);
  const nodeBase = picked && nodeMark ? { size: picked.size, thinness: picked.brush.nib.thinness, angle: picked.brush.nib.angle } : null; const nodeNib = nodeBase ? nibAt(cleanNibs(picked.nibs), nodeMark.at, nodeBase) : null;
  const setNode = (patch) => { if (!nodeBase) return; const gaps = widthMarks(picked).filter(m => Math.abs(m.at - nodeMark.at) > 1e-6).map(m => Math.abs(m.at - nodeMark.at)); const reach = Math.max(0.03, Math.min(0.5, gaps.length ? Math.min(...gaps) : 0.5)); restroke(it => (it.id === picked.id ? { ...it, nibs: addOverride(it.nibs, nodeMark.at, patch, { base: nodeBase, reach }) } : it), 'Changed the nib at a dot', [current], { merge: true }); };
  /** The thinning of joins, for every live stroke of the font and for what is painted from now on. */
  const joinsOfFont = (v) => { const gids = project.glyphs.flatMap((x, i) => (!x.removed && x.meta?.live?.some(it => it.kind === 'stroke' || it.kind === 'join') ? [i] : [])); loadPathOps().then(() => { let n = 0; apply((p) => { const made = rejoin(changePieces(setSource(p, { settings: { ...(sourceOf(p).settings || {}), thinJoins: v || undefined } }), gids, it => (it.kind === 'stroke' && isNewBrush(it.brush) && (it.brush.thinJoins || 0) !== v ? { ...it, brush: { ...it.brush, thinJoins: v || undefined } } : it)), gids); n = staying(p, made, gids).length; return made; }, 'Thinned the joins of the font'); if (n || !gids.length) toast.success(tr(n === 1 ? 'Joins set in 1 letter' : 'Joins set in {n} letters', { n }), { id: 'joins' }); }).catch(tellFault); };
  const strokesInFont = useMemo(() => { if (!picked) return null; let n = 0; let letters = 0; project.glyphs.forEach((x) => { const k = x.removed ? 0 : (x.meta?.live || []).reduce((m, it) => m + (it.kind === 'stroke' ? 1 : it.kind === 'join' ? it.items.length : 0), 0); if (k) { n += k; letters++; } }); return { strokes: n, letters }; }, [!picked, project.glyphs]); // eslint-disable-line react-hooks/exhaustive-deps
  const spreadStroke = (where) => {
    const like = picked; if (!like) return;
    const gids = where === 'font' ? project.glyphs.flatMap((x, i) => (!x.removed && x.meta?.live?.some(it => it.kind === 'stroke' || it.kind === 'join') ? [i] : [])) : [current];
    restroke(it => (it.kind === 'stroke' ? { ...it, size: like.size, brush: like.brush } : it), 'Changed every stroke', gids).then(n => n && toast.success(where === 'font' ? `Strokes of ${n} ${n === 1 ? 'glyph' : 'glyphs'} changed` : 'Every stroke of this letter changed', { id: 'strokes' }));
  };
  const [leftOff, setLeftOff] = useState(null); // the shape the pen stopped at without closing it
  // leaving the pen: contours of one or two points go
  const endPen = useCallback(() => {
    if (!pen) return;
    const c = g?.contours[pen.ci];
    // a shape left open is a shape too: turned the right way round when the hand went the other way
    const left = c && penDone(g.contours, pen, runIn(g.contours));
    if (left && left.contours !== g.contours) { setPointSel(s => pickAgain(g.contours, left.contours, s)); applyTo((p) => outlineEdit(p, current, (cs, vg) => (cs[pen.ci] ? penDone(cs, pen, runInHand(vg, layerPick)).contours : null), { master, hand: layerPick }), stepName(left.label)); }
    setLeftOff(c && c.length >= 3 && left.contours.length === g.contours.length ? { gid: current, pen: { ...pen, ci: left.at }, last: c[c.length - 1], made: left.contours[left.at], count: left.contours.length } : null);
    if (c && c.filter(q => q.on).length === 2 && left.contours.length < g.contours.length) toast(tr('Two points make no shape, so the line went. Undo brings it back.'), { id: 'pen-two' });
    setPen(null);
  }, [pen, g, apply, applyMain, master, layerPick, current, setPen, setPointSel]); // eslint-disable-line react-hooks/exhaustive-deps
  /** Esc in the pen: a line of two points makes no shape and would be lost, so the first Esc says so and keeps it. */
  const penTwo = useRef(0);
  const escPen = () => { const c = pen && g?.contours[pen.ci]; if (c && c.filter(q => q.on).length === 2 && performance.now() - penTwo.current > 5000) { penTwo.current = performance.now(); onSay?.(tr('Two points make no shape yet. Go on, or press Esc again to let the line go.')); toast(tr('Two points make no shape yet. Go on, or press Esc again to let the line go.'), { id: 'pen-two', duration: 4000 }); return; } penTwo.current = 0; endPen(); };
  // another project takes the place of this one: the pen ends before this one is saved
  useEffect(() => { if (!endDrawing) return undefined; endDrawing.current = endPen; return () => { if (endDrawing.current === endPen) endDrawing.current = null; }; }, [endDrawing, endPen]);
  const goesOn = !pen && leftOff && leftOff.gid === current && g ? takenUp(g.contours, leftOff) : null; const canGoOn = !!goesOn;
  const penGoOn = () => {
    if (!canGoOn) return;
    const cs = goesOn.contours; // (it was turned when the pen left it)
    commitOutline(cs, 'Went on with the shape');
    const on = goesOn.pen.easy ? easyOn(cs, goesOn.pen) : penOn(cs, goesOn.pen); if (on) { setPen(on); setPointSel(on.easy ? new Set() : new Set([keyOf(on.ci, on.n - 1)])); } setLeftOff(null);
  };
  const penFinish = (pull = null) => {
    const on = pen?.easy ? easyOn(g.contours, pen) : penOn(g.contours, pen);
    setPen(null); setLeftOff(null);
    if (!on) return;
    const c = g.contours[on.ci];
    if (on.easy) {
      const done = easyClose(g.contours, on); setPointSel(new Set());
      if (done.length < g.contours.length) { commitOutline(done, 'Removed an unfinished contour'); return; }
      const { contours: next, hole } = drawnIn(done, on.ci, runIn(done)); commitOutline(next, hole ? 'Cut a hole' : 'Closed the contour'); return;
    }
    // one point, or two joined by a straight line, hold no ink
    if (c.filter(p => p.on).length < 2 || (c.length < 3 && !on.handle && !pull)) { setPointSel(new Set()); commitOutline(g.contours.filter((_, i) => i !== on.ci), 'Removed an unfinished contour'); return; }
    const { contours: next, hole, at } = drawnIn(penClose(g.contours, on, pull), on.ci, runIn(g.contours));
    setPointSel(new Set([keyOf(at, 0)]));
    commitOutline(next, hole ? 'Cut a hole' : 'Closed the contour');
  };
  const penUndoPoint = () => {
    const on = pen?.easy ? easyOn(g.contours, pen) : penOn(g.contours, pen);
    if (!on) { setPen(null); return; }
    const res = on.easy ? easyBack(g.contours, on) : penBack(g.contours, on);
    setPen(res.pen); setPointSel(res.pen && !on.easy ? new Set([keyOf(res.pen.ci, res.pen.n - 1)]) : new Set());
    commitOutline(res.contours, 'Took a point back');
  };
  // an undo, or a point deleted, while drawing: the pen goes on from what is there
  useEffect(() => { if (pen && g && !drag.current && pen.n !== g.contours[pen.ci]?.length) setPen(pen.easy ? easyOn(g.contours, pen) : penOn(g.contours, pen)); }, [g]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (tool !== 'pen' || mode !== 'draw') endPen();
    if (!['rapid', 'hand', 'zoom'].includes(tool) || mode !== 'draw') setRapid(null); // looking round does not end a Rapid shape
  }, [tool, mode]); // eslint-disable-line react-hooks/exhaustive-deps
  // Backspace, Enter and Esc belong to the shape being drawn, before anything else
  const onStroke = tool === 'stroke' && mode === 'draw' && !!picked; const onRuler = tool === 'ruler' && mode === 'draw' && !!ruler;
  const shapeKeys = (e) => {
    const t = e.target;
    if (fieldTakes(e)) return;
    if (e.ctrlKey || e.metaKey || e.altKey || dialogOpen() || t?.closest?.(PANELS) || (e.key === 'Enter' && keyedControl(t))) return;
    const act2 = { Backspace: pen ? penUndoPoint : () => setRapid(l => (l && l.length > 1 ? l.slice(0, -1) : null)), Enter: pen ? () => penFinish() : () => closeRapid(rapid), Escape: pen ? escPen : () => setRapid(null) };
    if (onStroke) { delete act2.Enter; act2.Backspace = () => dropStroke(picked.id); act2.Escape = () => setStrokePick(null); }
    if (onRuler) { delete act2.Enter; act2.Backspace = () => { saveRulers(laid.filter(q => q.id !== ruler.id), 'Removed a ruler'); setRulerPick(null); }; act2.Escape = () => setRulerPick(null); }
    if (again) { delete act2.Enter; delete act2.Backspace; act2.Escape = () => setAgain(false); }
    if (redoItem && !drag.current) { delete act2.Enter; delete act2.Backspace; act2.Escape = () => { setRedoing(null); onTool?.('stroke'); }; }
    act2.Delete = act2.Backspace;
    if (!act2[e.key]) return;
    e.preventDefault(); e.stopImmediatePropagation(); if (e.key !== 'Escape' || !dropDrag()) act2[e.key]();
  };
  const shapeHasKeys = active && (!!pen || !!rapid || onStroke || onRuler || again || !!redoItem);
  useEffect(() => {
    if (!shapeHasKeys) return undefined;
    const key = (e) => { settle(); heard.current.shapeKeys(e); };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [shapeHasKeys, moves, waysOpen, !!menu]); // eslint-disable-line react-hooks/exhaustive-deps -- (put on again when the card or the menu opens: their Esc comes first, as it did)

  const onDouble = (e) => {
    if (!act) return;
    if (mode === 'draw' && g && tool === 'pen' && pen) {
      if (!pen.easy) { penFinish(); return; }
      // on a point that was there: corner or smooth; on the one the first click set, with a mouse: the shape is closed (two quick taps of a finger are two points)
      const was = lastKnot.current; if (was && !was.fresh) easyCorner(!knotsOf(g.contours[pen.ci], pen)[was.i]?.corner, was.i); else if (was && !was.touch) penFinish();
      return;
    }
    if (mode === 'draw' && tool === 'ruler') {
      const L = local(e); if (ruler?.shape !== 'curve' || ruler.lock) return;
      const h = nearestOf(rulerHandles(ruler), farFrom(L), 12); const next = h ? dropCurvePoint(ruler, Number(h.id.slice(1))) : nearestEdge([ruler], { x: L.gx, y: L.gy }, 12 / s) ? addCurvePoint(ruler, { x: L.gx, y: L.gy }) : ruler;
      if (next !== ruler) saveRulers(laid.map(q => (q.id === ruler.id ? next : q)), h ? 'Took a point off a ruler' : 'Added a point to a ruler'); return;
    }
    if (mode === 'draw' && g && tool === 'rapid') { if (rapid?.length > 2 && performance.now() - tapped.current > 700) closeRapid(rapid); return; }
    if (mode === 'draw' && g && tool === 'stroke' && picked) { const L = local(e); if (strokeAt(L)?.id === picked.id && !strokeKnots(picked).some(q => near2(q, L, reachOf(L, 9)))) restroke(it => (it.id === picked.id ? addKnot(it, L.gx, L.gy) : it), 'Added a bend'); return; }
    if (mode !== 'draw' || !g || !['select', 'points', 'pen'].includes(tool)) return;
    const L = local(e);
    const key = pointAt(L);
    if (key && cubicOnly(g.contours[parseKey(key)[0]]) && !g.contours[parseKey(key)[0]][parseKey(key)[1]].on) { const next = squareHandle(g.contours, key); if (next) { setPointSel(new Set([key])); commitOutline(next, 'Set a handle level or upright'); } return; }
    if (key && cubicOnly(g.contours[parseKey(key)[0]])) { if (g.contours[parseKey(key)[0]][parseKey(key)[1]].on && !(justAdded.current && performance.now() - justAdded.current.t < 700)) turnPoint(key); return; }
    if (tool === 'pen') return;
    if (key) {
      // a double click on a point switches it between corner and smooth
      const [ci, pi] = parseKey(key);
      const p = g.contours[ci][pi];
      if (!p.on) return;
      const next = g.contours.map((c, i) => (i !== ci ? c : c.map((q, j) => (j === pi ? (q.smooth ? { ...q, smooth: undefined } : { ...q, smooth: true }) : q))));
      commitOutline(next, p.smooth ? 'Made a corner' : 'Made a smooth point');
      return;
    }
    const near = contours.length ? nearestSegment(masked(contours, pick), L.gx, L.gy) : null;
    if (near && near.dist * s <= HIT) {
      // a double click on the outline takes the whole contour
      setPointSel(new Set(contours[near.ci].map((_, pi) => keyOf(near.ci, pi))));
    }
  };

  const selectItem = (i) => {
    const it = layout[i];
    if (!it) return;
    setTab({ activeIdx: i });
    if (it.gid !== current) { setCurrent(it.gid); setPointSel(new Set()); }
  };
  // the letter one steps to, or the pair, is said aloud
  const told = useRef(`${mode}|${current}|${activeIdx}`);
  useEffect(() => {
    const now = `${mode}|${current}|${activeIdx}`; if (told.current === now || !g) return;
    told.current = now; const say = (x) => [charOf(x), x.name].filter(Boolean).join(', ');
    if (mode === 'kern' && activeIdx > 0 && layout[activeIdx - 1].line === layout[activeIdx].line) { const [L, R] = pairAt(activeIdx); onSay?.(`${say(L)} ${say(R)}: ${kernFor(project, L.name, R.name).value}`); } else onSay?.(`${say(g)}, ${tr('Width').toLowerCase()} ${r(g.advance)}`);
  }); // (it looks each time, for the pair is known once the line is set)
  // a line just typed without the open glyph in it: its first letter is the one at hand
  const pickFirst = useRef(false); const [inLine, setInLine] = useState(false);
  useEffect(() => { if (!pickFirst.current) return; pickFirst.current = false; const at = activeIdx < 0 ? (fromRight ? layout.findLastIndex(it => it.gid > 0) : layout.findIndex(it => it.gid > 0)) : -1; /* the first letter of a line from the right stands last */ if (at >= 0) selectItem(at); }, [tab.text]); // eslint-disable-line react-hooks/exhaustive-deps
  // The pair as the font stores it: in reading order, so in right-to-left text (clusters going
  // down from left to right) the glyph on the right comes first
  const pairAt = (idx) => {
    const a = layout[idx - 1]; const b = layout[idx];
    return pairInOrder(project, a, b).map(i => project.glyphs[i]);
  };
  // a sign that has a place on the letter beside it: Features › Marks moves it there
  const signOn = useMemo(() => {
    if (!g || activeIdx < 0 || !onMarks) return null;
    const sets = (project.anchors || []).filter(c => c.kind !== 'mark' && c.marks?.[g.name]); if (!sets.length) return null;
    for (const d of [-1, 1, -2, 2]) { const it = layout[activeIdx + d]; const x = it && it.line === layout[activeIdx]?.line && project.glyphs[it.gid]; if (x && sets.some(c => c.bases?.[x.name])) return x; }
    return null;
  }, [project, g, layout, activeIdx, onMarks]);
  const kernPair = (idx, fn, exception = false, opts = {}) => {
    const [L, R] = pairAt(idx);
    apply((p) => setKern(p, L.name, R.name, r(fn(kernFor(p, L.name, R.name).value)), { exception }), `Kerned ${L.name} ${R.name}`, opts);
  };

  // ---------------------------------------------------------------------------
  // Keys on the canvas: nudge, Tab through the line, Space to pan, modes
  // ---------------------------------------------------------------------------
  const [spaceHeld, setSpaceHeld] = useState(false); const [eyeHeld, setEyeHeld] = useState(false);
  useEffect(() => { const off = () => setSpaceHeld(false); if (!active) off(); window.addEventListener('blur', off); return () => window.removeEventListener('blur', off); }, [active]); // (its end is not heard of in another window, or behind a dialog)
  useEffect(() => { const on = (e) => setEyeHeld(!!e.detail); window.addEventListener(SOLID_EVENT, on); return () => window.removeEventListener(SOLID_EVENT, on); }, []);
  const tabOut = useRef(false); // after Esc, Tab goes on to the toolbars
  // the drawing takes the keyboard when it opens and nothing else has it
  useEffect(() => { if (!focusText && !dialogOpen() && (!document.activeElement || document.activeElement === document.body)) svgRef.current?.focus({ preventScroll: true }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // the pointer of the keys: { x, y, down } in units of the letter, or null
  const [keyAt, setKeyAt] = useState(null); const keyAtNow = useRef(null); const putKeyAt = (v) => { keyAtNow.current = v; setKeyAt(v); };
  const clientOf = (p) => { const b = wrapRef.current.getBoundingClientRect(); const q = T.toWin(SX(act.ox + p.x), SY(act.by + p.y)); return { x: b.left + q.x, y: b.top + q.y }; };
  const keyPointerOff = (lift = true) => { const at = keyAtNow.current; if (!at) return; if (at.down && act && svgRef.current) sayPointer(svgRef.current, lift ? 'up' : 'cancel', clientOf(at), false); putKeyAt(null); };
  const keyPointer = () => { if (keyAtNow.current) { keyPointerOff(); return; } if (mode !== 'draw' || !act || !g) return; const b = wrapRef.current.getBoundingClientRect(); const c = local({ clientX: b.left + size.w / 2, clientY: b.top + size.h / 2, pointerType: 'mouse' }); const mid = { x: r(c.gx), y: r(c.gy) }; putKeyAt({ ...mid, down: false }); svgRef.current?.focus({ preventScroll: true }); };
  useEffect(() => { if (keyAtNow.current && !keyAtNow.current.down) putKeyAt(null); else if (keyAtNow.current) keyPointerOff(false); }, [current, mode]); // eslint-disable-line react-hooks/exhaustive-deps
  /** @returns {boolean}  the key was its own */
  const byKeyPointer = (e) => {
    const at = keyAtNow.current; const el = svgRef.current; if (!at || !act || !el) return false; const does = keyPointerDoes(e, at, T.deg); if (!does) return false;
    e.preventDefault();
    if (does.off) putKeyAt(null);
    else if (does.click) { sayPointer(el, 'move', clientOf(at), false); sayPointer(el, 'down', clientOf(at), true); sayPointer(el, 'up', clientOf(at), false); }
    else if ('down' in does) { sayPointer(el, 'move', clientOf(at), at.down); sayPointer(el, does.down ? 'down' : 'up', clientOf(at), does.down); putKeyAt({ ...at, down: does.down }); }
    else if ('x' in does) {
      const next = { ...at, ...does }; const c = clientOf(next); const b = wrapRef.current.getBoundingClientRect(); if (c.x < b.left + 4 || c.x > b.right - 4 || c.y < b.top + 4 || c.y > b.bottom - 4) return true; // (it stays in the window)
      // a stroke gets a place every few units, as a hand would leave them
      const far = Math.hypot(next.x - at.x, next.y - at.y); const n = at.down ? Math.max(1, Math.ceil(far / 10)) : 1; for (let i = 1; i <= n; i++) sayPointer(el, 'move', clientOf({ x: at.x + (next.x - at.x) * i / n, y: at.y + (next.y - at.y) * i / n }), at.down); putKeyAt(next);
    }
    return true;
  };
  const keyDown = (e) => {
    {
      const t = e.target;
      if (e.defaultPrevented || dialogOpen()) return; // a dialog, a menu or a row of tabs took it
      if (fieldTakes(e)) return;
      if (!['Tab', 'Shift', 'Escape'].includes(e.key)) tabOut.current = false;
      if (t?.closest?.(PANELS) && e.key !== '[' && e.key !== ']') return;
      if (['Tab', ' ', 'Enter'].includes(e.key) && keyedControl(t)) return;
      if (keyAtNow.current && byKeyPointer(e)) return;
      if (e.key === ' ') { e.preventDefault(); if (!e.repeat) setSpaceHeld(true); return; } // (held down as well, or a tool button that was clicked last is pressed once more when Space goes up)
      if (e.code === 'Digit4' && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); holdSpin(true); return; } // (by its place on the keyboard: a Bangla or Arabic one has another sign there, and Shift another still)
      if (!e.ctrlKey && !e.metaKey && !e.altKey && ['1', '2', '3'].includes(e.key)) { e.preventDefault(); onMode(MODES[+e.key - 1].id); return; }
      if (e.key === ';' && mode === 'kern') {
        e.preventDefault();
        if (activeIdx <= 0 || layout[activeIdx - 1].line !== layout[activeIdx].line) return;
        const ids = pairAt(activeIdx).map(q => project.glyphs.indexOf(q));
        const v = autoPair(project, ids[0], ids[1], frame);
        if (v === null) toast('Draw both letters and a straight letter of the script first.', { id: 'kern-auto' }); else kernPair(activeIdx, () => v, e.altKey);
        return;
      }
      if (e.key === 'Tab' && !(e.ctrlKey || e.metaKey)) { // (with Ctrl it goes from tab to tab of the window)
        // from letter to letter; from the ends of the line, after Esc, or with the keyboard nowhere, it goes on to the toolbars
        const at = activeIdx < 0 ? 0 : activeIdx + (e.shiftKey ? -1 : 1); const has = document.activeElement;
        if (tabOut.current || !layout[at] || !has || has === document.body) return;
        e.preventDefault(); if (has !== svgRef.current) svgRef.current?.focus({ preventScroll: true });
        selectItem(at);
        return;
      }
      if (e.key === 'Escape') { if (dropDrag()) return; tabOut.current = true; if (tool === 'stem') setStemPick(null); if (rapid) { setRapid(null); return; } if (pen) { escPen(); return; } if (lineNow.current) { setLine(null); return; } setPointSel(new Set()); return; }
      if ((e.key === '[' || e.key === ']') && !e.ctrlKey && !e.metaKey && !e.altKey && mode === 'draw' && (tool === 'brush' || tool === 'eraser')) {
        e.preventDefault();
        const by = Math.max(1, r(project.upm / 200)) * (e.key === ']' ? 1 : -1);
        if (tool === 'brush') setBrushTab({ brush: inWidths(brushWidth + by, project.upm) }); else if (rubFixed) setTab({ eraserPx: Math.max(8, Math.min(96, rubPx + (e.key === ']' ? 2 : -2))) }); else setTab({ eraser: inWidths((tab.eraser || 40) + by, project.upm, 4) });
        return;
      }
      if (tool === 'ruler' && ruler && mode === 'draw' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const way = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key]; const by = way && arrowOn(way, T.deg); const turn = { '[': 1, ']': -1 }[e.key]; const k = e.shiftKey ? 10 : 1;
        const next = by ? moveRuler(ruler, by[0] * k, by[1] * k) : turn ? turnRuler(ruler, turn) : null;
        if (next) { e.preventDefault(); if (next !== ruler) saveRulers(laid.map(q => (q.id === ruler.id ? next : q)), turn ? 'Turned a ruler' : 'Moved a ruler', true); return; }
      }
      if (e.key === 'Enter' && rapid) { e.preventDefault(); closeRapid(rapid); return; }
      const pressed = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
      if (!pressed || !g) return; const arrows = arrowOn(pressed, T.deg); // (the way it goes on the screen, however the page lies)
      if (e.altKey && pressed[0] && mode === 'draw') return; // Back and Forward
      e.preventDefault();
      const held = { merge: true }; // a key held down is one step
      const step = e.shiftKey ? 10 : 1;
      if (mode === 'kern') {
        if (activeIdx <= 0 || arrows[0] === 0 || layout[activeIdx - 1].line !== layout[activeIdx].line) return;
        kernPair(activeIdx, v => v + arrows[0] * (e.ctrlKey || e.metaKey ? 100 : step), e.altKey, held);
        return;
      }
      if (mode === 'space') {
        if (arrows[0] === 0) return;
        const b = inkBounds(project, current); const lsb = b ? r(b.xMin) : 0; const rsb = b ? r(g.advance - b.xMax) : g.advance;
        const dd = arrows[0] * step;
        if (!b) apply((p) => setOwnWidth(p, current, Math.max(0, g.advance + dd)), `Width of ${g.name}`, held);
        else if (e.ctrlKey || e.metaKey) apply((p) => setSideValue(p, current, 'l', lsb + dd), `Left side of ${g.name}`, held);
        else if (e.altKey) apply((p) => setSideValue(p, current, 'r', rsb + dd), `Right side of ${g.name}`, held);
        else apply((p) => setSpacing(p, current, { lsb: lsb + dd, rsb: rsb - dd }), `Moved ${g.name} in its width`, held);
        return;
      }
      if (tool === 'stem') {
        if (!pickedStem) return;
        if (arrows[1]) widenStem(e.shiftKey ? nextStem(usualStems[pickedStem.axis], pickedStem.width, arrows[1]) : r(pickedStem.width) + arrows[1], 'Changed the thickness of a stem', held);
        else commitStem(moveEdges(stemLines, pickedStem, arrows[0] * step, arrows[0] * step), 'Moved a stem', middleOf(pickedStem, arrows[0] * step, arrows[0] * step), held);
        return;
      }
      if (!pointSel.size) return;
      const k = e.ctrlKey || e.metaKey ? 100 : step;
      const keys = movingSet(g.contours, pointSel);
      const nudge = (cs) => keepSmooth(movePoints(cs, keys, arrows[0] * k, arrows[1] * k), keys);
      if (plain) { if (!refuse()) apply((p) => setOutline(p, current, { contours: nudge(p.glyphs[current].contours) }), 'Nudged points', held); }
      else applyTo((p) => outlineEdit(p, current, nudge, { master, hand: layerPick, refused: (l) => refuse(l) }), stepName('Nudged points'), held);
    }
  };
  // Alt with an arrow is spacing and kerning here, before it is Back and Forward
  const keyFirst = (e) => {
    if (!e.altKey || e.ctrlKey || !['ArrowLeft', 'ArrowRight'].includes(e.key) || mode === 'draw' || !g || dialogOpen() || e.target?.closest?.(`input,textarea,select,${PANELS}`)) return;
    e.stopImmediatePropagation(); keyDown(e);
  };
  const keyUp = (e) => { if (e.key === ' ') setSpaceHeld(false); if (e.code === 'Digit4') holdSpin(false); };
  // (put on once while the canvas has the keys: the Studio's own listener, put on again whenever it is drawn, comes after this one)
  useEffect(() => {
    if (!active) return undefined;
    const first = (e) => { settle(); heard.current.keyFirst(e); }; const down = (e) => { settle(); heard.current.keyDown(e); heard.current.tellGesture(); }; const up = (e) => { moves.flush(); heard.current.keyUp(e); };
    window.addEventListener('keydown', first, true);
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', first, true); window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); };
  }, [active, moves]); // eslint-disable-line react-hooks/exhaustive-deps -- (`settle` calls the newest of everything through `heard`)
  useLayoutEffect(() => { heard.current = { toPage: T.on ? (x, y) => T.toPage(x, y) : null, gid: current, flushView, carried, onWheel, moveNow, pointerDown, pointerUp, pointerCancel, onDouble, openMenu, shapeKeys, keyFirst, keyDown, keyUp, tellGesture, showLine, dropOffer }; });

  // ---------------------------------------------------------------------------
  // Drawing
  // ---------------------------------------------------------------------------
  const fill = display.fill !== false;
  const solid = eyeHeld || (spaceHeld && drag.current?.kind !== 'pen'); // Space shows the glyph as it prints
  // Ink that is cut out, kept or not in the font is drawn in its own colour, each layer by itself: contour number → look
  const apart = useMemo(() => {
    const ink = plain || !g ? [] : layersOf(g).filter(l => l.kind === 'ink' && !l.hide && (l.mode !== 'add' || !l.out));
    return ink.length ? ink.map(l => ({ id: l.id, look: !l.out ? 'off' : l.mode, set: new Set(Array.from({ length: l.n }, (_, i) => l.start + i)) })) : null;
  }, [g, plain]);
  const curPath = useMemo(() => {
    if (!g) return '';
    if (g.components?.length) return contoursToPath(resolveContours(project, current), 1);
    if (!seen && !apart) return contoursToPath(contours, 1);
    return contoursToPath(contours.filter((_, ci) => inSet(seen, ci) && !apart?.some(a => inSet(a.set, ci))), 1);
  }, [g, contours, project, current, seen, apart]); // eslint-disable-line react-hooks/exhaustive-deps
  const apartPaths = useMemo(() => (apart ? apart.map(a => ({ ...a, d: contoursToPath(contours.filter((_, ci) => inSet(a.set, ci)), 1) })) : null), [apart, contours]); // eslint-disable-line react-hooks/exhaustive-deps
  // the letter as it goes into the font (Space held, and the modes that set it in a line)
  const shapesReady = pathOpsReady(); // (cutting out needs the shape tools: drawn again once they have loaded)
  const printPath = useMemo(() => (g && (seen || apart) && !g.components?.length ? contoursToPath(resolveContours(project, current), 1) : null), [g, seen, apart, project, current, shapesReady]); // eslint-disable-line react-hooks/exhaustive-deps
  const topInk = useMemo(() => (g ? layersOf(g).findLastIndex(l => l.kind === 'ink') : -1), [g]);
  /** A sketch or a picture layer, drawn. */
  const layerArt = (l) => {
    if (l.kind === 'picture') { const im = imgDraft?.id === l.id ? imgDraft : l; return im.hide || !im.src || mode !== 'draw' ? null : <image key={l.id} href={im.src} x={SX(act.ox + im.x)} y={SY(act.by + im.y)} width={im.w * s} height={im.h * s} opacity={pictureShown(im, empty)} preserveAspectRatio="none" />; }
    if (l.hide || !l.contours.length) return null;
    const a = sketchPaths(l); const tint = l.tint || SKETCH_TINT; const mine = hand?.id === l.id && mode === 'draw';
    return (
      <g key={l.id} transform={tf(act)} className="pointer-events-none">
        {a.closed && <path d={a.closed} fill={tint} fillOpacity={l.opacity / 2} stroke={mine ? tint : 'none'} strokeWidth={1.2} vectorEffect="non-scaling-stroke" />}
        {a.lines && <path d={a.lines} fill="none" stroke={tint} strokeOpacity={Math.min(1, l.opacity * 1.6)} strokeWidth={1.6} vectorEffect="non-scaling-stroke" />}
      </g>
    );
  };
  const kins = useMemo(() => (display.kin && mode === 'draw' && g && current !== null ? relatedGlyphs(project, current) : []), [display.kin, mode, g, project, current]); const kin = kins.length ? kins[kinAt % kins.length] : null;
  useEffect(() => { setKinAt(0); }, [current]);
  const kinPts = useMemo(() => (kin ? resolveContours(project, kin.gid).flatMap(c => c.filter(p => p.on)) : []), [kin, project]);
  const kinTold = useRef(false); useEffect(() => { if (display.kin && !kins.length && g && mode === 'draw' && !kinTold.current) { kinTold.current = true; toast(tr('No letter that shares a shape with this one is drawn yet.'), { id: 'kin' }); } }, [display.kin]); // eslint-disable-line react-hooks/exhaustive-deps
  const layerOrder = useMemo(() => (g ? layersOf(g) : []), [g]);
  const layerSay = useMemo(() => (g && hand && (hand.kind === 'sketch' || layerOrder.filter(l => l.kind === 'ink' || l.kind === 'sketch').length > 1) && (DRAWS.includes(tool) || STROKES.includes(tool)) ? { name: hand.name, kind: hand.kind, why: whyNot(hand), pale: Math.round((hand.opacity ?? 1) * 100), pic: own.length ? <Shape contours={own} within={hand.kind === 'sketch' ? [...contours, ...own] : contours} className="w-4 h-4 shrink-0" /> : null, onOpen: () => onCommand?.('show-layers') } : null), [g, hand, layerOrder, tool]); // eslint-disable-line react-hooks/exhaustive-deps
  // pictures lie under everything; a sketch above the top drawing layer is drawn over the ink, the others under it
  const pictures = others.filter(l => l.kind === 'picture');
  const sketches = { under: others.filter(l => l.kind === 'sketch' && layerOrder.indexOf(l) < topInk), over: others.filter(l => l.kind === 'sketch' && layerOrder.indexOf(l) > topInk) };
  const onLines = new Set(display.metrics === false ? [] : [...lines.map(l => l.y), ...glyphGuides.map(q => q.y).filter(Number.isFinite)]);
  const handleLines = [];
  const pointMarks = []; let heavy = null;
  // nodes stay out of the way of a hand that is painting
  if (act && mode === 'draw' && !solid && display.points !== false && !PAINT.includes(tool) && !EXTRA.includes(tool) && !g?.components?.length) {
    if (pointsOf(contours) >= HEAVY) heavy = heavyMarks(contours); else contours.forEach((c, ci) => {
      if (pen?.easy && ci === pen.ci) return; // (drawn larger, without handles, below)
      if (!inSet(pick, ci)) return; // a layer that is hidden or locked shows no points
      const n = c.length;
      // on a phone the pen shows the handles of the chosen point only: all of them at once lie over each other
      const shown = (pi) => tool !== 'pen' || !phone || [-1, 0, 1].some(d => pointSel.has(keyOf(ci, (pi + d + n) % n)));
      c.forEach((p, pi) => {
        const X = SX(act.ox + p.x); const Y = SY(act.by + p.y);
        if (!p.on && !shown(pi)) return;
        if (!p.on) {
          s >= 0.16 && [-1, 1].forEach((dd) => { const q = c[(pi + dd + n) % n]; if (q.on) handleLines.push(<line key={`h${ci}:${pi}:${dd}`} x1={X} y1={Y} x2={SX(act.ox + q.x)} y2={SY(act.by + q.y)} className="stroke-gray-400 dark:stroke-gray-500" strokeWidth={1} />); });
        }
        const key = keyOf(ci, pi);
        const on = pointSel.has(key);
        // FontLab's marks: red square corner, green round smooth point (darker when level or
        // upright), purple triangle where a line runs into a curve, yellow diamond handles
        const ink = (stroke, full) => cn(stroke, on ? full : 'fill-white dark:fill-gray-950');
        if (!p.on) { if (s < 0.16 && !on) return; const d = on ? 5 : 4; pointMarks.push(<path key={key} d={`M${X - d},${Y} L${X},${Y - d} L${X + d},${Y} L${X},${Y + d} Z`} className={ink('stroke-amber-500', 'fill-amber-400')} strokeWidth={1.3} />); return; }
        if (onLines.has(p.y) && s >= 0.16) pointMarks.push(<line key={`l${key}`} data-on-line={p.y} x1={X - 11} x2={X + 11} y1={Y} y2={Y} className="stroke-pink-500" strokeWidth={2} />); // (it stands on a line of the font, or on a guide)
        const a = c[(pi - 1 + n) % n]; const b = c[(pi + 1) % n];
        const first = pi === c.findIndex(q => q.on);
        if (first && n > 1) { const deg = (Math.atan2(-(b.y - p.y), b.x - p.x) * 180) / Math.PI; pointMarks.push(<path key={`s${ci}`} d="M8,-4.5 L15,0 L8,4.5 Z" transform={`translate(${X},${Y}) rotate(${deg})`} className="fill-sky-500" />); }
        const z = s < 0.16 ? (on ? 3 : 2) : on ? 5 : 4;
        if (first) pointMarks.push(<rect key={key} x={X - z} y={Y - z} width={2 * z} height={2 * z} rx={p.smooth ? z : 0} className={ink('stroke-sky-500', 'fill-sky-500')} strokeWidth={1.6} />);
        else if (p.smooth && a.on !== b.on) pointMarks.push(<path key={key} d={`M${X},${Y - z - 1} L${X + z + 1},${Y + z} L${X - z - 1},${Y + z} Z`} className={ink('stroke-purple-600 dark:stroke-purple-400', 'fill-purple-600 dark:fill-purple-400')} strokeWidth={1.5} />);
        else if (p.smooth) { const straight = Math.abs(a.x - b.x) < 1 || Math.abs(a.y - b.y) < 1; pointMarks.push(<circle key={key} cx={X} cy={Y} r={z + 0.4} className={straight ? ink('stroke-green-700 dark:stroke-green-500', 'fill-green-700 dark:fill-green-500') : ink('stroke-lime-500', 'fill-lime-500')} strokeWidth={1.6} />); if (straight) { const up = Math.abs(a.x - b.x) < 1; pointMarks.push(<line key={`b${key}`} data-straight={up ? 'upright' : 'level'} x1={X - (up ? 0 : z + 3)} x2={X + (up ? 0 : z + 3)} y1={Y - (up ? z + 3 : 0)} y2={Y + (up ? z + 3 : 0)} className="stroke-green-800 dark:stroke-green-300 pointer-events-none" strokeWidth={1.4} />); } }
        else pointMarks.push(<rect key={key} x={X - z} y={Y - z} width={2 * z} height={2 * z} className={ink('stroke-red-600 dark:stroke-red-500', 'fill-red-600 dark:fill-red-500')} strokeWidth={1.6} />);
      });
    });
  }
  const crossed = useMemo(() => (measuredBy ? crossedBy(g?.components?.length ? resolveContours(project, current) : contours, measuredBy.a, measuredBy.b) : null), [measuredBy, g, contours, project, current]); // (what it crosses, of the letter as it stands)
  const inkBox = useMemo(() => (g ? exactBounds(g.components?.length ? resolveContours(project, current) : contours) : null), [g, contours, project, current]);
  const beginOffer = useMemo(() => { const ch = waysOpen && empty && g?.unicodes?.length ? String.fromCodePoint(g.unicodes[0]) : ''; if (!ch.trim()) return null; try { const b = beginningOf(project, ch, { parent: parentOf(ch) }); return b && { ch, from: b.from, how: b.how }; } catch { return null; } }, [waysOpen, empty, g, project]);
  const showPale = !!act && !!pale && !solid && display.ghost !== false && (empty || (mode === 'draw' && (!!g.meta?.guide || display.ghost === true || tool === 'brush' || tool === 'pencil')));
  const painting = mode === 'draw' && !solid && PAINT.includes(tool);
  const cloud = !(display.cloud ?? tool === 'anchor') || !g ? [] : glyphAnchors.filter(a => a.role === 'bases').map(a => (anchorDraft?.id === a.id && anchorDraft.role === a.role ? anchorDraft : a)).flatMap((a) => {
    const cls = (project.anchors || []).find(c => c.id === a.id);
    return Object.entries(cls?.marks || {}).slice(0, 8).map(([name, m]) => ({ a, gid: names.get(name), dx: a.x - m[0], dy: a.y - m[1] })).filter(x => x.gid !== undefined);
  });
  // what a click with the Anchor tool will do, said beside the pointer
  const anchorSays = (() => {
    if (tool !== 'anchor' || mode !== 'draw' || !act || !g || !cursorAt || cursorAt.touch || drag.current) return null; const L = { sx: cursorAt.sx, sy: cursorAt.sy, gx: (cursorAt.sx - SX(act.ox)) / s, gy: (SY(act.by) - cursorAt.sy) / s }; const an = anchorAt(L);
    if (an) return `Drag “${shortAnchor(an.name)}”`; if (cloud.some(x => shapeAt(resolveContours(project, x.gid), L.gx - x.dx, L.gy - x.dy).length)) return 'Drag the marks to their place'; return anchorPlan(project, g, { x: L.gx, y: L.gy }, tab.anchorRole).says;
  })();
  // what the pen's next click will do, shown before it is made
  const penSees = (() => {
    if (tool !== 'pen' || mode !== 'draw' || !act || !g || g.components?.length || pen?.easy) return null;
    const busy = !!drag.current; const at = cursorAt && { x: (cursorAt.sx - SX(act.ox)) / s, y: (SY(act.by) - cursorAt.sy) / s };
    const out = penMarksOf(contours, pen);
    if (!out) {
      if (!cursorAt || busy) return null;
      if (cursorAt.ctrl) return { says: tr('Change points') };
      if (pointAt(cursorAt)) return { says: tr('Drag to move · double-click: corner or smooth · Alt-click: remove') };
      const near = contours.length ? nearestSegment(masked(contours, drawSet), at.x, at.y) : null;
      return near && near.dist * s <= HIT ? { says: tr('Add a point here') } : null;
    }
    const { last, first } = out;
    if (!cursorAt || busy) return out;
    if (cursorAt.ctrl) return { ...out, says: tr('Change points') };
    if (first && near2(first, cursorAt)) return { ...out, closing: true, next: penNext(contours, pen, first), says: tr('Close the shape') };
    if (near2(last, cursorAt, reachOf(cursorAt, HIT, 12))) return { ...out, says: pen.handle ? tr('Click: go on straight from here') : tr('Drag: curve from here') };
    return { ...out, next: penNext(contours, pen, cursorAt.shift ? at45(last, at) : at) };
  })();
  // names of lines too close to stand under each other stand beside each other
  const nameAt = new Map(); const lastIn = [];
  [...lines.keys()].sort((a, b) => lines[b].y - lines[a].y).forEach((k) => { const y = SY(lines[k].y); const free = lastIn.findIndex(v => y - v >= 11); const col = free < 0 ? lastIn.length : free; lastIn[col] = y; nameAt.set(k, col); });
  const tf = (it) => `matrix(${s},0,0,${-s},${SX(it.ox)},${SY(it.by)})`;
  const kernBadges = [];
  if (display.kerning !== false && (mode === 'kern' || mode === 'space')) {
    layout.forEach((it, i) => {
      if (i === 0 || layout[i - 1].line !== it.line) return;
      const [PL, PR] = pairAt(i);
      const v = kernFor(project, PL.name, PR.name).value + (kernDraft && kernDraft.idx === i ? kernDraft.d : 0);
      if (!v && mode !== 'kern') return;
      if (!v && i !== activeIdx) return;
      kernBadges.push(
        <g key={`k${i}`} transform={`translate(${SX(it.x)},${SY(it.by + frame.bottom) + 14})`}><g className="stands">
          <rect x={-16} y={-9} width={32} height={18} rx={4} className={v < 0 ? 'fill-brand-600' : v > 0 ? 'fill-amber-500' : 'fill-gray-300 dark:fill-gray-700'} />
          <text textAnchor="middle" y={4} className="fill-white text-[10px] font-semibold tabular-nums">{v}</text>
        </g></g>,
      );
    });
  }
  /** The knife's or the measure's line on the draft, and what the Measure tool says along it. */
  const showLine = () => {
    const line = lineNow.current; const on = line && act && (tool === 'knife' || tool === 'measure');
    const hits = on && tool === 'measure' ? lineHits(g?.components?.length ? resolveContours(project, current) : contours, line.a, line.b) : null;
    ink.set({ line: on ? { a: line.a, b: line.b, knife: tool === 'knife', hits, beside: tool === 'knife' ? cutLines(line.a, line.b, { count: tab.knifeCount || 1, apart: tab.knifeApart || 40 }) : null, gap: tool === 'knife' ? tab.knifeGap || 0 : 0 } : null });
    measured.set(hits ? { b: line.b, len: Math.hypot(line.b.x - line.a.x, line.b.y - line.a.y), ang: Math.atan2(line.b.y - line.a.y, line.b.x - line.a.x) * 180 / Math.PI, hits } : null);
  };
  /** Before a line begins: the ruler the pointer is near enough to be taken by lights up there. */
  const nearRuler = (L, e) => {
    const paints = STROKES.includes(tool) && tool !== 'eraser'; const on = mode === 'draw' && tool !== 'eraser' && aids.rulers && rulers.length > 0 && (paints || tool === 'pen' || tool === 'rapid') && !solid;
    const at = on ? nearestEdge(rulers, { x: L.gx, y: L.gy }, paints ? gripHold(gripOf(aids), L.touch ? 'touch' : e.pointerType, s).reach : 8 / s) : null;
    if (at) edge.set({ id: at.ruler.id, path: at.path, from: r(at.s - 36 / s), to: r(at.s + 36 / s), leaving: 0, hover: true }); else if (edge.get()?.hover) edge.set(null);
  };
  /** The ring at the pointer: the size of the brush or of the eraser. */
  const showRing = () => {
    const c = pointer.get(); const on = c && !solid && mode === 'draw' && act && !g?.components?.length && (tool === 'brush' || tool === 'eraser');
    const L = on && tool === 'brush' && !redoItem ? { gx: (c.sx - SX(act.ox)) / s, gy: (SY(act.by) - c.sy) / s, touch: c.touch } : null; const end = L && !drag.current ? endAt(L, 2.4) : null;
    ink.set({ mark: end ? { x: end.x, y: end.y, on: end.d * s <= reachOf(L, 9, 18) } : null });
    ink.set({ ring: on && !(tool === 'eraser' && ['box', 'loop'].includes(rub.lead)) ? { kind: tool, sx: c.sx, sy: c.sy, turn: c.turn, held: !!edge.get()?.hover, size: tool === 'brush' ? brushWidth : rubWide, brush: tool === 'brush' ? brushTip : rubTip } : null });
  };
  // after each drawing of the canvas the draft is told where the letter is, and shows what depends on the letter and the tool again
  useLayoutEffect(() => { ink.set({ place: act ? { x: SX(act.ox), y: SY(act.by), s } : null, turn: T.deg }); showLine(); showRing(); });

  const pillShown = !!pillBox && !!act && !heldKind && !pen && !simplify && !menu && !draft && !spaceHeld && !low;
  const named = (a) => tool === 'anchor' || (anchorDraft?.id === a.id && anchorDraft.role === a.role); // the names stand by in the Anchor tool; elsewhere an anchor is a quiet mark that says its name under the pointer
  const extra = EXTRA.includes(tool) && mode === 'draw' && g && act && !g.components?.length ? { tool, tab, setTab, project, g, gid: current, own, master, apply, commitOutline, commitByHand, refuse, lifts, stillHere, snapPoint, s, brushTip, brushWidth, usual: usualStems.x[0]?.w || null, pick: extraPick, setPick: setExtraPick, setPointSel, pointSel } : null;
  const BOX_CURSORS = { n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize', ne: 'nesw-resize', sw: 'nesw-resize', nw: 'nwse-resize', se: 'nwse-resize', rotate: 'alias' };
  const cursor = spinning ? (drag.current?.kind === 'spin' ? 'grabbing' : 'grab') : hoverBox && !spaceHeld && tool === 'select' ? cursorOn(BOX_CURSORS[hoverBox], T.deg) : tool === 'image' && mode === 'draw' && !spaceHeld ? (img && !img.lock ? 'move' : 'copy') : ['brush', 'eraser', 'rapid', 'polygon', 'anchor', 'rotate', 'scale', ...EXTRA].includes(tool) && mode === 'draw' && !spaceHeld ? 'crosshair' : spaceHeld || tool === 'hand' ? (drag.current?.kind === 'pan' ? 'grabbing' : 'grab') : mode === 'space' ? 'ew-resize' : mode === 'kern' ? 'col-resize' : tool === 'pen' || tool === 'rect' || tool === 'ellipse' || tool === 'knife' || tool === 'measure' || tool === 'pencil' ? 'crosshair' : tool === 'zoom' ? 'zoom-in' : 'default';

  const { page } = T; // the sheet the letter lies on: as large as the window, larger when it is turned
  // with the page turned the names of lines and guides stand upright in the window, each where its line leaves it
  const turnedNames = () => {
    const at = (x, y) => T.toWin(SX(x), SY(y)); const far = (page.w + page.h) * 2 / s; const mx = ((page.w / 2) - ox) / s; const my = (oy - page.h / 2) / s; const said = []; const foot = statusSlot ? 0 : 56;
    const add = (key, a, b, text, cls) => { const p = nameSpot(a, b, size, { foot }); if (!p) return; const wide = textWide(text); const x = Math.min(p.x, size.w - wide - 44); let y = p.y; while (said.some(q => Math.abs(q.y - y) < 11 && q.x < x + wide && x < q.x + q.wide)) y += 11; said.push({ key, x, y, wide, text, cls }); };
    const level = (y) => [at(mx - far, y), at(mx + far, y)]; const up = (x) => [at(x, my - far), at(x, my + far)];
    if (display.metrics !== false) lines.forEach((ln, k) => add(`l${k}`, ...level(ln.y), `${ln.label} ${ln.y}`, 'fill-gray-500 dark:fill-gray-400'));
    if (act && mode === 'draw') [...glyphGuides.map(q => [q, 'fill-cyan-600']), ...(guidesOff.hide ? [] : fontGuides).map(q => [q, 'fill-violet-500'])].forEach(([q, cls], k) => {
      if (Number.isFinite(q?.x)) add(`g${k}`, ...up(act.ox + q.x), `${q.name || q.label || ''} ${q.x}`.trim(), cls); else if (Number.isFinite(q?.y) && cls === 'fill-cyan-600') add(`g${k}`, ...level(act.by + q.y), `${q.name || ''} ${q.y}`.trim(), cls);
    });
    return said;
  };

  return (
    <div className="h-full flex flex-col min-h-0">
      {/* the text line; a glyph on its own needs none until T asks for it */}
      {!bare && <div className="relative flex items-center gap-1.5 px-2 h-9 border-b border-gray-200 dark:border-gray-800">
        <span id="line-help" className={cn('absolute z-30 left-2 top-full mt-px max-w-[calc(100%-1rem)] px-2 py-1 rounded-b-md border border-t-0 border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-md text-[11px] text-gray-600 dark:text-gray-300', !inLine && 'hidden')}>{tr(LINE_HELP)}</span>
        <Type size={14} className="text-gray-500 dark:text-gray-400 ml-1 hidden sm:block" />
        <input
          ref={textRef} dir="auto" value={textDraft} onChange={(e) => setTextDraft(e.target.value)} aria-label="Text to edit in" title={tr(LINE_HELP)} aria-describedby="line-help" onFocus={() => setInLine(true)}
          onBlur={() => { setInLine(false); if (unsaid.current) { unsaid.current = false; if (tab.showText) setTab({ showText: false }); return; } if (tab.showText) setTab({ showText: false }); if (textDraft !== tab.text) { setTab({ text: textDraft, activeIdx: undefined, view: null, fitWhole: true }); apply(p => pushTextHistory(p, textDraft), 'Remembered the text', { record: false }); } }}
          onKeyDown={(e) => { // the drawing takes the keyboard back: Tab goes on through the line
            if (e.nativeEvent.isComposing) return;
            if (e.key === 'Enter') { e.preventDefault(); pickFirst.current = textDraft !== tab.text; svgRef.current?.focus({ preventScroll: true }); }
            if (e.key === 'Escape') { unsaid.current = true; setTextDraft(tab.text || ''); svgRef.current?.focus({ preventScroll: true }); }
          }}
          placeholder={tr(LINE_HELP)}
          className={cn(fieldCls, 'flex-1 min-w-[6rem] font-normal text-sm py-1')}
        />
        <select aria-label="Text presets" value="" onChange={(e) => { if (e.target.value) { const t = e.target.value; setTab({ text: t, activeIdx: undefined, view: null, fitWhole: true }); } }} className={cn(fieldCls, 'w-28 py-1 max-sm:hidden')}>
          <option value="">{tr('Presets…')}</option>
          {presetsFor(project).map(pr => <option key={pr.label} value={pr.text}>{pr.label}</option>)}
          {(sourceOf(project).textHistory || []).slice(0, 8).map(t => <option key={`h:${t}`} value={t}>Recent: {t.slice(0, 30)}</option>)}
        </select>
        <input value={tab.features || ''} onChange={(e) => setTab({ features: e.target.value })} placeholder="Features: ss01 -liga" aria-label="OpenType features" className={cn(fieldCls, 'w-36 py-1 hidden 2xl:block')} />
        {signOn && <button type="button" onClick={() => onMarks({ base: signOn.name, mark: g.name })} className="shrink-0 text-xs text-brand-700 dark:text-brand-300 hover:underline max-sm:hidden">{tr('Move this sign on {n}', { n: charOf(signOn) || signOn.name })}</button>}
        <button type="button" title="Previous glyph in the line (Shift+Tab)" aria-label="Previous glyph" onClick={() => layout.length && selectItem((Math.max(0, activeIdx) - 1 + layout.length) % layout.length)} className="p-1.5 rounded-md text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800"><ChevronLeft size={16} /></button>
        <button type="button" title="Next glyph in the line (Tab)" aria-label="Next glyph" onClick={() => layout.length && selectItem((activeIdx + 1) % layout.length)} className="p-1.5 rounded-md text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800"><ChevronRight size={16} /></button>
        <button type="button" title={keyText('Fit the text in the window (Ctrl+0)')} aria-label="Fit" onClick={fitNow} className="p-1.5 rounded-md text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800"><Maximize size={15} /></button>
        <button type="button" title={tr('Vertical text beside the line (Chinese, Japanese, Korean, Mongolian)')} aria-label={tr('Vertical text')} aria-pressed={!!tab.vertical} onClick={() => setTab({ vertical: !tab.vertical })} className={cn('p-1.5 rounded-md hover:bg-gray-100 dark:hover:bg-gray-800', tab.vertical ? 'text-brand-700 dark:text-brand-300 bg-brand-50 dark:bg-brand-900/30' : 'text-gray-500 dark:text-gray-400')}><ArrowDownToLine size={15} /></button>
      </div>}

      {/* the options of the tool: a strip of one height for every tool, so the canvas never moves (ControlBar.jsx fills it) */}
      {(docked || mode === 'draw') && <div ref={setRowSlot} data-options-slot className={cn(docked ? 'h-8' : 'h-12', 'shrink-0 [@media(pointer:coarse)]:h-12 [@media(max-height:480px)]:!h-10 border-b border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900')}>{mode !== 'draw' && <LineRow mode={mode} />}</div>}
      <div className="flex-1 min-h-0 flex">
      <div ref={wrapRef} className="relative flex-1 min-w-0 bg-white dark:bg-gray-950 overflow-hidden select-none touch-none has-[svg[data-stage]:focus-visible]:outline has-[svg[data-stage]:focus-visible]:outline-2 has-[svg[data-stage]:focus-visible]:-outline-offset-2 has-[svg[data-stage]:focus-visible]:outline-brand-500"
        onDragOver={(e) => { if (mode === 'draw' && g && [...(e.dataTransfer?.items || [])].some(it => it.kind === 'file')) { e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'copy'; } }}
        onDrop={(e) => { const f = [...(e.dataTransfer?.files || [])].find(x => /^image\//.test(x.type)); if (f && mode === 'draw' && g) { e.preventDefault(); e.stopPropagation(); onImageFile?.(f); } }}
        onPointerLeave={() => { moves.flush(); setCursorAt(null); if (hoverCatch.current) { hoverCatch.current = false; setSnapGuide(null); } setStem(null); ink.set({ ring: null }); if (edge.get()?.hover) edge.set(null); }}>
        {keyAt && <p role="status" data-key-says className="sr-only">{tr(keyAt.down ? 'Tool down, {x} across, {y} up' : '{x} across, {y} up', { x: r(keyAt.x), y: r(keyAt.y) })}</p>}
        {T.on && <svg ref={namesRef} data-line-names="turned" width={size.w} height={size.h} className="absolute left-0 top-0 pointer-events-none" aria-hidden="true">{turnedNames().map(q => <text key={q.key} x={q.x} y={q.y - 3} className={cn(q.cls, 'text-[10px] tabular-nums')}>{q.text}</text>)}</svg>}
        {!T.on && display.metrics !== false && <svg ref={namesRef} data-line-names width={size.w} height={size.h} className="absolute left-0 top-0 origin-top-left overflow-visible pointer-events-none" aria-hidden="true">
          {lines.map((ln, k) => (nameAt.get(k) < 3 ? <text key={k} x={(mode === 'draw' && display.rulers !== false ? 24 : 6) + nameAt.get(k) * 140} y={SY(ln.y) - 3} className="fill-gray-500 dark:fill-gray-400 text-[10px]">{ln.label} {ln.y}</text> : null))}
        </svg>}
        <div data-turned={T.on ? T.deg : undefined} className={cn('absolute', !T.on && 'inset-0')} style={T.frame}>
        <div ref={pageRef} data-page className="absolute inset-0 origin-top-left">
        <svg
          ref={svgRef} width={page.w} height={page.h} className="block overflow-visible focus:outline-none" /* (the ring of the keyboard stands on the frame around it: the page itself moves) */ style={{ cursor }}
          data-stage tabIndex={0} role="application" aria-describedby="canvas-now" aria-label={`${g ? `${charOf(g) ? `${charOf(g)}, ` : ''}${g.name}` : tr('No glyph open')} · ${tr(MODES.find(m => m.id === mode)?.label || 'Draw')}`}
          onFocus={() => { tabOut.current = false; }} onPointerDown={(e) => { tabOut.current = false; settle(); if (e.button !== 1 && !['hand', 'zoom'].includes(tool) && !spaceHeld && !(e.pointerType === 'touch' && fingerMoves(hands))) heard.current.dropOffer(); heard.current.pointerDown(e); tellGesture(); }} onPointerMove={pointerMove}
          onPointerUp={(e) => { moves.flush(); heard.current.pointerUp(e); lifts.go(); tellGesture(); }} onPointerCancel={(e) => { moves.flush(); heard.current.pointerCancel(e); lifts.go(); tellGesture(); }}
          onDoubleClick={(e) => { settle(); heard.current.onDouble(e); }} onContextMenu={(e) => { settle(); heard.current.dropOffer(); heard.current.openMenu(e); tellGesture(); }}
        >
          {/* metric lines across each text line */}
          {display.metrics !== false && Array.from({ length: baseLayout.lines }, (_, li) => lines.map((ln, k) => (
            <g key={`m${li}:${k}`}>
              <line x1={-page.w} x2={2 * page.w} y1={SY(-li * lineGap + ln.y)} y2={SY(-li * lineGap + ln.y)} className={ln.headline ? 'stroke-amber-400/70' : ln.strong ? 'stroke-gray-300 dark:stroke-gray-700' : 'stroke-gray-200 dark:stroke-gray-800'} strokeWidth={1} strokeDasharray={ln.strong || ln.headline ? undefined : '4 4'} />
            </g>
          )))}
          {/* how far round letters go past the lines they stand on and reach */}
          {display.metrics !== false && mode === 'draw' && (roundLines0 || hangLine) && act && (roundLines0 ? [[0, -1], [project.os2.sxHeight, 1], [project.os2.sCapHeight, 1]] : [[0, -1], [hangLine, 1]]).filter(([y]) => Number.isFinite(y)).map(([y, way], k) => { const o = overshootFor(project); const a = SY(act.by + (way > 0 ? y + o : y)); return <rect key={`ov${k}`} data-overshoot={y + way * o} x={-page.w} width={3 * page.w} y={a} height={Math.max(1, o * s)} className="fill-brand-500/10 dark:fill-brand-400/15" />; })}
          {/* the picture to trace, under everything */}
          {act && g && pictures.map(layerArt)}
          {act && img && mode === 'draw' && (
            <g>
              {tool === 'image' && (
                <g>
                  <rect x={SX(act.ox + img.x)} y={SY(act.by + img.y)} width={img.w * s} height={img.h * s} fill="none" className={img.lock ? 'stroke-gray-400' : 'stroke-cyan-500'} strokeWidth={1} strokeDasharray="5 3" />
                  {!img.lock && [[img.x, img.y], [img.x + img.w, img.y], [img.x, img.y - img.h], [img.x + img.w, img.y - img.h]].map(([x, y], k) => <rect key={k} x={SX(act.ox + x) - 4} y={SY(act.by + y) - 4} width={8} height={8} className="fill-white stroke-cyan-600" strokeWidth={1.5} />)}
                </g>
              )}
            </g>
          )}
          {act && mode === 'draw' && display.grid && (
            <g transform={tf(act)} className="stroke-gray-200 dark:stroke-gray-800">
              {(() => { // the part in sight and a window round it (a pan carries the picture that far): every line of the snapping grid, or each 2nd, 5th, 10th… where they would run together
                const far = Math.max(size.w, size.h) / s; const [x0, y0] = [Math.max(0, -SX(act.ox) / s - far), Math.max(frame.bottom, (SY(act.by) - size.h) / s - far)]; const [x1, y1] = [Math.min(Math.max(wide0, 10), (size.w - SX(act.ox)) / s + far), Math.min(frame.top, SY(act.by) / s + far)];
                if (x1 <= x0 || y1 <= y0) return null;
                return gridLines({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 }, gridShown(cell, s)).map((l, k) => <line key={k} x1={l.x1 + (l.v ? leanAt(project, l.y1) : 0)} y1={l.y1} x2={l.x2 + (l.v ? leanAt(project, l.y2) : 0)} y2={l.y2} strokeWidth={1} vectorEffect="non-scaling-stroke" />); })()}
            </g>
          )}
          {/* guides: the glyph's own (cyan) and the font's upright ones */}
          {act && mode === 'draw' && (
            <g>
              {glyphGuides.map((gd, i) => {
                const v = guideDraft && guideDraft.list === 'glyph' && guideDraft.i === i && guideDraft.v !== undefined ? guideDraft.v : null;
                const gone = guideDraft && guideDraft.list === 'glyph' && guideDraft.i === i && guideDraft.gone;
                if (Number.isFinite(gd.y)) { const y = SY(act.by + (v ?? gd.y)); return <g key={`gg${i}`} opacity={gone ? 0.3 : 1}><line x1={-page.w} x2={2 * page.w} y1={y} y2={y} className="stroke-cyan-500" strokeWidth={1} />{!T.on && <text x={page.w - 6} y={y - 3} textAnchor="end" className="fill-cyan-600 text-[10px] tabular-nums">{gd.name || ''} {v ?? gd.y}</text>}</g>; }
                if (Number.isFinite(gd.x)) { const x = SX(act.ox + (v ?? gd.x)); return <g key={`gg${i}`} opacity={gone ? 0.3 : 1}><line y1={-page.h} y2={2 * page.h} x1={x} x2={x} className="stroke-cyan-500" strokeWidth={1} />{!T.on && <text x={x + 3} y={page.h - 6} className="fill-cyan-600 text-[10px] tabular-nums">{gd.name || ''} {v ?? gd.x}</text>}</g>; }
                return null;
              })}
              {[['glyph', glyphGuides], ['font', guidesOff.hide ? [] : fontGuides]].flatMap(([list, all]) => all.map((kept, i) => {
                if (!isSlanted(kept)) return null;
                const gd = slantMoved(list, i, kept); const gone = guideDraft?.list === list && guideDraft.i === i && guideDraft.gone; const [dx, dy] = alongOf(gd); const x = SX(act.ox + gd.through[0]); const y = SY(act.by + gd.through[1]); const far = Math.abs(x) + Math.abs(y) + page.w + page.h; const own = list === 'glyph';
                return <g key={`sl${list}${i}`} data-slanted={gd.angle} opacity={gone ? 0.3 : 1}><line x1={x - dx * far} y1={y + dy * far} x2={x + dx * far} y2={y - dy * far} className={own ? 'stroke-cyan-500' : 'stroke-violet-400'} strokeWidth={1} strokeDasharray={own ? undefined : '6 3'} />{!gd.locked && !guidesOff.lock && <circle cx={x + dx * TURN} cy={y - dy * TURN} r={4.5} strokeWidth={1.5} className={cn('fill-white dark:fill-gray-900', own ? 'stroke-cyan-600' : 'stroke-violet-500')}><title>{tr('Drag to turn the guide')}</title></circle>}<Beside x={x + dx * TURN} y={y - dy * TURN}><text x={9} y={4} className={cn('text-[10px] tabular-nums', own ? 'fill-cyan-600' : 'fill-violet-500')}>{gd.name || gd.label || ''} {gd.angle}°</text></Beside></g>;
              }))}
              {fontGuides.map((gd, i) => {
                if (!Number.isFinite(gd?.x)) return null;
                const v = guideDraft && guideDraft.list === 'font' && guideDraft.i === i && guideDraft.v !== undefined ? guideDraft.v : gd.x;
                const x = SX(act.ox + v);
                return <g key={`fg${i}`}><line y1={-page.h} y2={2 * page.h} x1={x} x2={x} className="stroke-violet-400" strokeWidth={1} strokeDasharray="6 3" />{!T.on && <text x={x + 3} y={page.h - 18} className="fill-violet-500 text-[10px] tabular-nums">{gd.label || 'Guide'} {v}</text>}</g>;
              })}
              {guideDraft && guideDraft.list === 'font' && guideDraft.axis === 'y' && guideDraft.v !== undefined && <line x1={-page.w} x2={2 * page.w} y1={SY(act.by + guideDraft.v)} y2={SY(act.by + guideDraft.v)} className="stroke-violet-500" strokeWidth={1} opacity={guideDraft.gone ? 0.3 : 1} />}
            </g>
          )}
          {/* the current glyph's width */}
          {act && (
            <g>
              {leaning ? <g data-leaning>{(() => { const at = (x, y) => `${SX(act.x + x + leanAt(project, y))},${SY(act.by + y)}`; const { top, bottom } = frame; return <><polygon points={[at(0, top), at(act.advance, top), at(act.advance, bottom), at(0, bottom)].join(' ')} className="fill-brand-500/[0.05] dark:fill-brand-400/[0.08]" />{[0, act.advance].map((x, k) => <polyline key={k} points={`${at(x, top)} ${at(x, bottom)}`} fill="none" className="stroke-brand-400" strokeWidth={1} />)}</>; })()}</g>
                : <rect x={SX(act.x)} y={SY(act.by + frame.top)} width={act.advance * s} height={(frame.top - frame.bottom) * s} className="fill-brand-500/[0.04] dark:fill-brand-400/[0.06]" />}
              <line x1={SX(act.x)} x2={SX(act.x)} y1={SY(act.by + frame.top)} y2={SY(act.by + frame.bottom)} className={leaning ? 'stroke-brand-400/40' : 'stroke-brand-400/70'} strokeDasharray={leaning ? '2 4' : undefined} strokeWidth={1} />
              <line x1={SX(act.x + act.advance)} x2={SX(act.x + act.advance)} y1={SY(act.by + frame.top)} y2={SY(act.by + frame.bottom)} className={leaning ? 'stroke-brand-400/40' : 'stroke-brand-400/70'} strokeDasharray={leaning ? '2 4' : undefined} strokeWidth={1} />
            </g>
          )}
          {/* the other glyphs */}
          {layout.map((it, i) => {
            if (i === activeIdx) return null;
            // a colour glyph shows its layers in their palette colours
            const colors = display.color !== false && colorDrawing(project, it.gid, { ids: names });
            if (colors) return <g key={`g${i}`} transform={tf(it)} className="text-gray-900 dark:text-gray-100"><ColorPaths project={project} layers={colors} /></g>;
            return <path key={`g${i}`} d={glyphPath(project, it.own ?? it.gid)} transform={tf(it)} className={'fill-gray-950 dark:fill-gray-100 hover:fill-brand-700 dark:hover:fill-brand-300'} />;
          })}
          {/* spacing numbers */}
          {mode === 'space' && layout.map((it, i) => {
            const gl = project.glyphs[it.gid]; const b = inkBounds(project, it.gid);
            const live = spaceDraft && spaceDraft.gid === it.gid ? spaceDraft : null;
            const lsb = b ? r(b.xMin) + (live && live.side !== 'r' ? live.d : 0) : '—';
            const rsb = b ? r(gl.advance - b.xMax) + (live ? (live.side === 'r' ? live.d : live.side === 'm' ? -live.d : 0) : 0) : '—';
            const y = SY(it.by + frame.bottom) + 30;
            const wide = it.advance * s; if (wide < 24 && i !== activeIdx) return null; // (far away the numbers would print over each other: the letter in hand keeps its own)
            return (
              <g key={`n${i}`} className={cn('text-[11px] tabular-nums', i === activeIdx ? 'fill-brand-700 dark:fill-brand-300 font-semibold' : 'fill-gray-500 dark:fill-gray-400')}>
                {wide < 48 ? (i === activeIdx && b && <text x={SX(it.x + it.advance / 2)} y={y} textAnchor="middle">{lsb} · {rsb}</text>) : <>
                  <text x={SX(it.x) + 3} y={y}>{lsb}</text>
                  <text x={SX(it.x + it.advance) - 3} y={y} textAnchor="end">{rsb}</text></>}
                <text x={SX(it.x + it.advance / 2)} y={y + 13} textAnchor="middle" className={i === activeIdx ? undefined : 'fill-gray-500 dark:fill-gray-400'}>{it.advance}</text>
              </g>
            );
          })}
          {kernBadges}
          {/* the letter to draw, pale, to write over */}
          {showPale && <PaleLetter key={`${behind.model}${ghost}`} pale={behind} x={SX(act.ox + paleX)} y={SY(act.by)} s={s} />}
          {/* the current glyph */}
          {act && g && (
            <g>
              {mode === 'draw' && !solid && display.writing?.on && (() => {
                const v = guidesOf(display.writing, project.upm, project.post?.italicAngle); const lo = -v.down * v.nib; const hi = v.up * v.nib; const wide = Math.max(wide0, project.upm * 0.4); const ladderAt = ladderDraft || ladderHome(v);
                return (
                  <g transform={tf(act)} className="pointer-events-none">
                    {v.angles && penAngleLines({ x0: 0, y0: lo, x1: wide, y1: hi }, v.angle, v.nib).map((q, k) => <line key={k} x1={q[0]} y1={q[1]} x2={q[2]} y2={q[3]} className="stroke-amber-500/40" strokeWidth={1} vectorEffect="non-scaling-stroke" clipPath="url(#nib-room)" />)}
                    <clipPath id="nib-room"><rect x={0} y={lo} width={wide} height={Math.max(1, hi - lo)} /></clipPath>
                    {v.slants && slantLines({ x0: 0, y0: Math.min(lo, 0), x1: Math.max(wide0, 1), y1: hi }, v.slant, v.gap).map((q, k) => <line key={`s${k}`} data-slant-line x1={q[0]} y1={q[1]} x2={q[2]} y2={q[3]} className="stroke-sky-500/60" strokeWidth={1} vectorEffect="non-scaling-stroke" />)}
                    {v.ladder && nibLadder(ladderAt.x, v.nib, v.up, v.down).map(q => <rect key={q.n} data-ladder x={q.x} y={q.y + ladderAt.y} width={v.nib} height={v.nib} className="fill-amber-500/50" />)}
                    {v.ladder && [hi, lo].map(y => <line key={y} x1={Math.min(ladderAt.x, 0)} x2={wide} y1={y + ladderAt.y} y2={y + ladderAt.y} className="stroke-amber-500" strokeWidth={1} strokeDasharray="5 4" vectorEffect="non-scaling-stroke" />)}
                    {v.dots && v.across > 1 && nuqtaGrid(0, 0, v.nib, v.up, v.across, v.angle).map((q, k) => <polygon key={`d${k}`} data-dot-grid points={q.map(c => c.join(',')).join(' ')} fill="none" className="stroke-amber-500/60" strokeWidth={1} vectorEffect="non-scaling-stroke" />)}
                    {v.dots && v.across < 2 && nuqtas(wide + v.nib, 0, v.nib, v.up, v.angle).map((q, k) => <polygon key={k} points={q.map(c => c.join(',')).join(' ')} className="fill-amber-500/50" />)}
                  </g>
                );
              })()}
              {kin && !solid && <path data-kin={kin.ch} d={glyphPath(project, kin.gid)} transform={tf(act)} className="fill-violet-500/15 stroke-violet-500/50 dark:fill-violet-400/20 dark:stroke-violet-400/60 pointer-events-none" strokeWidth={1} vectorEffect="non-scaling-stroke" />}
              {sketches.under.map(layerArt)}
              {display.color !== false && <ColorPaths project={project} layers={colorDrawing(project, current, { ids: names }) || []} transform={tf(act)} className="text-gray-500 dark:text-gray-400" opacity={mode === 'draw' ? 0.35 : 1} />}
              <path data-ink-now d={(mode !== 'draw' || solid) && printPath !== null ? printPath : curPath} transform={tf(act)} className={mode !== 'draw' || solid ? 'fill-gray-950 dark:fill-gray-100' : painting ? 'fill-gray-800 dark:fill-gray-200' : fill ? 'fill-gray-300 dark:fill-gray-600' : 'fill-none'} fillOpacity={painting ? 0.75 : mode === 'draw' && !solid && fill ? (img ? 0.45 : 0.6) : 1} />
              {mode === 'draw' && !solid && apartPaths?.map(a => <path key={a.id} d={a.d} transform={tf(act)} className={INK_LOOKS[a.look]} strokeWidth={1.3} strokeDasharray={a.look === 'off' ? '5 3' : undefined} vectorEffect="non-scaling-stroke" />)}
              {mode === 'draw' && !solid && cloud.map((m, k) => <path key={`cl${k}`} d={glyphPath(project, m.gid)} transform={`matrix(${s},0,0,${-s},${SX(act.ox + m.dx)},${SY(act.by + m.dy)})`} className="fill-violet-500/25" />)}
              {mode === 'draw' && !solid && <path data-ink-now d={curPath} transform={tf(act)} fill="none" className="stroke-gray-900 dark:stroke-gray-100" strokeWidth={1.3} vectorEffect="non-scaling-stroke" />}
              {display.parts && mode === 'draw' && !solid && !g.components?.length && contours.map((c, ci) => (inSet(seen, ci) && c.length > 1 ? <path key={`pt${ci}`} data-part={ci + 1} d={contoursToPath([c], 1)} transform={tf(act)} fill={`hsl(${(ci * 137) % 360} 75% 60%)`} fillOpacity={0.35} className="pointer-events-none" /> : null))}
              {display.parts && mode === 'draw' && !solid && !g.components?.length && contours.map((c, ci) => { const p = inSet(seen, ci) ? c.find(q => q.on) : null; if (!p) return null; const x = SX(act.ox + p.x) - 13; const y = SY(act.by + p.y) + 13; return <g key={`pn${ci}`} className="pointer-events-none"><circle cx={x} cy={y} r={8} fill={`hsl(${(ci * 137) % 360} 70% 38%)`} /><text x={x} y={y + 3.5} textAnchor="middle" fontSize={10} fontWeight={700} className="fill-white">{ci + 1}</text></g>; })}
              {sketches.over.map(layerArt)}
              {/* its edge on top of the ink, so the parts painted over still show where to go */}
              {showPale && !empty && <PaleLetter pale={behind} x={SX(act.ox + paleX)} y={SY(act.by)} s={s} outline />}
              {mode === 'draw' && display.comb && !g.components?.length && (() => {
                const comb = curvatureComb(contours, { scale: (tab.combScale || 1) * project.upm * 4 });
                return (
                  <g transform={tf(act)}>
                    {comb.teeth.map((tt, k) => <line key={k} x1={tt.x1} y1={tt.y1} x2={tt.x2} y2={tt.y2} className="stroke-rose-400/60" strokeWidth={1} vectorEffect="non-scaling-stroke" />)}
                    {comb.tips.map((run, k) => <polyline key={`t${k}`} points={run.map(q => `${q.x},${q.y}`).join(' ')} fill="none" className="stroke-rose-500" strokeWidth={1} vectorEffect="non-scaling-stroke" />)}
                    {worstBumps(contours).map((q, k) => <circle key={`b${k}`} data-bump={k + 1} cx={q.x} cy={q.y} r={11 / s} fill="none" className="stroke-amber-500" strokeWidth={2} vectorEffect="non-scaling-stroke"><title>{tr('The curve bends unevenly here. Harmonise curves mends it.')}</title></circle>)}
                  </g>
                );
              })()}
              {thick && !solid && (
                <g transform={tf(act)} strokeWidth={thick.step * 1.25} className="pointer-events-none">
                  {thick.rays.map((q, k) => <line key={k} x1={q.x} y1={q.y} x2={q.x + (q.nx * q.w) / 2} y2={q.y + (q.ny * q.w) / 2} stroke={`hsl(${thicknessHue(q.w, thick.min, thick.max)} 75% 55%)`} />)}
                </g>
              )}
              {heldAs.length > 0 && !solid && <g transform={tf(act)} data-nib-lines className="pointer-events-none stroke-gray-900 dark:stroke-white" strokeWidth={1.4 / s} strokeLinecap="round">{heldAs.map((q, k) => <line key={k} {...q} />)}</g>}
              {[[hoverStem, 0.18], [pickedStem, 0.4]].map(([st, op], k) => (st && !solid && (k || !drag.current) ? (() => {
                const X = (v) => SX(act.ox + v); const Y = (v) => SY(act.by + v); const len = 46;
                const box = st.axis === 'x' ? [X(st.lo), Y(st.at) - len, (st.hi - st.lo) * s, len * 2] : [X(st.at) - len, Y(st.hi), len * 2, (st.hi - st.lo) * s];
                return (
                  <g key={`st${k}`} className="pointer-events-none">
                    <rect x={box[0]} y={box[1]} width={box[2]} height={box[3]} className="fill-brand-500" fillOpacity={op} />
                    {k === 1 && (st.axis === 'x' ? <path d={`M${box[0]},${box[1]} v${box[3]} M${box[0] + box[2]},${box[1]} v${box[3]}`} className="stroke-brand-600" strokeWidth={3} strokeLinecap="round" /> : <path d={`M${box[0]},${box[1]} h${box[2]} M${box[0]},${box[1] + box[3]} h${box[2]}`} className="stroke-brand-600" strokeWidth={3} strokeLinecap="round" />)}
                    <text x={st.axis === 'x' ? X((st.lo + st.hi) / 2) : box[0] + box[2] + 8} y={st.axis === 'x' ? box[1] - 7 : Y((st.lo + st.hi) / 2) + 4} textAnchor={st.axis === 'x' ? 'middle' : 'start'} className="fill-brand-700 dark:fill-brand-300 text-[12px] font-semibold tabular-nums">{r(st.width)}</text>
                  </g>
                );
              })() : null))}
              {handleLines}
              {pointMarks}
              {heavy && <HeavyMarks paths={heavy} />}
              {mode === 'draw' && display.directions && directionMarks(contours).map((m, k) => (
                <path key={`dir${k}`} d="M-6,-4 L4,0 L-6,4 Z" transform={`translate(${SX(act.ox + m.x)},${SY(act.by + m.y)}) rotate(${-m.angle})`} className="fill-emerald-500" />
              ))}
              {mode === 'draw' && display.inflections && inflectionMarks(contours).map((m, k) => (
                <rect key={`inf${k}`} x={-3.5} y={-3.5} width={7} height={7} transform={`translate(${SX(act.ox + m.x)},${SY(act.by + m.y)}) rotate(45)`} className="fill-amber-400 stroke-amber-700" strokeWidth={1} />
              ))}
              {mode === 'draw' && !solid && display.points !== false && glyphAnchors.map((a, n) => {
                const live = anchorDraft && anchorDraft.id === a.id && anchorDraft.role === a.role ? anchorDraft : a;
                const X = SX(act.ox + live.x); const Y = SY(act.by + live.y); const over = glyphAnchors.slice(0, n).filter(q => Math.abs(q.x - live.x) * s < 70 && Math.abs(q.y - live.y) * s < 11).length; // names of anchors in one place go above each other
                return (
                  <g key={`an${a.id}${a.role}`} className="group" data-anchor={a.name}>
                    <circle cx={X} cy={Y} r={9} fill="transparent" />
                    <path d={`M${X - 6},${Y} L${X},${Y - 6} L${X + 6},${Y} L${X},${Y + 6} Z`} className={a.role === 'marks' ? 'fill-violet-500/80 stroke-violet-800' : 'fill-red-500/80 stroke-red-800'} strokeWidth={1} />
                    <text x={X + 8 + shortAnchor(a.name).length * 6 > page.w - 4 ? X - 8 : X + 8} textAnchor={X + 8 + shortAnchor(a.name).length * 6 > page.w - 4 ? 'end' : 'start'} y={Math.max(12, Math.min(page.h - 4, Y - 6 - over * 11))} className={cn('fill-red-700 dark:fill-red-400 text-[10px] font-medium pointer-events-none', !named(a) && 'opacity-0 group-hover:opacity-100')}>{a.role === 'marks' ? '_' : ''}{shortAnchor(a.name)}</text>
                    <title>{a.name}</title>
                  </g>
                );
              })}
              {selBox && (() => {
                const X0 = SX(act.ox + selBox.xMin); const X1 = SX(act.ox + selBox.xMax); const Y0 = SY(act.by + selBox.yMax); const Y1 = SY(act.by + selBox.yMin); const grip1 = !(phone || coarse) ? 3.5 : Math.min(X1 - X0, Y0 - Y1 < 0 ? Y1 - Y0 : 99) < 70 ? 5 : 10; // (a small box keeps its middle in sight)
                return (
                  <g data-sel-box>
                    <rect x={X0} y={Y0} width={X1 - X0} height={Y1 - Y0} fill="none" className="stroke-brand-500/70" strokeWidth={1} />
                    {boxHandles(selBox).map(([id, x, y]) => <rect key={id} x={SX(act.ox + x) - grip1} y={SY(act.by + y) - grip1} width={2 * grip1} height={2 * grip1} rx={grip1 > 5 ? 3 : 0} className="fill-white stroke-brand-600" strokeWidth={1.2} />)}
                    <text x={X1} y={Y1 + 13} textAnchor="end" className="fill-brand-700 dark:fill-brand-300 text-[10px] tabular-nums">{r(selBox.xMax - selBox.xMin)} × {r(selBox.yMax - selBox.yMin)}</text>
                  </g>
                );
              })()}
            </g>
          )}
          {/* side bearings and width under the glyph */}
          {act && g && mode === 'draw' && !solid && (() => {
            const y = SY(act.by + frame.bottom) + 14; if (!statusSlot && T.toWin(SX(act.x + act.advance / 2), y).y > size.h - 66) return null; // (the glyph's bar stands there, with the same numbers in its fields)
            const spot = (x, wide) => T.within(x, y - 3.5, wide, 10); const mid = spot(SX(act.x + act.advance / 2), 24); // (on a turned page this side of the glyph can lie outside the window)
            return (
              <g className="fill-gray-500 dark:fill-gray-400 text-[10px] tabular-nums">
                {inkBox && act.advance * s > 90 && (T.on ? [[SX(act.x) + 12, inkBox.xMin], [SX(act.x + act.advance) - 12, g.advance - inkBox.xMax]].map(([x, n], i) => { const p = spot(x, 16); return <Beside key={i} x={p.x} y={p.y}><text y={3.5} textAnchor="middle">{r(n)}</text></Beside>; }) : <><text x={SX(act.x) + 4} y={y}>{r(inkBox.xMin)}</text><text x={SX(act.x + act.advance) - 4} y={y} textAnchor="end">{r(g.advance - inkBox.xMax)}</text></>)}
                <g transform={`translate(${mid.x},${mid.y})`}><g className="stands"><rect x={-20} y={-7.5} width={40} height={15} rx={7.5} className="fill-gray-200 dark:fill-gray-800" />
                  <text y={3.5} textAnchor="middle" className="fill-gray-700 dark:fill-gray-200 font-medium">{act.advance}</text></g></g>
              </g>
            );
          })()}
          {/* thickness of the ink under the pointer */}
          {act && !solid && <StemGauge model={gaugeModel} at={gauge} X={x => SX(act.ox + x)} Y={y => SY(act.by + y)} hidden={() => !!drag.current} />}
          {act && !solid && tensions.length > 0 && <TensionLines lines={tensions} X={x => SX(act.ox + x)} Y={y => SY(act.by + y)} touch={phone || coarse} />}
          {(() => { const tag = placeTag(); return tag && <g data-react-tag transform={T.back} className="in-window"><PlaceTag {...tag} size={size} touch={!!drag.current?.start?.touch} /></g>; })()}
          <g transform={T.back} className="in-window"><LightTag at={light.tag} size={size} touch={!!drag.current?.start?.touch} /></g>
          {act && <ShapeDraft at={shapeNow} contoursOf={shapesDrawn} transform={tf(act)} X={x => SX(act.ox + x)} Y={y => SY(act.by + y)} />}
          {act && mode === 'draw' && !solid && axis && <MirrorAxis axis={axis} X={x => SX(act.ox + x)} Y={y => SY(act.by + y)} size={page} />}
          {act && mode === 'draw' && !solid && rulers.length > 0 && (aids.rulers || tool === 'ruler') && <CanvasRulers touch={phone || coarse} rulers={rulers} pick={tool === 'ruler' ? rulerPick : null} scale={s} X={x => SX(act.ox + x)} Y={y => SY(act.by + y)} size={page} />}
          {act && <Going at={going} transform={tf(act)} />}
          {wasShape && wasShape.gid === current && act && !solid && <path key={wasShape.at} data-was-shape d={wasShape.d} transform={tf(act)} fill="none" className="stroke-orange-500 pointer-events-none flash-away" strokeWidth={1.75} strokeDasharray="5 3" vectorEffect="non-scaling-stroke" onAnimationEnd={() => setWasShape(null)} />}
          {lastLine && lastLine.gid === current && act && !solid && STROKES.includes(tool) && <path key={lastLine.at} data-raw-line d={lastLine.d} transform={tf(act)} fill="none" className="stroke-orange-500 pointer-events-none flash-away" strokeWidth={1.75} vectorEffect="non-scaling-stroke" />}
          {redoItem && act && !solid && <StrokeShape item={redoItem} x={SX(act.ox)} y={SY(act.by)} s={s} shapeOf={shapeOfNow} />}
          {again && act && <StrokeGhost live={bentNow} x={SX(act.ox)} y={SY(act.by)} s={s} shapeOf={shapeOfNow} />}
          {mode === 'draw' && act && g && !solid && display.writing?.on && display.writing.order !== false && strokeOrder(g).map((q) => {
            const x = SX(act.ox + q.x); const y = SY(act.by + q.y);
            return <g key={q.id} className="pointer-events-none"><path d={`M${x} ${y}l${q.dx * 26} ${-q.dy * 26}`} className="stroke-rose-600" strokeWidth={2} markerEnd="url(#stroke-way)" /><circle cx={x} cy={y} r={8} className="fill-rose-600" /><text x={x} y={y + 3.5} textAnchor="middle" fontSize={10} fontWeight={700} className="fill-white">{q.n}</text></g>;
          })}
          <defs><marker id="stroke-way" viewBox="0 0 8 8" refX="5" refY="4" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0L8 4L0 8Z" className="fill-rose-600" /></marker></defs>
          {tool === 'stroke' && act && !solid && <StrokeLayer strokes={strokes} pickedId={picked?.id ?? null} live={bentNow} dot={picked && nodePick?.id === picked.id ? nodePick.i : null} show={tab.strokeShow || 'both'} x={SX(act.ox)} y={SY(act.by)} s={s} shapeOf={shapeOfNow} finger={phone || coarse} />}
          {rapid && act && (
            <g className="pointer-events-none">
              <polyline points={[...rapid, ...(cursorAt ? [{ x: (cursorAt.sx - SX(act.ox)) / s, y: (SY(act.by) - cursorAt.sy) / s }] : [])].map(p => `${SX(act.ox + p.x)},${SY(act.by + p.y)}`).join(' ')} fill="none" className="stroke-brand-600" strokeWidth={1.5} strokeDasharray="5 3" />
              {rapid.map((p, i) => (p.smooth ? <circle key={i} cx={SX(act.ox + p.x)} cy={SY(act.by + p.y)} r={4.5} className="fill-white stroke-brand-600" strokeWidth={1.5} />
                : <rect key={i} x={SX(act.ox + p.x) - 4} y={SY(act.by + p.y) - 4} width={8} height={8} className={i === 0 && rapid.length >= 3 ? 'fill-brand-600' : 'fill-white stroke-brand-600'} strokeWidth={1.5} />))}
            </g>
          )}
          {pen?.easy && act && !solid && <PenKnots at={penHeld} contours={contours} pen={pen} X={x => SX(act.ox + x)} Y={y => SY(act.by + y)} phone={phone} />}
          {pen?.easy && act && !solid && <EasyPreview at={pointer} knots={knotsOf(contours[pen.ci], pen)} lines={penMode === 'lines'} busy={() => !!drag.current} transform={tf(act)} toScreen={(k) => [SX(act.ox + k.x), SY(act.by + k.y)]} toUnits={(c, last) => { const p = { x: (c.sx - SX(act.ox)) / s, y: (SY(act.by) - c.sy) / s }; return c.shift && last ? at45(last, p) : p; }} />}
          {anchorSays && act && !solid && <g transform={T.back} className="in-window"><g data-anchor-says className="pointer-events-none" transform={`translate(${Math.max(8, Math.min(cursorAt.px + 16, size.w - textWide(anchorSays) - 12))},${Math.min(cursorAt.py + 24, size.h - 8)})`}><rect x={-5} y={-12} width={textWide(anchorSays) + 10} height={17} rx={4} className="fill-gray-900/85" /><text className="fill-white text-[11px] font-medium">{anchorSays}</text></g></g>}
          {penSees && act && !solid && (
            <g className="pointer-events-none">
              {penSees.next && <path d={penSees.next} transform={tf(act)} fill="none" className="stroke-brand-600 dark:stroke-brand-400" strokeWidth={1.5} strokeDasharray="5 3" vectorEffect="non-scaling-stroke" />}
              {penSees.last && <PenHandles at={penHeld} sees={penSees} X={x => SX(act.ox + x)} Y={y => SY(act.by + y)} />}
              {penSees.says && <g transform={T.back} className="in-window"><g transform={`translate(${cursorAt.px + 16},${cursorAt.py + 22})`}><rect x={-5} y={-12} width={textWide(penSees.says) + 10} height={17} rx={4} className="fill-gray-900/85" /><text className="fill-white text-[11px] font-medium">{penSees.says}</text></g></g>}
            </g>
          )}
          {(tool === 'rotate' || tool === 'scale') && mode === 'draw' && act && contours.length > 0 && !solid && (() => { const b = boundsOfKeys(contours, pointSel.size ? pointSel : keysIn(contours, pick)); if (!b) return null; const o = drag.current?.about || aboutAt(b); const x = SX(act.ox + o.x); const y = SY(act.by + o.y); return <g data-about-place className="fill-none stroke-brand-600 dark:stroke-brand-300" strokeWidth={1.5} pointerEvents="none"><circle cx={x} cy={y} r={5} /><path d={`M${x - 9} ${y}h18M${x} ${y - 9}v18`} /></g>; })()}
          {tool === 'warp' && warpBox && act && (() => {
            const nodes = warpNodes || meshNodes(warpBox); const stand = new Set(meshStands(warpBox, phone || coarse ? 26 / s : 0));
            const P = (n) => [SX(act.ox + n.x), SY(act.by + n.y)];
            const lines = [];
            for (let j = 0; j < 3; j++) lines.push([nodes[j * 3], nodes[j * 3 + 1], nodes[j * 3 + 2]]);
            for (let i = 0; i < 3; i++) lines.push([nodes[i], nodes[3 + i], nodes[6 + i]]);
            return (
              <g>
                {lines.map((l, k) => <polyline key={k} points={l.map(n => P(n).join(',')).join(' ')} fill="none" className="stroke-violet-500" strokeWidth={1} />)}
                {nodes.map((n, k) => { if (!stand.has(k)) return null; const [x, y] = P(n); const z = phone || coarse ? 12 : 5; return <rect key={`n${k}`} x={x - z} y={y - z} width={2 * z} height={2 * z} rx={z > 5 ? 4 : 0} className="fill-white stroke-violet-600" strokeWidth={1.5} />; })}
              </g>
            );
          })()}
          {act && <MeasureNotes at={measured} X={x => SX(act.ox + x)} Y={y => SY(act.by + y)} />}
        </svg>
        {/* the draft: what a gesture shows while it lasts; and over it what is said beside the pointer */}
        <DraftLayer painter={ink} />
        <svg width={page.w} height={page.h} className="absolute left-0 top-0 pointer-events-none overflow-visible" aria-hidden="true">
          {/* (over the draft, so that the ink of the line under way does not hide the edge it lies on) */}
          {act && mode === 'draw' && !solid && rulers.length > 0 && aids.rulers && <RulerSign at={edge} rulers={rulers} scale={s} X={x => SX(act.ox + x)} Y={y => SY(act.by + y)} />}
          {extra && !solid && <Suspense fallback={null}><ExtraCanvas x={extra} handRef={extraHand} pointer={pointer} X={u => SX(act.ox + u)} Y={u => SY(act.by + u)} gx={px => (px - SX(act.ox)) / s} gy={py => (SY(act.by) - py) / s} size={page} touch={phone || coarse} /></Suspense>}
          <g transform={T.back} className="in-window"><NoteAt at={pointer} says={says} size={size} /><NoteAt at={liftedAt} says={liftedSays} size={size} /></g>
          {keyAt && act && <g data-key-pointer transform={`translate(${SX(act.ox + keyAt.x)},${SY(act.by + keyAt.y)})`} className="pointer-events-none"><path d="M-16 0H-5M5 0H16M0 -16V-5M0 5V16" className="stroke-white dark:stroke-gray-950" strokeWidth={5} /><path d="M-16 0H-5M5 0H16M0 -16V-5M0 5V16" className="stroke-brand-600 dark:stroke-brand-300" strokeWidth={2} /><circle r={5} className={keyAt.down ? 'fill-brand-600 stroke-brand-600 dark:fill-brand-300 dark:stroke-brand-300' : 'fill-none stroke-brand-600 dark:stroke-brand-300'} strokeWidth={2} /></g>}
          <CloseSign at={closing} />
          {pickedShape && act && mode === 'draw' && !solid && <ShapeHandles at={shapeEdit} recipe={pickedShape.recipe} handles={gripsOf} X={x => SX(act.ox + x)} Y={y => SY(act.by + y)} touch={phone || coarse} />}
          {act && <g transform={T.back} className="in-window"><LoupeAt at={pointer} shown={() => MAGNIFY.includes(drag.current?.kind) && (drag.current.moved || drag.current.far)} path={curPath} transform={T.forth + tf(act)} size={size} ring={tool === 'eraser' ? (rubWide * s) / 2 : 0} /></g>}
        </svg>
        </div>
        </div>
        {mode === 'draw' && rulers.length > 0 && <RulerChip at={edge} top={under} />}
        {mode === 'draw' && display.rulers !== false && !T.on && <Rulers chosen={pointSel.size ? boundsOfKeys(contours, pointSel) : null} moving={moving} view={view} size={size} at={act ? { x: act.ox, y: act.by } : null} cursor={pointer} onGuide={act && g ? addGuide : null} />}
        {mode === 'draw' && g && (
          <ControlBar pageTurn={{ deg: turn, live: turnShown, set: setTurn, home: upright ? 90 : 0, downwards, upright, onUpright: (on) => { setTab({ turn: undefined, view: null, fitAt: Date.now() }); onDisplay?.('upright', on); } }} making={extra} onLearn={apply} docked={docked} rowWide={size.w} rowSlot={rowSlot} toolSlot={toolSlot} onToolPanel={onToolPanel} onSketch={g && !g.components?.length ? () => onCommand?.('sketch-hand') : null} layer={layerSay} leftHand={!!hands.left} room={size.h} readings={{ thick: thick && thick.rays.length ? (r(thick.min) === r(thick.max) ? String(r(thick.min)) : `${r(thick.min)}–${r(thick.max)}`) : '', weak: weak ? (weak.all ? weak.all.toLocaleString() : tr('none')) : '' }} low={low} phone={phone} tool={tool} tab={tab} setTab={setBrushTab} project={project} g={g} contours={g.contours} pointSel={pointSel} setPointSel={setPointSel}
            onEdit={editFromBar} picture={pic} onPicture={patchPicture} display={display} onDisplay={onDisplay || (() => {})} onPlaceImage={onPlaceImage} onTrace={onTrace} tracing={tracing} stem={{ pick: pickedStem, usual: pickedStem ? usualStems[pickedStem.axis] : [], onWidth: widenStem }}
            strokes={{ gid: current, list: strokes, onSmooth: smoothStrokes, onUpdate: updateStrokes, asleep, onWake: wake, picked, here: strokes.length, inFont: strokesInFont, onChange: (patch) => picked && restroke(it => (it.id === picked.id ? restyled(it, patch) : it), 'Changed a stroke', [current], { merge: true }), onSpread: spreadStroke, handles: !!picked && takesWidths(picked) && !(tab.strokeDo === 'thick' || tab.strokeDo === 'thin'), widths: picked ? widthsSet(picked) : 0, onEven: () => picked && restroke(it => (it.id === picked.id ? evenWidth(it) : it), 'Gave a stroke its even width'), last: lastLive, onAdjust: () => { if (lastLive) { setStrokePick(lastLive.id); onTool?.('stroke'); } }, onRemove: () => dropStroke(picked.id), onRedo: () => drawAgain(picked), node: nodeNib, onNode: setNode, onDotNib: (id) => { const to = picked && dotNib(picked, id); if (to) setNode(to); }, onAllJoins: master ? null : joinsOfFont, joinable, joined: !!g && !master && hasJoined(g), onJoin: joinLive, onPart: partLive, keepPen: sizesStrokes }}
            onTool={onTool} pen={{ drawing: !!pen, points: pen ? (contours[pen.ci] || []).filter(p => p.on).length : 0, canGoOn, onBack: penUndoPoint, onClose: () => penFinish(), onStop: endPen, onGoOn: penGoOn, mode: penMode, onMode: setPenMode, easy: !!pen?.easy }} pencil={{ last: pencilLast, onTrue: pencilRefit, onTrueEnd: pencilRefitEnd }} eraser={{ fixed: rubFixed, px: rubPx }} lastLine={lastLine && lastLine.gid === current && (lastLine.pencil ? pencilLast : lastLive && sidesThere(lastLine.sides, [lastLive])) ? { onKeep: keepDrawn } : null}
            extras={{ measured: crossed, some: contours.length > 0, bent: readyBend?.kind || null, stem: pickedStem, onTurn: (deg) => byButton(deg, 1, `Turned by ${deg}°`), onSize: (k) => byButton(0, k, `Sized to ${r(k * 100)}%`), onCopies: copyRound, onBend: bendBy, onEvenStems: evenOthers }}
            shape={{ ringWide, picked: pickedShape?.recipe || null, live: liveShapes.length, onChange: (patch) => pickedShape && putShape(pickedShape.id, { ...pickedShape.recipe, ...patch }), onLeave: () => setShapePick(null), onPlain: () => shapePlain(), onBool: (op, label, preview) => shapeBool(op, label, preview) }}
            aids={aids} onAids={onAids} axis={axis} middle={middleOfInk(contours) || { x: r((shownWidth ?? g.advance) / 2), y: r(project.os2.sCapHeight / 2) || r(project.upm * 0.35) }} onAxis={(to) => patchGlyph({ mirror: to || undefined }, to ? 'Set the mirror' : 'Took the mirror away', !!to && !!axis)}
            rulers={{ letter: letterName, list: laid, pick: rulerPick, onPick: setRulerPick, onChange: saveRulers, place: act ? (({ x, y }) => ({ x: r((x - SX(act.ox)) / s), y: r((SY(act.by) - y) / s) }))(T.toPage(size.w / 2, size.h / 2)) : { x: 0, y: 0 }, taken: contours.length ? takenRuler : null, lay: layList, onLay: layRuler }}
            onUsual={usualStem} onAgain={() => { setAgain(true); toast(tr('Tap where the stroke goes.'), { id: 'again' }); }} canAgain={!!lastLive} onWays={!pen && g && act ? () => setWays({ gid: current, open: true }) : null} rapid={{ points: rapid?.length || 0, onBack: () => setRapid(l => (l && l.length > 1 ? l.slice(0, -1) : null)), onClose: () => closeRapid(rapid), onStop: () => setRapid(null) }} />
        )}
        {/* the glyph's name, sides and steps: in the status line on a desk (nothing floats on the letter), a slim bar at the foot of the canvas elsewhere */}
        {g && act && (statusSlot
          ? createPortal(<StatusGlyph note={sidesNote} g={g} advance={shownWidth ?? g.advance} inkBox={inkBox} onSpacing={setSides} onStep={onStep} upNext={mode === 'draw' ? upNext : null} onOpenGlyph={onOpenGlyph} path={mode === 'draw' && !empty ? curPath : ''} frame={frame} />, statusSlot)
          : <GlyphWidget note={sidesNote} low={low} room={size.w / rem} g={g} advance={shownWidth ?? g.advance} inkBox={inkBox} onSpacing={setSides} onStep={onStep} upNext={mode === 'draw' ? upNext : null} onOpenGlyph={onOpenGlyph} busy={strokeOn} />)}
        {mode === 'draw' && act && conjunct && !empty && <SourcesStrip top={under} project={project} conjunct={conjunct} frame={frame} onOpenGlyph={onOpenGlyph} onBuild={() => onConjunct(conjunct.text)} />}
        {mode === 'draw' && act && !(g.unicodes[0] <= 0x20 || g.unicodes[0] === 0xA0) && (waysOpen
          ? <StartCard kit={((k) => k && { ...k, run: () => begin(() => { onTool(k.tool); setTab(k.set); }) })(beginWith(project, g))} from={beginOffer && { ...beginOffer, run: () => begin(() => apply(p => beginLetter(p, beginOffer.ch, { parent: parentOf(beginOffer.ch) }).project, `Began ${beginOffer.ch} from ${beginOffer.from}`)) }} top={under} sheet={phone} tool={tool} drawn={!empty} hasPicture={!!img} onClose={closeWays} onBrush={() => begin(() => onTool('brush'))} onDraw={() => begin(() => onTool('pen'))} onPicture={() => begin(onPlaceImage)} onSheet={() => begin(onSheet)} onConjuncts={conjunct ? () => begin(() => onConjunct(conjunct.text)) : null}
            onClear={() => { setPointSel(new Set()); apply(p => setMeta(setOutline(p, current, { contours: [], components: [] }), [current], { live: undefined, built: undefined }), `Cleared the drawing of ${g.name}`); setWays({ gid: current, open: true }); }} />
          : null)}
        {mode === 'draw' && tool === 'pen' && pen && act && g.contours[pen.ci] && !solid && (() => {
          const c = g.contours[pen.ci]; const last = c[c.length - 1]; const knots = pen.easy ? knotsOf(c, pen) : null;
          return <PenChip last={T.toWin(SX(act.ox + last.x), SY(act.by + last.y))} size={size} top={under} busy={heldKind === 'knot' || heldKind === 'pen' || heldKind === 'penclose'} touch={phone || coarse}
            points={c.filter(q => q.on).length} canClose={pen.easy ? knots.length > 2 : c.filter(q => q.on).length > 2 || (c.length > 2 && c.some(q => !q.on)) || (c.length > 1 && !!pen.handle)} onBack={penUndoPoint} onClose={() => penFinish()} onDone={endPen}
            corner={knots ? !!knots[Math.min(pen.pick ?? Infinity, knots.length - 1)]?.corner : null} onCorner={easyCorner} />;
        })()}
        {coarse && history && g && act && mode === 'draw' && !empty && !solid && !pen && !simplify && !menu && !low && <CornerButtons busy={strokeOn} left={hands.left} raise={statusSlot || size.w >= 620 * rem ? 8 : 62} {...history} onFit={fitNow} onMenu={() => { const b = wrapRef.current.getBoundingClientRect(); const box = pillBox || exactBounds(contours); const { x, y } = box ? T.toWin(SX(act.ox + (box.xMin + box.xMax) / 2), SY(act.by + (box.yMin + box.yMax) / 2)) : { x: size.w / 2, y: size.h / 2 }; openMenu({ preventDefault() {}, clientX: b.left + Math.max(8, Math.min(size.w - 8, x)), clientY: b.top + Math.max(8, Math.min(size.h - 8, y)), pointerType: 'touch', nativeEvent: { pointerType: 'touch' } }); }} onDelete={onStroke ? () => dropStroke(picked.id) : !pillShown && pointSel.size && ['points', 'select'].includes(tool) ? deleteChosen : null} />}
        {g && act && mode === 'draw' && !solid && !draft && ['points', 'select'].includes(tool) && (() => { const grips = <CornerGhosts glyph={g} gid={current} apply={apply} X={x => SX(act.ox + x)} Y={y => SY(act.by + y)} scale={s} size={page} way={T.way} />; return T.on ? <div data-turned={T.deg} className="absolute pointer-events-none [&>button]:pointer-events-auto" style={T.frame}>{grips}</div> : grips; })()}
        {weak && act && !solid && !draft && ['points', 'select'].includes(tool) && <WeakSpots spots={weak.spots} at={(q) => T.toWin(SX(act.ox + q.x), SY(act.by + q.y))} size={size} top={under + 4} onMend={mend} />}
        {simplify && mode === 'draw' && <SimplifyStrip {...simplify} size={size} touch={phone || coarse} onAmount={(v) => simplifyTo(v)} onApply={() => simplifyEnd(true)} onCancel={() => simplifyEnd(false)} />}
        {placeAsk && (() => { const list = placeAsk.list === 'glyph' ? glyphGuides : fontGuides; const gd = list[placeAsk.i]; if (!gd) return null; const put = (v) => { const next = list.map((q, i) => (i === placeAsk.i ? (placeAsk.axis === 'angle' ? { ...q, ...guideThrough(...q.through, v) } : { ...q, [placeAsk.axis]: v }) : q)); if (placeAsk.list === 'glyph') apply((p) => setMeta(p, [current], { guides: next }), 'Moved a guide'); else apply((p) => setSource(p, { settings: { ...(sourceOf(p).settings || {}), guides: next } }), 'Moved a guide'); }; return <GuidePlace x={placeAsk.x} y={placeAsk.y} size={size} label={placeAsk.axis === 'angle' ? tr('Angle from level °') : placeAsk.axis === 'y' ? tr('Height') : 'X'} value={gd[placeAsk.axis]} onChange={put} onClose={() => setPlaceAsk(null)} />; })()}
        {pillShown && <SelectionPill box={(() => { const c = [[pillBox.xMin, pillBox.yMin], [pillBox.xMax, pillBox.yMin], [pillBox.xMax, pillBox.yMax], [pillBox.xMin, pillBox.yMax]].map(([x, y]) => T.toWin(SX(act.ox + x), SY(act.by + y))); const xs = c.map(q => q.x); const ys = c.map(q => q.y); return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) }; })()} size={size} top={under} foot={statusSlot ? 8 : 62} touch={phone || coarse} actions={[
          ['copy', Copy, 'Copy', () => onCommand?.('copy')], ['flip-x', FlipHorizontal2, 'Flip across', () => flipChosen('x')], ['flip-y', FlipVertical2, 'Flip up and down', () => flipChosen('y')],
          tool === 'points' ? ['cut', Scissors, 'Cut', () => onCommand?.('cut')] : ['points', Spline, 'Edit its points', () => onTool?.('points')], ...(getCopied()?.kind === 'contours' ? [['paste', ClipboardPaste, 'Paste', () => onCommand?.('paste')]] : []), ['delete', Trash2, 'Delete', () => deleteChosen()]]} />}
        {menu && <CanvasMenu {...menu} onClose={() => setMenu(null)} />}
        {!layout.length && <p className="absolute inset-0 flex items-center justify-center text-sm text-gray-500 dark:text-gray-400 pointer-events-none">{tr('Type some text above, or pick a glyph in the font map.')}</p>}
      </div>
      {tab.vertical && <VerticalColumn buffer={buffer} text={verticalText} features={tab.features || ''} current={current} upm={project.upm} middle={(project.hhea.ascender + project.hhea.descender) / 2 / project.upm} nameOf={(gid) => project.glyphs[gid]?.name} onPick={(gid) => { if (project.glyphs[gid]) setCurrent(gid); }} />}
      </div>
    </div>
  );
};

export default TextTab;

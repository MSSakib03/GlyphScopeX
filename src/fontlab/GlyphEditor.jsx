import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Ruler, MousePointer2, PenTool, Square, Circle, Hand, ZoomIn, ZoomOut, Maximize, ChevronLeft, ChevronRight, ArrowLeftRight, Trash2, Layers, Info, X, FlipHorizontal2, FlipVertical2, RotateCcw, RotateCw, Spline, Copy, ClipboardPaste, Scissors, Puzzle, ImagePlus, Move, Waves, SquaresUnite, SquaresSubtract, SquaresIntersect, TriangleAlert, Wand2, Layers2, Slice, Pencil, Magnet, Crosshair, Brush, ScanLine, Eye, Lock, LockOpen, Eraser, Component } from 'lucide-react';
import { Button } from '../components/UIComponents';
import { cn } from '../utils/utils';
import { glyphBounds, resolveContours } from './engine/project';
import { setOutline, setSpacing, decompose, addParts, contoursToComponent } from './engine/edits';
import { contoursToPath, reverseContour, transformContours, makeMatrix } from './engine/outline';
import { circle as circleContour } from './engine/shapes';
import { findParts, getCopied, setCopied, keyOf, parseKey, movingSet, movePoints, nearestSegment, insertPoint, deletePoints, allKeys, contoursOfSelection, boundsOfKeys, transformPoints, mirrorFix, smoothPoints, toggleCurves } from './editorOps';
import { charOf, hex, fieldCls, labelCls, panelCls } from './labUtils';
import { loadPathOps, combineContours, strokePolyline, combine } from './engine/pathops';
import { traceToContours } from './engine/autotrace';
import { usePref } from './labPrefs';
import { useT } from './i18n';
import { curvatureComb, directionMarks, inflectionMarks, gridLines } from './engine/viewAids';
import { hasMasters, mastersOf, masterGlyph, setMasterGlyph, carryEdit, sameShape, glyphMasterStatus, matchMasterGlyph, interpolateGlyph } from './engine/masters';
import { listParts, saveCurrentPart, removePart, placePart, partPreviewPath } from './engine/partsLibrary';
import toast from 'react-hot-toast';
import PointCommands from '../editor/PointCommands';
import { lineHits } from './engine/contourOps';
import { OUTLINE_CHECKS, glyphOutlineProblems, fixOutline } from './engine/outlineChecks';
import { setMeta, sourceOf, setSource } from './engine/source';
import { knifeCut, fitFreehand, snapTo, tunniPoint, dragTunni, setPointType, simplifyLine } from './engine/drawTools';

const SHOW_PROBLEMS_KEY = 'gsx.lab.showProblems';
const CHECK_LABEL = Object.fromEntries(OUTLINE_CHECKS.map(c => [c.id, c]));

const TOOLS = [
  { id: 'select', label: 'Select and move points', icon: MousePointer2 },
  { id: 'pen', label: 'Pen: click for corners, drag for curves, click the first point to close', icon: PenTool },
  { id: 'pencil', label: 'Pencil: draw a shape freehand; it closes and smooths itself', icon: Pencil },
  { id: 'brush', label: 'Brush: paint a stroke of the width set beside the tools', icon: Brush },
  { id: 'eraser', label: 'Eraser: rub out the outline under a stroke of the width set beside the tools', icon: Eraser },
  { id: 'knife', label: 'Knife: drag across contours to cut them in two', icon: Slice },
  { id: 'rect', label: 'Rectangle', icon: Square },
  { id: 'ellipse', label: 'Ellipse', icon: Circle },
  { id: 'measure', label: 'Measure: drag across the outline to see distances, stem widths and the angle', icon: Ruler },
  { id: 'hand', label: 'Move the view', icon: Hand },
];
const IMAGE_TOOL = { id: 'image', label: 'Move the tracing picture', icon: Move };

// Tracing pictures, per font and glyph, while the page is open (they are not part of the font).
const tracePictures = new Map();

const rectContour = (x0, y0, x1, y1) => {
  const [a, b] = [Math.min(x0, x1), Math.max(x0, x1)]; const [c, d] = [Math.min(y0, y1), Math.max(y0, y1)];
  return [{ x: a, y: c, on: true }, { x: a, y: d, on: true }, { x: b, y: d, on: true }, { x: b, y: c, on: true }];
};
const ellipseContour = (x0, y0, x1, y1) => {
  const cx = (x0 + x1) / 2; const cy = (y0 + y1) / 2; const rx = Math.abs(x1 - x0) / 2; const ry = Math.abs(y1 - y0) / 2;
  const r = Math.max(rx, ry) || 1;
  return transformContours([circleContour(0, 0, r)], [rx / r, 0, 0, ry / r, cx, cy])[0].map(p => ({ ...p, x: Math.round(p.x), y: Math.round(p.y) }));
};

/**
 * Draw and change one glyph's outline: points, curves, contours, width.
 * Every finished action is one undo step (through `apply`).
 */
const GlyphEditor = ({ project, gid, apply, onClose, onStep, refProject = null, refName = '', refOptions = [], refId = '', setRefId, family, loadFont, neighbors = null, compact = false, onPickNeighbor, checksOff = null }) => {
  const t = useT();
  const mainG = project.glyphs[gid];
  const masterInfo = hasMasters(project) ? mastersOf(project) : null;
  const [masterPref, setMasterPref] = usePref('gsx.lab.master', '');
  const master = masterInfo?.masters.some(m => m.name === masterPref) ? masterPref : null;
  const [togetherPref, setTogetherPref] = usePref('gsx.lab.moveTogether', 1);
  const together = !!masterInfo && String(togetherPref) !== '0';
  const mg = master ? masterGlyph(project, gid, master) : null;
  const g = mg ? { ...mainG, contours: mg.contours, advance: mg.advance } : mainG;
  const isComposite = !!g.components?.length;
  const contours = g.contours;
  const [tool, setToolState] = useState('select');
  const setTool = (t) => { setToolState(t); if (t !== 'pen') setPen(null); if (t !== 'measure') setMeasure(null); setCut(null); setStroke(null); };
  const [cut, setCut] = useState(null); // knife line while dragging
  const [stroke, setStroke] = useState(null); // pencil points while drawing
  const [snapPref, setSnapPref] = usePref('gsx.lab.snap', 1);
  const snap = String(snapPref) !== '0';
  const setSnap = (v) => setSnapPref(v ? '1' : '0');
  const [guideDraft, setGuideDraft] = useState(null); // { scope, index, at } while dragging a guide
  const [guidesOpen, setGuidesOpen] = useState(false);
  const [brushPref, setBrushPref] = usePref('gsx.lab.brush', 60);
  const brushW = Number(brushPref) || 60;
  const setBrushW = (v) => setBrushPref(String(v));
  const [traceLevel, setTraceLevel] = useState(50);
  const [tracing, setTracing] = useState(false);
  const [sel, setSel] = useState(() => new Set());
  const [draft, setDraft] = useState(null); // contours while dragging
  const [marquee, setMarquee] = useState(null);
  const [shape, setShape] = useState(null); // rectangle / ellipse being drawn
  const [pen, setPen] = useState(null); // { ci, handle: {x,y}|null }
  const [measure, setMeasure] = useState(null); // the ruler, kept after the drag until the tool changes
  const [showFill, setShowFill] = useState(true);
  const [viewPref, setViewPref] = usePref('gsx.lab.view', {});
  const view = viewPref && typeof viewPref === 'object' ? viewPref : {};
  const setView = (k, v) => setViewPref({ ...view, [k]: v });
  const [viewOpen, setViewOpen] = useState(false);
  const [sample, setSample] = useState('');
  const [panel, setPanel] = useState(null); // 'parts' | null
  const pictureKey = `${project.upm}:${g.name}`;
  const [picture, setPictureState] = useState(() => tracePictures.get(pictureKey) || null);
  const setPicture = (next) => { setPictureState(next); if (next) tracePictures.set(pictureKey, next); else tracePictures.delete(pictureKey); };
  const [hasClip, setHasClip] = useState(() => !!getCopied());
  const cursorRef = useRef(null);
  const fileRef = useRef(null);
  const svgRef = useRef(null);
  const wrapRef = useRef(null);
  const dragRef = useRef(null);
  const pointers = useRef(new Map());

  // ---- view ------------------------------------------------------------------------------
  // in the text view, show a little of the glyphs on each side
  const near = project.upm * 0.6;
  const nbLeft = neighbors?.length ? Math.max(-near, ...neighbors.filter(n => n.x < 0).map(n => n.x)) : 0;
  const nbRight = neighbors?.length ? Math.min(g.advance + near, ...neighbors.filter(n => n.x >= g.advance).map(n => n.x + n.advance)) : 0;
  const frame = useMemo(() => {
    const b = glyphBounds(project, gid);
    const top = Math.max(project.hhea.ascender, project.os2.usWinAscent || 0, b?.yMax ?? 0);
    const bottom = Math.min(project.hhea.descender, -(project.os2.usWinDescent || 0), b?.yMin ?? 0);
    let left = Math.min(0, b?.xMin ?? 0); let right = Math.max(g.advance, b?.xMax ?? 0, project.upm * 0.3);
    left = Math.min(left, nbLeft);
    right = Math.max(right, nbRight);
    return { top, bottom, left, right };
  }, [project, gid, nbLeft, nbRight]); // eslint-disable-line react-hooks/exhaustive-deps
  const fitView = useCallback(() => {
    const pad = project.upm * 0.15;
    return { x: frame.left - pad, y: -frame.top - pad, w: frame.right - frame.left + 2 * pad, h: frame.top - frame.bottom + 2 * pad };
  }, [frame, project.upm]);
  const [vb, setVb] = useState(fitView);
  const [px, setPx] = useState(1); // screen pixels per font unit
  const [boxW, setBoxW] = useState(0); // drawing area width in screen pixels
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return undefined;
    const measure = () => { const r = el.getBoundingClientRect(); if (r.width) { setPx(Math.min(r.width / vb.w, r.height / vb.h)); setBoxW(r.width); } };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [vb]);
  const toFont = (e) => {
    const svg = svgRef.current;
    const pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
    const q = pt.matrixTransform(svg.getScreenCTM().inverse());
    return { x: q.x, y: -q.y };
  };
  const zoomAt = (factor, cx, cy) => setVb(v => {
    const w = Math.max(project.upm * 0.05, Math.min(project.upm * 20, v.w / factor));
    const k = w / v.w;
    return { x: cx - (cx - v.x) * k, y: cy - (cy - v.y) * k, w, h: v.h * k };
  });
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return undefined;
    const onWheel = (e) => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey || !e.shiftKey) {
        const p = toFont(e);
        zoomAt(Math.exp(-e.deltaY * 0.0015), p.x, -p.y);
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  });

  // ---- committing ---------------------------------------------------------------------------
  const locked = !!mainG.meta?.locked;
  const commit = (next, label, matrix = null, each = null) => (locked ? toast(`${mainG.name} is locked. Unlock it above the drawing to change it.`) : apply((p) => {
    const before = (master ? masterGlyph(p, gid, master) : p.glyphs[gid]).contours;
    let q = master ? setMasterGlyph(p, gid, master, { contours: next, advance: masterGlyph(p, gid, master).advance }) : setOutline(p, gid, { contours: next }, { matrix });
    if (together) {
      // the same move in the other masters, where their points match (FontLab "match edits")
      mastersOf(p).all.forEach((m) => {
        if ((m.main && !master) || m.name === master) return;
        const other = m.main ? p.glyphs[gid].contours : masterGlyph(p, gid, m.name);
        if (!m.main && !other.own) return;
        const theirs = m.main ? other : other.contours;
        const carried = each && sameShape(before, theirs) ? each(theirs) : carryEdit(before, next, theirs);
        if (!carried) return;
        q = m.main ? setOutline(q, gid, { contours: carried }) : setMasterGlyph(q, gid, m.name, { contours: carried, advance: other.advance });
      });
    }
    return q;
  }, master ? `${label} (${master})` : label));
  const shown = draft || contours;
  const [problemsPref, setProblemsPref] = usePref(SHOW_PROBLEMS_KEY, 1);
  const showProblems = String(problemsPref) !== '0';
  const setShowProblems = (v) => setProblemsPref(v ? '1' : '0');
  const problems = isComposite || draft ? [] : glyphOutlineProblems(g, checksOff);
  const problemKinds = [...new Set(problems.map(x => x.kind))];
  // guides: this glyph's (meta.guides) and the font's (design.guides), as { a: 'h'|'v', at }
  const glyphGuides = g.meta?.guides || [];
  const fontGuides = sourceOf(project).guides || [];
  const guideList = [...glyphGuides.map((x, index) => ({ ...x, scope: 'glyph', index })), ...fontGuides.map((x, index) => ({ ...x, scope: 'font', index }))]
    .map(x => (guideDraft && guideDraft.scope === x.scope && guideDraft.index === x.index ? { ...x, at: guideDraft.at } : x));
  const setGuides = (scope, list, label) => apply((p) => (scope === 'glyph' ? setMeta(p, [gid], { guides: list.length ? list : undefined }) : setSource(p, { guides: list })), label);
  const snapTargets = (skip = new Set()) => ({
    xs: [0, g.advance, ...guideList.filter(x => x.a === 'v').map(x => x.at)],
    ys: [0, project.os2.sxHeight, project.os2.sCapHeight, project.hhea.ascender, project.hhea.descender, ...guideList.filter(x => x.a === 'h').map(x => x.at)].filter(v => Number.isFinite(v)),
    points: contours.flatMap((c, ci) => c.filter((p, pi) => p.on && !skip.has(keyOf(ci, pi)))),
  });
  // the background layer: a copy of an outline kept with the glyph to draw against (not in the font)
  const background = g.meta?.background || null;
  const [layersOpen, setLayersOpen] = useState(false);
  const bgPath = useMemo(() => (background?.length ? contoursToPath(background) : ''), [background]);
  const setBackground = (contours, label) => apply((p) => setMeta(p, [gid], { background: contours?.length ? contours.map(c => c.map(pt => ({ ...pt }))) : undefined }), label);
  const swapBackground = () => apply((p) => setMeta(setOutline(p, gid, { contours: background.map(c => c.map(pt => ({ ...pt }))) }), [gid], { background: contours.length ? contours.map(c => c.map(pt => ({ ...pt }))) : undefined }), `Swapped ${g.name} with its background`);

  // ---- pointer handling ---------------------------------------------------------------------
  // A finger needs a bigger target than a mouse: the last pointer type sets how near a point must be
  const touchRef = useRef(false);
  const hitR = () => (touchRef.current ? 18 : 7) / px;
  const pointAt = (x, y) => {
    let best = null;
    shown.forEach((c, ci) => c.forEach((p, pi) => { const d = Math.hypot(p.x - x, p.y - y); if (d < hitR() && (!best || d < best.d)) best = { d, key: keyOf(ci, pi) }; }));
    return best?.key || null;
  };
  // Tunni points of cubic curves that touch a selected point
  const tunnis = useMemo(() => {
    if (!sel.size || isComposite) return [];
    const out = [];
    contours.forEach((c, ci) => {
      const n = c.length;
      c.forEach((p, i) => {
        const a = c[(i + 1) % n]; const b = c[(i + 2) % n]; const q = c[(i + 3) % n];
        if (!p.on || !a.cubic || !b.cubic || !q.on) return;
        const idx = [i, (i + 1) % n, (i + 2) % n, (i + 3) % n];
        if (!idx.some(k => sel.has(keyOf(ci, k)))) return;
        const T = tunniPoint(p, a, b, q);
        if (T) out.push({ ci, idx, T });
      });
    });
    return out;
  }, [contours, sel, isComposite]);
  const tunniAt = (x, y) => tunnis.find(t => Math.hypot(t.T.x - x, t.T.y - y) < hitR()) || null;
  const guideAt = (x, y) => guideList.find(gd => Math.abs((gd.a === 'h' ? y : x) - gd.at) < hitR() * 0.8) || null;
  const onPointerDown = (e) => {
    touchRef.current = e.pointerType === 'touch';
    svgRef.current.setPointerCapture?.(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    wrapRef.current?.focus({ preventScroll: true });
    const p = toFont(e);
    if (pointers.current.size === 2) { dragRef.current = { kind: 'pinch', vb, dist: null }; setMarquee(null); setDraft(null); return; }
    if (tool === 'hand' || e.button === 1) { dragRef.current = { kind: 'pan', start: { x: e.clientX, y: e.clientY }, vb }; return; }
    if (tool === 'image' && picture) { dragRef.current = { kind: 'picture', start: p, from: picture }; return; }
    if (isComposite) return;
    if (tool === 'select') {
      // a Tunni point of a selected cubic curve
      const tn = tunniAt(p.x, p.y);
      if (tn) { dragRef.current = { kind: 'tunni', ...tn }; return; }
      const hit = pointAt(p.x, p.y);
      if (!hit) {
        const gd = guideAt(p.x, p.y);
        if (gd) { dragRef.current = { kind: 'guide', guide: gd }; return; }
      }
      if (hit) {
        let next = sel;
        if (e.shiftKey) { next = new Set(sel); if (next.has(hit)) next.delete(hit); else next.add(hit); }
        else if (!sel.has(hit)) next = new Set([hit]);
        setSel(next);
        const [hci, hpi] = parseKey(hit);
        dragRef.current = { kind: 'move', start: p, moving: movingSet(contours, next), moved: false, anchor: contours[hci][hpi], skip: next };
        return;
      }
      dragRef.current = { kind: 'marquee', start: p, add: e.shiftKey };
      setMarquee({ x0: p.x, y0: p.y, x1: p.x, y1: p.y });
      return;
    }
    if (tool === 'measure') { dragRef.current = { kind: 'measure', start: p }; setMeasure({ x0: p.x, y0: p.y, x1: p.x, y1: p.y }); return; }
    if (tool === 'knife') { dragRef.current = { kind: 'knife', start: p }; setCut({ x0: p.x, y0: p.y, x1: p.x, y1: p.y }); loadPathOps().catch(() => {}); return; }
    if (tool === 'pencil' || tool === 'brush' || tool === 'eraser') { dragRef.current = { kind: tool, pts: [p] }; setStroke([p]); if (tool !== 'pencil') loadPathOps().catch(() => {}); return; }
    if (tool === 'rect' || tool === 'ellipse') { dragRef.current = { kind: 'shape', start: p }; setShape({ x0: p.x, y0: p.y, x1: p.x, y1: p.y }); return; }
    if (tool === 'pen') {
      const x = Math.round(p.x); const y = Math.round(p.y);
      if (pen) {
        const c = contours[pen.ci];
        if (c && c.length > 1 && Math.hypot(c[0].x - x, c[0].y - y) < hitR()) {
          // close: finish the curve into the first point
          if (pen.handle) commit(contours.map((cc, i) => (i === pen.ci ? [...cc, { ...pen.handle, on: false, cubic: true }, { x: c[0].x, y: c[0].y, on: false, cubic: true }] : cc)), 'Closed a contour');
          setPen(null);
          return;
        }
        const add = pen.handle ? [{ ...pen.handle, on: false, cubic: true }, { x, y, on: false, cubic: true }, { x, y, on: true }] : [{ x, y, on: true }];
        const next = contours.map((cc, i) => (i === pen.ci ? [...cc, ...add] : cc));
        setDraft(next);
        dragRef.current = { kind: 'pen', start: { x, y }, base: next, ci: pen.ci, curved: !!pen.handle };
      } else {
        const next = [...contours, [{ x, y, on: true }]];
        setDraft(next);
        dragRef.current = { kind: 'pen', start: { x, y }, base: next, ci: next.length - 1, curved: false, first: true };
      }
    }
  };
  const onPointerMove = (e) => {
    if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (cursorRef.current && e.pointerType !== 'touch') { const q = toFont(e); cursorRef.current.textContent = `${Math.round(q.x)}, ${Math.round(q.y)}`; }
    const d = dragRef.current;
    if (!d) return;
    if (d.kind === 'pinch' && pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      if (d.dist === null) { d.dist = dist; return; }
      const r = svgRef.current.getBoundingClientRect();
      const cx = d.vb.x + (((a.x + b.x) / 2 - r.left) / r.width) * d.vb.w;
      const cy = d.vb.y + (((a.y + b.y) / 2 - r.top) / r.height) * d.vb.h;
      const k = d.dist / dist;
      setVb({ x: cx - (cx - d.vb.x) * k, y: cy - (cy - d.vb.y) * k, w: d.vb.w * k, h: d.vb.h * k });
      return;
    }
    if (d.kind === 'pan') {
      const r = svgRef.current.getBoundingClientRect();
      const k = Math.max(d.vb.w / r.width, d.vb.h / r.height);
      setVb({ ...d.vb, x: d.vb.x - (e.clientX - d.start.x) * k, y: d.vb.y - (e.clientY - d.start.y) * k });
      return;
    }
    const p = toFont(e);
    if (d.kind === 'picture') {
      d.next = { ...d.from, x: Math.round(d.from.x + p.x - d.start.x), y: Math.round(d.from.y + p.y - d.start.y) };
      setPictureState(d.next);
      return;
    }
    if (d.kind === 'measure') {
      let x1 = p.x; let y1 = p.y;
      // Shift keeps the ruler level, upright or at 45°
      if (e.shiftKey) { const dx = x1 - d.start.x; const dy = y1 - d.start.y; const ang = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4); const L = Math.hypot(dx, dy); x1 = d.start.x + L * Math.cos(ang); y1 = d.start.y + L * Math.sin(ang); }
      setMeasure({ x0: d.start.x, y0: d.start.y, x1, y1 });
      return;
    }
    if (d.kind === 'knife') { let x1 = p.x; let y1 = p.y; if (e.shiftKey) { if (Math.abs(x1 - d.start.x) > Math.abs(y1 - d.start.y)) y1 = d.start.y; else x1 = d.start.x; } d.end = { x: x1, y: y1 }; setCut({ x0: d.start.x, y0: d.start.y, x1, y1 }); return; }
    if (d.kind === 'pencil' || d.kind === 'brush' || d.kind === 'eraser') { d.pts.push(p); setStroke(d.pts.slice()); return; }
    if (d.kind === 'guide') { const at = Math.round(d.guide.a === 'h' ? p.y : p.x); d.at = at; setGuideDraft({ scope: d.guide.scope, index: d.guide.index, at }); return; }
    if (d.kind === 'tunni') {
      const c = contours[d.ci]; const P = d.idx.map(i => c[i]);
      const res = dragTunni(P[0], P[1], P[2], P[3], p);
      if (!res) return;
      d.next = contours.map((cc, i) => (i !== d.ci ? cc : cc.map((pt, k) => (k === d.idx[1] ? res[0] : k === d.idx[2] ? res[1] : pt))));
      setDraft(d.next);
      return;
    }
    if (d.kind === 'move') {
      let dx = Math.round(p.x - d.start.x); let dy = Math.round(p.y - d.start.y);
      if (snap && !e.altKey && d.anchor) {
        const s = snapTo(d.anchor.x + dx, d.anchor.y + dy, snapTargets(d.skip), 6 / px);
        dx = Math.round(s.x - d.anchor.x); dy = Math.round(s.y - d.anchor.y);
      }
      if (!d.moved && Math.hypot(dx, dy) * px < 3) return;
      d.moved = true;
      d.next = movePoints(contours, d.moving, dx, dy);
      setDraft(d.next);
    } else if (d.kind === 'marquee' || d.kind === 'shape') {
      // kept on the drag as well as in state, so a fast release still sees the last box
      d.box = { x0: d.start.x, y0: d.start.y, x1: p.x, y1: p.y };
      (d.kind === 'marquee' ? setMarquee : setShape)(d.box);
    }
    else if (d.kind === 'pen') {
      const hx = Math.round(p.x); const hy = Math.round(p.y);
      if (Math.hypot(hx - d.start.x, hy - d.start.y) * px < 4) return;
      // dragging makes the new point smooth: the handle before it mirrors the one being pulled out
      const c = d.base[d.ci];
      const mirrored = { x: 2 * d.start.x - hx, y: 2 * d.start.y - hy };
      const next = d.base.map((cc, i) => {
        if (i !== d.ci) return cc;
        if (d.first || c.length < 2) return cc;
        const out = cc.slice();
        if (d.curved) out[out.length - 2] = { ...mirrored, on: false, cubic: true };
        else out.splice(out.length - 1, 0, { x: out[out.length - 2].x, y: out[out.length - 2].y, on: false, cubic: true }, { ...mirrored, on: false, cubic: true });
        return out;
      });
      d.handle = { x: hx, y: hy };
      d.nextBase = next;
      setDraft(next);
    }
  };
  const onPointerUp = (e) => {
    pointers.current.delete(e.pointerId);
    const d = dragRef.current;
    dragRef.current = null;
    if (!d) return;
    if (d.kind === 'picture') { if (d.next) setPicture(d.next); return; }
    if (d.kind === 'knife') {
      setCut(null);
      if (!d.end) return;
      loadPathOps().then(() => {
        try { const next = knifeCut(contours, d.start, d.end); if (next === contours) toast('Drag right across a contour to cut it.'); else commit(next, 'Cut with the knife'); } catch (err) { toast.error(err.message); }
      }).catch(() => toast.error('The outline tools did not load.'));
      return;
    }
    if (d.kind === 'pencil') {
      setStroke(null);
      const c = fitFreehand(d.pts, { tolerance: Math.max(2, 3 / px) });
      if (c) commit([...contours, c], 'Drew with the pencil');
      return;
    }
    if (d.kind === 'eraser') {
      setStroke(null);
      const pts = simplifyLine(d.pts, Math.max(1, 2 / px));
      if (pts.length < 2 || !contours.length) return;
      loadPathOps().then(() => {
        try {
          const cut = strokePolyline(pts.map(q => ({ x: Math.round(q.x), y: Math.round(q.y) })), brushW);
          const next = combine(contours, cut, 'difference');
          if (JSON.stringify(next) === JSON.stringify(contours)) toast('Nothing to rub out there.'); else commit(next, 'Rubbed out with the eraser');
        } catch (err) { toast.error(err.message); }
      }).catch(() => toast.error('The outline tools did not load.'));
      return;
    }
    if (d.kind === 'brush') {
      setStroke(null);
      const pts = simplifyLine(d.pts, Math.max(1, 2 / px));
      if (pts.length < 2) return;
      loadPathOps().then(() => {
        try { const add = strokePolyline(pts.map(q => ({ x: Math.round(q.x), y: Math.round(q.y) })), brushW); if (add.length) commit([...contours, ...add], 'Painted with the brush'); } catch (err) { toast.error(err.message); }
      }).catch(() => toast.error('The outline tools did not load.'));
      return;
    }
    if (d.kind === 'guide') {
      setGuideDraft(null);
      if (d.at === undefined) return;
      const list = (d.guide.scope === 'glyph' ? glyphGuides : fontGuides).slice();
      // dragged off the drawing area: removed
      const out = d.guide.a === 'h' ? (d.at > -vb.y || d.at < -(vb.y + vb.h)) : (d.at < vb.x || d.at > vb.x + vb.w);
      list[d.guide.index] = { a: d.guide.a, at: d.at };
      setGuides(d.guide.scope, out ? list.filter((_, i) => i !== d.guide.index) : list, 'Moved a guide');
      return;
    }
    if (d.kind === 'tunni') { if (d.next) commit(d.next, 'Changed the curve'); setDraft(null); return; }
    if (d.kind === 'move') { if (d.moved && d.next) commit(d.next, 'Moved points'); setDraft(null); }
    else if (d.kind === 'marquee') {
      const box = d.box || { x0: d.start.x, y0: d.start.y, x1: d.start.x, y1: d.start.y };
      const [x0, x1] = [Math.min(box.x0, box.x1), Math.max(box.x0, box.x1)];
      const [y0, y1] = [Math.min(box.y0, box.y1), Math.max(box.y0, box.y1)];
      const next = new Set(d.add ? sel : []);
      contours.forEach((c, ci) => c.forEach((p, pi) => { if (p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1) next.add(keyOf(ci, pi)); }));
      setSel(next); setMarquee(null);
    } else if (d.kind === 'shape') {
      const box = d.box;
      if (box && Math.abs(box.x1 - box.x0) * px > 4 && Math.abs(box.y1 - box.y0) * px > 4) {
        const r = [Math.round(box.x0), Math.round(box.y0), Math.round(box.x1), Math.round(box.y1)];
        commit([...contours, tool === 'rect' ? rectContour(...r) : ellipseContour(...r)], tool === 'rect' ? 'Drew a rectangle' : 'Drew an ellipse');
      }
      setShape(null);
    } else if (d.kind === 'pen') {
      const next = d.nextBase || d.base;
      commit(next, d.first ? 'Started a contour' : 'Added a point');
      setDraft(null);
      setPen({ ci: d.ci, handle: d.handle || null });
    }
  };

  const onDoubleClick = (e) => {
    if (tool !== 'select' || isComposite) return;
    const p = toFont(e);
    if (pointAt(p.x, p.y)) return;
    const near = nearestSegment(contours, p.x, p.y);
    if (!near || near.dist > hitR() * 1.5) return;
    const res = insertPoint(contours, near.ci, near.seg, near.t);
    commit(res.contours, 'Added a point', null, (cs) => insertPoint(cs, near.ci, near.seg, near.t).contours);
    setSel(new Set([res.key]));
  };

  // ---- autotrace: the picture's dark parts become contours -----------------------------------
  const traceIt = () => {
    if (!picture) return;
    setTracing(true);
    const img = new Image();
    img.onload = () => {
      try {
        const hPx = Math.min(900, Math.max(200, img.naturalHeight));
        const wPx = Math.max(1, Math.round(hPx * picture.ratio));
        const cv = document.createElement('canvas'); cv.width = wPx; cv.height = hPx;
        const ctx = cv.getContext('2d', { willReadFrequently: true });
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, wPx, hPx);
        ctx.drawImage(img, 0, 0, wPx, hPx);
        const data = ctx.getImageData(0, 0, wPx, hPx).data;
        const cut = 255 * (1 - traceLevel / 100);
        const mask = new Uint8Array(wPx * hPx);
        for (let i = 0; i < mask.length; i++) mask[i] = (0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2]) < cut ? 1 : 0;
        const traced = traceToContours(mask, wPx, hPx, { x: picture.x, y: picture.y, width: picture.h * picture.ratio, height: picture.h }, { smooth: 1.6, minArea: Math.max(8, wPx * hPx * 0.00005) });
        if (!traced.length) toast('Nothing dark enough to trace. Try more darkness.');
        else { commit([...contours, ...traced], 'Traced the picture'); toast.success(`Traced ${traced.length} contour${traced.length === 1 ? '' : 's'}. Fade or remove the picture to see them.`); }
      } catch (err) { toast.error(`Couldn’t trace it: ${err.message}`); }
      setTracing(false);
    };
    img.onerror = () => { setTracing(false); toast.error('The picture could not be read.'); };
    img.src = picture.url;
  };

  // ---- selection actions ---------------------------------------------------------------------
  const copySel = () => {
    if (isComposite) return false;
    const idx = contoursOfSelection(contours, sel);
    if (!idx.length) return false;
    setCopied({ contours: idx.map(i => contours[i]), upm: project.upm });
    setHasClip(true);
    return idx;
  };
  const cutSel = () => {
    const idx = copySel();
    if (!idx) return;
    const gone = new Set(idx);
    commit(contours.filter((_, i) => !gone.has(i)), `Cut ${idx.length === 1 ? 'a contour' : `${idx.length} contours`}`);
    setSel(new Set());
  };
  const paste = () => {
    const clip = getCopied();
    if (!clip || isComposite) return;
    const k = project.upm / clip.upm;
    const pasted = clip.contours.map(c => c.map(p => ({ ...p, x: Math.round(p.x * k), y: Math.round(p.y * k) })));
    const next = [...contours, ...pasted];
    commit(next, `Pasted ${pasted.length === 1 ? 'a contour' : `${pasted.length} contours`}`);
    setSel(new Set(pasted.flatMap((c, i) => c.map((_, pi) => keyOf(contours.length + i, pi)))));
  };
  /** Scale, rotate, slant or flip the selected points (or the whole outline) about their centre. */
  const transformSel = (spec, label) => {
    if (isComposite || !contours.length) return;
    const keys = sel.size ? movingSet(contours, sel) : allKeys(contours);
    const b = boundsOfKeys(contours, keys);
    if (!b) return;
    const m = makeMatrix({ ...spec, ox: (b.xMin + b.xMax) / 2, oy: (b.yMin + b.yMax) / 2 });
    const whole = contours.map((c, ci) => c.every((_, pi) => keys.has(keyOf(ci, pi)))).map((v, i) => (v ? i : -1)).filter(i => i >= 0);
    const next = mirrorFix(transformPoints(contours, keys, m), whole, m);
    // in the other masters: the same turn or flip about their own centre of the same points
    const each = (cs) => { const bb = boundsOfKeys(cs, keys); if (!bb) return null; const mm = makeMatrix({ ...spec, ox: (bb.xMin + bb.xMax) / 2, oy: (bb.yMin + bb.yMax) / 2 }); return mirrorFix(transformPoints(cs, keys, mm), whole, mm); };
    commit(next, label, keys.size === allKeys(contours).size ? m : null, each);
  };
  const onPictureFile = (file) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const h = project.hhea.ascender - project.hhea.descender;
        setPicture({ url: reader.result, ratio: img.naturalWidth / Math.max(1, img.naturalHeight), x: 0, y: project.hhea.descender, h, opacity: 0.35 });
        setTool('image');
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  };

  // ---- keys -------------------------------------------------------------------------------
  const onKeyDown = (e) => {
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA')) return;
    const step = e.shiftKey ? 10 : 1;
    const arrows = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    if (arrows[e.key] && sel.size) {
      e.preventDefault(); e.stopPropagation();
      commit(movePoints(contours, movingSet(contours, sel), ...arrows[e.key]), 'Moved points');
      return;
    }
    if ((e.key === 'Delete' || e.key === 'Backspace') && sel.size) { e.preventDefault(); e.stopPropagation(); commit(deletePoints(contours, sel), 'Deleted points', null, (cs) => deletePoints(cs, sel)); setSel(new Set()); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') { e.preventDefault(); e.stopPropagation(); setSel(allKeys(contours)); return; }
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && ['c', 'x', 'v'].includes(e.key.toLowerCase())) {
      e.preventDefault(); e.stopPropagation();
      ({ c: copySel, x: cutSel, v: paste })[e.key.toLowerCase()]();
      return;
    }
    if (e.key === 'Escape') { e.stopPropagation(); if (pen) setPen(null); else setSel(new Set()); return; }
    if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 's' && sel.size) {
      // S: smooth points (FontLab: Alt-click), Shift+S: corners
      e.preventDefault(); e.stopPropagation();
      commit(setPointType(contours, sel, !e.shiftKey), e.shiftKey ? 'Made corner points' : 'Made smooth points', null, (cs) => setPointType(cs, sel, !e.shiftKey));
      return;
    }
    if (e.key === 'Enter' && pen) { e.stopPropagation(); setPen(null); }
  };

  // ---- derived for drawing ---------------------------------------------------------------
  const fillPath = useMemo(() => contoursToPath(isComposite ? resolveContours(project, gid) : shown, 1), [project, gid, shown, isComposite]);
  const refPath = useMemo(() => {
    if (!refProject) return '';
    const cp = mainG.unicodes[0];
    const rid = cp !== undefined ? refProject.glyphs.findIndex(x => x.unicodes.includes(cp)) : refProject.glyphs.findIndex(x => x.name === mainG.name);
    if (rid < 0) return '';
    const k = project.upm / refProject.upm;
    return contoursToPath(transformContours(resolveContours(refProject, rid), [k, 0, 0, k, 0, 0]), 0);
  }, [refProject, project.upm, mainG]);
  const r = 4.5 / px;
  const selPoint = sel.size === 1 ? (() => { const [ci, pi] = parseKey([...sel][0]); return shown[ci]?.[pi] ? { ci, pi, p: shown[ci][pi] } : null; })() : null;
  const lines = [
    [0, 'baseline', 'stroke-gray-400 dark:stroke-gray-500'],
    [project.os2.sxHeight, 'x-height', 'stroke-gray-300 dark:stroke-gray-700'],
    [project.os2.sCapHeight, 'cap height', 'stroke-gray-300 dark:stroke-gray-700'],
    [project.hhea.ascender, 'ascender', 'stroke-sky-400/70'],
    [project.hhea.descender, 'descender', 'stroke-sky-400/70'],
    [project.os2.usWinAscent, 'win top', 'stroke-red-400/70'],
    [-project.os2.usWinDescent, 'win bottom', 'stroke-red-400/70'],
  ].filter(([y], i) => i === 0 || y).reduce((acc, [y, label, cls]) => {
    const same = acc.find(l => l[0] === y); // lines at one height share a label
    if (same) same[1] += ` · ${label}`; else acc.push([y, label, cls]);
    return acc;
  }, []);
  // the view is centred in the box, so its visible left edge can lie left of vb.x
  const viewLeft = boxW ? vb.x - (boxW / px - vb.w) / 2 : vb.x;
  const ink = glyphBounds(project, gid);
  const char = charOf(g);
  const sampleText = sample || (char ? `${char} H${char}O ${char}${char}` : '');

  return (
    <div className="space-y-2">
      {!compact && <div className="flex flex-wrap items-center gap-1.5">
        <Button variant="ghost" size="sm" onClick={onClose}><ChevronLeft size={15} /> All glyphs</Button>
        <div className="min-w-0 flex-1 text-sm font-semibold text-gray-900 dark:text-white truncate">{char || g.name} <span className="text-xs font-normal text-gray-500 dark:text-gray-400">{g.name}{g.unicodes.length ? ` · ${g.unicodes.map(hex).join(', ')}` : ''}</span></div>
        <Button variant="ghost" size="icon" onClick={() => onStep(-1)} title="Previous glyph" aria-label="Previous glyph"><ChevronLeft size={16} /></Button>
        <Button variant="ghost" size="icon" onClick={() => onStep(1)} title="Next glyph" aria-label="Next glyph"><ChevronRight size={16} /></Button>
      </div>}
      <div className="flex flex-wrap items-center gap-1.5">
        <div role="toolbar" aria-label="Drawing tools" className="flex bg-gray-100 dark:bg-gray-800 p-0.5 rounded-lg">
          {(picture ? [...TOOLS, IMAGE_TOOL] : TOOLS).map(({ id, label, icon }) => { const Icon = icon; return (
            <button key={id} type="button" onClick={() => setTool(id)} aria-pressed={tool === id} title={t(label)} aria-label={t(label)} disabled={isComposite && !['hand', 'select', 'image'].includes(id)} className={cn('p-1.5 rounded-md disabled:opacity-40', tool === id ? 'bg-white dark:bg-gray-700 shadow-sm text-brand-600 dark:text-brand-300' : 'text-gray-500 hover:text-gray-800 dark:hover:text-gray-200')}><Icon size={16} /></button>
          ); })}
        </div>
        {(tool === 'brush' || tool === 'eraser') && <label className="flex items-center gap-1 text-xs text-gray-600 dark:text-gray-300">Width <input type="number" min={2} value={brushW} onChange={(e) => setBrushW(Math.max(2, Number(e.target.value) || 2))} className={cn(fieldCls, 'w-16 py-0.5')} aria-label="Brush width in units" /></label>}
        <Button variant="ghost" size="icon" onClick={() => setVb(v => ({ x: v.x + v.w * 0.1, y: v.y + v.h * 0.1, w: v.w * 0.8, h: v.h * 0.8 }))} title={t('Zoom in')} aria-label={t('Zoom in')}><ZoomIn size={16} /></Button>
        <Button variant="ghost" size="icon" onClick={() => setVb(v => ({ x: v.x - v.w * 0.125, y: v.y - v.h * 0.125, w: v.w * 1.25, h: v.h * 1.25 }))} title={t('Zoom out')} aria-label={t('Zoom out')}><ZoomOut size={16} /></Button>
        <Button variant="ghost" size="icon" onClick={() => setVb(fitView())} title={t('Fit the glyph')} aria-label={t('Fit the glyph')}><Maximize size={16} /></Button>
        <span className="w-px h-5 bg-gray-200 dark:bg-gray-700 mx-0.5" />
        <Button variant={panel === 'parts' ? 'secondary' : 'ghost'} size="sm" onClick={() => setPanel(v => (v === 'parts' ? null : 'parts'))} aria-pressed={panel === 'parts'} title="Build this glyph from other glyphs, of this font or another open font"><Puzzle size={15} /> <span className="hidden sm:inline">{t('Add parts')}</span></Button>
        <Button variant="ghost" size="sm" onClick={() => fileRef.current?.click()} title="Put a picture (PNG or JPG) behind the glyph to draw over it"><ImagePlus size={15} /> <span className="hidden sm:inline">{t('Picture')}</span></Button>
        <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" onChange={(e) => { onPictureFile(e.target.files?.[0]); e.target.value = ''; }} />
        <PointCommands contours={contours} sel={sel} disabled={isComposite || !contours.length} onApply={(res, label) => {
          if (!res) { toast('Nothing to change there.'); return; }
          commit(res.contours, label);
          if (res.note) toast.success(`${label}: ${res.note}.`);
          setSel(new Set());
        }} />
        <Button variant={snap ? 'secondary' : 'ghost'} size="icon" disabled={isComposite} onClick={() => setSnap(!snap)} aria-pressed={snap} title="Snap moving points to guides, metric lines and other points (hold Alt to move freely)" aria-label="Snap"><Magnet size={15} /></Button>
        <div className="relative">
          <Button variant={guideList.length ? 'secondary' : 'ghost'} size="icon" onClick={() => setGuidesOpen(v => !v)} aria-expanded={guidesOpen} title="Guides: lines to line points up against; drag them to move" aria-label="Guides"><Crosshair size={15} /></Button>
          {guidesOpen && (
            <div className="absolute z-20 left-0 top-full mt-1 w-64 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-lg p-1 text-xs" onMouseLeave={() => setGuidesOpen(false)}>
              {[
                ['Add a horizontal guide here', false, () => setGuides('glyph', [...glyphGuides, { a: 'h', at: Math.round(-(vb.y + vb.h / 2)) }], 'Added a guide')],
                ['Add a vertical guide here', false, () => setGuides('glyph', [...glyphGuides, { a: 'v', at: Math.round(g.advance / 2) }], 'Added a guide')],
                ['Make this glyph’s guides font-wide', !glyphGuides.length, () => apply((p) => setMeta(setSource(p, { guides: [...fontGuides, ...glyphGuides] }), [gid], { guides: undefined }), 'Made guides font-wide')],
                ['Remove this glyph’s guides', !glyphGuides.length, () => setGuides('glyph', [], 'Removed guides')],
                ['Remove the font-wide guides', !fontGuides.length, () => setGuides('font', [], 'Removed font guides')],
              ].map(([label, off, run]) => (
                <button key={label} type="button" disabled={off} onClick={() => { run(); setGuidesOpen(false); }} className="block w-full text-left px-2 py-1.5 rounded-md hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-40 text-gray-800 dark:text-gray-100">{label}</button>
              ))}
              <p className="px-2 py-1 text-[11px] text-gray-500 dark:text-gray-400">Drag a guide with the select tool to move it, or off the drawing to remove it. Font-wide guides show dashed in every glyph.</p>
            </div>
          )}
        </div>
        <div className="relative">
          <Button variant={background ? 'secondary' : 'ghost'} size="icon" disabled={isComposite} onClick={() => setLayersOpen(v => !v)} aria-expanded={layersOpen} title="Background layer: keep a copy of the outline to draw against" aria-label="Background layer"><Layers2 size={15} /></Button>
          {layersOpen && (
            <div className="absolute z-20 left-0 top-full mt-1 w-60 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-lg p-1 text-xs" onMouseLeave={() => setLayersOpen(false)}>
              <p className="px-2 py-1 text-[11px] text-gray-500 dark:text-gray-400">The background is kept with the glyph in your project, shown dashed, and never goes into the font.</p>
              {[
                ['Copy the outline to the background', !contours.length, () => setBackground(contours, `Copied ${g.name} to its background`)],
                ['Swap outline and background', !background, swapBackground],
                ['Clear the background', !background, () => setBackground(null, `Cleared the background of ${g.name}`)],
              ].map(([label, off, run]) => (
                <button key={label} type="button" disabled={off} onClick={() => { run(); setLayersOpen(false); }} className="block w-full text-left px-2 py-1.5 rounded-md hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-40 disabled:hover:bg-transparent text-gray-800 dark:text-gray-100">{label}</button>
              ))}
            </div>
          )}
        </div>
        <Button variant="ghost" size="icon" disabled={isComposite || !contours.length} onClick={() => copySel()} title="Copy the selected contours, or all (Ctrl+C). Paste them into any glyph, in any open font." aria-label="Copy contours"><Copy size={15} /></Button>
        <Button variant="ghost" size="icon" disabled={isComposite || !hasClip} onClick={paste} title="Paste copied contours (Ctrl+V)" aria-label="Paste contours"><ClipboardPaste size={15} /></Button>
        {!isComposite && contours.length > 0 && (
          <Button variant={showProblems && problems.length ? 'secondary' : 'ghost'} size="sm" onClick={() => setShowProblems(!showProblems)} aria-pressed={showProblems}
            title={problems.length ? `${problems.length} spot${problems.length === 1 ? '' : 's'} in this outline may need care. Click to ${showProblems ? 'hide' : 'show'} them.` : 'No problems in this outline'}
            className={problems.length ? 'text-amber-700 dark:text-amber-300' : 'text-gray-400'}>
            <TriangleAlert size={15} /> <span className="tabular-nums">{problems.length}</span>
          </Button>
        )}
        {!isComposite && <Button variant={locked ? 'secondary' : 'ghost'} size="icon" aria-pressed={locked} onClick={() => apply((p) => setMeta(p, [gid], { locked: !locked || undefined }), locked ? `Unlocked ${g.name}` : `Locked ${g.name}`)} title={locked ? 'Locked: the outline can’t be changed. Click to unlock.' : 'Lock the outline so it can’t be changed by mistake'} aria-label={locked ? 'Unlock the outline' : 'Lock the outline'}>{locked ? <Lock size={15} /> : <LockOpen size={15} />}</Button>}
        <div className="relative">
          <Button variant={viewOpen ? 'secondary' : 'ghost'} size="icon" onClick={() => setViewOpen(v => !v)} aria-expanded={viewOpen} title="What to show: point numbers, direction, curvature comb, grid, other masters" aria-label="What to show"><Eye size={15} /></Button>
          {viewOpen && (
            <div role="menu" className="absolute left-0 top-full z-20 mt-1 w-64 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-lg p-2 space-y-1 text-xs">
              {[['numbers', 'Point numbers'], ['direction', 'Contour direction'], ['comb', 'Curvature comb'], ['inflections', 'Inflections'], ['grid', 'Grid'], ...(masterInfo ? [['masters', 'Other masters behind']] : [])].map(([k, label]) => (
                <label key={k} className="flex items-center gap-2 px-1.5 py-1 rounded-md hover:bg-gray-100 dark:hover:bg-gray-800 cursor-pointer text-gray-800 dark:text-gray-100"><input type="checkbox" className="rounded text-brand-600" checked={!!view[k]} onChange={(e) => setView(k, e.target.checked)} /> {t(label)}</label>
              ))}
              {view.grid && <label className="flex items-center gap-2 px-1.5 text-gray-600 dark:text-gray-300">{t('Grid step')} <input type="number" min={2} value={view.gridStep || 50} onChange={(e) => setView('gridStep', Math.max(2, Number(e.target.value) || 50))} className={cn(fieldCls, 'w-20 py-0.5')} /></label>}
              {view.comb && <label className="flex items-center gap-2 px-1.5 text-gray-600 dark:text-gray-300">{t('Comb length')} <input type="range" min={500} max={20000} step={500} value={view.combScale || 4000} onChange={(e) => setView('combScale', Number(e.target.value))} className="w-24 accent-brand-600" /></label>}
            </div>
          )}
        </div>
        <label className="ml-auto flex items-center gap-1.5 text-xs text-gray-600 dark:text-gray-300 cursor-pointer"><input type="checkbox" className="rounded text-brand-600" checked={showFill} onChange={(e) => setShowFill(e.target.checked)} /> {t('Fill')}</label>
        {refOptions.length > 0 && (
          <select aria-label="Background glyph from another font" value={refId} onChange={(e) => setRefId(e.target.value)} className={cn(fieldCls, 'w-auto max-w-[180px] py-1')}>
            <option value="">{t('No background')}</option>
            {refOptions.map(o => <option key={o.id} value={o.id}>Behind: {o.name}</option>)}
          </select>
        )}
      </div>

      {isComposite && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-brand-200 dark:border-brand-900 bg-brand-50 dark:bg-brand-950/40 px-3 py-2 text-xs text-brand-800 dark:text-brand-200">
          <Layers size={14} className="shrink-0" /> This glyph is built from parts of other glyphs, so its points belong to them.
          <Button size="xs" onClick={() => apply((p) => decompose(p, gid), `Separated ${g.name} from its parts`)}>Make it a plain outline</Button>
        </div>
      )}
      {isComposite && <ComponentList project={project} gid={gid} apply={apply} />}
      {masterInfo && !isComposite && <MasterBar project={project} gid={gid} apply={apply} info={masterInfo} master={master} setMaster={(n) => setMasterPref(n || '')} together={together} setTogether={(v) => setTogetherPref(v ? '1' : '0')} />}
      {panel === 'parts' && <PartsPanel project={project} gid={gid} apply={apply} refOptions={refOptions} loadFont={loadFont} onClose={() => setPanel(null)}
        selection={isComposite ? [] : (sel.size ? contoursOfSelection(contours, sel) : contours.map((_, i) => i)).map(i => contours[i])}
        onInsert={(list, name) => { commit([...contours, ...list], `Added the saved part ${name}`); setSel(new Set(list.flatMap((c, i) => c.map((_, pi) => keyOf(contours.length + i, pi))))); setTool('select'); }}
        onAdded={(from, list) => { setSel(new Set(list.flatMap((c, i) => c.map((_, pi) => keyOf(from + i, pi))))); setTool('select'); }} />}
      {showProblems && problemKinds.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 px-3 py-1.5 text-xs text-amber-900 dark:text-amber-200">
          {problemKinds.map((k) => {
            const n = problems.filter(x => x.kind === k).length; const c = CHECK_LABEL[k];
            return (
              <span key={k} className="flex items-center gap-1.5" title={c.detail}>
                <span>{c.label}{n > 1 ? ` (${n})` : ''}</span>
                {c.fix && <button type="button" className="inline-flex items-center gap-0.5 font-medium text-brand-700 dark:text-brand-300 hover:underline" onClick={() => { const next = fixOutline(contours, k); if (next === contours) toast('Nothing to change there.'); else commit(next, `${c.fix} in ${g.name}`); }}><Wand2 size={12} /> {c.fix}</button>}
              </span>
            );
          })}
        </div>
      )}
      {picture && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900/60 px-3 py-1.5 text-xs text-gray-600 dark:text-gray-300">
          <span className="font-medium text-gray-800 dark:text-gray-100">Tracing picture</span>
          <label className="flex items-center gap-1.5">Fade <input type="range" min={5} max={100} value={Math.round(picture.opacity * 100)} onChange={(e) => setPicture({ ...picture, opacity: Number(e.target.value) / 100 })} className="w-24 accent-brand-600" aria-label="Picture strength" /></label>
          <label className="flex items-center gap-1.5">Height <input type="number" value={picture.h} onChange={(e) => { const h = Number(e.target.value); if (h > 0) setPicture({ ...picture, h }); }} className={cn(fieldCls, 'w-20 py-0.5')} aria-label="Picture height in font units" /></label>
          <Button variant={tool === 'image' ? 'secondary' : 'ghost'} size="xs" onClick={() => setTool('image')}><Move size={13} /> Move it</Button>
          <label className="flex items-center gap-1.5" title="How dark a pixel must be to count as ink">Darkness <input type="range" min={10} max={90} value={traceLevel} onChange={(e) => setTraceLevel(Number(e.target.value))} className="w-20 accent-brand-600" aria-label="Darkness that counts as ink" /></label>
          <Button variant="secondary" size="xs" disabled={tracing || isComposite} onClick={traceIt} title="Turn the dark parts of the picture into contours"><ScanLine size={13} /> {tracing ? 'Tracing…' : 'Trace it'}</Button>
          <Button variant="ghost" size="xs" onClick={() => { setPicture(null); if (tool === 'image') setTool('select'); }}><X size={13} /> Remove</Button>
          <span className="text-[11px] text-gray-500 dark:text-gray-400">Only shown here to draw over; it is not saved in the font.</span>
        </div>
      )}
      {!isComposite && g.vars && (
        <p className="flex items-start gap-1.5 text-[11px] text-amber-700 dark:text-amber-300"><Info size={13} className="shrink-0 mt-px" /> This glyph changes along the font’s axes. Moving points keeps that; adding or removing points makes it stay the same at every axis value.</p>
      )}

      <div ref={wrapRef} tabIndex={0} onKeyDown={onKeyDown} className="relative rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 overflow-hidden focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500" aria-label="Glyph drawing area. Arrows move the selected points, Shift for 10 units; Delete removes them.">
        <svg ref={svgRef} viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`} className={cn('block w-full h-[56vh] min-h-[320px] touch-none select-none', tool === 'hand' ? 'cursor-grab' : tool === 'select' ? 'cursor-default' : 'cursor-crosshair')}
          onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp} onDoubleClick={onDoubleClick}>
          <rect x={0} y={-frame.top - project.upm} width={Math.max(1, g.advance)} height={frame.top - frame.bottom + 2 * project.upm} className="fill-gray-50 dark:fill-gray-800/40" />
          {neighbors?.map((nb, i) => (
            <g key={`nb${i}`} transform={`translate(${nb.x} 0)`} onDoubleClick={onPickNeighbor ? (e) => { e.stopPropagation(); onPickNeighbor(nb.gid); } : undefined}>
              <rect x={0} y={-frame.top - project.upm} width={Math.max(1, nb.advance)} height={frame.top - frame.bottom + 2 * project.upm} className="fill-gray-50/40 dark:fill-gray-800/20" />
              <path d={nb.path} transform="scale(1 -1)" className="fill-gray-300 dark:fill-gray-600" />
            </g>
          ))}
          {picture && <image href={picture.url} x={picture.x} y={-(picture.y + picture.h)} width={picture.h * picture.ratio} height={picture.h} opacity={picture.opacity} preserveAspectRatio="none" className="pointer-events-none" />}
          {view.grid && (
            <g transform="scale(1 -1)" className="pointer-events-none">
              {gridLines({ x: vb.x, y: -(vb.y + vb.h), w: vb.w, h: vb.h }, view.gridStep || 50, -(project.post?.italicAngle || 0)).map((l, i) => <line key={`gr${i}`} x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} className="stroke-gray-200 dark:stroke-gray-800" strokeWidth={1 / px} />)}
            </g>
          )}
          {lines.map(([y, label, cls]) => (
            <g key={label}>
              <line x1={vb.x - vb.w * 10} x2={vb.x + vb.w * 10} y1={-y} y2={-y} className={cls} strokeWidth={1 / px} />
              <text x={viewLeft + 8 / px} y={-y - 4 / px} fontSize={10 / px} className="fill-gray-400 dark:fill-gray-500 select-none">{label} {y}</text>
            </g>
          ))}
          <line x1={0} x2={0} y1={vb.y - vb.h} y2={vb.y + vb.h * 2} className="stroke-gray-300 dark:stroke-gray-700" strokeWidth={1 / px} />
          <line x1={g.advance} x2={g.advance} y1={vb.y - vb.h} y2={vb.y + vb.h * 2} className="stroke-brand-400" strokeWidth={1.5 / px} />
          {(mainG.meta?.carets || []).map((x, i) => <line key={`car${i}`} x1={x} x2={x} y1={-frame.top} y2={-frame.bottom} className="stroke-violet-500" strokeWidth={1.5 / px} strokeDasharray={`${6 / px} ${4 / px}`} />)}
          <path d={fillPath} transform="scale(1 -1)" className={cn(showFill ? 'fill-gray-900/85 dark:fill-gray-100/85' : 'fill-none', 'stroke-brand-600 dark:stroke-brand-400')} strokeWidth={showFill ? 0 : 1.2 / px} />
          {bgPath && <path d={bgPath} transform="scale(1 -1)" className="fill-sky-400/10 stroke-sky-500 dark:stroke-sky-300 pointer-events-none" strokeWidth={1.2 / px} strokeDasharray={`${4 / px} ${3 / px}`} />}
          {refPath && <path d={refPath} transform="scale(1 -1)" className="fill-amber-400/15 stroke-amber-500 dark:stroke-amber-300 pointer-events-none" strokeWidth={1.5 / px} strokeDasharray={`${6 / px} ${4 / px}`} />}
          {!isComposite && (
            <g transform="scale(1 -1)">
              {showFill && <path d={fillPath} className="fill-none stroke-brand-500/70" strokeWidth={1 / px} />}
              {view.masters && masterInfo && masterInfo.all.filter(m => (m.main ? !!master : m.name !== master)).map((m, i) => {
                const other = m.main ? mainG : masterGlyph(project, gid, m.name);
                return <path key={`ms${m.name}`} d={contoursToPath(other.contours)} className={cn('fill-none pointer-events-none', ['stroke-violet-500/70', 'stroke-sky-500/70', 'stroke-rose-500/70'][i % 3])} strokeWidth={1.2 / px} strokeDasharray={`${5 / px} ${3 / px}`} />;
              })}
              {view.comb && (() => { const cb = curvatureComb(shown, { scale: view.combScale || 4000 }); return (
                <g className="pointer-events-none">
                  {cb.teeth.map((l, i) => <line key={`cb${i}`} x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} className="stroke-pink-400/60" strokeWidth={1 / px} />)}
                  {cb.tips.map((run, i) => <polyline key={`ct${i}`} points={run.map(q => `${q.x},${q.y}`).join(' ')} className="fill-none stroke-pink-500" strokeWidth={1 / px} />)}
                </g>
              ); })()}
              {view.inflections && inflectionMarks(shown).map((q, i) => <circle key={`in${i}`} cx={q.x} cy={q.y} r={r * 0.9} className="fill-none stroke-orange-500 pointer-events-none" strokeWidth={1.5 / px} />)}
              {view.direction && directionMarks(shown).map((d, i) => <path key={`dr${i}`} d={`M ${-6 / px} ${-5 / px} L ${6 / px} 0 L ${-6 / px} ${5 / px} Z`} transform={`translate(${d.x} ${d.y}) rotate(${d.angle})`} className="fill-emerald-600 dark:fill-emerald-400 pointer-events-none" />)}
              {view.numbers && shown.map((c, ci) => c.map((pt, pi) => <text key={`n${ci}-${pi}`} x={pt.x + 6 / px} y={-(pt.y + 6 / px)} transform="scale(1 -1)" fontSize={9 / px} className="fill-gray-500 dark:fill-gray-400 select-none pointer-events-none">{ci}:{pi}</text>))}
              {shown.map((c, ci) => {
                const n = c.length;
                return (
                  <g key={ci}>
                    {c.map((p, pi) => {
                      if (p.on) return null;
                      const a = c[(pi - 1 + n) % n]; const b = c[(pi + 1) % n];
                      return (
                        <g key={`h${pi}`}>
                          {(a.on || p.cubic) && <line x1={a.x} y1={a.y} x2={p.x} y2={p.y} className="stroke-gray-400 dark:stroke-gray-500" strokeWidth={1 / px} />}
                          {(b.on || (!p.cubic && !b.on)) && <line x1={p.x} y1={p.y} x2={b.x} y2={b.y} className="stroke-gray-400 dark:stroke-gray-500" strokeWidth={1 / px} strokeDasharray={!b.on ? `${3 / px} ${3 / px}` : undefined} />}
                        </g>
                      );
                    })}
                    {c.map((p, pi) => {
                      const k = keyOf(ci, pi); const on = sel.has(k);
                      const first = pi === 0;
                      // smooth points (handles in a line) are round, corners square, as in FontLab and FontForge
                      const pa = c[(pi - 1 + n) % n]; const pb = c[(pi + 1) % n];
                      const smooth = p.on && !pa.on && !pb.on && Math.abs((pa.x - p.x) * (pb.y - p.y) - (pa.y - p.y) * (pb.x - p.x)) <= 2 * Math.hypot(pa.x - p.x, pa.y - p.y, 1) * Math.max(1, Math.hypot(pb.x - p.x, pb.y - p.y)) * 0.02;
                      const cls = on ? 'fill-brand-600 stroke-white dark:stroke-gray-900' : first ? 'fill-white dark:fill-gray-900 stroke-emerald-600' : 'fill-white dark:fill-gray-900 stroke-brand-600';
                      if (p.on && smooth) return <circle key={k} cx={p.x} cy={p.y} r={r * 1.15} className={cls} strokeWidth={1.5 / px} />;
                      return p.on
                        ? <rect key={k} x={p.x - r} y={p.y - r} width={2 * r} height={2 * r} className={cls} strokeWidth={1.5 / px} />
                        : <circle key={k} cx={p.x} cy={p.y} r={r * 0.85} className={on ? 'fill-brand-600 stroke-white dark:stroke-gray-900' : 'fill-white dark:fill-gray-900 stroke-gray-500'} strokeWidth={1.2 / px} />;
                    })}
                  </g>
                );
              })}
              {measure && (() => {
                const a = { x: measure.x0, y: measure.y0 }; const b = { x: measure.x1, y: measure.y1 };
                const len = Math.hypot(b.x - a.x, b.y - a.y);
                const hits = len > 1 ? lineHits(isComposite ? resolveContours(project, gid) : shown, a, b) : [];
                const ang = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
                const fs = 11 / px;
                const label = (x, y, text, cls = 'fill-gray-900 dark:fill-white') => <text x={x} y={-y} transform="scale(1 -1)" fontSize={fs} textAnchor="middle" className={cn(cls, 'select-none')} paintOrder="stroke" stroke="currentColor" strokeWidth={0}>{text}</text>;
                return (
                  <g className="pointer-events-none">
                    <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} className="stroke-rose-500" strokeWidth={1.5 / px} />
                    {hits.map((h, i) => <circle key={i} cx={h.x} cy={h.y} r={3.5 / px} className="fill-rose-500" />)}
                    {hits.slice(1).map((h, i) => { const q = hits[i]; return <g key={`d${i}`}>{label((h.x + q.x) / 2 + 10 / px, (h.y + q.y) / 2 + 10 / px, Math.round(Math.hypot(h.x - q.x, h.y - q.y)), 'fill-rose-600 dark:fill-rose-300 font-semibold')}</g>; })}
                    {label(b.x, b.y + 16 / px, `${Math.round(len)} · ${Math.round(Math.abs(b.x - a.x))}×${Math.round(Math.abs(b.y - a.y))} · ${ang.toFixed(1)}°`, 'fill-gray-700 dark:fill-gray-200')}
                  </g>
                );
              })()}
              {guideList.map((gd) => (gd.a === 'h'
                ? <line key={`${gd.scope}${gd.index}`} x1={vb.x - vb.w * 10} x2={vb.x + vb.w * 10} y1={gd.at} y2={gd.at} className="stroke-fuchsia-500/80" strokeWidth={1 / px} strokeDasharray={gd.scope === 'font' ? `${6 / px} ${3 / px}` : undefined} />
                : <line key={`${gd.scope}${gd.index}`} y1={-vb.y + vb.h * 10} y2={-vb.y - vb.h * 10} x1={gd.at} x2={gd.at} className="stroke-fuchsia-500/80" strokeWidth={1 / px} strokeDasharray={gd.scope === 'font' ? `${6 / px} ${3 / px}` : undefined} />))}
              {tunnis.map((t, i) => <rect key={`tn${i}`} x={t.T.x - r * 0.8} y={t.T.y - r * 0.8} width={r * 1.6} height={r * 1.6} transform={`rotate(45 ${t.T.x} ${t.T.y})`} className="fill-white dark:fill-gray-900 stroke-violet-500" strokeWidth={1.2 / px} />)}
              {cut && <line x1={cut.x0} y1={cut.y0} x2={cut.x1} y2={cut.y1} className="stroke-rose-500" strokeWidth={1.5 / px} strokeDasharray={`${5 / px} ${3 / px}`} />}
              {stroke && stroke.length > 1 && <polyline points={stroke.map(q => `${q.x},${q.y}`).join(' ')} className={cn('fill-none', tool === 'eraser' ? 'stroke-red-400/40' : tool === 'brush' ? 'stroke-brand-500/40' : 'stroke-brand-500')} strokeWidth={tool === 'eraser' || tool === 'brush' ? brushW : 2 / px} strokeLinecap="round" strokeLinejoin="round" />}
              {showProblems && problems.map((x, i) => (
                <g key={`pb${i}`} className="pointer-events-none">
                  <circle cx={x.x} cy={x.y} r={9 / px} className="fill-red-500/15 stroke-red-500" strokeWidth={1.5 / px} />
                  <title>{CHECK_LABEL[x.kind]?.label}</title>
                </g>
              ))}
              {marquee && <rect x={Math.min(marquee.x0, marquee.x1)} y={Math.min(marquee.y0, marquee.y1)} width={Math.abs(marquee.x1 - marquee.x0)} height={Math.abs(marquee.y1 - marquee.y0)} className="fill-brand-500/10 stroke-brand-500" strokeWidth={1 / px} strokeDasharray={`${4 / px} ${3 / px}`} />}
              {shape && <path d={contoursToPath([tool === 'rect' ? rectContour(shape.x0, shape.y0, shape.x1, shape.y1) : ellipseContour(shape.x0, shape.y0, shape.x1, shape.y1)])} className="fill-brand-500/20 stroke-brand-500" strokeWidth={1 / px} />}
            </g>
          )}
        </svg>
        <div className="absolute left-2 bottom-2 text-[10px] text-gray-500 dark:text-gray-400 bg-white/80 dark:bg-gray-900/80 rounded px-1.5 py-0.5 pointer-events-none">
          {tool === 'pen' ? (pen ? 'Click to add, drag for a curve, click the green point to close, Enter to stop' : 'Click to start a contour') : tool === 'select' ? 'Double-click the outline to add a point' : tool === 'hand' ? 'Drag to move the view' : tool === 'measure' ? 'Drag across the outline: red numbers are the distances between crossings (stem widths). Shift keeps it straight.' : tool === 'image' ? 'Drag to move the picture' : tool === 'knife' ? 'Drag across contours to cut them. Shift keeps the cut straight.' : tool === 'pencil' ? 'Draw a shape; it closes and smooths itself' : tool === 'brush' ? 'Paint a stroke; set its width beside the tools' : 'Drag to draw'}
        </div>
        <div ref={cursorRef} aria-hidden="true" className="absolute right-2 bottom-2 text-[10px] tabular-nums text-gray-500 dark:text-gray-400 bg-white/80 dark:bg-gray-900/80 rounded px-1.5 py-0.5 pointer-events-none empty:hidden" />
      </div>

      {!isComposite && contours.length > 0 && (
        <SelectionBar count={[...sel].filter(k => { const [ci, pi] = parseKey(k); return !!contours[ci]?.[pi]; }).length} onTransform={transformSel}
          onSmooth={() => commit(smoothPoints(contours, sel), 'Made points smooth')}
          onCurve={() => { const r2 = toggleCurves(contours, sel); if (r2.changed) { commit(r2.contours, 'Changed lines and curves', null, (cs) => toggleCurves(cs, sel).contours); setSel(new Set()); } }}
          onReverse={() => {
            const which = new Set(contoursOfSelection(contours, sel));
            commit(contours.map((c, i) => (which.has(i) ? reverseContour(c) : c)), 'Reversed contour direction', null, (cs) => cs.map((c, i) => (which.has(i) ? reverseContour(c) : c))); setSel(new Set());
          }}
          onCut={cutSel}
          shapes={contoursOfSelection(contours, sel).length}
          onCombine={async (op) => {
            try {
              await loadPathOps();
              const picked = contoursOfSelection(contours, sel);
              const next = combineContours(contours, picked, op);
              if (!next) return;
              commit(next, { union: 'Joined contours', difference: 'Cut a shape out', intersect: 'Kept where shapes overlap' }[op]);
              setSel(new Set());
            } catch (err) { toast.error(err?.message || String(err)); }
          }}
          onDelete={() => { commit(deletePoints(contours, sel), 'Deleted points', null, (cs) => deletePoints(cs, sel)); setSel(new Set()); }}
          onComponent={() => {
            if (master) { toast('Switch to the main master to make a component.'); return; }
            const picked = contoursOfSelection(contours, sel);
            const res = contoursToComponent(project, gid, picked);
            if (res.part < 0) return;
            apply(() => res.project, `Made a component of ${g.name}`);
            setSel(new Set());
            toast.success(`${res.project.glyphs[res.part].name} is now a glyph of its own, used here as a part. Add it to other glyphs with Add parts.`);
          }}
          saved={mainG.meta?.selections || {}}
          onRemember={() => {
            const have = mainG.meta?.selections || {};
            let n = 1; while (have[`Selection ${n}`]) n++;
            apply((p) => setMeta(p, [gid], { selections: { ...have, [`Selection ${n}`]: [...sel] } }), `Remembered a selection in ${g.name}`);
            toast.success(`Remembered as Selection ${n}.`);
          }}
          onRecall={(name) => { const keys = (mainG.meta?.selections || {})[name] || []; setSel(new Set(keys.filter(k => { const [ci, pi] = parseKey(k); return !!contours[ci]?.[pi]; }))); }} />
      )}

      <div className="flex flex-wrap items-end gap-3">
        {master ? <NumberCell key={`${gid}-${master}-${g.advance}`} label={`Width (${master})`} value={g.advance} onSet={(n) => apply((p) => setMasterGlyph(p, gid, master, { contours: masterGlyph(p, gid, master).contours, advance: Math.max(0, n) }), `Set the width of ${g.name} (${master})`)} />
          : <SpacingFields key={`${gid}-${g.advance}-${ink?.xMin}-${ink?.xMax}`} project={project} gid={gid} apply={apply} />}
        {selPoint && <PointFields key={`${[...sel][0]}-${selPoint.p.x}-${selPoint.p.y}`} point={selPoint} onSet={(x, y) => commit(contours.map((c, ci) => (ci === selPoint.ci ? c.map((p, pi) => (pi === selPoint.pi ? { ...p, x, y } : p)) : c)), 'Moved a point')} />}
      </div>

      {!compact && family && sampleText && (
        <div className="rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-3 space-y-1">
          <div className="flex items-center gap-2">
            <input value={sample} onChange={(e) => setSample(e.target.value)} placeholder={sampleText} aria-label="Preview text" className={cn(fieldCls, 'py-1')} />
            {sample && <Button variant="ghost" size="icon" onClick={() => setSample('')} aria-label="Reset preview text"><X size={14} /></Button>}
          </div>
          <div className="text-gray-900 dark:text-gray-100 overflow-x-auto overflow-y-hidden whitespace-nowrap py-1" style={{ fontFamily: `"${family}"`, fontSize: 56, lineHeight: 1.4 }}>{sampleText}</div>
        </div>
      )}
      {refName && <p className="text-[10px] text-gray-500 dark:text-gray-400">Shown behind: the same character in {refName}.</p>}
    </div>
  );
};

/** What can be done to the selected points (or the whole outline when nothing is selected). */
const SelectionBar = ({ count, shapes = 0, onTransform, onSmooth, onCurve, onReverse, onCut, onCombine, onDelete, onComponent, saved = {}, onRemember, onRecall }) => {
  const [v, setV] = useState({ scale: '100', rotate: '0', slant: '0' });
  const num = (x, d) => { const n = Number(x); return Number.isFinite(n) ? n : d; };
  const scale = num(v.scale, 100); const rotate = num(v.rotate, 0); const slant = num(v.slant, 0);
  const changed = scale !== 100 || rotate !== 0 || slant !== 0;
  const run = () => {
    if (!changed || scale <= 0 || Math.abs(slant) >= 80) return;
    onTransform({ sx: scale / 100, sy: scale / 100, rotate: -rotate, skewX: slant }, 'Transformed points');
    setV({ scale: '100', rotate: '0', slant: '0' });
  };
  const iconBtn = (label, Icon, onClick, disabled = false) => <Button variant="ghost" size="icon" onClick={onClick} disabled={disabled} title={label} aria-label={label}><Icon size={15} /></Button>;
  const field = (k, label, unit) => (
    <label className="flex items-center gap-1 text-xs text-gray-600 dark:text-gray-300">{label}
      <input type="number" value={v[k]} onChange={(e) => setV(s => ({ ...s, [k]: e.target.value }))} onKeyDown={(e) => { if (e.key === 'Enter') run(); }} className={cn(fieldCls, 'w-16 py-0.5')} aria-label={`${label} (${unit})`} />
      <span className="text-gray-400">{unit}</span>
    </label>
  );
  return (
    <div role="toolbar" aria-label="Change the selection" className="flex flex-wrap items-center gap-x-1.5 gap-y-1 rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900/60 px-2 py-1">
      <span className="text-xs font-medium text-gray-700 dark:text-gray-200 pr-1 min-w-[88px]">{count ? `${count} ${count === 1 ? 'point' : 'points'}` : 'Whole outline'}</span>
      {iconBtn('Flip left to right', FlipHorizontal2, () => onTransform({ sx: -1 }, 'Flipped left to right'))}
      {iconBtn('Flip upside down', FlipVertical2, () => onTransform({ sy: -1 }, 'Flipped upside down'))}
      {iconBtn('Turn 90° to the left', RotateCcw, () => onTransform({ rotate: 90 }, 'Turned left'))}
      {iconBtn('Turn 90° to the right', RotateCw, () => onTransform({ rotate: -90 }, 'Turned right'))}
      <span className="w-px h-5 bg-gray-200 dark:bg-gray-700 mx-0.5" />
      {field('scale', 'Size', '%')}
      {field('rotate', 'Turn', '°')}
      {field('slant', 'Slant', '°')}
      <Button size="xs" disabled={!changed} onClick={run}>Apply</Button>
      <span className="w-px h-5 bg-gray-200 dark:bg-gray-700 mx-0.5" />
      {iconBtn('Make the selected points smooth: their handles line up', Waves, onSmooth, !count)}
      {iconBtn('Between two selected points: turn a straight line into a curve, or a curve into a line', Spline, onCurve, count < 2)}
      {iconBtn('Reverse the direction of the selected contours (or all)', ArrowLeftRight, onReverse)}
      {iconBtn('Cut the selected contours (Ctrl+X)', Scissors, onCut, !count)}
      <span className="w-px h-5 bg-gray-200 dark:bg-gray-700 mx-0.5" />
      {iconBtn('Join the selected contours into one outline (or remove every overlap when nothing is selected)', SquaresUnite, () => onCombine('union'), shapes < 1)}
      {iconBtn('Cut the selected contour drawn last (the one on top) out of the other selected ones', SquaresSubtract, () => onCombine('difference'), !count || shapes < 2)}
      {iconBtn('Keep only where the selected contour drawn last overlaps the other selected ones', SquaresIntersect, () => onCombine('intersect'), !count || shapes < 2)}
      {iconBtn('Delete the selected points (Delete)', Trash2, onDelete, !count)}
      <span className="w-px h-5 bg-gray-200 dark:bg-gray-700 mx-0.5" />
      {iconBtn('Make the selected contours a component: a glyph of their own that other glyphs can use', Component, onComponent, !count)}
      <select aria-label="Saved selections" value="" onChange={(e) => { const v = e.target.value; if (v === '+') onRemember(); else if (v) onRecall(v); }} className="text-xs rounded-md border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 py-0.5 pl-1 pr-6">
        <option value="">Selections…</option>
        <option value="+" disabled={!count}>Remember this selection</option>
        {Object.keys(saved).map(n => <option key={n} value={n}>Select: {n}</option>)}
      </select>
    </div>
  );
};

/** Build a glyph from other glyphs: typed characters or names, from this font or another open one. */
const PartsPanel = ({ project, gid, apply, refOptions, loadFont, onClose, onAdded, selection, onInsert }) => {
  const g = project.glyphs[gid];
  const [from, setFrom] = useState('');
  const [text, setText] = useState('');
  const [loaded, setLoaded] = useState(null); // { id, project }
  const [linked, setLinked] = useState(!g.contours.length);
  useEffect(() => {
    let live = true;
    if (!from || !loadFont) return undefined;
    loadFont(from).then(p => { if (live) setLoaded({ id: from, project: p }); });
    return () => { live = false; };
  }, [from, loadFont]);
  const src = from ? (loaded?.id === from ? loaded.project : null) : project;
  const found = src ? findParts(src, text) : [];
  const ok = found.filter(f => f.gid >= 0);
  const canLink = !from && !g.contours.length;
  const add = () => {
    if (!ok.length || !src) return;
    const useLink = linked && canLink;
    const parts = (p) => ok.map(f => ({ src: from ? src : p, gid: f.gid }));
    // worked out once here for the selection; the change itself runs on the latest project
    const res = addParts(project, gid, parts(project), { linked: useLink });
    apply((p) => addParts(p, gid, parts(p), { linked: useLink }).project, `Added ${ok.length === 1 ? 'a part' : `${ok.length} parts`} to ${g.name}`);
    const now = res.project.glyphs[gid].contours;
    if (!useLink && res.added) onAdded(now.length - res.added, now.slice(now.length - res.added));
    setText('');
  };
  return (
    <div className={cn(panelCls, 'p-3 space-y-2')}>
      <div className="flex items-center gap-2">
        <Puzzle size={15} className="text-brand-600 dark:text-brand-300 shrink-0" />
        <div className="flex-1 text-sm font-semibold text-gray-900 dark:text-white">Add parts</div>
        <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close"><X size={14} /></Button>
      </div>
      <p className="text-xs text-gray-500 dark:text-gray-400">Type characters, or glyph names with spaces between them. The parts go side by side; then move, size or turn them with the tools below the drawing.</p>
      <div className="flex flex-wrap items-end gap-2">
        <label className="min-w-[150px] flex-1"><span className={labelCls}>From</span>
          <select value={from} onChange={(e) => setFrom(e.target.value)} className={cn(fieldCls, 'mt-0.5')}>
            <option value="">This font</option>
            {refOptions.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
        </label>
        <label className="min-w-[150px] flex-[2]"><span className={labelCls}>Characters or names</span>
          <input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') add(); }} placeholder="ক ষ" className={cn(fieldCls, 'mt-0.5')} />
        </label>
        <Button size="sm" disabled={!ok.length} onClick={add}>Add {ok.length > 1 ? `${ok.length} parts` : 'part'}</Button>
      </div>
      {found.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {found.map((f, i) => (
            <span key={i} className={cn('rounded-md border px-1.5 py-0.5 text-[11px]', f.gid >= 0 ? 'border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200' : 'border-red-200 dark:border-red-900 text-red-600 dark:text-red-300')}>
              {f.label}{f.gid >= 0 ? ` · ${src.glyphs[f.gid].name}` : ' · not in this font'}
            </span>
          ))}
        </div>
      )}
      <SavedParts upm={project.upm} advance={g.advance} selection={selection} disabled={!!g.components?.length} onInsert={onInsert} />
      <label className={cn('flex items-start gap-2 text-xs', canLink ? 'text-gray-700 dark:text-gray-200' : 'text-gray-400 dark:text-gray-500')}>
        <input type="checkbox" className="rounded text-brand-600 mt-0.5" checked={linked && canLink} disabled={!canLink} onChange={(e) => setLinked(e.target.checked)} />
        <span>Keep them linked: later changes to those glyphs show up here too. {canLink ? '' : from ? 'Only for parts from this font.' : 'Only for a glyph without its own drawing.'}</span>
      </label>
    </div>
  );
};

/** Which master is being drawn, how each fits the main one, and a preview anywhere between them. */
const MasterBar = ({ project, gid, apply, info, master, setMaster, together, setTogether }) => {
  const t = useT();
  const g = project.glyphs[gid];
  const status = glyphMasterStatus(project, gid);
  const [loc, setLoc] = useState(() => Object.fromEntries(info.axes.map(a => [a.tag, a.default])));
  const mid = interpolateGlyph(project, gid, loc);
  const frame = { top: project.upm * 0.9, bottom: -project.upm * 0.25 };
  const DOT = { same: 'bg-green-500', differs: 'bg-amber-500', none: 'bg-gray-400' };
  const TIP = { same: 'Fits the main master: it can vary', differs: 'Its points don’t match the main master', none: 'Not drawn in this master yet' };
  const st = master ? status[master] : null;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900/60 px-3 py-2 text-xs">
      <div role="radiogroup" aria-label="Master to draw" className="flex flex-wrap bg-gray-100 dark:bg-gray-800 p-0.5 rounded-lg">
        {info.all.map(m => (
          <button key={m.name} type="button" role="radio" aria-checked={(master || info.mainName) === m.name} onClick={() => setMaster(m.main ? null : m.name)} title={m.main ? 'The main master' : TIP[status[m.name]]}
            className={cn('flex items-center gap-1.5 px-2.5 py-1 rounded-md', (master || info.mainName) === m.name ? 'bg-white dark:bg-gray-900 shadow-sm text-gray-900 dark:text-white font-medium' : 'text-gray-500 dark:text-gray-400')}>
            {!m.main && <span className={cn('h-1.5 w-1.5 rounded-full', DOT[status[m.name]])} />}{m.name}
          </button>
        ))}
      </div>
      <label className="flex items-center gap-1.5 text-gray-700 dark:text-gray-300 cursor-pointer" title="Moving points in one master moves the same points in the others, where they match">
        <input type="checkbox" className="rounded text-brand-600" checked={together} onChange={(e) => setTogether(e.target.checked)} /> {t('Edit masters together')}
      </label>
      {master && st === 'differs' && <Button size="xs" variant="outline" onClick={() => { const r2 = matchMasterGlyph(project, gid, master); if (r2.ok && r2.project !== project) apply(() => r2.project, `Matched ${g.name} in ${master}`); else toast('These points can’t be matched by reordering. Redraw with the same number of points.'); }}>{t('Match points')}</Button>}
      {master && st !== 'same' && <Button size="xs" variant="ghost" onClick={() => apply((p) => setMasterGlyph(p, gid, master, { contours: p.glyphs[gid].contours, advance: p.glyphs[gid].advance }), `Copied ${g.name} into ${master}`)}>{t('Start from the main outline')}</Button>}
      <div className="ml-auto flex items-center gap-2">
        {info.axes.map(a => (
          <label key={a.tag} className="flex items-center gap-1.5 text-gray-600 dark:text-gray-300" title={`Preview between the masters on ${a.name}`}>
            {t(a.name)}
            <input type="range" min={a.min} max={a.max} step={1} value={loc[a.tag]} onChange={(e) => setLoc(l => ({ ...l, [a.tag]: Number(e.target.value) }))} className="w-24 accent-brand-600" aria-label={`${a.name} preview`} />
            <span className="w-9 tabular-nums">{loc[a.tag]}</span>
          </label>
        ))}
        {mid ? (
          <svg viewBox={`0 ${-frame.top} ${Math.max(mid.advance, project.upm * 0.3)} ${frame.top - frame.bottom}`} className="h-10 w-auto text-gray-900 dark:text-gray-100" aria-label="Preview between the masters">
            <path d={contoursToPath(mid.contours)} transform="scale(1 -1)" fill="currentColor" />
          </svg>
        ) : <span className="text-amber-700 dark:text-amber-300">{t('The masters don’t fit, so it can’t vary yet')}</span>}
      </div>
    </div>
  );
};

/** Shapes saved in this browser under a name: save the selection, drop one into this glyph. */
const SavedParts = ({ upm, advance, selection, disabled, onInsert }) => {
  const [parts, setParts] = useState(() => listParts());
  const [name, setName] = useState('');
  const save = () => {
    if (!name.trim() || !selection.length) return;
    setParts(saveCurrentPart(name, selection, upm));
    toast.success(`Saved ${name.trim()} to your parts.`); setName('');
  };
  const insert = (part) => {
    const at = placePart(part, upm);
    let w = 0; at.forEach(c => c.forEach(p => { w = Math.max(w, p.x); }));
    onInsert(placePart(part, upm, Math.round((advance - w) / 2), 0), part.name);
  };
  return (
    <div className="space-y-2 border-t border-gray-100 dark:border-gray-800 pt-2">
      <div className="flex flex-wrap items-end gap-2">
        <label className="min-w-[150px] flex-1"><span className={labelCls}>Save {selection.length === 1 ? 'the selected contour' : `the ${selection.length} selected contours`} as a part</span>
          <input value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') save(); }} placeholder="Name, for example ball terminal" className={cn(fieldCls, 'mt-0.5')} disabled={!selection.length} />
        </label>
        <Button size="sm" variant="outline" disabled={!name.trim() || !selection.length} onClick={save}>Save part</Button>
      </div>
      {parts.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {parts.map(part => {
            let w = 1; let h = 1; part.contours.forEach(c => c.forEach(p => { w = Math.max(w, p.x); h = Math.max(h, p.y); }));
            const m = Math.max(w, h) * 0.08;
            return (
              <span key={part.name} className="group relative">
                <button type="button" disabled={disabled} onClick={() => insert(part)} title={`Add ${part.name} to this glyph`}
                  className="flex h-14 w-16 flex-col items-center justify-center gap-0.5 rounded-md border border-gray-200 dark:border-gray-700 hover:border-brand-400 disabled:opacity-40">
                  <svg viewBox={`${-m} ${-h - m} ${w + 2 * m} ${h + 2 * m}`} className="h-8 w-10 text-gray-800 dark:text-gray-100" aria-hidden="true"><path d={partPreviewPath(part)} fill="currentColor" fillRule="nonzero" /></svg>
                  <span className="max-w-[3.6rem] truncate text-[10px] text-gray-500 dark:text-gray-400">{part.name}</span>
                </button>
                <button type="button" onClick={() => setParts(removePart(part.name))} aria-label={`Remove ${part.name} from your parts`} title="Remove from your parts"
                  className="absolute -right-1 -top-1 hidden h-4 w-4 items-center justify-center rounded-full bg-gray-700 text-white group-hover:flex"><X size={10} /></button>
              </span>
            );
          })}
        </div>
      ) : <p className="text-xs text-gray-500 dark:text-gray-400">Parts you save, like a serif, a dot or a stroke ending, stay in this browser and can go into any glyph of any font.</p>}
    </div>
  );
};

/** The parts of a glyph built from other glyphs: move or remove each. */
const ComponentList = ({ project, gid, apply }) => {
  const g = project.glyphs[gid];
  const setComp = (i, patch, label) => apply((p) => {
    const cur = p.glyphs[gid];
    const components = cur.components.map((c, k) => (k === i ? { ...c, ...patch } : c));
    return setOutline(p, gid, { components });
  }, label);
  const remove = (i) => apply((p) => setOutline(p, gid, { components: p.glyphs[gid].components.filter((_, k) => k !== i) }), 'Removed a part');
  return (
    <div className="flex flex-wrap gap-2">
      {g.components.map((c, i) => {
        const part = project.glyphs[c.glyph];
        return (
          <div key={`${i}-${c.glyph}-${c.dx}-${c.dy}`} className="flex items-end gap-1.5 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 px-2 py-1.5">
            <div className="text-xs text-gray-800 dark:text-gray-100 pb-1 max-w-[110px] truncate" title={part?.name}>{(part && charOf(part)) || part?.name || `#${c.glyph}`}</div>
            {c.match ? <span className="text-[11px] text-gray-500 pb-1">placed by points</span> : (
              <>
                <NumberCell label="x" value={Math.round(c.dx)} onSet={(n) => setComp(i, { dx: n }, 'Moved a part')} />
                <NumberCell label="y" value={Math.round(c.dy)} onSet={(n) => setComp(i, { dy: n }, 'Moved a part')} />
              </>
            )}
            <Button variant="ghost" size="icon" onClick={() => remove(i)} disabled={g.components.length < 2} title="Remove this part" aria-label="Remove this part"><X size={13} /></Button>
          </div>
        );
      })}
    </div>
  );
};

const NumberCell = ({ label, value, onSet }) => {
  const [v, setV] = useState(value);
  const go = () => { const n = Math.round(Number(v)); if (Number.isFinite(n) && n !== value) onSet(n); };
  return <label className="w-16"><span className={labelCls}>{label}</span><input type="number" value={v} onChange={(e) => setV(e.target.value)} onBlur={go} onKeyDown={(e) => { if (e.key === 'Enter') go(); }} className={cn(fieldCls, 'mt-0.5 py-0.5')} /></label>;
};

const SpacingFields = ({ project, gid, apply }) => {
  const g = project.glyphs[gid];
  const b = glyphBounds(project, gid);
  const [v, setV] = useState({ advance: g.advance, lsb: b ? Math.round(b.xMin) : '', rsb: b ? Math.round(g.advance - b.xMax) : '' });
  const set = (k) => {
    const n = Number(v[k]);
    if (!Number.isFinite(n)) return;
    if (k === 'advance' && n !== g.advance) apply((p) => setSpacing(p, gid, { advance: n }), `Set the width of ${g.name}`);
    if (k === 'lsb' && b && n !== Math.round(b.xMin)) apply((p) => setSpacing(p, gid, { lsb: n }), `Set the left space of ${g.name}`);
    if (k === 'rsb' && b && n !== Math.round(g.advance - b.xMax)) apply((p) => setSpacing(p, gid, { rsb: n }), `Set the right space of ${g.name}`);
  };
  return (
    <div className="flex items-end gap-2">
      {[['lsb', 'Left space'], ['advance', 'Width'], ['rsb', 'Right space']].map(([k, label]) => (
        <label key={k} className="w-24"><span className={labelCls}>{label}</span>
          <input type="number" value={v[k]} disabled={k !== 'advance' && !b} onChange={(e) => setV(s => ({ ...s, [k]: e.target.value }))} onBlur={() => set(k)} onKeyDown={(e) => { if (e.key === 'Enter') set(k); }} className={cn(fieldCls, 'mt-0.5')} />
        </label>
      ))}
    </div>
  );
};

const PointFields = ({ point, onSet }) => {
  const [x, setX] = useState(point.p.x); const [y, setY] = useState(point.p.y);
  const go = () => { const nx = Math.round(Number(x)); const ny = Math.round(Number(y)); if (Number.isFinite(nx) && Number.isFinite(ny) && (nx !== point.p.x || ny !== point.p.y)) onSet(nx, ny); };
  return (
    <div className="flex items-end gap-2">
      <label className="w-20"><span className={labelCls}>Point x</span><input type="number" value={x} onChange={(e) => setX(e.target.value)} onBlur={go} onKeyDown={(e) => { if (e.key === 'Enter') go(); }} className={cn(fieldCls, 'mt-0.5')} /></label>
      <label className="w-20"><span className={labelCls}>Point y</span><input type="number" value={y} onChange={(e) => setY(e.target.value)} onBlur={go} onKeyDown={(e) => { if (e.key === 'Enter') go(); }} className={cn(fieldCls, 'mt-0.5')} /></label>
    </div>
  );
};

export default GlyphEditor;

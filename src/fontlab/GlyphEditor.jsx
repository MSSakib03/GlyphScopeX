import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MousePointer2, PenTool, Square, Circle, Hand, ZoomIn, ZoomOut, Maximize, ChevronLeft, ChevronRight, ArrowLeftRight, Trash2, Layers, Info, X } from 'lucide-react';
import { Button } from '../components/UIComponents';
import { cn } from '../utils/utils';
import { glyphBounds, resolveContours } from './engine/project';
import { setOutline, setSpacing, decompose } from './engine/edits';
import { contoursToPath, reverseContour, transformContours } from './engine/outline';
import { circle as circleContour } from './engine/shapes';
import { keyOf, parseKey, movingSet, movePoints, nearestSegment, insertPoint, deletePoints, allKeys } from './editorOps';
import { charOf, hex, fieldCls, labelCls } from './labUtils';

const TOOLS = [
  { id: 'select', label: 'Select and move points', icon: MousePointer2 },
  { id: 'pen', label: 'Pen: click for corners, drag for curves, click the first point to close', icon: PenTool },
  { id: 'rect', label: 'Rectangle', icon: Square },
  { id: 'ellipse', label: 'Ellipse', icon: Circle },
  { id: 'hand', label: 'Move the view', icon: Hand },
];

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
const GlyphEditor = ({ project, gid, apply, onClose, onStep, refProject = null, refName = '', refOptions = [], refId = '', setRefId, family }) => {
  const g = project.glyphs[gid];
  const isComposite = !!g.components?.length;
  const contours = g.contours;
  const [tool, setToolState] = useState('select');
  const setTool = (t) => { setToolState(t); if (t !== 'pen') setPen(null); };
  const [sel, setSel] = useState(() => new Set());
  const [draft, setDraft] = useState(null); // contours while dragging
  const [marquee, setMarquee] = useState(null);
  const [shape, setShape] = useState(null); // rectangle / ellipse being drawn
  const [pen, setPen] = useState(null); // { ci, handle: {x,y}|null }
  const [showFill, setShowFill] = useState(true);
  const [sample, setSample] = useState('');
  const svgRef = useRef(null);
  const wrapRef = useRef(null);
  const dragRef = useRef(null);
  const pointers = useRef(new Map());

  // ---- view ------------------------------------------------------------------------------
  const frame = useMemo(() => {
    const b = glyphBounds(project, gid);
    const top = Math.max(project.hhea.ascender, project.os2.usWinAscent || 0, b?.yMax ?? 0);
    const bottom = Math.min(project.hhea.descender, -(project.os2.usWinDescent || 0), b?.yMin ?? 0);
    const left = Math.min(0, b?.xMin ?? 0); const right = Math.max(g.advance, b?.xMax ?? 0, project.upm * 0.3);
    return { top, bottom, left, right };
  }, [project, gid]); // eslint-disable-line react-hooks/exhaustive-deps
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
  const commit = (next, label, matrix = null) => apply((p) => setOutline(p, gid, { contours: next }, { matrix }), label);
  const shown = draft || contours;

  // ---- pointer handling ---------------------------------------------------------------------
  const hitR = 7 / px;
  const pointAt = (x, y) => {
    let best = null;
    shown.forEach((c, ci) => c.forEach((p, pi) => { const d = Math.hypot(p.x - x, p.y - y); if (d < hitR && (!best || d < best.d)) best = { d, key: keyOf(ci, pi) }; }));
    return best?.key || null;
  };
  const onPointerDown = (e) => {
    svgRef.current.setPointerCapture?.(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    wrapRef.current?.focus({ preventScroll: true });
    const p = toFont(e);
    if (pointers.current.size === 2) { dragRef.current = { kind: 'pinch', vb, dist: null }; setMarquee(null); setDraft(null); return; }
    if (tool === 'hand' || e.button === 1) { dragRef.current = { kind: 'pan', start: { x: e.clientX, y: e.clientY }, vb }; return; }
    if (isComposite) return;
    if (tool === 'select') {
      const hit = pointAt(p.x, p.y);
      if (hit) {
        let next = sel;
        if (e.shiftKey) { next = new Set(sel); if (next.has(hit)) next.delete(hit); else next.add(hit); }
        else if (!sel.has(hit)) next = new Set([hit]);
        setSel(next);
        dragRef.current = { kind: 'move', start: p, moving: movingSet(contours, next), moved: false };
        return;
      }
      dragRef.current = { kind: 'marquee', start: p, add: e.shiftKey };
      setMarquee({ x0: p.x, y0: p.y, x1: p.x, y1: p.y });
      return;
    }
    if (tool === 'rect' || tool === 'ellipse') { dragRef.current = { kind: 'shape', start: p }; setShape({ x0: p.x, y0: p.y, x1: p.x, y1: p.y }); return; }
    if (tool === 'pen') {
      const x = Math.round(p.x); const y = Math.round(p.y);
      if (pen) {
        const c = contours[pen.ci];
        if (c && c.length > 1 && Math.hypot(c[0].x - x, c[0].y - y) < hitR) {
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
    if (d.kind === 'move') {
      const dx = Math.round(p.x - d.start.x); const dy = Math.round(p.y - d.start.y);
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
    if (!near || near.dist > hitR * 1.5) return;
    const res = insertPoint(contours, near.ci, near.seg, near.t);
    commit(res.contours, 'Added a point');
    setSel(new Set([res.key]));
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
    if ((e.key === 'Delete' || e.key === 'Backspace') && sel.size) { e.preventDefault(); e.stopPropagation(); commit(deletePoints(contours, sel), 'Deleted points'); setSel(new Set()); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') { e.preventDefault(); e.stopPropagation(); setSel(allKeys(contours)); return; }
    if (e.key === 'Escape') { e.stopPropagation(); if (pen) setPen(null); else setSel(new Set()); return; }
    if (e.key === 'Enter' && pen) { e.stopPropagation(); setPen(null); }
  };

  // ---- derived for drawing ---------------------------------------------------------------
  const fillPath = useMemo(() => contoursToPath(isComposite ? resolveContours(project, gid) : shown, 1), [project, gid, shown, isComposite]);
  const refPath = useMemo(() => {
    if (!refProject) return '';
    const cp = g.unicodes[0];
    const rid = cp !== undefined ? refProject.glyphs.findIndex(x => x.unicodes.includes(cp)) : refProject.glyphs.findIndex(x => x.name === g.name);
    if (rid < 0) return '';
    const k = project.upm / refProject.upm;
    return contoursToPath(transformContours(resolveContours(refProject, rid), [k, 0, 0, k, 0, 0]), 0);
  }, [refProject, project.upm, g]);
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
      <div className="flex flex-wrap items-center gap-1.5">
        <Button variant="ghost" size="sm" onClick={onClose}><ChevronLeft size={15} /> All glyphs</Button>
        <div className="min-w-0 flex-1 text-sm font-semibold text-gray-900 dark:text-white truncate">{char || g.name} <span className="text-xs font-normal text-gray-500 dark:text-gray-400">{g.name}{g.unicodes.length ? ` · ${g.unicodes.map(hex).join(', ')}` : ''}</span></div>
        <Button variant="ghost" size="icon" onClick={() => onStep(-1)} title="Previous glyph" aria-label="Previous glyph"><ChevronLeft size={16} /></Button>
        <Button variant="ghost" size="icon" onClick={() => onStep(1)} title="Next glyph" aria-label="Next glyph"><ChevronRight size={16} /></Button>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <div role="toolbar" aria-label="Drawing tools" className="flex bg-gray-100 dark:bg-gray-800 p-0.5 rounded-lg">
          {TOOLS.map(({ id, label, icon }) => { const Icon = icon; return (
            <button key={id} type="button" onClick={() => setTool(id)} aria-pressed={tool === id} title={label} aria-label={label} disabled={isComposite && id !== 'hand' && id !== 'select'} className={cn('p-1.5 rounded-md disabled:opacity-40', tool === id ? 'bg-white dark:bg-gray-700 shadow-sm text-brand-600 dark:text-brand-300' : 'text-gray-500 hover:text-gray-800 dark:hover:text-gray-200')}><Icon size={16} /></button>
          ); })}
        </div>
        <Button variant="ghost" size="icon" onClick={() => setVb(v => ({ x: v.x + v.w * 0.1, y: v.y + v.h * 0.1, w: v.w * 0.8, h: v.h * 0.8 }))} title="Zoom in" aria-label="Zoom in"><ZoomIn size={16} /></Button>
        <Button variant="ghost" size="icon" onClick={() => setVb(v => ({ x: v.x - v.w * 0.125, y: v.y - v.h * 0.125, w: v.w * 1.25, h: v.h * 1.25 }))} title="Zoom out" aria-label="Zoom out"><ZoomOut size={16} /></Button>
        <Button variant="ghost" size="icon" onClick={() => setVb(fitView())} title="Fit the glyph" aria-label="Fit the glyph"><Maximize size={16} /></Button>
        <span className="w-px h-5 bg-gray-200 dark:bg-gray-700 mx-0.5" />
        <Button variant="ghost" size="sm" disabled={isComposite || !contours.length} onClick={() => {
          const which = new Set(sel.size ? [...sel].map(k => parseKey(k)[0]) : contours.map((_, i) => i));
          commit(contours.map((c, i) => (which.has(i) ? reverseContour(c) : c)), 'Reversed contour direction'); setSel(new Set());
        }} title="Reverse the direction of the selected contours (or all)"><ArrowLeftRight size={15} /> <span className="hidden sm:inline">Reverse</span></Button>
        <Button variant="ghost" size="sm" disabled={!sel.size} onClick={() => { commit(deletePoints(contours, sel), 'Deleted points'); setSel(new Set()); }} title="Delete the selected points (Delete)"><Trash2 size={15} /> <span className="hidden sm:inline">Delete</span></Button>
        <label className="ml-auto flex items-center gap-1.5 text-xs text-gray-600 dark:text-gray-300 cursor-pointer"><input type="checkbox" className="rounded text-brand-600" checked={showFill} onChange={(e) => setShowFill(e.target.checked)} /> Fill</label>
        {refOptions.length > 0 && (
          <select aria-label="Background glyph from another font" value={refId} onChange={(e) => setRefId(e.target.value)} className={cn(fieldCls, 'w-auto max-w-[180px] py-1')}>
            <option value="">No background</option>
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
      {!isComposite && g.vars && (
        <p className="flex items-start gap-1.5 text-[11px] text-amber-700 dark:text-amber-300"><Info size={13} className="shrink-0 mt-px" /> This glyph changes along the font’s axes. Moving points keeps that; adding or removing points makes it stay the same at every axis value.</p>
      )}

      <div ref={wrapRef} tabIndex={0} onKeyDown={onKeyDown} className="relative rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 overflow-hidden focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500" aria-label="Glyph drawing area. Arrows move the selected points, Shift for 10 units; Delete removes them.">
        <svg ref={svgRef} viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`} className={cn('block w-full h-[56vh] min-h-[320px] touch-none select-none', tool === 'hand' ? 'cursor-grab' : tool === 'select' ? 'cursor-default' : 'cursor-crosshair')}
          onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp} onDoubleClick={onDoubleClick}>
          <rect x={0} y={-frame.top - project.upm} width={Math.max(1, g.advance)} height={frame.top - frame.bottom + 2 * project.upm} className="fill-gray-50 dark:fill-gray-800/40" />
          {lines.map(([y, label, cls]) => (
            <g key={label}>
              <line x1={vb.x - vb.w * 10} x2={vb.x + vb.w * 10} y1={-y} y2={-y} className={cls} strokeWidth={1 / px} />
              <text x={viewLeft + 8 / px} y={-y - 4 / px} fontSize={10 / px} className="fill-gray-400 dark:fill-gray-500 select-none">{label} {y}</text>
            </g>
          ))}
          <line x1={0} x2={0} y1={vb.y - vb.h} y2={vb.y + vb.h * 2} className="stroke-gray-300 dark:stroke-gray-700" strokeWidth={1 / px} />
          <line x1={g.advance} x2={g.advance} y1={vb.y - vb.h} y2={vb.y + vb.h * 2} className="stroke-brand-400" strokeWidth={1.5 / px} />
          <path d={fillPath} transform="scale(1 -1)" className={cn(showFill ? 'fill-gray-900/85 dark:fill-gray-100/85' : 'fill-none', 'stroke-brand-600 dark:stroke-brand-400')} strokeWidth={showFill ? 0 : 1.2 / px} />
          {refPath && <path d={refPath} transform="scale(1 -1)" className="fill-amber-400/15 stroke-amber-500 dark:stroke-amber-300 pointer-events-none" strokeWidth={1.5 / px} strokeDasharray={`${6 / px} ${4 / px}`} />}
          {!isComposite && (
            <g transform="scale(1 -1)">
              {showFill && <path d={fillPath} className="fill-none stroke-brand-500/70" strokeWidth={1 / px} />}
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
                      return p.on
                        ? <rect key={k} x={p.x - r} y={p.y - r} width={2 * r} height={2 * r} className={on ? 'fill-brand-600 stroke-white dark:stroke-gray-900' : first ? 'fill-white dark:fill-gray-900 stroke-emerald-600' : 'fill-white dark:fill-gray-900 stroke-brand-600'} strokeWidth={1.5 / px} />
                        : <circle key={k} cx={p.x} cy={p.y} r={r * 0.85} className={on ? 'fill-brand-600 stroke-white dark:stroke-gray-900' : 'fill-white dark:fill-gray-900 stroke-gray-500'} strokeWidth={1.2 / px} />;
                    })}
                  </g>
                );
              })}
              {marquee && <rect x={Math.min(marquee.x0, marquee.x1)} y={Math.min(marquee.y0, marquee.y1)} width={Math.abs(marquee.x1 - marquee.x0)} height={Math.abs(marquee.y1 - marquee.y0)} className="fill-brand-500/10 stroke-brand-500" strokeWidth={1 / px} strokeDasharray={`${4 / px} ${3 / px}`} />}
              {shape && <path d={contoursToPath([tool === 'rect' ? rectContour(shape.x0, shape.y0, shape.x1, shape.y1) : ellipseContour(shape.x0, shape.y0, shape.x1, shape.y1)])} className="fill-brand-500/20 stroke-brand-500" strokeWidth={1 / px} />}
            </g>
          )}
        </svg>
        <div className="absolute left-2 bottom-2 text-[10px] text-gray-500 dark:text-gray-400 bg-white/80 dark:bg-gray-900/80 rounded px-1.5 py-0.5 pointer-events-none">
          {tool === 'pen' ? (pen ? 'Click to add, drag for a curve, click the green point to close, Enter to stop' : 'Click to start a contour') : tool === 'select' ? 'Double-click the outline to add a point' : tool === 'hand' ? 'Drag to move the view' : 'Drag to draw'}
        </div>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <SpacingFields key={`${gid}-${g.advance}-${ink?.xMin}-${ink?.xMax}`} project={project} gid={gid} apply={apply} />
        {selPoint && <PointFields key={`${[...sel][0]}-${selPoint.p.x}-${selPoint.p.y}`} point={selPoint} onSet={(x, y) => commit(contours.map((c, ci) => (ci === selPoint.ci ? c.map((p, pi) => (pi === selPoint.pi ? { ...p, x, y } : p)) : c)), 'Moved a point')} />}
        {sel.size > 1 && <span className="text-xs text-gray-500 dark:text-gray-400">{sel.size} points selected</span>}
      </div>

      {family && sampleText && (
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

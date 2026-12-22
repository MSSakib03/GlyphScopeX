// A Text tab: a line of text set in the font being made, as in FontLab's Glyph window. The
// current glyph is drawn with its points and can be edited; the others are filled. Three modes on
// the same canvas: Draw, Space (side bearings) and Kern (pairs).

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Maximize, Type, ArrowDownToLine } from 'lucide-react';
import toast from 'react-hot-toast';
import { cn } from '../utils/utils';
import { resolveContours, glyphBounds } from '../fontlab/engine/project';
import { setOutline, setSpacing } from '../fontlab/engine/edits';
import { contoursToPath } from '../fontlab/engine/outline';
import { allKeys, boundsOfKeys, keyOf, parseKey, movingSet, movePoints, nearestSegment, insertPoint, explicitImplied } from '../fontlab/editorOps';
import { knifeCut, fitFreehand, snapTo, rapidContour, meshWarp, meshNodes } from '../fontlab/engine/drawTools';
import { lineHits } from '../fontlab/engine/contourOps';
import { kernFor, setKern } from '../fontlab/engine/kerning';
import { loadPathOps, eraseAlong, strokePolyline } from '../fontlab/engine/pathops';
import { polygonContour, roundedRectContour, selectionBox, boxHandles, scaleByHandle, rotateByDrag, resizeImage } from '../fontlab/engine/canvasOps';
import { curvatureComb, directionMarks, inflectionMarks, gridLines } from '../fontlab/engine/viewAids';
import { setAnchors, addAnchorClass, newAnchorClass } from '../fontlab/engine/anchors';
import { setMeta } from '../fontlab/engine/source';
import { transformPoints } from '../fontlab/editorOps';
import { makeMatrix } from '../fontlab/engine/outline';
import ControlBar from './ControlBar';
import Rulers from './Rulers';
import { pushTextHistory, sourceOf, setSource } from '../fontlab/engine/source';
import { parseEditText, layoutEditText, TEXT_PRESETS } from '../editor/textLine';
import { glyphPath, verticalFrame } from '../fontlab/labUtils';
import { fieldCls } from './styles';
import { colorDrawing } from '../fontlab/engine/color';
import VerticalColumn from './VerticalColumn';
import { useT } from '../fontlab/i18n';

const MODES = [
  { id: 'draw', label: 'Draw', key: '1' },
  { id: 'space', label: 'Space', key: '2' },
  { id: 'kern', label: 'Kern', key: '3' },
];
const HIT = 7; // px
const r = Math.round;

/** The font's own lines (baseline, x-height…), for drawing and snapping. */
const metricLines = (p) => {
  const lines = [
    { y: 0, label: 'Baseline', strong: true },
    { y: p.hhea.ascender, label: 'Ascender' },
    { y: p.hhea.descender, label: 'Descender' },
  ];
  if (p.os2.sxHeight) lines.push({ y: p.os2.sxHeight, label: 'x-height' });
  if (p.os2.sCapHeight) lines.push({ y: p.os2.sCapHeight, label: 'Cap height' });
  const settings = sourceOf(p).settings || {};
  const hl = settings.headline;
  if (hl) lines.push({ y: hl, label: 'Headline (matra)', headline: true });
  // East Asian fonts draw in an em box (ideographic top 0.88 em, bottom -0.12 em) and keep the
  // character face inside it
  if ((settings.scripts || []).some(id => ['Hani', 'Hira', 'Kana', 'Hang', 'Bopo', 'Yiii'].includes(id))) {
    const u = p.upm;
    lines.push({ y: r(u * 0.88), label: 'Em box top' }, { y: r(-u * 0.12), label: 'Em box bottom' }, { y: r(u * 0.835), label: 'Character face top', faint: true }, { y: r(-u * 0.075), label: 'Character face bottom', faint: true });
  }
  // guides of the user's own, kept with the font's source
  (settings.guides || []).forEach(gd => { if (Number.isFinite(gd?.y)) lines.push({ y: gd.y, label: gd.label || 'Guide', guide: true }); });
  return lines;
};

const K = 0.5523;
const ellipseContour = (a, b) => {
  const cx = (a.x + b.x) / 2; const cy = (a.y + b.y) / 2; const rx = Math.abs(b.x - a.x) / 2; const ry = Math.abs(b.y - a.y) / 2;
  const P = (x, y, on = true) => ({ x: r(x), y: r(y), on, ...(on ? { smooth: true } : { cubic: true }) });
  // counter-clockwise for TrueType outer contours is reversed later by "correct directions"; draw clockwise
  return [
    P(cx, cy + ry), P(cx + rx * K, cy + ry, false), P(cx + rx, cy + ry * K, false),
    P(cx + rx, cy), P(cx + rx, cy - ry * K, false), P(cx + rx * K, cy - ry, false),
    P(cx, cy - ry), P(cx - rx * K, cy - ry, false), P(cx - rx, cy - ry * K, false),
    P(cx - rx, cy), P(cx - rx, cy + ry * K, false), P(cx - rx * K, cy + ry, false),
  ];
};

/** Keep a smooth point's other handle in line with the one being dragged. */
const keepSmooth = (contours, keys) => {
  if (keys.size !== 1) return contours;
  const [ci, pi] = parseKey([...keys][0]);
  const c = contours[ci];
  if (!c || c[pi].on) return contours;
  const n = c.length;
  for (const d of [-1, 1]) {
    const node = c[(pi + d + n) % n];
    const otherI = (pi + 2 * d + n) % n;
    const other = c[otherI];
    if (node.on && node.smooth && !other.on) {
      const vx = node.x - c[pi].x; const vy = node.y - c[pi].y;
      const len = Math.hypot(vx, vy); const olen = Math.hypot(other.x - node.x, other.y - node.y);
      if (len < 1e-6) return contours;
      const next = contours.slice(); const cc = c.slice();
      cc[otherI] = { ...other, x: r(node.x + vx / len * olen), y: r(node.y + vy / len * olen) };
      next[ci] = cc;
      return next;
    }
  }
  return contours;
};

const TextTab = ({ project, apply, buffer, current, setCurrent, tab, setTab, tool, pointSel, setPointSel, display, snap, onStatus, active, onDisplay, onPlaceImage, onImageFile, onTrace, tracing }) => {
  const tr = useT();
  const g = current !== null ? project.glyphs[current] : null;
  const mode = tab.mode || 'draw';
  const frame = useMemo(() => verticalFrame(project), [project]);
  const lineGap = (frame.top - frame.bottom) * 1.15;
  const lines = useMemo(() => metricLines(project), [project]);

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
    return layoutEditText(runs, project, layoutFn);
  }, [runs, project, shaper, buffer, tab.features]);

  // the line as plain characters for the vertical column (/name and /? as the glyphs' characters)
  const verticalText = useMemo(() => {
    const chr = (gid) => { const cp = project.glyphs[gid]?.unicodes[0]; return cp !== undefined ? String.fromCodePoint(cp) : ''; };
    return (tab.text || '').replace(/\/\?/g, () => (current !== null ? chr(current) : '')).replace(/\/([^\s/]+)\s?/g, (m, n) => (names.has(n) ? chr(names.get(n)) : m));
  }, [tab.text, current, names, project]);

  // the glyph being drawn: which occurrence in the line
  const activeIdx = useMemo(() => {
    const items = baseLayout.items;
    if (tab.activeIdx !== undefined && items[tab.activeIdx]?.gid === current) return tab.activeIdx;
    return items.findIndex(it => it.gid === current);
  }, [baseLayout, tab.activeIdx, current]);

  // ---------------------------------------------------------------------------
  // Live changes while dragging (one undo step when the pointer comes up)
  // ---------------------------------------------------------------------------
  const [draft, setDraft] = useState(null); // contours of the current glyph
  const [spaceDraft, setSpaceDraft] = useState(null); // { gid, side: 'l'|'r'|'m', d }
  const [kernDraft, setKernDraft] = useState(null); // { idx, d }
  const [marquee, setMarquee] = useState(null); // screen rect
  const [shape, setShape] = useState(null); // { kind, a, b } world → glyph units
  const [line, setLine] = useState(null); // knife / measure: { a, b } glyph units
  const [stroke, setStroke] = useState(null); // pencil points
  const [pen, setPen] = useState(null); // { ci, handle }
  const [rapid, setRapid] = useState(null); // Rapid tool: clicked points [{ x, y, smooth }]
  const [warpNodes, setWarpNodes] = useState(null); // mesh nodes while one is dragged
  const [snapGuide, setSnapGuide] = useState(null);
  const [imgDraft, setImgDraft] = useState(null); // the picture while it is moved or resized
  const [guideDraft, setGuideDraft] = useState(null); // { list: 'glyph'|'font', i, x?, y? } while a guide is dragged
  const [anchorDraft, setAnchorDraft] = useState(null); // { id, role, x, y } while an anchor is dragged
  const [cursorAt, setCursorAt] = useState(null); // pointer on screen, for the rulers
  const [hoverBox, setHoverBox] = useState(null); // 'rotate' or a handle id over the selection box
  useEffect(() => { setDraft(null); setPen(null); setRapid(null); }, [current]);

  const contours = useMemo(() => draft || g?.contours || [], [draft, g]);
  // the mesh covers the selected points, or the whole outline
  const warpBox = useMemo(() => {
    if (tool !== 'warp' || !g?.contours.length) return null;
    const base = g.contours; // a drag changes only the draft, so the mesh stays where it started
    const b = boundsOfKeys(base, pointSel.size > 1 ? pointSel : new Set(allKeys(base)));
    if (!b) return null;
    const box = { x0: b.xMin, y0: b.yMin, x1: b.xMax, y1: b.yMax };
    return box.x1 > box.x0 && box.y1 > box.y0 ? box : null;
  }, [tool, g, pointSel]);
  const layout = useMemo(() => {
    // items with live spacing and kerning drafts applied
    const extra = new Map(); // per line, running shift
    return baseLayout.items.map((it, i) => {
      let shift = extra.get(it.line) || 0;
      let glyphShift = 0;
      let adv = it.advance;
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
  }, [baseLayout, kernDraft, spaceDraft, lineGap]);
  const act = activeIdx >= 0 ? layout[activeIdx] : null;
  // guides of this glyph, and the font's upright ones (its level ones are among the metric lines)
  const glyphGuides = useMemo(() => g?.meta?.guides || [], [g]);
  const fontGuides = useMemo(() => (sourceOf(project).settings?.guides || []), [project]);
  const img = imgDraft || (g?.meta?.image && !g.meta.image.hidden ? g.meta.image : null);
  // anchors on this glyph (places where marks attach), from the font's anchor groups
  const glyphAnchors = useMemo(() => {
    if (!g) return [];
    const out = [];
    (project.anchors || []).forEach(c => ['bases', 'marks'].forEach(role => { const at = c[role]?.[g.name]; if (at) out.push({ id: c.id, name: c.name, role, x: at[0], y: at[1] }); }));
    return out;
  }, [project.anchors, g]);

  // ---------------------------------------------------------------------------
  // View: font units → screen pixels
  // ---------------------------------------------------------------------------
  const wrapRef = useRef(null);
  const svgRef = useRef(null);
  const [size, setSize] = useState({ w: 800, h: 500 });
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const fitView = useCallback(() => {
    const width = Math.max(project.upm, ...layout.map(it => it.x + it.advance));
    const height = lineGap * baseLayout.lines;
    const s = Math.max(0.01, Math.min((size.w - 80) / width, (size.h - 60) / height, 1.2));
    return { s, ox: Math.max(40, (size.w - width * s) / 2), oy: 30 + frame.top * s + Math.max(0, (size.h - 60 - height * s) / 2) };
  }, [project.upm, layout, lineGap, baseLayout.lines, size, frame.top]);
  const view = tab.view || fitView();
  const setView = (v) => setTab({ view: typeof v === 'function' ? v(view) : v });
  const { s, ox, oy } = view;
  const SX = (x) => ox + x * s;
  const SY = (y) => oy - y * s;
  const local = (e) => {
    const rect = svgRef.current.getBoundingClientRect();
    const wx = (e.clientX - rect.left - ox) / s; const wy = (oy - (e.clientY - rect.top)) / s;
    return { wx, wy, sx: e.clientX - rect.left, sy: e.clientY - rect.top, gx: act ? wx - act.ox : wx, gy: act ? wy - act.by : wy };
  };
  // zoom at the pointer with Ctrl+wheel (and pinch); scroll pans
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return undefined;
    const onWheel = (e) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const px = e.clientX - rect.left; const py = e.clientY - rect.top;
      setTab({ view: (() => {
        const v = tab.view || fitView();
        if (e.ctrlKey || e.metaKey) {
          const k = Math.exp(-e.deltaY * 0.0025);
          const ns = Math.max(0.005, Math.min(20, v.s * k));
          return { s: ns, ox: px - (px - v.ox) * (ns / v.s), oy: py - (py - v.oy) * (ns / v.s) };
        }
        return { ...v, ox: v.ox - (e.shiftKey ? e.deltaY : e.deltaX), oy: v.oy - (e.shiftKey ? 0 : e.deltaY) };
      })() });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  });

  // ---------------------------------------------------------------------------
  // Hit testing on the current glyph
  // ---------------------------------------------------------------------------
  const pointAt = (sx, sy) => {
    if (!act) return null;
    let best = null;
    contours.forEach((c, ci) => c.forEach((p, pi) => {
      const d = Math.hypot(SX(act.ox + p.x) - sx, SY(act.by + p.y) - sy);
      if (d <= HIT && (!best || d < best.d || (best.on === false && p.on))) best = { key: keyOf(ci, pi), d, on: p.on };
    }));
    return best?.key || null;
  };
  const itemAt = (wx, wy) => {
    // the glyph under the pointer: inside its advance box on its line
    for (let i = layout.length - 1; i >= 0; i--) {
      const it = layout[i];
      if (wx >= it.x && wx <= it.x + it.advance && wy <= it.by + frame.top && wy >= it.by + frame.bottom) return i;
    }
    return -1;
  };
  const snapPoint = (x, y, exclude) => {
    if (!snap) return { x, y };
    const pts = [];
    contours.forEach((c, ci) => c.forEach((p, pi) => { if (p.on && !exclude?.has(keyOf(ci, pi))) pts.push(p); }));
    const gx = [...glyphGuides, ...fontGuides].filter(gd => Number.isFinite(gd?.x)).map(gd => gd.x);
    const gy = glyphGuides.filter(gd => Number.isFinite(gd?.y)).map(gd => gd.y);
    const res = snapTo(x, y, { xs: [0, g?.advance || 0, ...gx], ys: [...lines.map(l => l.y), ...gy], points: pts }, 6 / s);
    setSnapGuide(res.sx || res.sy ? { x: res.sx ? res.x : null, y: res.sy ? res.y : null } : null);
    return { x: res.x, y: res.y };
  };

  // guides, anchors, the selection box and the picture under the pointer
  const guideAt = (sx, sy) => {
    if (!act) return null;
    const near = (v) => Math.abs(v) <= 4;
    for (let i = glyphGuides.length - 1; i >= 0; i--) {
      const gd = glyphGuides[i];
      if (Number.isFinite(gd.y) && near(SY(act.by + gd.y) - sy)) return { list: 'glyph', i, axis: 'y' };
      if (Number.isFinite(gd.x) && near(SX(act.ox + gd.x) - sx)) return { list: 'glyph', i, axis: 'x' };
    }
    for (let i = fontGuides.length - 1; i >= 0; i--) {
      const gd = fontGuides[i];
      if (Number.isFinite(gd?.x) && near(SX(act.ox + gd.x) - sx)) return { list: 'font', i, axis: 'x' };
      if (Number.isFinite(gd?.y) && near(SY(act.by + gd.y) - sy) && sx > 60) return { list: 'font', i, axis: 'y' };
    }
    return null;
  };
  const anchorAt = (sx, sy) => {
    if (!act) return null;
    return glyphAnchors.find(a => Math.hypot(SX(act.ox + a.x) - sx, SY(act.by + a.y) - sy) <= 7) || null;
  };
  const addAnchorAt = (pt) => {
    const ch = g.unicodes[0] !== undefined ? String.fromCodePoint(g.unicodes[0]) : '';
    const role = tab.anchorRole || (/\p{M}/u.test(ch) || /comb|mark|sign/i.test(g.name) ? 'marks' : 'bases');
    const classes = project.anchors || [];
    const cls = classes.find(c => c.id === tab.anchorClass) || classes[0];
    const at = [r(pt.x), r(pt.y)];
    if (cls) { apply((p) => setAnchors(p, cls.id, role, [[g.name, at]]), `Placed the ${cls.name} anchor on ${g.name}`); return; }
    const fresh = newAnchorClass('top', 'base');
    apply((p) => setAnchors(addAnchorClass(p, fresh), fresh.id, role, [[g.name, at]]), `Placed the top anchor on ${g.name}`);
    setTab({ anchorClass: fresh.id });
  };
  const selBox = tool === 'select' && mode === 'draw' && !pen ? selectionBox(contours, pointSel) : null;
  const boxHit = (sx, sy) => {
    if (!selBox || !act) return null;
    const hs = boxHandles(selBox).map(([id, x, y]) => [id, SX(act.ox + x), SY(act.by + y)]);
    const on = hs.find(([, x, y]) => Math.abs(x - sx) <= 5 && Math.abs(y - sy) <= 5);
    if (on) return on[0];
    const corner = hs.filter(([id]) => id.length === 2).find(([, x, y]) => { const d = Math.hypot(x - sx, y - sy); return d > 5 && d <= 20; });
    if (!corner) return null;
    // only outside the box
    const X0 = SX(act.ox + selBox.xMin); const X1 = SX(act.ox + selBox.xMax); const Y0 = SY(act.by + selBox.yMax); const Y1 = SY(act.by + selBox.yMin);
    return sx < X0 || sx > X1 || sy < Y0 || sy > Y1 ? 'rotate' : null;
  };
  const imageCorner = (sx, sy) => {
    if (!img || !act) return null;
    const cs = [['nw', img.x, img.y], ['ne', img.x + img.w, img.y], ['sw', img.x, img.y - img.h], ['se', img.x + img.w, img.y - img.h]];
    const hit = cs.find(([, x, y]) => Math.hypot(SX(act.ox + x) - sx, SY(act.by + y) - sy) <= 8);
    return hit ? hit[0] : null;
  };
  const shapeContour = (sh) => {
    if (sh.kind === 'rect') return roundedRectContour(sh.a, sh.b, tab.radius || 0);
    if (sh.kind === 'polygon') {
      const rad = Math.hypot(sh.b.x - sh.a.x, sh.b.y - sh.a.y);
      const rot = sh.upright ? 0 : (Math.atan2(sh.b.y - sh.a.y, sh.b.x - sh.a.x) * 180) / Math.PI - 90;
      return polygonContour(sh.a.x, sh.a.y, rad, { sides: tab.sides || 6, inner: (tab.star || 0) / 100, rotate: rot });
    }
    return ellipseContour(sh.a, sh.b);
  };
  const addGuide = (gd) => { if (current !== null) apply((p) => setMeta(p, [current], { guides: [...(p.glyphs[current].meta?.guides || []), gd] }), 'Added a guide'); };
  // the control bar edits the glyph's outline with these
  const editFromBar = (fn, label, { pathOps = false } = {}) => {
    if (current === null || !g) return;
    const go = () => { const next = fn(g.contours); if (next && next !== g.contours) apply((p) => setOutline(p, current, { contours: next }), label); };
    if (pathOps) loadPathOps().then(go).catch(() => toast.error('The shape tools could not load.'));
    else go();
  };
  const patchGlyph = (patch, label, live = false) => { if (current !== null) apply((p) => setMeta(p, [current], patch), label, { record: !live }); };

  // ---------------------------------------------------------------------------
  // Pointer
  // ---------------------------------------------------------------------------
  const drag = useRef(null);
  const commitOutline = (next, label) => {
    setDraft(null);
    if (current === null || next === g.contours) return;
    apply((p) => setOutline(p, current, { contours: next }), label);
  };

  const onDown = (e) => {
    if (e.button === 1 || (e.button === 0 && (tool === 'hand' || e.spaceHand))) { startPan(e); return; }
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
      setView(v => ({ s: v.s * k, ox: L.sx - (L.sx - v.ox) * k, oy: L.sy - (L.sy - v.oy) * k }));
      return;
    }
    // a click on another glyph in the line makes it current (except while drawing with the pen)
    if (hitIdx >= 0 && hitIdx !== activeIdx && !(tool === 'pen' && pen)) {
      const hitPoint = pointAt(L.sx, L.sy);
      if (!hitPoint) { selectItem(hitIdx); return; }
    }
    if (current === null || !g) return;
    // guides: drag one to move it; drop it on a ruler to remove it
    if (['select', 'points', 'image', 'anchor'].includes(tool) && act) {
      const gh = guideAt(L.sx, L.sy);
      if (gh) { drag.current = { kind: 'guide', ...gh }; setGuideDraft(gh); return; }
    }
    // anchors: drag to move, Alt-click (anchor tool) to remove, click (anchor tool) to add
    if (act && ['select', 'points', 'anchor'].includes(tool)) {
      const an = anchorAt(L.sx, L.sy);
      if (an && tool === 'anchor' && e.altKey) { apply((p) => setAnchors(p, an.id, an.role, [[g.name, null]]), `Removed the ${an.name} anchor`); return; }
      if (an) { drag.current = { kind: 'anchor', an }; setAnchorDraft(an); return; }
      if (tool === 'anchor') { addAnchorAt(snapPoint(L.gx, L.gy)); return; }
    }
    // the selection's box: its handles resize, just outside a corner turns
    if (tool === 'select' && selBox) {
      const h = boxHit(L.sx, L.sy);
      if (h) { drag.current = { kind: h === 'rotate' ? 'turn' : 'resize', handle: h, start: L, base: contours, keys: pointSel, box: selBox }; return; }
    }
    // the picture to trace: drag to move it, its corners to resize it
    if (tool === 'image') {
      if (!img) { onPlaceImage?.(); return; }
      const corner = imageCorner(L.sx, L.sy);
      const inside = L.gx >= img.x && L.gx <= img.x + img.w && L.gy <= img.y && L.gy >= img.y - img.h;
      if (img.locked) { if (corner || inside) toast('The picture is locked. Unlock it in the control bar to move it.', { id: 'img-lock' }); return; }
      if (corner || inside) { drag.current = { kind: 'image', corner, start: L, base: img }; setImgDraft(img); }
      return;
    }
    if (g.components?.length && !['select', 'points'].includes(tool)) { toast('This glyph is built from parts. Decompose it first (Glyph menu) to draw on it.', { id: 'composite' }); return; }

    if (tool === 'select' || tool === 'points') {
      const key = pointAt(L.sx, L.sy);
      if (key) {
        let sel = pointSel;
        if (e.shiftKey) { sel = new Set(pointSel); if (sel.has(key)) sel.delete(key); else sel.add(key); }
        else if (!pointSel.has(key)) sel = new Set([key]);
        setPointSel(sel);
        const moving = e.altKey ? new Set([...sel].filter(k => !g.contours[parseKey(k)[0]]?.[parseKey(k)[1]]?.on)) : movingSet(contours, sel);
        drag.current = { kind: 'points', start: L, keys: moving, base: contours, anchor: g.contours[parseKey(key)[0]][parseKey(key)[1]] };
        return;
      }
      // on the outline: Select picks the whole contour, Points the segment's two ends
      const near = contours.length ? nearestSegment(contours, L.gx, L.gy) : null;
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
      drag.current = { kind: 'marquee', start: L, add: e.shiftKey, prev: pointSel };
      setMarquee({ x0: L.sx, y0: L.sy, x1: L.sx, y1: L.sy });
      return;
    }
    if (tool === 'pen') { penDown(e, L); return; }
    if (tool === 'rect' || tool === 'ellipse' || tool === 'polygon') { drag.current = { kind: 'shape', a: snapPoint(L.gx, L.gy) }; setShape({ kind: tool, a: drag.current.a, b: drag.current.a }); return; }
    if (tool === 'rotate' || tool === 'scale') {
      const keys = pointSel.size ? pointSel : allKeys(contours);
      const b = boundsOfKeys(contours, keys);
      if (!b) return;
      drag.current = { kind: tool === 'rotate' ? 'turn' : 'scale', start: L, base: contours, keys, box: b };
      return;
    }
    if (tool === 'brush') { drag.current = { kind: 'brush', pts: [{ x: L.gx, y: L.gy }] }; setStroke([{ x: L.gx, y: L.gy }]); return; }
    if (tool === 'knife' || tool === 'measure') { const a = { x: L.gx, y: L.gy }; drag.current = { kind: tool, a }; setLine({ a, b: a }); return; }
    if (tool === 'pencil' || tool === 'eraser') { drag.current = { kind: tool, pts: [{ x: L.gx, y: L.gy }] }; setStroke([{ x: L.gx, y: L.gy }]); return; }
    if (tool === 'rapid') {
      const pt = snapPoint(L.gx, L.gy);
      if (rapid?.length >= 3 && Math.hypot(rapid[0].x - pt.x, rapid[0].y - pt.y) * s < 9) { closeRapid(rapid); return; }
      setRapid([...(rapid || []), { x: pt.x, y: pt.y, smooth: e.altKey || e.shiftKey }]);
      return;
    }
    if (tool === 'warp' && warpBox) {
      const nodes = meshNodes(warpBox);
      const ni = nodes.findIndex(n => Math.hypot(n.x - L.gx, n.y - L.gy) * s < 9);
      if (ni >= 0) { drag.current = { kind: 'warp', ni, nodes, start: L, base: contours }; setWarpNodes(nodes); }
    }
  };

  const startPan = (e) => {
    svgRef.current.setPointerCapture?.(e.pointerId);
    drag.current = { kind: 'pan', x: e.clientX, y: e.clientY, v: view };
  };

  const onMove = (e) => {
    const L = local(e);
    onStatus?.({ x: r(L.gx), y: r(L.gy) });
    setCursorAt({ sx: L.sx, sy: L.sy });
    const d = drag.current;
    if (!d) { if (tool === 'select' && selBox) { const h = boxHit(L.sx, L.sy); if (h !== hoverBox) setHoverBox(h); } else if (hoverBox) setHoverBox(null); return; }
    if (d.kind === 'guide') {
      const gone = d.axis === 'y' ? L.sy < 18 : L.sx < 18;
      setGuideDraft({ ...d, v: d.axis === 'y' ? r(snap ? snapPoint(L.gx, L.gy).y : L.gy) : r(snap ? snapPoint(L.gx, L.gy).x : L.gx), gone });
      return;
    }
    if (d.kind === 'anchor') { const sp = snapPoint(L.gx, L.gy); setAnchorDraft({ ...d.an, x: r(sp.x), y: r(sp.y) }); return; }
    if (d.kind === 'image') {
      const b = d.base;
      setImgDraft(d.corner ? resizeImage(b, d.corner, L.gx, L.gy) : { ...b, x: r(b.x + L.gx - d.start.gx), y: r(b.y + L.gy - d.start.gy) });
      return;
    }
    if (d.kind === 'resize') { setDraft(scaleByHandle(d.base, d.keys, d.box, d.handle, L.gx, L.gy, { fromCentre: e.altKey, keepRatio: e.shiftKey }).contours); return; }
    if (d.kind === 'turn') {
      const cx = (d.box.xMin + d.box.xMax) / 2; const cy = (d.box.yMin + d.box.yMax) / 2;
      const res = rotateByDrag(d.base, d.keys, cx, cy, { x: d.start.gx, y: d.start.gy }, { x: L.gx, y: L.gy }, { step: e.shiftKey ? 15 : 0 });
      d.deg = res.deg; setDraft(res.contours); return;
    }
    if (d.kind === 'scale') {
      const cx = (d.box.xMin + d.box.xMax) / 2; const cy = (d.box.yMin + d.box.yMax) / 2;
      const fx = Math.abs(d.start.gx - cx) > 2 ? (L.gx - cx) / (d.start.gx - cx) : 1;
      const fy = Math.abs(d.start.gy - cy) > 2 ? (L.gy - cy) / (d.start.gy - cy) : 1;
      const k = Math.hypot(L.gx - cx, L.gy - cy) / Math.max(1, Math.hypot(d.start.gx - cx, d.start.gy - cy));
      const [sx, sy] = e.shiftKey ? [k, k] : [fx, fy];
      setDraft(transformPoints(d.base, d.keys, makeMatrix({ sx, sy, ox: cx, oy: cy }))); return;
    }
    if (d.kind === 'brush') { d.pts.push({ x: L.gx, y: L.gy }); setStroke([...d.pts]); return; }
    if (d.kind === 'pan') { setView({ ...d.v, ox: d.v.ox + e.clientX - d.x, oy: d.v.oy + e.clientY - d.y }); return; }
    if (d.kind === 'space') { setSpaceDraft({ gid: d.gid, side: d.side, d: r((d.side === 'l' ? -1 : 1) * (L.wx - d.x0)) }); return; }
    if (d.kind === 'kern') { setKernDraft({ idx: d.idx, d: r(L.wx - d.x0) }); return; }
    if (d.kind === 'points') {
      let dx = L.gx - d.start.gx; let dy = L.gy - d.start.gy;
      if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
      if (d.anchor) { const sp = snapPoint(d.anchor.x + dx, d.anchor.y + dy, d.keys); dx = sp.x - d.anchor.x; dy = sp.y - d.anchor.y; }
      setDraft(keepSmooth(movePoints(d.base, d.keys, dx, dy), d.keys));
      return;
    }
    if (d.kind === 'marquee') { setMarquee(m => ({ ...m, x1: L.sx, y1: L.sy })); return; }
    if (d.kind === 'shape' && shape?.kind === 'polygon') { setShape(sh => ({ ...sh, b: { x: L.gx, y: L.gy }, upright: e.shiftKey })); return; }
    if (d.kind === 'shape') {
      let b = snapPoint(L.gx, L.gy);
      if (e.shiftKey) { const w = Math.max(Math.abs(b.x - d.a.x), Math.abs(b.y - d.a.y)); b = { x: d.a.x + Math.sign(b.x - d.a.x || 1) * w, y: d.a.y + Math.sign(b.y - d.a.y || 1) * w }; }
      const a = e.altKey ? { x: 2 * d.a.x - b.x, y: 2 * d.a.y - b.y } : d.a;
      setShape(sh => ({ ...sh, a, b }));
      return;
    }
    if (d.kind === 'knife' || d.kind === 'measure') {
      let b = { x: L.gx, y: L.gy };
      if (e.shiftKey) { const dx = b.x - d.a.x; const dy = b.y - d.a.y; const ang = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4); const len = Math.hypot(dx, dy); b = { x: d.a.x + Math.cos(ang) * len, y: d.a.y + Math.sin(ang) * len }; }
      setLine({ a: d.a, b });
      return;
    }
    if (d.kind === 'pencil' || d.kind === 'eraser') { d.pts.push({ x: L.gx, y: L.gy }); setStroke([...d.pts]); return; }
    if (d.kind === 'warp') {
      const nodes = d.nodes.map((n, i) => (i === d.ni ? { x: r(n.x + L.gx - d.start.gx), y: r(n.y + L.gy - d.start.gy) } : n));
      setWarpNodes(nodes);
      setDraft(meshWarp(d.base, pointSel.size ? pointSel : null, warpBox, nodes));
      return;
    }
    if (d.kind === 'pen') {
      const h = { x: r(L.gx), y: r(L.gy) };
      d.handle = h;
      const c = d.base[d.ci].slice();
      const node = c[d.at];
      // the incoming handle mirrors the outgoing one
      if (d.inIndex !== null) c[d.inIndex] = { ...c[d.inIndex], x: r(2 * node.x - h.x), y: r(2 * node.y - h.y) };
      c[d.at] = { ...node, smooth: true };
      const next = d.base.slice(); next[d.ci] = c;
      setDraft(next);
      setPen(p => ({ ...p, handle: h }));
    }
  };

  const onUp = (e) => {
    const d = drag.current;
    drag.current = null;
    setSnapGuide(null);
    if (!d) return;
    if (d.kind === 'space') {
      const sd = spaceDraft; setSpaceDraft(null);
      if (sd && sd.d) {
        const gl = project.glyphs[sd.gid]; const b = glyphBounds(project, sd.gid);
        const lsb = b ? r(b.xMin) : 0; const rsb = b ? r(gl.advance - b.xMax) : gl.advance;
        if (!b) apply((p) => setSpacing(p, sd.gid, { advance: Math.max(0, gl.advance + sd.d) }), `Width of ${gl.name}`);
        else if (sd.side === 'l') apply((p) => setSpacing(p, sd.gid, { lsb: lsb + sd.d, rsb }), `Left side of ${gl.name}`);
        else if (sd.side === 'r') apply((p) => setSpacing(p, sd.gid, { lsb, rsb: rsb + sd.d }), `Right side of ${gl.name}`);
        else apply((p) => setSpacing(p, sd.gid, { lsb: lsb + sd.d, rsb: rsb - sd.d }), `Moved ${gl.name} in its width`);
      }
      return;
    }
    if (d.kind === 'kern') {
      const kd = kernDraft; setKernDraft(null);
      if (kd && kd.d) kernPair(kd.idx, (v) => v + kd.d, e.altKey);
      return;
    }
    if (d.kind === 'points') { if (draft) commitOutline(draft, pointSel.size === 1 ? 'Moved a point' : 'Moved points'); return; }
    if (d.kind === 'guide') {
      const gd = guideDraft; setGuideDraft(null);
      if (!gd || (gd.v === undefined && !gd.gone)) return;
      const list = gd.list === 'glyph' ? glyphGuides : fontGuides;
      const next = gd.gone ? list.filter((_, i) => i !== gd.i) : list.map((x, i) => (i === gd.i ? { ...x, [gd.axis]: gd.v } : x));
      const label = gd.gone ? 'Removed a guide' : 'Moved a guide';
      if (gd.list === 'glyph') apply((p) => setMeta(p, [current], { guides: next }), label);
      else apply((p) => setSource(p, { settings: { ...(sourceOf(p).settings || {}), guides: next } }), label);
      return;
    }
    if (d.kind === 'anchor') {
      const ad = anchorDraft; setAnchorDraft(null);
      if (ad && (ad.x !== d.an.x || ad.y !== d.an.y)) apply((p) => setAnchors(p, ad.id, ad.role, [[g.name, [ad.x, ad.y]]]), `Moved the ${ad.name} anchor`);
      return;
    }
    if (d.kind === 'image') {
      const im = imgDraft; setImgDraft(null);
      if (im && (im.x !== d.base.x || im.y !== d.base.y || im.w !== d.base.w)) apply((p) => setMeta(p, [current], { image: im }), d.corner ? 'Resized the picture' : 'Moved the picture');
      return;
    }
    if (d.kind === 'resize' || d.kind === 'scale') { if (draft) commitOutline(draft, 'Resized the selection'); return; }
    if (d.kind === 'turn') { if (draft) commitOutline(draft, d.deg ? `Turned by ${Math.round(d.deg)}°` : 'Turned the selection'); return; }
    if (d.kind === 'brush') {
      setStroke(null);
      if (d.pts.length < 2) return;
      const width = tab.brush ?? Math.round(project.upm * 0.08);
      loadPathOps().then(() => {
        const band = strokePolyline(d.pts, width, { cap: tab.brushCap || 'round' });
        if (band.length) commitOutline([...g.contours, ...band], 'Painted with the brush');
      }).catch(() => toast.error('The shape tools could not load.'));
      return;
    }
    if (d.kind === 'marquee') {
      const m = marquee; setMarquee(null);
      if (!m || !act) return;
      const [x0, x1] = [Math.min(m.x0, m.x1), Math.max(m.x0, m.x1)]; const [y0, y1] = [Math.min(m.y0, m.y1), Math.max(m.y0, m.y1)];
      if (x1 - x0 < 3 && y1 - y0 < 3) { if (!d.add) setPointSel(new Set()); return; }
      const sel = new Set(d.add ? d.prev : []);
      contours.forEach((c, ci) => c.forEach((p, pi) => { const X = SX(act.ox + p.x); const Y = SY(act.by + p.y); if (X >= x0 && X <= x1 && Y >= y0 && Y <= y1) sel.add(keyOf(ci, pi)); }));
      setPointSel(sel);
      return;
    }
    if (d.kind === 'shape') {
      const sh = shape; setShape(null);
      if (!sh || (sh.kind === 'polygon' ? Math.hypot(sh.b.x - sh.a.x, sh.b.y - sh.a.y) < 3 : Math.abs(sh.b.x - sh.a.x) < 2 || Math.abs(sh.b.y - sh.a.y) < 2)) return;
      const c = shapeContour(sh);
      const next = [...g.contours, c];
      setPointSel(new Set(c.map((_, pi) => keyOf(next.length - 1, pi))));
      commitOutline(next, sh.kind === 'rect' ? 'Drew a rectangle' : sh.kind === 'polygon' ? 'Drew a polygon' : 'Drew an ellipse');
      return;
    }
    if (d.kind === 'knife') {
      const ln = line; setLine(null);
      if (!ln) return;
      loadPathOps().then(() => {
        const next = knifeCut(g.contours, ln.a, ln.b);
        if (next === g.contours) toast('The line doesn’t cross the outline.', { id: 'knife' });
        else { setPointSel(new Set()); commitOutline(next, 'Cut with the knife'); }
      }).catch(() => toast.error('The shape tools could not load.'));
      return;
    }
    if (d.kind === 'measure') return; // the line stays until the next click
    if (d.kind === 'pencil') {
      setStroke(null);
      const c = fitFreehand(d.pts.map(p => ({ x: p.x, y: p.y })), { tolerance: Math.max(2, (tab.pencilTol ?? 4) / s) });
      if (c) commitOutline([...g.contours, c], 'Drew with the pencil');
      return;
    }
    if (d.kind === 'pen') { if (draft) commitOutline(draft, 'Drew with the pen'); }
    if (d.kind === 'warp') { setWarpNodes(null); if (draft) commitOutline(draft, 'Bent with the mesh'); }
    if (d.kind === 'eraser') {
      setStroke(null);
      const width = Math.max(4, tab.eraser || 40);
      loadPathOps().then(() => {
        const next = eraseAlong(g.contours, d.pts, width);
        if (next !== g.contours) { setPointSel(new Set()); commitOutline(next, 'Erased'); }
      }).catch(() => toast.error('The shape tools could not load.'));
    }
  };
  const closeRapid = (pts) => {
    setRapid(null);
    const c = pts && rapidContour(pts);
    if (c) commitOutline([...g.contours, c], 'Drew with the rapid pen');
  };

  // Pen: click for a corner, drag for a smooth point, click the first point to close
  const penDown = (e, L) => {
    const pt = snapPoint(L.gx, L.gy);
    const P = { x: r(pt.x), y: r(pt.y), on: true };
    let cs = g.contours;
    if (pen && cs[pen.ci]) {
      const c = cs[pen.ci];
      const first = c[0];
      if (c.length > 1 && Math.hypot(SX(act.ox + first.x) - L.sx, SY(act.by + first.y) - L.sy) <= HIT) {
        // close: the last handle curves into the first point
        if (pen.handle) {
          const nc = [...c, { x: pen.handle.x, y: pen.handle.y, on: false, cubic: true }, { x: first.x, y: first.y, on: false, cubic: true }];
          const next = cs.slice(); next[pen.ci] = nc;
          commitOutline(next, 'Closed the contour');
        }
        setPen(null);
        setPointSel(new Set([keyOf(pen.ci, 0)]));
        return;
      }
      const add = pen.handle ? [{ x: pen.handle.x, y: pen.handle.y, on: false, cubic: true }, { x: P.x, y: P.y, on: false, cubic: true }, P] : [P];
      const nc = [...c, ...add];
      const next = cs.slice(); next[pen.ci] = nc;
      setDraft(next);
      setPen({ ci: pen.ci, handle: null });
      setPointSel(new Set([keyOf(pen.ci, nc.length - 1)]));
      drag.current = { kind: 'pen', ci: pen.ci, at: nc.length - 1, inIndex: pen.handle ? nc.length - 2 : null, base: next };
      return;
    }
    cs = [...cs, [P]];
    const ci = cs.length - 1;
    setDraft(cs);
    setPen({ ci, handle: null });
    setPointSel(new Set([keyOf(ci, 0)]));
    drag.current = { kind: 'pen', ci, at: 0, inIndex: null, base: cs };
  };
  // leaving the pen: contours of one or two points go
  const endPen = useCallback(() => {
    if (!pen) return;
    const c = g?.contours[pen.ci];
    if (c && c.length < 3) apply((p) => setOutline(p, current, { contours: p.glyphs[current].contours.filter((_, i) => i !== pen.ci) }), 'Removed an unfinished contour');
    setPen(null);
  }, [pen, g, apply, current]);
  useEffect(() => { if (tool !== 'pen') endPen(); }, [tool]); // eslint-disable-line react-hooks/exhaustive-deps

  const onDouble = (e) => {
    if (mode !== 'draw' || !g || !['select', 'points'].includes(tool)) return;
    const L = local(e);
    const key = pointAt(L.sx, L.sy);
    if (key) {
      // a double click on a point switches it between corner and smooth
      const [ci, pi] = parseKey(key);
      const p = g.contours[ci][pi];
      if (!p.on) return;
      const next = g.contours.map((c, i) => (i !== ci ? c : c.map((q, j) => (j === pi ? (q.smooth ? { ...q, smooth: undefined } : { ...q, smooth: true }) : q))));
      commitOutline(next, p.smooth ? 'Made a corner' : 'Made a smooth point');
      return;
    }
    const near = contours.length ? nearestSegment(contours, L.gx, L.gy) : null;
    if (near && near.dist * s <= HIT) {
      // double click on a segment adds a point there
      const res = insertPoint(g.contours, near.ci, near.seg, near.t);
      setPointSel(new Set([res.key]));
      commitOutline(res.contours, 'Added a point');
    }
  };

  const selectItem = (i) => {
    const it = layout[i];
    if (!it) return;
    setTab({ activeIdx: i });
    if (it.gid !== current) { setCurrent(it.gid); setPointSel(new Set()); }
  };
  // The pair as the font stores it: in reading order, so in right-to-left text (clusters going
  // down from left to right) the glyph on the right comes first
  const pairAt = (idx) => {
    const a = layout[idx - 1]; const b = layout[idx];
    const rtl = a.cluster !== undefined && b.cluster !== undefined && a.cluster > b.cluster;
    return rtl ? [project.glyphs[b.gid], project.glyphs[a.gid]] : [project.glyphs[a.gid], project.glyphs[b.gid]];
  };
  const kernPair = (idx, fn, exception = false) => {
    const [L, R] = pairAt(idx);
    apply((p) => setKern(p, L.name, R.name, r(fn(kernFor(p, L.name, R.name).value)), { exception }), `Kerned ${L.name} ${R.name}`);
  };

  // ---------------------------------------------------------------------------
  // Keys on the canvas: nudge, Tab through the line, Space to pan, modes
  // ---------------------------------------------------------------------------
  const [spaceHeld, setSpaceHeld] = useState(false);
  useEffect(() => {
    if (!active) return undefined;
    const down = (e) => {
      const t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      if (e.key === ' ' && !e.repeat) { e.preventDefault(); setSpaceHeld(true); return; }
      if (!e.ctrlKey && !e.metaKey && !e.altKey && ['1', '2', '3'].includes(e.key)) { e.preventDefault(); setTab({ mode: MODES[+e.key - 1].id }); return; }
      if (e.key === 'Tab') {
        e.preventDefault();
        const n = layout.length; if (!n) return;
        const at = activeIdx < 0 ? 0 : (activeIdx + (e.shiftKey ? -1 : 1) + n) % n;
        selectItem(at);
        return;
      }
      if (e.key === 'Escape') { if (rapid) { setRapid(null); return; } if (pen) { endPen(); return; } if (line) { setLine(null); return; } setPointSel(new Set()); return; }
      if (e.key === 'Enter' && rapid) { e.preventDefault(); closeRapid(rapid); return; }
      const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
      if (!arrows || !g) return;
      e.preventDefault();
      const step = e.shiftKey ? 10 : 1;
      if (mode === 'kern') {
        if (activeIdx <= 0 || arrows[0] === 0 || layout[activeIdx - 1].line !== layout[activeIdx].line) return;
        kernPair(activeIdx, v => v + arrows[0] * (e.ctrlKey || e.metaKey ? 100 : step), e.altKey);
        return;
      }
      if (mode === 'space') {
        if (arrows[0] === 0) return;
        const b = glyphBounds(project, current); const lsb = b ? r(b.xMin) : 0; const rsb = b ? r(g.advance - b.xMax) : g.advance;
        const dd = arrows[0] * step;
        if (!b) apply((p) => setSpacing(p, current, { advance: Math.max(0, g.advance + dd) }), `Width of ${g.name}`);
        else if (e.ctrlKey || e.metaKey) apply((p) => setSpacing(p, current, { lsb: lsb + dd, rsb }), `Left side of ${g.name}`);
        else if (e.altKey) apply((p) => setSpacing(p, current, { lsb, rsb: rsb + dd }), `Right side of ${g.name}`);
        else apply((p) => setSpacing(p, current, { lsb: lsb + dd, rsb: rsb - dd }), `Moved ${g.name} in its width`);
        return;
      }
      if (!pointSel.size) return;
      const k = e.ctrlKey || e.metaKey ? 100 : step;
      const keys = movingSet(g.contours, pointSel);
      apply((p) => setOutline(p, current, { contours: keepSmooth(movePoints(p.glyphs[current].contours, keys, arrows[0] * k, arrows[1] * k), keys) }), 'Nudged points');
    };
    const up = (e) => { if (e.key === ' ') setSpaceHeld(false); };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); };
  });

  // ---------------------------------------------------------------------------
  // Drawing
  // ---------------------------------------------------------------------------
  const fill = display.fill !== false;
  const curPath = useMemo(() => {
    if (!g) return '';
    if (g.components?.length) return contoursToPath(resolveContours(project, current), 1);
    return contoursToPath(contours, 1);
  }, [g, contours, project, current]);
  const handleLines = [];
  const pointMarks = [];
  if (act && mode === 'draw' && display.points !== false && !g?.components?.length) {
    contours.forEach((c, ci) => {
      const n = c.length;
      c.forEach((p, pi) => {
        const X = SX(act.ox + p.x); const Y = SY(act.by + p.y);
        if (!p.on) {
          [-1, 1].forEach((dd) => { const q = c[(pi + dd + n) % n]; if (q.on) handleLines.push(<line key={`h${ci}:${pi}:${dd}`} x1={X} y1={Y} x2={SX(act.ox + q.x)} y2={SY(act.by + q.y)} className="stroke-gray-400 dark:stroke-gray-500" strokeWidth={1} />); });
        }
        const key = keyOf(ci, pi);
        const on = pointSel.has(key);
        const cls = on ? 'fill-brand-600 stroke-brand-600 dark:fill-brand-300 dark:stroke-brand-300' : 'fill-white stroke-gray-700 dark:fill-gray-950 dark:stroke-gray-200';
        if (!p.on) pointMarks.push(<circle key={key} cx={X} cy={Y} r={3} className={cls} strokeWidth={1.2} />);
        else if (p.smooth) pointMarks.push(<circle key={key} cx={X} cy={Y} r={4.2} className={cls} strokeWidth={1.4} />);
        else pointMarks.push(<rect key={key} x={X - 3.8} y={Y - 3.8} width={7.6} height={7.6} className={cls} strokeWidth={1.4} />);
        if (pi === c.findIndex(q => q.on)) pointMarks.push(<circle key={`s${ci}`} cx={X} cy={Y} r={7.5} fill="none" className="stroke-brand-500/70" strokeWidth={1.2} />);
      });
    });
  }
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
        <g key={`k${i}`} transform={`translate(${SX(it.x)},${SY(it.by + frame.bottom) + 14})`}>
          <rect x={-16} y={-9} width={32} height={18} rx={4} className={v < 0 ? 'fill-brand-600' : v > 0 ? 'fill-amber-500' : 'fill-gray-300 dark:fill-gray-700'} />
          <text textAnchor="middle" y={4} className="fill-white text-[10px] font-semibold tabular-nums">{v}</text>
        </g>,
      );
    });
  }
  const measure = line && tool === 'measure' && act ? (() => {
    const dx = line.b.x - line.a.x; const dy = line.b.y - line.a.y;
    const hits = lineHits(g?.components?.length ? resolveContours(project, current) : contours, line.a, line.b);
    return { len: Math.hypot(dx, dy), ang: Math.atan2(dy, dx) * 180 / Math.PI, hits };
  })() : null;

  const BOX_CURSORS = { n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize', ne: 'nesw-resize', sw: 'nesw-resize', nw: 'nwse-resize', se: 'nwse-resize', rotate: 'alias' };
  const cursor = hoverBox && !spaceHeld && tool === 'select' ? BOX_CURSORS[hoverBox] : tool === 'image' && mode === 'draw' && !spaceHeld ? (img && !img.locked ? 'move' : 'copy') : ['brush', 'polygon', 'anchor', 'rotate', 'scale'].includes(tool) && mode === 'draw' && !spaceHeld ? 'crosshair' : spaceHeld || tool === 'hand' ? (drag.current?.kind === 'pan' ? 'grabbing' : 'grab') : mode === 'space' ? 'ew-resize' : mode === 'kern' ? 'col-resize' : tool === 'pen' || tool === 'rect' || tool === 'ellipse' || tool === 'knife' || tool === 'measure' || tool === 'pencil' ? 'crosshair' : tool === 'zoom' ? 'zoom-in' : 'default';

  return (
    <div className="h-full flex flex-col min-h-0">
      {/* the text line */}
      <div className="flex flex-wrap items-center gap-1.5 px-2 py-1.5 border-b border-gray-200 dark:border-gray-800">
        <div className="flex bg-gray-100 dark:bg-gray-800 p-0.5 rounded-lg" role="tablist" aria-label="Mode">
          {MODES.map(m => (
            <button key={m.id} type="button" role="tab" aria-selected={mode === m.id} title={`${tr(m.label)} (${m.key})`} onClick={() => setTab({ mode: m.id })}
              className={cn('px-2.5 py-1 rounded-md text-xs font-medium', mode === m.id ? 'bg-white dark:bg-gray-950 text-brand-700 dark:text-brand-300 shadow-sm' : 'text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200')}>{tr(m.label)}</button>
          ))}
        </div>
        <Type size={14} className="text-gray-400 ml-1 hidden sm:block" />
        <input
          value={textDraft} onChange={(e) => setTextDraft(e.target.value)} aria-label="Text to edit in"
          onBlur={() => { if (textDraft !== tab.text) { setTab({ text: textDraft, activeIdx: undefined }); apply(p => pushTextHistory(p, textDraft), 'Remembered the text', { record: false }); } }}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); } if (e.key === 'Escape') { setTextDraft(tab.text || ''); e.currentTarget.blur(); } }}
          placeholder="Type text; /name for a glyph, /? for the current one"
          className={cn(fieldCls, 'flex-1 min-w-[10rem] font-normal text-sm')}
        />
        <select aria-label="Text presets" value="" onChange={(e) => { if (e.target.value) { const t = e.target.value; setTab({ text: t, activeIdx: undefined }); } }} className={cn(fieldCls, 'w-32')}>
          <option value="">Presets…</option>
          {TEXT_PRESETS.map(pr => <option key={pr.label} value={pr.text}>{pr.label}</option>)}
          {(sourceOf(project).textHistory || []).slice(0, 8).map(t => <option key={`h:${t}`} value={t}>Recent: {t.slice(0, 30)}</option>)}
        </select>
        {tool === 'eraser' && mode === 'draw' && (
          <label className="flex items-center gap-1 text-[11px] text-gray-500">Eraser
            <input type="number" min={4} max={400} value={tab.eraser || 40} onChange={(e) => setTab({ eraser: Math.max(4, Math.min(400, Number(e.target.value) || 40)) })} aria-label="Eraser width" className={cn(fieldCls, 'w-16')} />
          </label>
        )}
        {tool === 'rapid' && mode === 'draw' && <span className="hidden 2xl:inline text-[11px] text-gray-500">Click corners, Alt-click smooth points; click the first point or press Enter to close</span>}
        {tool === 'warp' && mode === 'draw' && <span className="hidden 2xl:inline text-[11px] text-gray-500">Drag the mesh nodes; select points first to bend only them</span>}
        <input value={tab.features || ''} onChange={(e) => setTab({ features: e.target.value })} placeholder="Features: ss01 -liga" aria-label="OpenType features" className={cn(fieldCls, 'w-36 hidden md:block')} />
        <button type="button" title="Previous glyph in the line (Shift+Tab)" aria-label="Previous glyph" onClick={() => layout.length && selectItem((Math.max(0, activeIdx) - 1 + layout.length) % layout.length)} className="p-1.5 rounded-md text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800"><ChevronLeft size={16} /></button>
        <button type="button" title="Next glyph in the line (Tab)" aria-label="Next glyph" onClick={() => layout.length && selectItem((activeIdx + 1) % layout.length)} className="p-1.5 rounded-md text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800"><ChevronRight size={16} /></button>
        <button type="button" title="Fit the text in the window (Ctrl+0)" aria-label="Fit" onClick={() => setTab({ view: null })} className="p-1.5 rounded-md text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800"><Maximize size={15} /></button>
        <button type="button" title={tr('Vertical text beside the line (Chinese, Japanese, Korean, Mongolian)')} aria-label={tr('Vertical text')} aria-pressed={!!tab.vertical} onClick={() => setTab({ vertical: !tab.vertical })} className={cn('p-1.5 rounded-md hover:bg-gray-100 dark:hover:bg-gray-800', tab.vertical ? 'text-brand-700 dark:text-brand-300 bg-brand-50 dark:bg-brand-900/30' : 'text-gray-500')}><ArrowDownToLine size={15} /></button>
      </div>

      {mode === 'draw' && g && (
        <ControlBar tool={tool} tab={tab} setTab={setTab} project={project} g={g} contours={g.contours} pointSel={pointSel} setPointSel={setPointSel}
          onEdit={editFromBar} onGlyphPatch={patchGlyph} display={display} onDisplay={onDisplay || (() => {})} onPlaceImage={onPlaceImage} onTrace={onTrace} tracing={tracing} />
      )}
      <div className="flex-1 min-h-0 flex">
      <div ref={wrapRef} className="relative flex-1 min-w-0 bg-white dark:bg-gray-950 overflow-hidden select-none touch-none"
        onDragOver={(e) => { if (mode === 'draw' && g && [...(e.dataTransfer?.items || [])].some(it => it.kind === 'file')) { e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'copy'; } }}
        onDrop={(e) => { const f = [...(e.dataTransfer?.files || [])].find(x => /^image\//.test(x.type)); if (f && mode === 'draw' && g) { e.preventDefault(); e.stopPropagation(); onImageFile?.(f); } }}
        onPointerLeave={() => setCursorAt(null)}>
        <svg
          ref={svgRef} width={size.w} height={size.h} className="block" style={{ cursor }}
          onPointerDown={(e) => { if (spaceHeld) { e.spaceHand = true; } onDown(e); }} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onDoubleClick={onDouble}
          onContextMenu={(e) => e.preventDefault()}
        >
          {/* metric lines across each text line */}
          {display.metrics !== false && Array.from({ length: baseLayout.lines }, (_, li) => lines.map(ln => (
            <g key={`m${li}:${ln.label}`}>
              <line x1={0} x2={size.w} y1={SY(-li * lineGap + ln.y)} y2={SY(-li * lineGap + ln.y)} className={ln.headline ? 'stroke-amber-400/70' : ln.strong ? 'stroke-gray-300 dark:stroke-gray-700' : 'stroke-gray-200 dark:stroke-gray-800'} strokeWidth={1} strokeDasharray={ln.strong || ln.headline ? undefined : '4 4'} />
              {li === 0 && <text x={mode === 'draw' && display.rulers !== false ? 24 : 6} y={SY(ln.y) - 3} className="fill-gray-400 dark:fill-gray-600 text-[10px]">{ln.label} {ln.y}</text>}
            </g>
          )))}
          {/* the picture to trace, under everything */}
          {act && img && mode === 'draw' && (
            <g>
              <image href={img.src} x={SX(act.ox + img.x)} y={SY(act.by + img.y)} width={img.w * s} height={img.h * s} opacity={img.opacity ?? 0.5} preserveAspectRatio="none" />
              {tool === 'image' && (
                <g>
                  <rect x={SX(act.ox + img.x)} y={SY(act.by + img.y)} width={img.w * s} height={img.h * s} fill="none" className={img.locked ? 'stroke-gray-400' : 'stroke-cyan-500'} strokeWidth={1} strokeDasharray="5 3" />
                  {!img.locked && [[img.x, img.y], [img.x + img.w, img.y], [img.x, img.y - img.h], [img.x + img.w, img.y - img.h]].map(([x, y], k) => <rect key={k} x={SX(act.ox + x) - 4} y={SY(act.by + y) - 4} width={8} height={8} className="fill-white stroke-cyan-600" strokeWidth={1.5} />)}
                </g>
              )}
            </g>
          )}
          {act && mode === 'draw' && display.grid && (
            <g transform={tf(act)} className="stroke-gray-200 dark:stroke-gray-800">
              {gridLines({ x: 0, y: frame.bottom, w: Math.max(g?.advance || 0, 10), h: frame.top - frame.bottom }, tab.gridStep || Math.max(5, Math.round(project.upm / 20))).map((l, k) => <line key={k} x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} strokeWidth={1} vectorEffect="non-scaling-stroke" />)}
            </g>
          )}
          {/* guides: the glyph's own (cyan) and the font's upright ones */}
          {act && mode === 'draw' && (
            <g>
              {glyphGuides.map((gd, i) => {
                const v = guideDraft && guideDraft.list === 'glyph' && guideDraft.i === i && guideDraft.v !== undefined ? guideDraft.v : null;
                const gone = guideDraft && guideDraft.list === 'glyph' && guideDraft.i === i && guideDraft.gone;
                if (Number.isFinite(gd.y)) { const y = SY(act.by + (v ?? gd.y)); return <g key={`gg${i}`} opacity={gone ? 0.3 : 1}><line x1={0} x2={size.w} y1={y} y2={y} className="stroke-cyan-500" strokeWidth={1} /><text x={size.w - 6} y={y - 3} textAnchor="end" className="fill-cyan-600 text-[10px] tabular-nums">{gd.name || ''} {v ?? gd.y}</text></g>; }
                if (Number.isFinite(gd.x)) { const x = SX(act.ox + (v ?? gd.x)); return <g key={`gg${i}`} opacity={gone ? 0.3 : 1}><line y1={0} y2={size.h} x1={x} x2={x} className="stroke-cyan-500" strokeWidth={1} /><text x={x + 3} y={size.h - 6} className="fill-cyan-600 text-[10px] tabular-nums">{gd.name || ''} {v ?? gd.x}</text></g>; }
                return null;
              })}
              {fontGuides.map((gd, i) => {
                if (!Number.isFinite(gd?.x)) return null;
                const v = guideDraft && guideDraft.list === 'font' && guideDraft.i === i && guideDraft.v !== undefined ? guideDraft.v : gd.x;
                const x = SX(act.ox + v);
                return <g key={`fg${i}`}><line y1={0} y2={size.h} x1={x} x2={x} className="stroke-violet-400" strokeWidth={1} strokeDasharray="6 3" /><text x={x + 3} y={size.h - 18} className="fill-violet-500 text-[10px] tabular-nums">{gd.label || 'Guide'} {v}</text></g>;
              })}
              {guideDraft && guideDraft.list === 'font' && guideDraft.axis === 'y' && guideDraft.v !== undefined && <line x1={0} x2={size.w} y1={SY(act.by + guideDraft.v)} y2={SY(act.by + guideDraft.v)} className="stroke-violet-500" strokeWidth={1} opacity={guideDraft.gone ? 0.3 : 1} />}
            </g>
          )}
          {/* the current glyph's width */}
          {act && (
            <g>
              <rect x={SX(act.x)} y={SY(act.by + frame.top)} width={act.advance * s} height={(frame.top - frame.bottom) * s} className="fill-brand-500/[0.04] dark:fill-brand-400/[0.06]" />
              <line x1={SX(act.x)} x2={SX(act.x)} y1={SY(act.by + frame.top)} y2={SY(act.by + frame.bottom)} className="stroke-brand-400/70" strokeWidth={1} />
              <line x1={SX(act.x + act.advance)} x2={SX(act.x + act.advance)} y1={SY(act.by + frame.top)} y2={SY(act.by + frame.bottom)} className="stroke-brand-400/70" strokeWidth={1} />
            </g>
          )}
          {/* the other glyphs */}
          {layout.map((it, i) => {
            if (i === activeIdx) return null;
            // a colour glyph shows its layers in their palette colours
            const colors = display.color !== false && colorDrawing(project, it.gid, { ids: names });
            if (colors) return <g key={`g${i}`} transform={tf(it)} className="text-gray-900 dark:text-gray-100">{colors.map((c, k) => <path key={k} d={glyphPath(project, c.gid)} style={{ fill: c.fill }} />)}</g>;
            return <path key={`g${i}`} d={glyphPath(project, it.gid)} transform={tf(it)} className={cn(mode === 'draw' ? 'fill-gray-800/80 dark:fill-gray-300/80' : 'fill-gray-900 dark:fill-gray-100', 'hover:fill-brand-700 dark:hover:fill-brand-300')} />;
          })}
          {/* spacing numbers */}
          {mode === 'space' && layout.map((it, i) => {
            const gl = project.glyphs[it.gid]; const b = glyphBounds(project, it.gid);
            const live = spaceDraft && spaceDraft.gid === it.gid ? spaceDraft : null;
            const lsb = b ? r(b.xMin) + (live && live.side !== 'r' ? live.d : 0) : '—';
            const rsb = b ? r(gl.advance - b.xMax) + (live ? (live.side === 'r' ? live.d : live.side === 'm' ? -live.d : 0) : 0) : '—';
            const y = SY(it.by + frame.bottom) + 30;
            return (
              <g key={`n${i}`} className={cn('text-[10px] tabular-nums', i === activeIdx ? 'fill-brand-700 dark:fill-brand-300 font-semibold' : 'fill-gray-500 dark:fill-gray-400')}>
                <text x={SX(it.x) + 3} y={y}>{lsb}</text>
                <text x={SX(it.x + it.advance) - 3} y={y} textAnchor="end">{rsb}</text>
                <text x={SX(it.x + it.advance / 2)} y={y + 13} textAnchor="middle" className="fill-gray-400">{it.advance}</text>
              </g>
            );
          })}
          {kernBadges}
          {/* the current glyph */}
          {act && g && (
            <g>
              {g.meta?.background && <path d={contoursToPath(g.meta.background, 1)} transform={tf(act)} className="fill-sky-400/20" />}
              {display.color !== false && (colorDrawing(project, current, { ids: names }) || []).map((c, k) => <path key={`c${k}`} d={glyphPath(project, c.gid)} transform={tf(act)} style={{ fill: c.fill }} className="text-gray-400" opacity={mode === 'draw' ? 0.35 : 1} />)}
              <path d={curPath} transform={tf(act)} className={fill || mode !== 'draw' ? 'fill-gray-900 dark:fill-gray-100' : 'fill-none'} fillOpacity={mode === 'draw' && fill ? 0.12 : 1} />
              {mode === 'draw' && <path d={curPath} transform={tf(act)} fill="none" className="stroke-gray-900 dark:stroke-gray-100" strokeWidth={1.3 / s} vectorEffect="non-scaling-stroke" />}
              {mode === 'draw' && display.comb && !g.components?.length && (() => {
                const comb = curvatureComb(contours, { scale: (tab.combScale || 1) * project.upm * 4 });
                return (
                  <g transform={tf(act)}>
                    {comb.teeth.map((tt, k) => <line key={k} x1={tt.x1} y1={tt.y1} x2={tt.x2} y2={tt.y2} className="stroke-rose-400/60" strokeWidth={1} vectorEffect="non-scaling-stroke" />)}
                    {comb.tips.map((run, k) => <polyline key={`t${k}`} points={run.map(q => `${q.x},${q.y}`).join(' ')} fill="none" className="stroke-rose-500" strokeWidth={1} vectorEffect="non-scaling-stroke" />)}
                  </g>
                );
              })()}
              {handleLines}
              {pointMarks}
              {mode === 'draw' && display.directions && directionMarks(contours).map((m, k) => (
                <path key={`dir${k}`} d="M-6,-4 L4,0 L-6,4 Z" transform={`translate(${SX(act.ox + m.x)},${SY(act.by + m.y)}) rotate(${-m.angle})`} className="fill-emerald-500" />
              ))}
              {mode === 'draw' && display.inflections && inflectionMarks(contours).map((m, k) => (
                <rect key={`inf${k}`} x={-3.5} y={-3.5} width={7} height={7} transform={`translate(${SX(act.ox + m.x)},${SY(act.by + m.y)}) rotate(45)`} className="fill-amber-400 stroke-amber-700" strokeWidth={1} />
              ))}
              {mode === 'draw' && glyphAnchors.map((a) => {
                const live = anchorDraft && anchorDraft.id === a.id && anchorDraft.role === a.role ? anchorDraft : a;
                const X = SX(act.ox + live.x); const Y = SY(act.by + live.y);
                return (
                  <g key={`an${a.id}${a.role}`}>
                    <path d={`M${X - 6},${Y} L${X},${Y - 6} L${X + 6},${Y} L${X},${Y + 6} Z`} className={a.role === 'marks' ? 'fill-violet-500/80 stroke-violet-800' : 'fill-red-500/80 stroke-red-800'} strokeWidth={1} />
                    <text x={X + 8} y={Y - 6} className="fill-red-700 dark:fill-red-400 text-[10px] font-medium">{a.role === 'marks' ? `_${a.name}` : a.name}</text>
                  </g>
                );
              })}
              {selBox && (() => {
                const X0 = SX(act.ox + selBox.xMin); const X1 = SX(act.ox + selBox.xMax); const Y0 = SY(act.by + selBox.yMax); const Y1 = SY(act.by + selBox.yMin);
                return (
                  <g>
                    <rect x={X0} y={Y0} width={X1 - X0} height={Y1 - Y0} fill="none" className="stroke-brand-500/70" strokeWidth={1} />
                    {boxHandles(selBox).map(([id, x, y]) => <rect key={id} x={SX(act.ox + x) - 3.5} y={SY(act.by + y) - 3.5} width={7} height={7} className="fill-white stroke-brand-600" strokeWidth={1.2} />)}
                    <text x={X1} y={Y1 + 13} textAnchor="end" className="fill-brand-700 dark:fill-brand-300 text-[10px] tabular-nums">{r(selBox.xMax - selBox.xMin)} × {r(selBox.yMax - selBox.yMin)}</text>
                  </g>
                );
              })()}
            </g>
          )}
          {snapGuide && act && (
            <g className="stroke-pink-500" strokeWidth={1}>
              {snapGuide.x !== null && <line x1={SX(act.ox + snapGuide.x)} x2={SX(act.ox + snapGuide.x)} y1={0} y2={size.h} />}
              {snapGuide.y !== null && <line y1={SY(act.by + snapGuide.y)} y2={SY(act.by + snapGuide.y)} x1={0} x2={size.w} />}
            </g>
          )}
          {shape && act && (() => { const c = shapeContour(shape); return <path d={contoursToPath([c], 1)} transform={tf(act)} className="fill-brand-500/20 stroke-brand-600" strokeWidth={1} vectorEffect="non-scaling-stroke" />; })()}
          {stroke && act && tool === 'brush' && <polyline points={stroke.map(p => `${SX(act.ox + p.x)},${SY(act.by + p.y)}`).join(' ')} fill="none" className="stroke-gray-900/60 dark:stroke-gray-100/60" strokeWidth={(tab.brush ?? Math.round(project.upm * 0.08)) * s} strokeLinecap={tab.brushCap === 'butt' ? 'butt' : tab.brushCap === 'square' ? 'square' : 'round'} strokeLinejoin="round" />}
          {stroke && act && tool !== 'brush' && (tool === 'eraser'
            ? <polyline points={stroke.map(p => `${SX(act.ox + p.x)},${SY(act.by + p.y)}`).join(' ')} fill="none" className="stroke-red-500/40" strokeWidth={Math.max(4, tab.eraser || 40) * s} strokeLinecap="round" strokeLinejoin="round" />
            : <polyline points={stroke.map(p => `${SX(act.ox + p.x)},${SY(act.by + p.y)}`).join(' ')} fill="none" className="stroke-brand-600" strokeWidth={2} />)}
          {rapid && act && (
            <g>
              <polyline points={rapid.map(p => `${SX(act.ox + p.x)},${SY(act.by + p.y)}`).join(' ')} fill="none" className="stroke-brand-600" strokeWidth={1.5} strokeDasharray="5 3" />
              {rapid.map((p, i) => (p.smooth ? <circle key={i} cx={SX(act.ox + p.x)} cy={SY(act.by + p.y)} r={4.5} className="fill-white stroke-brand-600" strokeWidth={1.5} />
                : <rect key={i} x={SX(act.ox + p.x) - 4} y={SY(act.by + p.y) - 4} width={8} height={8} className={i === 0 && rapid.length >= 3 ? 'fill-brand-600' : 'fill-white stroke-brand-600'} strokeWidth={1.5} />))}
            </g>
          )}
          {tool === 'warp' && warpBox && act && (() => {
            const nodes = warpNodes || meshNodes(warpBox);
            const P = (n) => [SX(act.ox + n.x), SY(act.by + n.y)];
            const lines = [];
            for (let j = 0; j < 3; j++) lines.push([nodes[j * 3], nodes[j * 3 + 1], nodes[j * 3 + 2]]);
            for (let i = 0; i < 3; i++) lines.push([nodes[i], nodes[3 + i], nodes[6 + i]]);
            return (
              <g>
                {lines.map((l, k) => <polyline key={k} points={l.map(n => P(n).join(',')).join(' ')} fill="none" className="stroke-violet-500" strokeWidth={1} />)}
                {nodes.map((n, k) => { const [x, y] = P(n); return <rect key={`n${k}`} x={x - 5} y={y - 5} width={10} height={10} className="fill-white stroke-violet-600" strokeWidth={1.5} />; })}
              </g>
            );
          })()}
          {line && act && (
            <g>
              <line x1={SX(act.ox + line.a.x)} y1={SY(act.by + line.a.y)} x2={SX(act.ox + line.b.x)} y2={SY(act.by + line.b.y)} className={tool === 'knife' ? 'stroke-red-500' : 'stroke-pink-500'} strokeWidth={1.5} strokeDasharray={tool === 'knife' ? '6 3' : undefined} />
              {measure && measure.hits.map((h, i) => <circle key={i} cx={SX(act.ox + h.x)} cy={SY(act.by + h.y)} r={3.5} className="fill-pink-500" />)}
              {measure && measure.hits.slice(1).map((h, i) => {
                const a = measure.hits[i];
                return <text key={`t${i}`} x={(SX(act.ox + a.x) + SX(act.ox + h.x)) / 2 + 6} y={(SY(act.by + a.y) + SY(act.by + h.y)) / 2 - 6} className="fill-pink-600 dark:fill-pink-400 text-[11px] font-semibold tabular-nums">{r(Math.hypot(h.x - a.x, h.y - a.y))}</text>;
              })}
              {measure && <text x={SX(act.ox + line.b.x) + 8} y={SY(act.by + line.b.y) + 14} className="fill-gray-700 dark:fill-gray-200 text-[11px] tabular-nums">{r(measure.len)} · {measure.ang.toFixed(1)}°</text>}
            </g>
          )}
          {marquee && <rect x={Math.min(marquee.x0, marquee.x1)} y={Math.min(marquee.y0, marquee.y1)} width={Math.abs(marquee.x1 - marquee.x0)} height={Math.abs(marquee.y1 - marquee.y0)} className="fill-brand-500/10 stroke-brand-500" strokeWidth={1} strokeDasharray="4 3" />}
        </svg>
        {mode === 'draw' && display.rulers !== false && <Rulers view={view} size={size} at={act ? { x: act.ox, y: act.by } : null} cursor={cursorAt} onGuide={act && g ? addGuide : null} />}
        {!layout.length && <p className="absolute inset-0 flex items-center justify-center text-sm text-gray-500 pointer-events-none">Type some text above, or open a glyph from the Font tab.</p>}
        {g && mode === 'draw' && pen && <p className="absolute bottom-2 left-1/2 -translate-x-1/2 px-2 py-1 rounded-md bg-gray-900/80 text-white text-[11px] pointer-events-none">Click for a corner, drag for a curve. Click the first point to close; Esc to stop.</p>}
      </div>
      {tab.vertical && <VerticalColumn buffer={buffer} text={verticalText} features={tab.features || ''} current={current} upm={project.upm} onPick={(gid) => { if (project.glyphs[gid]) setCurrent(gid); }} />}
      </div>
    </div>
  );
};

export default TextTab;

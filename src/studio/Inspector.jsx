// The inspector: four tabs (sidePanel.js), each with a few folding panels. Layers; the glyph (or the glyphs selected in
// the grid); what changes its shape (points, Transform, stroke ends…); versions and history. Each thing has this one place.

import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import { FlipHorizontal2, FlipVertical2, RotateCcw, RotateCw, Undo2, Redo2, AlignStartVertical, AlignEndVertical, AlignStartHorizontal, AlignEndHorizontal, AlignCenterVertical, AlignCenterHorizontal, ChevronRight, History } from 'lucide-react';
import { layersOf, layerOfStep, restoreLayer } from '../fontlab/engine/layers';
import { lockedWords } from '../fontlab/engine/lockedLayers';
import { cn, plural } from '../utils/utils';
import { inkBounds } from '../fontlab/engine/project';
import { setOutline, renameLetter, setUnicodes, transformGlyphs } from '../fontlab/engine/edits';
import { makeMatrix } from '../fontlab/engine/outline';
import { onlyMoved } from '../fontlab/engine/reshape';
import { keepLean } from '../fontlab/engine/conjunctBuilder';
import { setMeta, kernGroupOf, setKernGroup } from '../fontlab/engine/source';
import { isLink, resolveMetrics, previewLink } from '../fontlab/engine/metricsExpr';
import { boundsOfKeys, mirroredKeys, transformPoints, transformShapes, movingSet, parseKey } from '../fontlab/editorOps';
import { alignChosen } from '../fontlab/engine/canvasOps';
import { FLAGS } from '../editor/editorUtils';
import { useT } from '../fontlab/i18n';
import toast from 'react-hot-toast';
import { suggestRecipe, layoutRecipe, buildFromRecipe } from '../fontlab/engine/recipes';
import { hex } from '../fontlab/labUtils';
import { colorLayersOf, palettesOf, cssColor, addColorLayer, splitIntoColorLayers, addShadowLayer, moveColorLayer, setColorLayers, setLayerPaint, keptColorTable, FOREGROUND } from '../fontlab/engine/color';
import NumberField from './NumberField';
import { keysForCanvas } from './tools';
import { shownAdvance } from './ghost';
import { typedSides } from './sideLinks';
import { parseCodePoints } from './glyphSets';
import { validGlyphName, GLYPH_NAME_RULE } from '../fontlab/engine/kerning';
import { AnchorsPanel, GuidesPanel, PartsLibraryPanel } from './GlyphPanels';
import ModelPanel from './ModelPanel';
import { stepWord } from './glyphWords';
import { pairSideOf } from './kernPairs';
import { findPoints, savePoints } from './savedPoints';
import { Panel, IconBtn } from './ui';
import { chosenSide, keepSide, onShowSide, sideTab, sideTabs } from './sidePanel';
import { fieldCls, labelCls } from './styles';

/** How the glyph is built from others (FontLab's glyph recipe): = A + acutecomb, = f & i. */
const RecipeField = ({ project, apply, current }) => {
  const g = project.glyphs[current];
  const own = g.meta?.recipe || '';
  const suggested = useMemo(() => (own ? null : suggestRecipe(project, current)), [project, current, own]);
  const [text, setText] = useState(own);
  const [was, setWas] = useState(own);
  if (was !== own) { setWas(own); setText(own); }
  const parsed = text.trim() ? layoutRecipe(project, text) : null;
  const build = (linked) => {
    let err = null;
    apply((p) => {
      const withRecipe = setMeta(p, [current], { recipe: text.trim() || undefined });
      const res = buildFromRecipe(withRecipe, current, text, { linked });
      err = res.error; return res.error ? p : res.project;
    }, `Built ${g.name} from its recipe`);
    setTimeout(() => err && toast.error(err), 0);
  };
  return (
    <div className="space-y-1">
      <label className="block min-w-0"><span className={labelCls}>Recipe</span>
        <input value={text} placeholder={suggested || '= A + acutecomb, = f & i'} onChange={(e) => setText(e.target.value)}
          onBlur={() => { if (text !== own) apply((p) => setMeta(p, [current], { recipe: text.trim() || undefined }), `Recipe of ${g.name}`); }}
          onKeyDown={(e) => { if (e.key === 'Enter') build(true); }} className={cn(fieldCls, 'mt-0.5 py-1 font-mono')} />
      </label>
      {parsed?.error && <p className="text-[11px] text-amber-700 dark:text-amber-300">{parsed.error}</p>}
      <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px]">
        {!text && suggested && <button type="button" onClick={() => setText(suggested)} className="text-brand-700 dark:text-brand-300 hover:underline">Use {suggested}</button>}
        {text.trim() && !parsed?.error && <button type="button" onClick={() => build(true)} className="text-brand-700 dark:text-brand-300 hover:underline">Build from parts</button>}
        {text.trim() && !parsed?.error && <button type="button" onClick={() => build(false)} className="text-gray-500 dark:text-gray-400 hover:underline">Build as outlines</button>}
      </div>
    </div>
  );
};

/** A text field that applies on Enter or when it is left; Esc, or onCommit returning false, puts the old text back. */
const TextField = ({ label, value, onCommit, placeholder, mono }) => {
  const tr = useT();
  const cancelled = useRef(false);
  const [v, setV] = useState(value);
  const [was, setWas] = useState(value);
  if (was !== value) { setWas(value); setV(value); }
  return (
    <label className="block min-w-0">
      <span className={labelCls}>{tr(label)}</span>
      <input value={v} placeholder={placeholder} onChange={(e) => setV(e.target.value)}
        onBlur={() => { const drop = cancelled.current; cancelled.current = false; if (v !== value && (drop || onCommit(v) === false)) setV(value); }}
        onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { cancelled.current = true; e.currentTarget.blur(); } }}
        className={cn(fieldCls, 'mt-0.5 py-1', mono && 'tabular-nums')} />
    </label>
  );
};

const ORIGINS = [['tl', 'Top left'], ['tc', 'Top'], ['tr', 'Top right'], ['ml', 'Left'], ['mc', 'Centre'], ['mr', 'Right'], ['bl', 'Bottom left'], ['bc', 'Bottom'], ['br', 'Bottom right']];
const originOf = (b, o) => ({ x: o[1] === 'l' ? b.xMin : o[1] === 'r' ? b.xMax : (b.xMin + b.xMax) / 2, y: o[0] === 't' ? b.yMax : o[0] === 'b' ? b.yMin : (b.yMin + b.yMax) / 2 });

const ORIGIN_STEP = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -3, ArrowDown: 3 };
/** Arrow keys move the origin over its 3 × 3 grid. */
const originKeys = (e, origin, pick) => {
  if (keysForCanvas(e.target)) return;
  const by = ORIGIN_STEP[e.key]; if (!by) return;
  e.preventDefault();
  const at = ORIGINS.findIndex(([id]) => id === origin); const to = at + by;
  if (!ORIGINS[to] || (Math.abs(by) === 1 && Math.floor(to / 3) !== Math.floor(at / 3))) return;
  pick(ORIGINS[to][0]); e.currentTarget.children[to]?.focus();
};

/** Move, scale, rotate, slant and flip: selected points, the glyph, or every glyph selected in the grid. */
const TransformPanel = ({ project, apply, current, pointSel, setPointSel = null, gridSel, onFontTab }) => {
  const [t, setT] = useState({ dx: 0, dy: 0, sx: 100, sy: 100, rot: 15, slant: 12, origin: 'mc', lock: true });
  const set = (patch) => setT(o => ({ ...o, ...patch }));
  const g = current !== null ? project.glyphs[current] : null;
  const usePoints = !onFontTab && g && pointSel.size > 0;
  const gids = onFontTab ? [...gridSel] : current !== null ? [current] : [];
  const target = usePoints ? `${plural(pointSel.size, 'point')}` : gids.length === 1 ? project.glyphs[gids[0]].name : plural(gids.length, 'glyph');
  const run = (spec, label) => {
    if (usePoints) {
      const b = boundsOfKeys(g.contours, pointSel);
      if (!b) return;
      const o = originOf(b, t.origin);
      const m = makeMatrix({ ...spec, ox: o.x, oy: o.y });
      if (apply((p) => setOutline(p, current, { contours: transformShapes(p.glyphs[current].contours, movingSet(p.glyphs[current].contours, pointSel), m) }), label)) setPointSel?.(mirroredKeys(g.contours, pointSel, m));
      return;
    }
    if (!gids.length) return;
    // (asked here and not only where the change is taken in: a mere move looks like a side bearing there)
    const shut = gids.flatMap(gid => layersOf(project.glyphs[gid]).filter(l => l.kind === 'ink' && l.n && (l.lock || l.fix.length)).slice(0, 1).map(l => ({ gid, shape: !l.lock }))); const free = gids.filter(gid => !shut.some(x => x.gid === gid));
    if (shut.length) toast(lockedWords(shut, project, !free.length), { id: 'layer-closed', duration: 6000 }); if (!free.length) return;
    apply((p) => keepLean(p, transformGlyphs(p, free, (b) => { const o = b ? originOf(b, t.origin) : { x: 0, y: 0 }; return { ...spec, ox: o.x, oy: o.y }; }, { keepSidebearings: spec.keepSb ?? false }), free, spec.skewX || 0), `${label}: ${target}`, { beneath: !onlyMoved(spec) });
  };
  const can = usePoints || gids.length > 0;
  return (
    <Panel id="transform" title="Transform" summary={can ? target : ''}>
      {!can ? <p className="text-xs text-gray-500 dark:text-gray-400">Select points, a glyph or glyphs in the grid.</p> : (
        <div className="space-y-2.5">
          <p className="text-[11px] text-gray-500 dark:text-gray-400 truncate">On: <span className="text-gray-700 dark:text-gray-200">{target}</span></p>
          <div className="flex gap-2 items-end">
            <div className="grid grid-cols-3 gap-0.5 p-0.5 rounded-md bg-gray-100 dark:bg-gray-800" role="radiogroup" aria-label="Origin" onKeyDown={(e) => originKeys(e, t.origin, (origin) => set({ origin }))}>
              {ORIGINS.map(([id, label]) => <button key={id} type="button" role="radio" aria-checked={t.origin === id} tabIndex={t.origin === id ? 0 : -1} aria-label={label} title={`Origin: ${label}`} onClick={() => set({ origin: id })} className={cn('w-3.5 h-3.5 rounded-sm', t.origin === id ? 'bg-brand-600' : 'bg-white dark:bg-gray-600 hover:bg-brand-200')} />)}
            </div>
            <NumberField label="Move x" value={t.dx} onChange={(v) => set({ dx: v })} className="flex-1" />
            <NumberField label="y" value={t.dy} onChange={(v) => set({ dy: v })} className="flex-1" />
            <button type="button" onClick={() => run({ dx: t.dx, dy: t.dy }, 'Moved')} className="h-7 px-2 rounded-md text-xs font-medium bg-gray-100 dark:bg-gray-800 hover:bg-brand-100 dark:hover:bg-brand-800">Move</button>
          </div>
          <div className="flex gap-2 items-end">
            <NumberField label="Scale %" min={1} refuse={v => v < 1} value={t.sx} onChange={(v) => set(t.lock ? { sx: v, sy: v } : { sx: v })} className="flex-1" />
            <NumberField label="y %" min={1} refuse={v => v < 1} value={t.sy} onChange={(v) => set(t.lock ? { sx: v, sy: v } : { sy: v })} className="flex-1" />
            <label className="text-[11px] text-gray-500 dark:text-gray-400 flex items-center gap-1 pb-1.5"><input type="checkbox" checked={t.lock} onChange={(e) => set({ lock: e.target.checked })} className="rounded text-brand-600" />Same</label>
            <button type="button" onClick={() => run({ sx: t.sx / 100, sy: t.sy / 100 }, 'Scaled')} className="h-7 px-2 rounded-md text-xs font-medium bg-gray-100 dark:bg-gray-800 hover:bg-brand-100 dark:hover:bg-brand-800">Scale</button>
          </div>
          <div className="flex gap-2 items-end">
            <NumberField label="Rotate °" value={t.rot} onChange={(v) => set({ rot: v })} round={false} className="flex-1" />
            <IconBtn icon={RotateCcw} label="Rotate left" onClick={() => run({ rotate: t.rot }, 'Rotated')} />
            <IconBtn icon={RotateCw} label="Rotate right" onClick={() => run({ rotate: -t.rot }, 'Rotated')} />
            <NumberField label="Slant °" value={t.slant} onChange={(v) => set({ slant: v })} round={false} className="flex-1" />
            <button type="button" onClick={() => run({ skewX: t.slant }, 'Slanted')} className="h-7 px-2 rounded-md text-xs font-medium bg-gray-100 dark:bg-gray-800 hover:bg-brand-100 dark:hover:bg-brand-800">Slant</button>
          </div>
          <div className="flex gap-1">
            <IconBtn icon={FlipHorizontal2} label="Flip left–right" onClick={() => run({ sx: -1 }, 'Flipped')} />
            <IconBtn icon={FlipVertical2} label="Flip up–down" onClick={() => run({ sy: -1 }, 'Flipped')} />
          </div>
        </div>
      )}
    </Panel>
  );
};

/**
 * The current glyph: name, code points, spacing (numbers or links), groups, flag, tags, note. The
 * spacing is that of the master shown (`seen`, `applySeen`); the rest belongs to the whole font.
 */
const GlyphSection = ({ project, apply, seen, applySeen, current }) => {
  const g = project.glyphs[current]; const sg = seen.glyphs[current];
  const b = inkBounds(seen, current);
  const lsb = b ? Math.round(b.xMin) : 0; const rsb = b ? Math.round(sg.advance - b.xMax) : 0;
  const links = g.meta?.metrics || {};
  const [more, setMore] = useState(() => { try { return localStorage.getItem('gsx-studio-more') === '1'; } catch { return false; } });
  const toggleMore = () => { setMore(!more); try { localStorage.setItem('gsx-studio-more', more ? '0' : '1'); } catch { /* no storage */ } };
  const setLink = (field, text) => apply((p) => {
    const q = setMeta(p, [current], { metrics: { ...(p.glyphs[current].meta?.metrics || {}), [field]: text || undefined } });
    return text ? resolveMetrics(q, { only: [current] }).project : q;
  }, text ? `Linked the ${field === 'l' ? 'left side' : field === 'r' ? 'right side' : 'width'} of ${g.name}` : 'Removed a spacing link');
  const hint = (field) => (isLink(links[field]) ? previewLink(seen, current, field, links[field]) : null);
  return (
    <div className="space-y-2.5">
      <div className="grid grid-cols-3 gap-2">
        <NumberField label="Left" value={lsb} allowLink link={links.l || ''} linkHint={hint('l')} onLink={(t) => setLink('l', t)} min={-32768} max={32767} disabled={!b} title="Left side bearing. Type a glyph (n, o+10, or =r(o) for the right side of o) to link it." onChange={(v) => applySeen((p) => typedSides(p, current, { lsb: v, rsb }), `Left side of ${g.name}`)} />
        <NumberField label="Width" value={shownAdvance(seen, sg)} allowLink link={links.w || ''} linkHint={hint('w')} onLink={(t) => setLink('w', t)} min={0} max={65535} onChange={(v) => applySeen((p) => typedSides(p, current, { advance: v }), `Width of ${g.name}`)} />
        <NumberField label="Right" value={rsb} allowLink link={links.r || ''} linkHint={hint('r')} onLink={(t) => setLink('r', t)} min={-32768} max={32767} disabled={!b} onChange={(v) => applySeen((p) => typedSides(p, current, { lsb, rsb: v }), `Right side of ${g.name}`)} />
      </div>
      <div>
        <span className={labelCls}>Flag</span>
        <div className="mt-1 flex flex-wrap gap-1.5">
          <button type="button" onClick={() => apply((p) => setMeta(p, [current], { flag: undefined }), 'Removed the flag')} aria-label="No flag" aria-pressed={!g.meta?.flag} className={cn('w-6 h-6 [@media(pointer:coarse)]:w-10 [@media(pointer:coarse)]:h-10 rounded-full border border-gray-300 dark:border-gray-600', !g.meta?.flag && 'ring-2 ring-brand-500 ring-offset-1 dark:ring-offset-gray-900')} />
          {FLAGS.map(f => <button key={f.value} type="button" onClick={() => apply((p) => setMeta(p, [current], { flag: f.value }), `Flagged ${g.name} ${f.label.toLowerCase()}`)} aria-label={`${f.label} flag`} aria-pressed={g.meta?.flag === f.value} title={f.label} style={{ background: f.value }} className={cn('w-6 h-6 [@media(pointer:coarse)]:w-10 [@media(pointer:coarse)]:h-10 rounded-full', g.meta?.flag === f.value && 'ring-2 ring-brand-500 ring-offset-1 dark:ring-offset-gray-900')} />)}
        </div>
      </div>
      <button type="button" onClick={toggleMore} aria-expanded={more} className="flex items-center gap-1 -ml-0.5 [@media(pointer:coarse)]:min-h-10 text-[11px] font-medium text-brand-700 dark:text-brand-300 hover:underline"><ChevronRight size={12} className={cn('transition-transform', more && 'rotate-90')} /> {more ? 'Fewer settings' : 'Name, kerning groups, tags, note…'}</button>
      {more && (
        <div className="space-y-2.5">
          <div className="grid grid-cols-[1fr,7rem] gap-2">
            <TextField label="Name" value={g.name} onCommit={(v) => {
              const n = v.trim(); if (!n || n === g.name) return false;
              if (!validGlyphName(n)) { toast.error(GLYPH_NAME_RULE); return false; }
              if (project.glyphs.some((x, i) => i !== current && !x.removed && x.name === n)) { toast.error(`There is already a glyph called ${n}.`); return false; }
              return apply((p) => renameLetter(p, current, n), `Renamed ${g.name} to ${n}`); }} />
            <TextField label="Code points" mono value={g.unicodes.map(cp => cp.toString(16).toUpperCase().padStart(4, '0')).join(' ')}
              onCommit={(v) => { const { cps, bad } = parseCodePoints(v, g.unicodes); if (bad) { toast.error(`“${bad}” is not a character or a code point such as 0995.`); return false; } return apply((p) => setUnicodes(p, current, cps), `Code points of ${g.name}`); }} placeholder="0995" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            {['left', 'right'].map((edge) => { const side = pairSideOf(project, current, edge); return <TextField key={edge} label={`Kern group, ${edge} side`} value={kernGroupOf(project, g.name, side)} placeholder="O" onCommit={(v) => apply((p) => setKernGroup(p, g.name, side, v), `Kerning group of ${g.name}`)} />; })}
          </div>
          <TextField label="Tags" value={(g.meta?.tags || []).join(', ')} placeholder="done, check" onCommit={(v) => apply((p) => setMeta(p, [current], { tags: v.split(',').map(x => x.trim()).filter(Boolean) }), `Tags of ${g.name}`)} />
          <RecipeField project={project} apply={apply} current={current} />
          <TextField label="Note" value={g.meta?.note || ''} onCommit={(v) => apply((p) => setMeta(p, [current], { note: v }), `Note on ${g.name}`)} />
          <label className="flex items-center gap-2 text-xs text-gray-600 dark:text-gray-300">
            <input type="checkbox" checked={!g.meta?.noExport} onChange={(e) => apply((p) => setMeta(p, [current], { noExport: !e.target.checked }), e.target.checked ? `${g.name} goes into downloads` : `${g.name} left out of downloads`)} className="rounded text-brand-600" />
            Include in downloaded fonts
          </label>
        </div>
      )}
    </div>
  );
};

/** Selected points: position of one, alignment of many. */
const PointsSection = ({ project, apply, current, pointSel }) => {
  const g = project.glyphs[current];
  const keys = [...pointSel].filter(k => { const [ci, pi] = parseKey(k); return g.contours[ci]?.[pi]; });
  if (!keys.length) return null;
  if (keys.length === 1) {
    const [ci, pi] = parseKey(keys[0]);
    const p = g.contours[ci][pi];
    // (its handles go with it, as on the canvas and in the options at the top)
    const move = (dx, dy) => apply((q) => { const cs = q.glyphs[current].contours; return setOutline(q, current, { contours: transformPoints(cs, movingSet(cs, new Set(keys)), makeMatrix({ dx, dy })) }); }, 'Moved a point');
    return (
      <div className="grid grid-cols-[1fr,1fr,auto] gap-2 items-end">
        <NumberField label="X" value={p.x} onChange={(v) => move(v - p.x, 0)} />
        <NumberField label="Y" value={p.y} onChange={(v) => move(0, v - p.y)} />
        <span className="pb-1.5 text-[11px] text-gray-500 dark:text-gray-400">{p.on ? (p.smooth ? 'Smooth' : 'Corner') : 'Handle'}</span>
      </div>
    );
  }
  const b = boundsOfKeys(g.contours, pointSel);
  const align = (how) => { const { label, run } = alignChosen(project, g, g.contours, pointSel, how); apply((q) => setOutline(q, current, { contours: run(q.glyphs[current].contours) }), label); };
  return (
    <div className="space-y-2">
      <p className="text-[11px] text-gray-500 dark:text-gray-400">{plural(keys.length, 'point')} · {b ? `${Math.round(b.xMax - b.xMin)} × ${Math.round(b.yMax - b.yMin)}` : ''}</p>
      <div className="flex gap-0.5">
        {[[AlignStartVertical, 'left', 'Align left'], [AlignCenterVertical, 'hcentre', 'Align centres (across)'], [AlignEndVertical, 'right', 'Align right'], [AlignStartHorizontal, 'top', 'Align top'], [AlignCenterHorizontal, 'vcentre', 'Align middles'], [AlignEndHorizontal, 'bottom', 'Align bottom']].map(([Icon, edge, label]) => <IconBtn key={edge} icon={Icon} label={label} onClick={() => align(edge)} />)}
      </div>
    </div>
  );
};

/** The undo history: every step by name; click one to go back to just before it. */
/** The steps, each with the layer it changed in the letter at hand (when that letter has layers of its own): that layer alone can be put back. */
const HistorySteps = ({ doc, jump, current, apply }) => {
  const t = useT(); const steps = doc.past;
  const layer = useMemo(() => steps.map((st, i) => {
    if (current === null || current === undefined) return null;
    const next = steps[i + 1]?.project || doc.project; const a = st.project.glyphs[current]; const b = next.glyphs[current];
    if (!a || !b || a === b || !(a.meta?.layers || b.meta?.layers)) return null;
    const id = layerOfStep(st.project, next, current); if (!id) return null;
    const was = layersOf(a).find(l => l.id === id); const l = layersOf(b).find(x => x.id === id) || was;
    return l ? { id, name: l.name, back: !!was } : null;
  }), [steps, doc.project, current]);
  return (
    <ol className="max-h-64 overflow-y-auto custom-scrollbar text-xs -mx-1">
      {steps.map((st, i) => (
        <li key={`p${i}`} className="flex items-center">
          <button type="button" onClick={() => jump(i)} title="Go back to just before this" className="flex-1 min-w-0 flex gap-2 px-1 py-0.5 rounded text-left hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300"><span className="w-5 shrink-0 text-right text-gray-500 dark:text-gray-400 tabular-nums">{i + 1}</span>{(() => { const w = stepWord(st.project, steps[i + 1]?.project || doc.project, st.sel?.current); return w && !st.label.includes(w) ? <bdi className="shrink-0 max-w-[5rem] truncate font-medium text-gray-900 dark:text-gray-100">{w}</bdi> : null; })()}<span className="truncate">{st.label}</span>{layer[i] && <span className="shrink-0 max-w-[40%] truncate text-[11px] text-gray-500 dark:text-gray-400" title={t('The layer this changed')}>{layer[i].name}</span>}</button>
          {layer[i]?.back && <IconBtn icon={History} label={t('Put only the layer {name} back as it was before this', { name: layer[i].name })} onClick={() => apply((p) => restoreLayer(p, st.project, current, layer[i].id), t('Put the layer {name} back', { name: layer[i].name }))} className="w-5 h-5" size={11} />}
        </li>
      ))}
      <li className="px-1 py-0.5 text-[11px] font-semibold text-brand-700 dark:text-brand-300">Now</li>
      {doc.future.map((st, i) => <li key={`f${i}`} className="px-1 py-0.5 flex gap-2 text-gray-500 dark:text-gray-400 line-through"><span className="w-5" /><span className="truncate">{st.label}</span></li>)}
    </ol>
  );
};
const HistoryPanel = ({ doc, undo, redo, jump, current = null, apply }) => {
  const steps = doc.past;
  return (
    <Panel id="history" title="History" summary={steps.length ? steps[steps.length - 1].label : 'No changes yet'}
      actions={<><IconBtn icon={Undo2} label="Undo" keys="Ctrl+Z" disabled={!steps.length} onClick={undo} className="w-6 h-6 [@media(pointer:coarse)]:w-10 [@media(pointer:coarse)]:h-10" size={13} /><IconBtn icon={Redo2} label="Redo" keys="Ctrl+Shift+Z" disabled={!doc.future.length} onClick={redo} className="w-6 h-6 [@media(pointer:coarse)]:w-10 [@media(pointer:coarse)]:h-10" size={13} /></>}>
      {!steps.length && !doc.future.length ? <p className="text-xs text-gray-500 dark:text-gray-400">Changes you make are listed here. Click one to go back to just before it.</p> : <HistorySteps doc={doc} jump={jump} current={current} apply={apply} />}
    </Panel>
  );
};

/** Saved point selections of a glyph (FontLab's saved selections): name a selection, get it back later. */
const SelectionsPanel = ({ project, apply, current, pointSel, setPointSel }) => {
  const g = project.glyphs[current];
  const saved = g.meta?.selections || {};
  const [name, setName] = useState('');
  const names = Object.keys(saved);
  const save = () => {
    let k = names.length + 1; while (saved[`Selection ${k}`]) k++;
    const n = name.trim() || `Selection ${k}`;
    apply(p => setMeta(p, [current], { selections: { ...(p.glyphs[current].meta?.selections || {}), [n]: savePoints(g.contours, pointSel) } }), `Saved the selection “${n}”`);
    setName('');
  };
  const remove = (n) => apply(p => { const next = { ...(p.glyphs[current].meta?.selections || {}) }; delete next[n]; return setMeta(p, [current], { selections: Object.keys(next).length ? next : undefined }); }, `Removed the selection “${n}”`);
  const count = g.contours.reduce((a, c) => a + c.length, 0);
  return (
    <Panel id="selections" title="Saved selections" summary={names.length ? String(names.length) : ''} defaultOpen={false}>
      <div className="space-y-2">
        {pointSel.size > 0 && (
          <div className="flex gap-1.5">
            <input value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save()} placeholder={`Name the ${pointSel.size} points`} aria-label="Selection name" className={fieldCls} />
            <button type="button" onClick={save} className="shrink-0 px-2 rounded-md text-xs font-medium bg-brand-600 text-onpress hover:bg-press/85">Save</button>
          </div>
        )}
        {!names.length && <p className="text-[11px] text-gray-500 dark:text-gray-400">Select points (a stem, a serif) and save them, to pick the same points again in one click.</p>}
        {names.map(n => {
          const { keys, missing } = findPoints(g.contours, saved[n]);
          return (
            <div key={n} className="flex items-center gap-2 text-xs">
              <button type="button" onClick={() => setPointSel(new Set(keys))} className="flex-1 text-left truncate text-brand-700 dark:text-brand-300 hover:underline" title={`${keys.length} of ${count} points`}>{n}</button>
              <span className={cn('text-[11px] tabular-nums', missing ? 'text-amber-700 dark:text-amber-300' : 'text-gray-500 dark:text-gray-400')}>{missing ? `${keys.length}, ${missing} gone` : keys.length}</span>
              <button type="button" onClick={() => remove(n)} aria-label={`Remove the selection ${n}`} className="text-gray-500 dark:text-gray-400 hover:text-red-600">×</button>
            </div>
          );
        })}
      </div>
    </Panel>
  );
};

/** A layer's gradient: from its own colour to another of the palette. */
const GradientRow = ({ paint, pal, color, n, onChange }) => (
  <div className="flex items-center gap-1.5 mt-0.5 pl-5 text-[11px] text-gray-500 dark:text-gray-400">
    <select value={paint?.type || ''} disabled={!paint && pal.length < 2} title={pal.length < 2 ? 'A gradient needs a second colour in the palette (Info › Colours)' : undefined} onChange={(e) => onChange(e.target.value ? { angle: 90, ...paint, to: paint?.to ?? pal.findIndex((_, i) => i !== color), type: e.target.value } : null)} aria-label={`Fill of layer ${n}`} className={cn(fieldCls, 'py-0.5 w-24')}><option value="">Plain</option><option value="linear">Gradient</option><option value="radial">Round gradient</option></select>
    {paint && <>to<select value={paint.to} onChange={(e) => onChange({ ...paint, to: Number(e.target.value) })} aria-label={`Second colour of layer ${n}`} className={cn(fieldCls, 'py-0.5 w-16')}>{pal.map((c, i) => <option key={i} value={i}>{i + 1} {c.slice(0, 7)}</option>)}</select><span className="w-3.5 h-3.5 rounded border border-gray-300 shrink-0" style={{ background: cssColor(pal[paint.to]) }} /></>}
    {paint?.type === 'linear' && <input type="range" min={0} max={345} step={15} value={paint.angle ?? 90} onChange={(e) => onChange({ ...paint, angle: Number(e.target.value) }, true)} title={`${paint.angle ?? 90}°`} aria-label={`Direction of layer ${n}`} className="w-14 accent-brand-600" />}
  </div>
);

/** A colour glyph's layers (COLR): each layer is a glyph filled with a palette colour, the first at the back. */
const ColorPanel = ({ project, apply, current, onOpenGlyph }) => {
  const g = project.glyphs[current];
  const layers = colorLayersOf(project, current);
  const pal = palettesOf(project)[0] || [];
  const kept = keptColorTable(project);
  const setColor = (i, color) => apply(p => setColorLayers(p, current, colorLayersOf(p, current).map((l, j) => (j === i ? { ...l, color } : l))), `Layer colour of ${g.name}`);
  const remove = (i) => apply(p => setColorLayers(p, current, colorLayersOf(p, current).filter((_, j) => j !== i)), `Removed a colour layer of ${g.name}`);
  const isLayer = !layers.length && project.glyphs.some(x => !x.removed && x.meta?.colorLayers?.some(l => l.glyph === g.name));
  return (
    <Panel id="color" title="Colour" summary={layers.length ? plural(layers.length, 'layer') : ''} defaultOpen={layers.length > 0}>
      {kept !== null && kept !== 0 && <p className="mb-2 text-[11px] text-amber-700 dark:text-amber-300">This font came with colour version {kept} (gradients). It is kept as it was; layers made here replace it.</p>}
      {isLayer && <p className="mb-2 text-[11px] text-gray-500 dark:text-gray-400">This glyph is a colour layer of another glyph.</p>}
      {layers.length > 0 && (
        <ol className="mb-2 space-y-1" aria-label="Colour layers, back to front">
          {layers.map((l, i) => {
            const lg = project.glyphs.findIndex(x => !x.removed && x.name === l.glyph);
            return (
              <li key={`${l.glyph}:${i}`} className="text-xs"><div className="flex items-center gap-1.5">
                <span className="w-4 text-right text-gray-500 dark:text-gray-400 tabular-nums">{i + 1}</span>
                <span className="w-4 h-4 rounded border border-gray-300 dark:border-gray-600 shrink-0" style={{ background: l.color === FOREGROUND ? 'currentColor' : cssColor(pal[l.color]) }} />
                <select value={l.color} onChange={(e) => setColor(i, Number(e.target.value))} aria-label={`Colour of layer ${i + 1}`} className={cn(fieldCls, 'py-0.5 w-20')}>
                  <option value={FOREGROUND}>Text</option>
                  {pal.map((c, ci) => <option key={ci} value={ci}>{ci + 1} {c.slice(0, 7)}</option>)}
                </select>
                <button type="button" onClick={() => lg >= 0 && onOpenGlyph?.(lg)} disabled={lg < 0} className="flex-1 min-w-0 truncate text-left text-brand-700 dark:text-brand-300 hover:underline disabled:text-red-600" title={lg < 0 ? 'This glyph is missing' : 'Draw this layer'}>{l.glyph}</button>
                <button type="button" onClick={() => apply(p => moveColorLayer(p, current, i, -1), 'Moved a layer back')} disabled={i === 0} aria-label="Move back" className="text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 disabled:opacity-30">↑</button>
                <button type="button" onClick={() => apply(p => moveColorLayer(p, current, i, 1), 'Moved a layer forward')} disabled={i === layers.length - 1} aria-label="Move forward" className="text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 disabled:opacity-30">↓</button>
                <button type="button" onClick={() => remove(i)} aria-label={`Remove layer ${i + 1}`} className="text-gray-500 dark:text-gray-400 hover:text-red-600">×</button></div>
                <GradientRow paint={l.paint !== undefined ? l.paint : g.meta?.paints?.[l.glyph]} pal={pal} color={l.color} n={i + 1} onChange={(paint, merge) => apply(p => setLayerPaint(p, current, l.glyph, paint, i), `Gradient of ${g.name}`, { merge })} />
              </li>
            );
          })}
        </ol>
      )}
      {!isLayer && (
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px]">
          <button type="button" onClick={() => apply(p => addColorLayer(p, current, { color: layers.length % Math.max(1, pal.length || 6) }).project, `Colour layer for ${g.name}`)} className="text-brand-700 dark:text-brand-300 hover:underline">+ Layer (a copy)</button>
          <button type="button" onClick={() => apply(p => addColorLayer(p, current, { contours: [], color: 0 }).project, `Colour layer for ${g.name}`)} className="text-brand-700 dark:text-brand-300 hover:underline">+ Empty layer</button>
          {!layers.length && g.contours.length > 0 && <button type="button" onClick={() => apply(p => splitIntoColorLayers(p, current).project, `${g.name} in colour`)} className="text-brand-700 dark:text-brand-300 hover:underline" title="Every separate shape gets the next colour">Each shape in a colour</button>}
          {g.contours.length > 0 && <button type="button" onClick={() => apply(p => addShadowLayer(p, current, { dx: Math.round(project.upm * 0.04), dy: -Math.round(project.upm * 0.04) }).project, `Shadow for ${g.name}`)} className="text-brand-700 dark:text-brand-300 hover:underline">+ Shadow</button>}
        </div>
      )}
      {!layers.length && !isLayer && <p className="mt-2 text-[11px] text-gray-500 dark:text-gray-400">A colour glyph is a stack of layers, each filled with a colour of the palette (Info › Colours). Apps without colour show the glyph's own outline.</p>}
    </Panel>
  );
};

/** `shown` and `applyShown` are the font as the master picked on a text tab draws it, and a change made to that master. */
const Inspector = ({ onMarks = null, firstUp = null, doc, apply, shown = null, applyShown = null, undo, redo, jump, current, pointSel, setPointSel, gridSel: picked, onFontTab, panels = {}, onOpenGlyph }) => {
  const project = doc.project;
  const seen = onFontTab || !shown ? project : shown; const applySeen = onFontTab || !applyShown ? apply : applyShown;
  const g = current !== null ? project.glyphs[current] : null; const sg = g && seen.glyphs[current];
  // undo can take away glyphs that are still selected
  const gridSel = useMemo(() => new Set([...picked].filter(i => project.glyphs[i] && !project.glyphs[i].removed)), [picked, project]);
  const many = onFontTab && gridSel.size > 1;
  const manyGids = useMemo(() => [...gridSel], [gridSel]);
  const t = useT(); const drawing = !onFontTab && !!g && !!panels.layers;
  const [chosen, setChosen] = useState(chosenSide); useEffect(() => onShowSide(setChosen), []);
  const tabs = sideTabs(drawing, !!panels.tool); const tab = sideTab(chosen, drawing, !!panels.tool); const body = useRef(null);
  const show = (id) => { setChosen(id); keepSide(id); if (body.current) body.current.scrollTop = 0; };
  const keys = (e) => { const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!by) return; e.preventDefault(); e.stopPropagation(); const at = (tabs.findIndex(x => x.id === tab) + by + tabs.length) % tabs.length; show(tabs[at].id); e.currentTarget.children[at]?.focus(); };
  const points = !onFontTab && sg ? pointSel.size : 0;
  return (
    <div className="h-full flex flex-col min-h-0">
      <div role="tablist" aria-label={t('Parts of this panel')} onKeyDown={keys} data-side-tabs className="shrink-0 flex border-b border-gray-200 dark:border-gray-800">
        {tabs.map((x) => { const on = x.id === tab; return (
          <button key={x.id} type="button" role="tab" id={`side-tab-${x.id}`} aria-controls="side-body" aria-selected={on} tabIndex={on ? 0 : -1} data-side={x.id} title={t(x.about)} onClick={() => show(x.id)}
            className={cn('relative flex-1 min-w-0 h-10 flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium border-b-2 -mb-px', on ? 'border-brand-600 dark:border-brand-300 text-brand-800 dark:text-white' : 'border-transparent text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800')}>
            <x.icon size={15} /><span className="leading-none">{t(x.name)}</span>
            {x.id === 'edit' && points > 0 && !on && <span aria-hidden className="absolute top-1 left-1/2 ml-2.5 w-1.5 h-1.5 rounded-full bg-brand-600 dark:bg-brand-300" />}
          </button>
        ); })}
      </div>
      <div ref={body} id="side-body" role="tabpanel" aria-labelledby={`side-tab-${tab}`} className="flex-1 min-h-0 overflow-y-auto custom-scrollbar">
      {tab === 'tool' && panels.tool}
      {tab === 'layers' && panels.layers}
      {tab === 'glyph' && <Panel id="selection" title={many ? `${gridSel.size} glyphs` : g ? 'Glyph' : 'Start here'} summary={g?.name}>
        {many ? (
          <div className="space-y-2">
            <p className="text-xs text-gray-500 dark:text-gray-400">{manyGids.slice(0, 12).map(i => project.glyphs[i].name).join(', ')}{manyGids.length > 12 ? '…' : ''}</p>
            <div className="flex gap-1.5 flex-wrap">
              {FLAGS.map(f => <button key={f.value} type="button" onClick={() => apply((p) => setMeta(p, manyGids, { flag: f.value }), `Flagged ${plural(manyGids.length, 'glyph')}`)} aria-label={`${f.label} flag`} title={`Flag all ${f.label.toLowerCase()}`} style={{ background: f.value }} className="w-6 h-6 [@media(pointer:coarse)]:w-10 [@media(pointer:coarse)]:h-10 rounded-full" />)}
              <button type="button" onClick={() => apply((p) => setMeta(p, manyGids, { flag: undefined }), 'Removed flags')} className="text-[11px] text-gray-500 dark:text-gray-400 hover:underline">No flag</button>
            </div>
          </div>
        ) : g ? (
          <div className="space-y-3">
            <div className="flex items-baseline justify-between gap-2 text-[11px] text-gray-500 dark:text-gray-400">
              <span className="truncate">{g.unicodes.length ? g.unicodes.map(hex).join(' ') : 'No character'}</span>
              <span>{g.components?.length ? `Built from ${plural(g.components.length, 'part')}` : `${plural(sg.contours.length, 'contour')}`}</span>
            </div>
            <GlyphSection project={project} apply={apply} seen={seen} applySeen={applySeen} current={current} />
          </div>
        ) : (
          <div className="space-y-2.5">
            <p className="text-xs text-gray-500 dark:text-gray-400">{firstUp ? 'Click a letter to see its settings, double-click to draw it.' : 'Click a letter to see its settings.'}</p>
            {firstUp && <button type="button" onClick={() => onOpenGlyph(firstUp.gid)} className="w-full flex items-center justify-center gap-2 h-9 rounded-lg bg-brand-600 hover:bg-press/85 text-onpress text-sm font-medium">Draw <span className="text-lg leading-none">{/\p{M}/u.test(firstUp.ch) ? `◌${firstUp.ch}` : firstUp.ch}</span></button>}
          </div>
        )}
      </Panel>}
      {tab === 'edit' && points > 0 && <Panel id="points" title="Selected points" summary={plural(points, 'point')}><PointsSection project={seen} apply={applySeen} current={current} pointSel={pointSel} /></Panel>}
      {tab === 'edit' && !(many || (sg && (sg.contours.length > 0 || sg.components?.length > 0))) && <p className="px-3 py-3 text-xs text-gray-500 dark:text-gray-400">{t(g ? 'Draw something first: then it can be moved, scaled and turned here.' : 'Click a letter first.')}</p>}
      {tab === 'edit' && (many || (sg && (sg.contours.length > 0 || sg.components?.length > 0))) && <TransformPanel project={seen} apply={applySeen} current={current} pointSel={pointSel} setPointSel={setPointSel} gridSel={gridSel} onFontTab={onFontTab} />}
      {tab === 'edit' && !onFontTab && sg?.contours.length > 0 && !sg.components?.length && setPointSel && <SelectionsPanel project={seen} apply={apply} current={current} pointSel={pointSel} setPointSel={setPointSel} />}
      {tab === 'edit' && panels.edit}
      {tab === 'glyph' && !onFontTab && g && <AnchorsPanel project={project} apply={apply} seen={seen} applySeen={applySeen} current={current} onMarks={onMarks} />}
      {tab === 'glyph' && !onFontTab && g && <Panel id="model" title="Pale letter behind" defaultOpen><ModelPanel project={project} apply={apply} gid={current} /></Panel>}
      {tab === 'glyph' && !onFontTab && g && <GuidesPanel project={project} apply={apply} current={current} />}
      {tab === 'glyph' && panels.glyph}
      {tab === 'edit' && !onFontTab && g && <PartsLibraryPanel project={seen} apply={applySeen} current={current} pointSel={pointSel} onOpenGlyph={onOpenGlyph} main={seen === project} />}
      {tab === (drawing ? 'layers' : 'glyph') && g && !many && current > 0 && <ColorPanel project={project} apply={apply} current={current} onOpenGlyph={onOpenGlyph} />}
      {tab === 'history' && panels.history}
      {tab === 'history' && <HistoryPanel doc={doc} undo={undo} redo={redo} jump={jump} current={onFontTab ? null : current} apply={apply} />}
      </div>
    </div>
  );
};

export default memo(Inspector); // drawn again only when what it is given changes

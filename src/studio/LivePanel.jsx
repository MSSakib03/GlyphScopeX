// Ends of strokes and stretching parts, which stay live: change the end or the part once and every
// letter that has it follows. Below them the calligrapher's guides.

import React, { useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { FlipHorizontal2, FlipVertical2, Trash2 } from 'lucide-react';
import { cn, plural } from '../utils/utils';
import { useT } from '../fontlab/i18n';
import { ENDS, findEnds, putEnds } from '../fontlab/engine/stemEnds';
import { findCaps } from '../fontlab/engine/capEnds';
import { slidersOf } from '../fontlab/engine/partSliders';
import { CORNERS, findCorners, findCrotches } from '../fontlab/engine/corners';
import { addPiece, changePieces, livePieces, partPiece, pieceNow, removePiece, setEnds } from '../fontlab/engine/live';
import { commonStems } from '../fontlab/engine/stems';
import { contoursToPath, exactBounds } from '../fontlab/engine/outline';
import { ALIF_DOTS, guidesOf } from '../fontlab/engine/writingGuides';
import { cornerMarks, resizeCorner } from '../fontlab/engine/cornerMarks';
import { Panel, IconBtn } from './ui';
import NumberField from './NumberField';
import { curlByKey } from './sliderScale';
import { fieldCls } from './styles';

const btn = 'px-2 py-1 rounded-md text-[11px] font-medium border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-40';
const P = (x, y) => ({ x, y, on: true });
/** A stem that ends at the bottom, to show an end on. Points 3 and 0 are its foot. */
const STEM = [P(35, 0), P(35, 130), P(65, 130), P(65, 0)];
const preview = (id, shapeOf) => { try { const [[, i] = []] = findEnds([STEM]).filter(([c, k]) => STEM[k].y === 0 && c === 0); return contoursToPath([putEnds(STEM, [{ i, end: id, size: 100 }], shapeOf)]); } catch { return contoursToPath([STEM]); } };

/**
 * The ends of a glyph's strokes, not wider than its strokes are: [[contour, point, in the outline underneath, the point it goes to], …].
 * Where ends were put on already they are read from the outline underneath, so that another one can take their place.
 */
const endsOf = (g, widest) => {
  const under = new Map(livePieces(g).filter(x => x.item.kind === 'ends').map(x => [x.idx[0], pieceNow(x).base])); const cs = g.contours.map((c, i) => under.get(i) || c);
  return findCaps(cs, { widest }).map(({ ci, i, j, inside }) => [ci, i, under.has(ci), j, !!inside]);
};
/** Those that are seen: an end under another stroke gets nothing unless it was chosen itself. */
const seenEnds = (g, widest) => endsOf(g, widest).filter(s => !s[4]);
/** The ends a selection means: any chosen point at an end picks it. */
const endsPicked = (g, spots, sel) => {
  if (!sel.size) return []; const under = new Map(livePieces(g).filter(x => x.item.kind === 'ends').map(x => [x.idx[0], pieceNow(x).base]));
  const near = spots.map((s) => { const c = under.get(s[0]) || g.contours[s[0]]; const A = c[s[1]]; const B = c[s[3]]; return { s, x: (A.x + B.x) / 2, y: (A.y + B.y) / 2, w: Math.hypot(A.x - B.x, A.y - B.y) }; }); const out = new Set();
  sel.forEach((key) => { const [ci, i] = String(key).split(':').map(Number); const q = g.contours[ci]?.[i]; if (!q) return; const best = near.filter(e => e.s[0] === ci).map(e => [Math.hypot(e.x - q.x, e.y - q.y) / e.w, e.s]).sort((a, b) => a[0] - b[0])[0]; if (best && best[0] < 1.1) out.add(best[1]); });
  return [...out];
};

const SQUARE = [P(20, 0), P(20, 80), P(100, 80), P(100, 0)];
const ANGLE = [P(0, -10), P(0, 100), P(45, 100), P(45, 35), P(110, 35), P(110, -10)]; // (an ink trap sits where two strokes meet)
const cornerPreview = (id) => contoursToPath([id === 'trap' ? putEnds(ANGLE, [{ i: 3, end: id, corner: true, unit: 78 }]) : putEnds(SQUARE, [{ i: 1, end: id, corner: true, unit: 40 }])]);
/** One shape set at the corners of a letter, or of every letter: cut, rounded, scooped, a step, a spur, an ink trap, or a glyph of one's own. */
const Corners = ({ project, apply, current, pointSel, gridSel, onFontTab, widest, names }) => {
  const t = useT(); const g = project.glyphs[current]; const [kind, setKind] = useState('round'); const [size, setSize] = useState(100); const [own, setOwn] = useState(''); const unit = Math.max(4, Math.round(widest / 1.6 / 2));
  const trap = !own.trim() && kind === 'trap'; const marks = onFontTab ? [] : cornerMarks(g);
  const mine = (x) => { if (x.components?.length) return []; const live = new Set(livePieces(x).filter(q => q.item.kind !== 'ends').flatMap(q => q.idx)); return (trap ? findCrotches : findCorners)(x.contours, { least: unit * 0.6 }).filter(([c]) => !live.has(c)); }; /* (a stroke has the ends its brush gives it) */ const spots = onFontTab ? [] : mine(g); const picked = (!onFontTab && !trap && ['round', 'cut'].includes(kind) && !own.trim() ? [...spots, ...findCrotches(g.contours, { least: unit * 0.6 }).filter(([c, i]) => !spots.some(s => s[0] === c && s[1] === i) && !livePieces(g).some(q => q.item.kind !== 'ends' && q.idx.includes(c)))] : spots).filter(([c, i]) => pointSel.has(`${c}:${i}`)); /* (chosen by hand, a corner that turns inwards may be rounded too) */ const unknown = !!own.trim() && !names.has(own.trim());
  const how = { end: own.trim() ? `glyph:${own.trim()}` : kind, size, corner: true, unit }; const has = livePieces(g).filter(x => x.item.kind === 'ends' && x.item.ends.some(e => e.corner));
  const put = (list) => apply(p => setEnds(p, current, list, how), 'Set the corners');
  const putAll = () => { const gids = gridSel?.size > 1 ? [...gridSel] : project.glyphs.flatMap((x, i) => (!x.removed && x.contours?.length && x.unicodes.some(cp => /[\p{L}\p{N}]/u.test(String.fromCodePoint(cp))) ? [i] : [])); let n = 0; apply(p => gids.reduce((q, i) => { const list = mine(q.glyphs[i]); if (!list.length) return q; n++; return setEnds(q, i, list, how); }, p), 'Set the corners of every letter'); setTimeout(() => toast(n ? `${plural(n, 'glyph')} changed` : t('No corners were found.'), { id: 'ends' }), 0); };
  // the corners whose points are chosen, or else all of them, take the size
  const chosen = marks.filter(m => m.points.some(k => pointSel.has(k)));
  const resize = (v) => { setSize(v); if (chosen.length) apply(p => chosen.reduce((q, m) => resizeCorner(q, current, m.id, m.i, v), p), 'Changed the corners', { merge: true }); else if (has.length) apply(p => changePieces(p, [current], it => (it.kind === 'ends' && it.ends.some(e => e.corner) ? { ...it, ends: it.ends.map(e => (e.corner ? { ...e, size: v } : e)) } : it)), 'Changed the corners', { merge: true }); };
  const off = () => apply(p => has.reduce((q, x) => { const it = livePieces(q.glyphs[current]).find(y => y.item.id === x.item.id); return it ? setEnds(q, current, it.item.ends.filter(e => e.corner).map(e => [it.idx[0], e.i, true]), { end: null }) : q; }, p), 'Took the corners off');
  const tall = `${btn} [@media(pointer:coarse)]:min-h-10 max-md:min-h-10`;
  return (
    <div className="mt-3 pt-2 border-t border-gray-100 dark:border-gray-800 space-y-2" data-corners>
      <p className="text-[11px] font-medium text-gray-700 dark:text-gray-200">{t('Corners')}</p>
      <div className="grid grid-cols-6 gap-1">{CORNERS.map(c => <button key={c.id} type="button" title={t(c.name)} aria-label={t(c.name)} aria-pressed={!own && kind === c.id} onClick={() => { setKind(c.id); setOwn(''); }} className={cn('h-12 rounded-md border', !own && kind === c.id ? 'border-brand-500 bg-brand-50 dark:bg-brand-900/40' : 'border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800')}><svg viewBox="-15 -120 130 130" className="w-full h-full" aria-hidden="true"><path d={cornerPreview(c.id)} transform="scale(1,-1)" className="fill-gray-700 dark:fill-gray-200" /></svg></button>)}</div>
      <input value={own} onChange={e => setOwn(e.target.value)} placeholder={t('Or a glyph you drew as a corner')} aria-label={t('Glyph used as a corner')} title={t('Draw it with the corner at 0,0: one edge along the base line to the right, the other straight up')} aria-invalid={unknown || undefined} className={cn(fieldCls, 'max-md:h-10 [@media(pointer:coarse)]:h-10', unknown && 'border-amber-400')} />
      <div className="flex items-center gap-2 text-[11px] text-gray-500 dark:text-gray-400"><span>{t('Size')}</span><input type="range" min={20} max={250} value={size} onChange={e => resize(Number(e.target.value))} aria-label={t('Size of the corners')} className="flex-1 accent-brand-600" /><span className="w-9 tabular-nums">{size}%</span></div>
      {!onFontTab && !spots.length && livePieces(g).some(x => x.item.kind !== 'ends') && <p className="text-[11px] text-gray-500 dark:text-gray-400">{t('These are strokes of a brush: their ends are the brush’s. Corners are for shapes and outlines.')}</p>}
      <div className="flex flex-wrap gap-1.5">
        {!onFontTab && <button type="button" className={tall} disabled={!picked.length || unknown} title={t('Select corner points first')} onClick={() => put(picked)}>{t('Selected corners')}</button>}
        {!onFontTab && <button type="button" className={tall} disabled={!spots.length || unknown} onClick={() => put(spots)}>{t('Every corner here')} {spots.length ? `(${spots.length})` : ''}</button>}
        <button type="button" className={tall} disabled={unknown} onClick={putAll}>{gridSel?.size > 1 ? t('Selected glyphs') : t('Whole font')}</button>
        {has.length > 0 && !onFontTab && <button type="button" className={tall} onClick={off}>{t('Take them off')}</button>}
      </div>
    </div>
  );
};

const endsOn = (g) => livePieces(g).filter(x => x.item.kind === 'ends' && x.item.ends.some(e => !e.corner));
/** Folded, it measures nothing: what is in it is made when it is opened. */
export const EndsPanel = (props) => {
  const t = useT(); const g = props.project.glyphs[props.current]; if (!g) return null;
  return <Panel id="ends" title="Ends and corners" summary={endsOn(g).length ? t('live') : ''} defaultOpen={false}><Ends {...props} /></Panel>;
};
const Ends = ({ project, apply, current, pointSel, gridSel = null, onFontTab = false }) => {
  const t = useT(); const g = project.glyphs[current];
  const [end, setEnd] = useState('slab'); const [size, setSize] = useState(100); const [flip, setFlip] = useState(false); const [own, setOwn] = useState(''); const [level, setLevel] = useState(true);
  const widest = useMemo(() => (commonStems(project, { glyphs: 40 }).x[0]?.w || project.upm * 0.12) * 1.6, [project]);
  const names = useMemo(() => new Set(project.glyphs.filter(x => !x.removed && x.contours?.length).map(x => x.name)), [project.glyphs]);
  const tiles = useMemo(() => ENDS.map(e => ({ ...e, d: preview(e.id) })), []);
  if (!g) return null;
  const all = onFontTab || g.components?.length ? [] : endsOf(g, widest); const spots = all.filter(s => !s[4]); const picked = endsPicked(g, all, pointSel); const strokes = new Set(livePieces(g).filter(x => x.item.kind !== 'ends').flatMap(x => x.idx)); const onStrokes = spots.some(s => strokes.has(s[0]));
  const unknown = !!own.trim() && !names.has(own.trim()); // no glyph of that name: nothing to set, rather than another end
  const use = own.trim() ? `glyph:${own.trim()}` : end;
  const put = (list, id = use) => apply(p => setEnds(p, current, list, { end: id, size, flip, level }), id ? 'Set the ends of strokes' : 'Removed ends of strokes');
  const putAll = () => {
    const gids = gridSel?.size > 1 ? [...gridSel] : project.glyphs.flatMap((x, i) => (!x.removed && x.contours?.length && x.unicodes.some(cp => /[\p{L}\p{N}]/u.test(String.fromCodePoint(cp))) ? [i] : []));
    let n = 0; apply(p => gids.reduce((q, i) => { const list = q.glyphs[i].components?.length ? [] : seenEnds(q.glyphs[i], widest); if (!list.length) return q; n++; return setEnds(q, i, list, { end: use, size, flip, level }); }, p), 'Set the ends of every stroke');
    setTimeout(() => (n ? toast.success(`${plural(n, 'glyph')} changed`, { id: 'ends' }) : toast(t('No ends of strokes were found.'), { id: 'ends' })), 0);
  };
  const has = endsOn(g);
  const resize = (patch) => { if (has.length) apply(p => changePieces(p, [current], it => (it.kind === 'ends' ? { ...it, ends: it.ends.map(e => (e.corner ? e : { ...e, ...patch })) } : it)), 'Changed the ends', { merge: true }); };
  // a picture pressed goes at once on the chosen end, or takes the place of the ends that are there; with neither it waits for a button
  const choose = (id) => { setEnd(id); setOwn(''); if (onFontTab) return; if (picked.length) put(picked, id); else if (has.length) resize({ end: id }); };
  return (
    <>
      <div className="grid grid-cols-6 gap-1">
        {tiles.map(e => <button key={e.id} type="button" title={e.name} aria-label={e.name} aria-pressed={!own && end === e.id} onClick={() => choose(e.id)} className={cn('h-12 rounded-md border', !own && end === e.id ? 'border-brand-500 bg-brand-50 dark:bg-brand-900/40' : 'border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800')}><svg viewBox="-15 -85 130 130" className="w-full h-full" aria-hidden="true"><path d={e.d} transform="scale(1,-1)" className="fill-gray-800 dark:fill-gray-200" /></svg></button>)}
      </div>
      <input value={own} onChange={e => setOwn(e.target.value)} placeholder={t('Or a glyph you drew as an end')} aria-label={t('Glyph used as an end')} aria-invalid={unknown || undefined} className={cn(fieldCls, 'mt-2', unknown && 'border-amber-400')} />
      {unknown && <p role="status" className="mt-1 text-[11px] text-amber-700 dark:text-amber-400">{t('No drawn glyph has this name.')}</p>}
      <div className="flex items-center gap-2 mt-2 text-[11px] text-gray-500 dark:text-gray-400"><span>{t('Size')}</span><input type="range" min={30} max={220} value={size} onChange={e => { const v = Number(e.target.value); setSize(v); resize({ size: v }); }} aria-label={t('Size of the ends')} className="flex-1 accent-brand-600" /><span className="w-9 tabular-nums">{size}%</span><IconBtn icon={FlipHorizontal2} label="Mirror the end" active={flip} onClick={() => { setFlip(f => !f); resize({ flip: !flip }); }} className="w-7 h-7" size={14} /></div>
      <label className="flex items-center gap-1.5 mt-2 text-[11px] text-gray-600 dark:text-gray-300" title={t('An end the pen left slanted, bent or round is cut straight before the new one goes on. Off: it keeps its slant.')}><input type="checkbox" checked={level} onChange={e => setLevel(e.target.checked)} className="accent-brand-600" />{t('Cut the end straight first')}</label>
      {!onFontTab && !spots.length && <p role="status" data-no-ends className="mt-2 text-[11px] leading-snug text-gray-600 dark:text-gray-300">{t(g.components?.length ? 'This glyph is built from parts. Its ends belong to the letters it is made of.' : 'No ends of strokes in this glyph: an end closes two sides that run side by side.')}</p>}
      <div className="flex flex-wrap gap-1.5 mt-2">
        {!onFontTab && <button type="button" className={btn} disabled={!picked.length || unknown} title={t('Select a point at the end of a stroke first')} onClick={() => put(picked)}>{t('Selected end')}</button>}
        {!onFontTab && <button type="button" className={btn} disabled={!spots.length || unknown} onClick={() => put(spots)}>{t('Every end here')} {spots.length ? `(${spots.length})` : ''}</button>}
        <button type="button" className={btn} disabled={unknown} onClick={putAll}>{gridSel?.size > 1 ? t('Selected glyphs') : t('Whole font')}</button>
        {has.length > 0 && !onFontTab && <button type="button" className={btn} onClick={() => apply(p => has.reduce((q, x) => { const it = livePieces(q.glyphs[current]).find(y => y.item.id === x.item.id); return it ? setEnds(q, current, it.item.ends.filter(e => !e.corner).map(e => [it.idx[0], e.i, true]), { end: null }) : q; }, p), 'Removed ends of strokes')}>{t('Take them off')}</button>}
      </div>
      <Corners project={project} apply={apply} current={current} pointSel={pointSel} gridSel={gridSel} onFontTab={onFontTab} widest={widest} names={names} />
      <p className="mt-2 text-[11px] leading-snug text-gray-500 dark:text-gray-400">{t('Select a point at an end, then press a picture; or put it on every end. Ends stay live until the stroke is changed by hand; an end made from a glyph follows that glyph.')}{onStrokes && ` ${t('A brush stroke becomes an outline when it gets one.')}`}</p>
    </>
  );
};

export const StretchPanel = ({ project, apply, current }) => {
  const t = useT(); const g = project.glyphs[current]; const [name, setName] = useState('');
  if (!g || g.components?.length) return null;
  const src = project.glyphs.find(x => !x.removed && x.name === name.trim() && x.contours?.length && x !== g); const parts = livePieces(g).filter(x => x.item.kind === 'part').map(pieceNow);
  const change = (id, patch) => apply(p => changePieces(p, [current], it => (it.id === id ? { ...it, ...patch } : it)), 'Stretched a part', { merge: true });
  return (
    <Panel id="stretch" title="Stretching parts" summary={parts.length ? plural(parts.length, 'part') : ''} defaultOpen={parts.length > 0}>
      <form className="flex gap-1.5" onSubmit={(e) => { e.preventDefault(); if (!src) return; const b = exactBounds(src.contours); apply(p => addPiece(p, current, partPiece(p, src.name, { x: b.xMin, y: b.yMin })), `Added ${src.name} as a part`); setName(''); }}>
        <input value={name} onChange={e => setName(e.target.value)} list="stretch-names" placeholder={t('Name of the glyph to use')} aria-label={t('Glyph to use as a part')} className={fieldCls} />
        <datalist id="stretch-names">{project.glyphs.filter(x => !x.removed && x.contours?.length).slice(0, 500).map(x => <option key={x.name} value={x.name} />)}</datalist>
        <button type="submit" disabled={!src} className={btn}>{t('Add')}</button>
      </form>
      {parts.map(it => (
        <div key={it.id} className="mt-2 rounded-md border border-gray-200 dark:border-gray-700 p-2">
          <div className="flex items-center text-[11px]"><span className="flex-1 truncate font-medium text-gray-800 dark:text-gray-100">{it.part}</span>
            <IconBtn icon={FlipHorizontal2} label="Mirror left to right" active={!!it.flipX} onClick={() => change(it.id, { flipX: !it.flipX })} className="w-6 h-6" size={13} /><IconBtn icon={FlipVertical2} label="Mirror top to bottom" active={!!it.flipY} onClick={() => change(it.id, { flipY: !it.flipY })} className="w-6 h-6" size={13} />
            <IconBtn icon={Trash2} label="Remove the part" onClick={() => apply(p => removePiece(p, current, it.id), 'Removed a part')} className="w-6 h-6" size={13} /></div>
          <div className="grid grid-cols-4 gap-1.5">{[['Left', 'x'], ['Bottom', 'y'], ['Width', 'w'], ['Height', 'h']].map(([label, k]) => <NumberField key={k} label={t(label)} value={it[k]} min={k === 'w' || k === 'h' ? 5 : undefined} onChange={v => change(it.id, { [k]: v })} />)}</div>
          {slidersOf(project, it.part).map((s) => { const v = (it.slides || []).find(x => x[0] === s.glyph)?.[1] || 0; const set = (to) => change(it.id, { slides: [...(it.slides || []).filter(x => x[0] !== s.glyph), ...(to ? [[s.glyph, to]] : [])] }); return <div key={s.glyph} className="mt-1.5 flex items-center gap-2 text-[11px] text-gray-600 dark:text-gray-300" data-part-slider><span className="shrink-0 max-w-[5rem] truncate">{s.name}</span>{s.fits ? <><input type="range" min={-50} max={150} value={v} onChange={e => set(Number(e.target.value))} aria-label={`${s.name}: ${it.part}`} className="flex-1 min-w-0 accent-brand-600" /><span className="w-10 text-right tabular-nums">{v}%</span></> : <span className="text-amber-700 dark:text-amber-300">{t('its other end has other points')}</span>}</div>; })}
          <div className="mt-1.5 flex items-center gap-2 text-[11px] text-gray-600 dark:text-gray-300" data-curl><span className="shrink-0">{t('Curl')}</span><input type="range" min={-180} max={180} step={3} value={it.curl || 0} onChange={(e) => { const v = Number(e.target.value); change(it.id, { curl: Math.abs(v) < 6 ? undefined : v }); }} onKeyDown={(e) => { const to = it.curl ? null : curlByKey(e.key); if (to) { e.preventDefault(); change(it.id, { curl: to }); } }} aria-label={t('Curl of {n}', { n: it.part })} aria-valuetext={`${it.curl || 0}°`} className="flex-1 min-w-0 accent-brand-600" /><span className="w-10 text-right tabular-nums">{it.curl || 0}°</span></div>
          {!!it.curl && <label className="flex items-center gap-1.5 text-[11px] text-gray-600 dark:text-gray-300 [@media(pointer:coarse)]:min-h-10"><input type="checkbox" checked={!!it.curlFar} onChange={e => change(it.id, { curlFar: e.target.checked || undefined })} className="accent-brand-600" />{t('Hold the other end still')}</label>}
        </div>
      ))}
      <p className="mt-2 text-[11px] leading-snug text-gray-500 dark:text-gray-400">{t('Its strokes keep their thickness while it gets wider, taller or more curled. When the glyph it comes from changes, it changes too.')}</p>
    </Panel>
  );
};

export const WritingGuidesPanel = ({ guides, onGuides, upm = 1000, italic = 0, arabic = false }) => {
  // only what was chosen is kept: the usual nib goes by each font's size
  const t = useT(); const v = guidesOf(guides, upm, italic); const set = (patch) => onGuides({ ...(guides || {}), ...patch });
  const tick = (k, label) => <label className="flex items-center gap-1.5 text-[11px] text-gray-600 dark:text-gray-300"><input type="checkbox" checked={!!v[k]} disabled={!v.on} onChange={e => set({ [k]: e.target.checked })} className="accent-brand-600" />{t(label)}</label>;
  return (
    <Panel id="writing" title="Writing guides" summary={v.on ? `${v.angle}°` : ''} defaultOpen={!!v.on}>
      <label className="flex items-center gap-1.5 text-[11px] font-medium text-gray-800 dark:text-gray-100"><input type="checkbox" checked={!!v.on} onChange={e => set({ on: e.target.checked })} className="accent-brand-600" />{t('Show them behind the letter')}</label>
      {v.on && <><div className="grid grid-cols-2 gap-1.5 my-2"><NumberField label={t('Pen angle °')} value={v.angle} min={-90} max={90} onChange={angle => set({ angle })} /><NumberField label={t('Nib width')} value={v.nib} min={Math.max(1, Math.round(upm * 0.01))} max={Math.round(upm * 0.4)} onChange={nib => set({ nib })} /><NumberField label={t('Nibs above the line')} value={v.up} min={0} max={20} onChange={up => set({ up })} /><NumberField label={t('Nibs below')} value={v.down} min={0} max={20} onChange={down => set({ down })} /></div>
        <div className="space-y-1">{tick('angles', 'Lines at the pen’s angle')}{tick('ladder', 'Heights in nib widths')}{tick('dots', 'Dots of the pen (nuqta)')}{tick('order', 'Order of the strokes')}{tick('slants', 'Lines at the letter’s slant')}</div>
        {v.slants && <div className="grid grid-cols-2 gap-1.5 mt-2" data-slants><NumberField label={t('Slant °, right of upright')} value={v.slant} round={false} min={-60} max={60} onChange={slant => set({ slant })} /><NumberField label={t('Between the lines')} value={v.gap} min={10} max={upm} onChange={gap => set({ gap })} /></div>}
        {v.dots && <div className="mt-2" data-dots>
          <NumberField label={t('Dots side by side')} value={v.across} min={1} max={12} onChange={across => set({ across })} />
          {arabic && <div className="mt-1.5 flex flex-wrap gap-1" role="group" aria-label={t('Height of the alif, in dots')}><span className="w-full text-[11px] text-gray-500 dark:text-gray-400">{t('Height of the alif, in dots')}</span>{ALIF_DOTS.map(([name, n]) => <button key={name} type="button" onClick={() => set({ up: n })} className="h-6 [@media(pointer:coarse)]:h-9 px-2 rounded-md border border-gray-200 dark:border-gray-700 text-[11px] text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800">{t(name)} {n}</button>)}</div>}
        </div>}</>}
    </Panel>
  );
};

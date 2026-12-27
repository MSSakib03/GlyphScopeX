// Versions of the letter being drawn (versions.js): keep it as it is under a name, see every kept state as a small
// picture, look at one beside the letter as it is now (or over it), and go back to it. Going back is one change, so
// one step of Undo brings back what was drawn. The list is a part of the Layers side panel; the window with the two
// drawings also opens when the page gets the event `gsx:versions` (see OPEN_VERSIONS).

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, History, Pencil, RotateCcw, Trash2, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { Button, DialogPanel, Segmented } from '../components/UIComponents';
import { cn, plural } from '../utils/utils';
import { useT } from '../fontlab/i18n';
import { contoursToPath } from '../fontlab/engine/outline';
import { resolveContours } from '../fontlab/engine/project';
import { keepVersion, versionsOf, restoreVersion, renameVersion, dropVersion, nextVersionName, versionShown, versionDiff, MAX_AUTO, MAX_VERSIONS } from '../fontlab/engine/versions';
import { previewBox, useEscape } from './toolHelpers';
import GlyphThumb from './GlyphThumb';
import { Panel } from './ui';
import { fieldCls } from './styles';

/** The name of the event that opens the window of versions: `window.dispatchEvent(new CustomEvent(OPEN_VERSIONS))`. */
export const OPEN_VERSIONS = 'gsx:versions';

const BTN = `h-8 [@media(pointer:coarse)]:h-10`;
const when = (at) => { try { return new Date(at).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); } catch { return ''; } };
/** What a version shows in the master that is open: its own drawing there, else the main one. */
const drawingOf = (v, master) => { const m = master && v.masters?.[master]; return m?.contours?.length ? { contours: m.contours, advance: m.advance } : { contours: v.contours, advance: v.advance }; };
const signed = (n, t, one, many) => (n > 0 ? t('{n} more', { n: plural(n, one, many) }) : t('{n} fewer', { n: plural(-n, one, many) }));
/** In words, how a version differs from the letter as it is. */
const diffText = (t, d) => { const parts = []; if (d.contours) parts.push(signed(d.contours, t, 'shape', 'shapes')); if (d.points) parts.push(signed(d.points, t, 'point', 'points')); if (d.advance) parts.push(d.advance > 0 ? t('{n} wider', { n: d.advance }) : t('{n} narrower', { n: -d.advance })); return parts.length ? parts.join(', ') : t('The same points and width: only their places differ'); };

/** One drawing in a frame that both share, so the two are seen at one size. */
const Drawing = ({ d, box, label, className }) => {
  const path = contoursToPath(d.contours, 1);
  return (
    <svg viewBox={box} className={cn('block', className)} role="img" aria-label={label} preserveAspectRatio="xMidYMid meet">
      <g transform="scale(1,-1)">
        <line x1={-10000} x2={10000} y1={0} y2={0} className="stroke-gray-300 dark:stroke-gray-700" strokeWidth={1} vectorEffect="non-scaling-stroke" />
        <line x1={0} x2={0} y1={-10000} y2={10000} className="stroke-gray-200 dark:stroke-gray-800" strokeWidth={1} vectorEffect="non-scaling-stroke" strokeDasharray="3 3" />
        {d.advance > 0 && <line x1={d.advance} x2={d.advance} y1={-10000} y2={10000} className="stroke-gray-200 dark:stroke-gray-800" strokeWidth={1} vectorEffect="non-scaling-stroke" strokeDasharray="3 3" />}
        {path && <path d={path} className="fill-gray-900 dark:fill-gray-100" fillRule="nonzero" />}
      </g>
    </svg>
  );
};
/** Two drawings in one frame: the letter as it is in grey, the version as a red line over it. */
const Over = ({ now, then, label }) => {
  const all = [...now.contours, ...then.contours]; const a = contoursToPath(now.contours, 1); const b = contoursToPath(then.contours, 1);
  return (
    <svg viewBox={previewBox(all, Math.max(now.advance, then.advance))} className="block w-full h-full" role="img" aria-label={label} preserveAspectRatio="xMidYMid meet">
      <g transform="scale(1,-1)">
        <line x1={-10000} x2={10000} y1={0} y2={0} className="stroke-gray-300 dark:stroke-gray-700" strokeWidth={1} vectorEffect="non-scaling-stroke" />
        {a && <path d={a} className="fill-gray-300 dark:fill-gray-600" fillRule="nonzero" />}
        {b && <path d={b} fill="none" className="stroke-rose-600 dark:stroke-rose-400" strokeWidth={2} vectorEffect="non-scaling-stroke" />}
      </g>
    </svg>
  );
};

const Compare = ({ g, name, now, list, master, startId, shownId, onRestore, onDrop, onClose }) => {
  const t = useT(); const [id, setId] = useState(startId); const [view, setView] = useState('side');
  useEscape(onClose);
  const v = list.find(x => x.id === id) || list[0];
  useEffect(() => { if (!v) onClose(); }, [v, onClose]);
  if (!v) return null;
  const then = drawingOf(v, master); const same = shownId === v.id; const box = previewBox([...now.contours, ...then.contours], Math.max(now.advance, then.advance));
  // (in the page itself, not in the side panel: on a phone the panel is a sheet under the bars, and the window would be under them too)
  return createPortal((
    <div className="fixed inset-0 z-[70] bg-gray-950/40 flex items-start sm:items-center justify-center p-2 sm:p-6" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <DialogPanel role="dialog" aria-modal="true" aria-label={t('Versions of {name}', { name })} className="touch-40 w-full max-w-3xl max-h-[92dvh] flex flex-col rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 shadow-2xl overflow-hidden">
        <div className="flex items-center gap-2 pl-4 pr-2 py-2 border-b border-gray-100 dark:border-gray-800">
          <History size={16} className="shrink-0 text-brand-600 dark:text-brand-400" />
          <h2 className="flex-1 min-w-0 truncate text-sm font-semibold text-gray-900 dark:text-white">{t('Versions of {name}', { name })}</h2>
          <span className="shrink-0 w-36 sm:w-44 whitespace-nowrap"><Segmented ariaLabel={t('How the two are shown')} size="xs" value={view} onChange={setView} options={[{ value: 'side', label: t('Side by side') }, { value: 'over', label: t('On top') }]} /></span>
          <button type="button" onClick={onClose} aria-label={t('Close')} className="w-9 h-8 [@media(pointer:coarse)]:w-10 [@media(pointer:coarse)]:h-10 shrink-0 inline-flex items-center justify-center rounded-md text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800"><X size={16} /></button>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-3 sm:p-4 space-y-3">
          {view === 'side' ? (
            <div className="grid grid-cols-2 gap-2 sm:gap-3">
              {[[t('Now'), now, 'now'], [v.name, then, 'then']].map(([label, d, k]) => (
                <figure key={k} className="min-w-0 rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950">
                  <Drawing d={d} box={box} label={label} className="w-full h-40 sm:h-64" />
                  <figcaption className="px-2 py-1.5 border-t border-gray-200 dark:border-gray-800 text-xs text-gray-700 dark:text-gray-200 truncate"><span className="font-semibold">{label}</span>{k === 'then' && <span className="text-gray-500 dark:text-gray-400"> · {when(v.at)}</span>}</figcaption>
                </figure>
              ))}
            </div>
          ) : (
            <figure className="rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950">
              <div className="h-56 sm:h-72"><Over now={now} then={then} label={t('{name} over the letter as it is now', { name: v.name })} /></div>
              <figcaption className="px-2 py-1.5 border-t border-gray-200 dark:border-gray-800 text-xs text-gray-600 dark:text-gray-300"><span className="inline-block w-3 h-3 mr-1 align-[-1px] rounded-sm bg-gray-300 dark:bg-gray-600" />{t('Now')}<span className="inline-block w-3 h-0.5 ml-3 mr-1 align-middle bg-rose-600 dark:bg-rose-400" />{v.name}</figcaption>
            </figure>
          )}
          <p className="text-xs text-gray-600 dark:text-gray-300" role="status">{same ? t('The letter is exactly as this version has it.') : t('This version has: {what}.', { what: diffText(t, versionDiff({ ...g, contours: now.contours, advance: now.advance }, { ...v, ...then })) })}</p>
          <ul className="flex gap-2 overflow-x-auto custom-scrollbar pb-1" aria-label={t('Kept versions')}>
            {list.map(x => (
              <li key={x.id} className="shrink-0"><button type="button" onClick={() => setId(x.id)} aria-pressed={x.id === v.id} className={cn('w-24 rounded-lg border text-left', x.id === v.id ? 'border-brand-500 ring-2 ring-brand-500/30' : 'border-gray-200 dark:border-gray-700 hover:border-gray-400')}>
                <GlyphThumb {...drawingOf(x, master)} guides={false} className="w-full h-14" label="" />
                <span className="block px-1.5 py-1 text-[11px] text-gray-700 dark:text-gray-200 truncate">{x.name}</span>
              </button></li>
            ))}
          </ul>
        </div>
        <div className="flex flex-wrap items-center gap-2 px-4 py-2.5 border-t border-gray-100 dark:border-gray-800">
          <Button variant="danger" size="sm" className={BTN} onClick={() => onDrop(v)}><Trash2 size={13} /> {t('Delete this version')}</Button>
          <span className="flex-1" />
          <span className="text-[11px] text-gray-500 dark:text-gray-400">{t('Undo brings back what is drawn now.')}</span>
          <Button size="sm" className={BTN} disabled={same} title={same ? t('The letter is as this version has it') : undefined} onClick={() => onRestore(v)}><RotateCcw size={13} /> {t('Go back to this version')}</Button>
        </div>
      </DialogPanel>
    </div>
  ), document.body);
};

/**
 * @param {object} project  the whole font  @param {number} current  the glyph  @param {function} apply  (fn, label) → truthy when the font changed
 * @param {string|null} master  the master that is open, when it is not the main one
 * (Give it the glyph's number as its key: what is typed and what is open belong to one letter.)
 */
const VersionsPanel = ({ project, apply, current, master = null }) => {
  const t = useT(); const g = project.glyphs[current];
  const kept = g?.meta?.versions; const list = useMemo(() => versionsOf({ meta: { versions: kept } }), [kept]);
  const shownId = useMemo(() => versionShown(g), [g]);
  const [name, setName] = useState(''); const [naming, setNaming] = useState(null); const [open, setOpen] = useState(null); const box = useRef(null);
  // the drawing screen (or anything else) asks for the window
  useEffect(() => { const on = () => { if (list.length) setOpen(list[0].id); else { toast(t('No version of this letter is kept yet. Keep one in the panel at the right: History, Versions.'), { id: 'versions-none' }); box.current?.scrollIntoView?.({ block: 'nearest' }); } }; window.addEventListener(OPEN_VERSIONS, on); return () => window.removeEventListener(OPEN_VERSIONS, on); }, [list, t]);
  if (!g || g.removed) return null;
  const now = master && g.meta?.masters?.[master]?.contours?.length ? { contours: g.meta.masters[master].contours, advance: g.meta.masters[master].advance } : { contours: g.components?.length ? resolveContours(project, current) : g.contours, advance: g.advance };
  const empty = !g.contours?.length && !g.components?.length;

  const keep = () => {
    let res = null; const label = name.trim() || nextVersionName(g);
    apply((p) => { res = keepVersion(p, current, label); return res.project; }, t('Kept a version: {name}', { name: label }));
    if (res?.why === 'same') { toast(t('The newest version is this very state.'), { id: 'version-same' }); return; }
    if (res?.id) { setName(''); toast.success(res.dropped ? t('Kept “{name}”. The oldest version, “{old}”, made room: a letter keeps {n}.', { name: label, old: res.dropped, n: MAX_VERSIONS }) : t('Kept “{name}”.', { name: label }), { id: 'version-kept' }); }
  };
  const restore = (v) => { if (apply(p => restoreVersion(p, current, v.id), t('Went back to the version {name}', { name: v.name }))) toast.success(t('The letter is as in “{name}”. Undo brings back what was drawn.', { name: v.name }), { id: 'version-back' }); };
  const drop = (v) => { apply(p => dropVersion(p, current, v.id), t('Deleted the version {name}', { name: v.name })); };
  const rename = (v, to) => { setNaming(null); if (to.trim() && to.trim() !== v.name) apply(p => renameVersion(p, current, v.id, to), t('Renamed a version')); };

  return (
    <>
      <Panel id="versions" title="Versions" summary={list.length ? t('{n} kept', { n: list.length }) : t('none kept')}>
        <div ref={box} className="space-y-2" data-versions>
          <p className="text-[11px] leading-snug text-gray-500 dark:text-gray-400">{t('Keep the letter as it is before you try something, and go back to it if the try was no better. The Studio keeps the last {n} states you went on from by itself; name one to keep it for good.', { n: MAX_AUTO })}</p>
          <form className="flex items-center gap-1.5" onSubmit={(e) => { e.preventDefault(); if (!empty) keep(); }}>
            <input value={name} onChange={e => setName(e.target.value)} maxLength={60} aria-label={t('Name of the version')} placeholder={t('Before the new bowl')} className={cn(fieldCls, BTN, 'flex-1 min-w-0')} />
            <Button size="xs" type="submit" className={cn(BTN, 'shrink-0')} disabled={empty} title={empty ? t('Nothing is drawn yet') : t('Keep the letter as it is now')}><Check size={13} /> {t('Keep')}</Button>
          </form>
          {list.length > 0 && (
            <ul className="space-y-1" aria-label={t('Kept versions')}>
              {list.map(v => (
                <li key={v.id} className={cn('flex items-center gap-1.5 rounded-md border px-1 py-1', shownId === v.id ? 'border-brand-300 dark:border-brand-700 bg-brand-50/60 dark:bg-brand-900/20' : 'border-gray-200 dark:border-gray-800')}>
                  <button type="button" onClick={() => setOpen(v.id)} title={t('Look at it beside the letter as it is now')} aria-label={t('Compare {name} with the letter as it is now', { name: v.name })} className="shrink-0 w-10 h-10 rounded bg-gray-50 dark:bg-gray-950 border border-gray-200 dark:border-gray-800 hover:border-brand-400">
                    <GlyphThumb {...drawingOf(v, master)} guides={false} className="w-full h-full" label="" />
                  </button>
                  <div className="flex-1 min-w-0">
                    {naming === v.id
                      ? <input autoFocus defaultValue={v.name} maxLength={60} aria-label={t('Name of the version')} onBlur={e => rename(v, e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.stopPropagation(); setNaming(null); } }} className={cn(fieldCls, 'h-7')} />
                      : <div className="text-xs text-gray-900 dark:text-gray-100 truncate" title={v.name}>{v.name}</div>}
                    <div className="text-[11px] text-gray-500 dark:text-gray-400 truncate">{shownId === v.id ? t('as the letter is now') : when(v.at)}{v.auto && <span data-auto-version> · {t('kept by itself')}</span>}</div>
                  </div>
                  <button type="button" onClick={() => setNaming(v.id)} aria-label={t('Rename {name}', { name: v.name })} title={t('Rename')} className={cn(BTN, 'w-8 [@media(pointer:coarse)]:w-10 shrink-0 inline-flex items-center justify-center rounded-md text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800')}><Pencil size={13} /></button>
                  <button type="button" onClick={() => restore(v)} disabled={shownId === v.id} aria-label={t('Go back to {name}', { name: v.name })} title={shownId === v.id ? t('The letter is as this version has it') : t('Go back to this version')} className={cn(BTN, 'w-8 [@media(pointer:coarse)]:w-10 shrink-0 inline-flex items-center justify-center rounded-md text-brand-700 dark:text-brand-300 hover:bg-brand-50 dark:hover:bg-gray-800 disabled:opacity-40')}><RotateCcw size={14} /></button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Panel>
      {open && list.length > 0 && <Compare g={g} name={g.unicodes?.length ? String.fromCodePoint(g.unicodes[0]) : g.name} now={now} list={list} master={master} startId={open} shownId={shownId} onRestore={(v) => { restore(v); setOpen(null); }} onDrop={drop} onClose={() => setOpen(null)} />}
    </>
  );
};

export default VersionsPanel;

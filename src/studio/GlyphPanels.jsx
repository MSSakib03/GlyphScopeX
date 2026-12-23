// Inspector panels for the glyph being drawn, as in FontLab's Layers, Anchors and Guides panels:
// what lies behind the outline (the background and the picture to trace), the places where marks
// attach, and the glyph's own guides.

import React from 'react';
import { Eye, EyeOff, Lock, Unlock, Trash2, ScanLine } from 'lucide-react';
import { cn, plural } from '../utils/utils';
import { setMeta, setSource, sourceOf } from '../fontlab/engine/source';
import { setAnchors } from '../fontlab/engine/anchors';
import { useT } from '../fontlab/i18n';
import NumberField from './NumberField';
import { Panel, IconBtn } from './ui';
import PartsPanel from './PartsPanel';

const Row = ({ children, className }) => <div className={cn('flex items-center gap-1.5 text-xs text-gray-700 dark:text-gray-300', className)}>{children}</div>;

export const LayersPanel = ({ project, apply, current, onTrace }) => {
  const t = useT();
  const g = project.glyphs[current];
  const img = g.meta?.image;
  const bg = g.meta?.background;
  const meta = (patch, label) => apply((p) => setMeta(p, [current], patch), label);
  // the picture as it is when the change is made; a slider being moved is one step
  const setImage = (fn, label, merge = false) => apply((p) => { const now = p.glyphs[current]?.meta?.image; return now ? setMeta(p, [current], { image: { ...now, ...fn(now) } }) : p; }, label, { merge });
  return (
    <Panel id="layers" title="Layers" summary={[img && t('Picture'), bg && t('Background')].filter(Boolean).join(', ')} defaultOpen={!!img}>
      <div className="space-y-1.5">
        <Row><span className="w-2.5 h-2.5 rounded-sm bg-gray-900 dark:bg-gray-100" /><span className="flex-1">{t('Outline')}</span><span className="text-[11px] text-gray-500 dark:text-gray-400">{plural(g.contours.length, 'contour')}</span></Row>
        {bg ? (
          <Row><span className="w-2.5 h-2.5 rounded-sm bg-sky-400/60" /><span className="flex-1">{t('Background')}</span>
            <IconBtn icon={Trash2} label="Clear the background" onClick={() => meta({ background: undefined }, t('Cleared the background'))} className="w-6 h-6" size={13} />
          </Row>
        ) : null}
        {img ? (
          <>
            <Row><img src={img.src} alt="" className="w-6 h-6 object-cover rounded border border-gray-200 dark:border-gray-700" /><span className="flex-1">{t('Picture to trace')}</span>
              <IconBtn icon={img.hidden ? EyeOff : Eye} label={img.hidden ? 'Show the picture' : 'Hide the picture'} onClick={() => setImage(now => ({ hidden: !now.hidden }), t('Picture shown or hidden'))} className="w-6 h-6" size={13} />
              <IconBtn icon={img.locked ? Lock : Unlock} label={img.locked ? 'Unlock the picture' : 'Lock the picture'} active={!!img.locked} onClick={() => setImage(now => ({ locked: !now.locked }), t('Picture locked or unlocked'))} className="w-6 h-6" size={13} />
              <IconBtn icon={Trash2} label="Remove the picture" onClick={() => meta({ image: undefined }, t('Removed the picture'))} className="w-6 h-6" size={13} />
            </Row>
            <label className="flex items-center gap-2 text-[11px] text-gray-500 dark:text-gray-400">{t('Opacity')}
              <input type="range" min={10} max={100} value={Math.round((img.opacity ?? 0.5) * 100)} onChange={(e) => { const opacity = Number(e.target.value) / 100; setImage(() => ({ opacity }), t('Picture opacity'), true); }} className="flex-1 accent-brand-600" />
            </label>
            <div className="grid grid-cols-4 gap-1.5">
              {[['x', 'X'], ['y', 'Y'], ['w', 'W'], ['h', 'H']].map(([k, label]) => (
                <NumberField key={k} label={label} value={img[k]} min={k === 'w' || k === 'h' ? 10 : -100000} onChange={(v) => setImage((now) => {
                  const ratio = now.w / Math.max(1, now.h);
                  return k === 'w' ? { w: v, h: Math.round(v / ratio) } : k === 'h' ? { h: v, w: Math.round(v * ratio) } : { [k]: v };
                }, t('Moved the picture'))} />
              ))}
            </div>
            <button type="button" onClick={onTrace} className="w-full flex items-center justify-center gap-1.5 h-7 rounded-md text-[11px] font-semibold bg-brand-600 text-white hover:bg-brand-700"><ScanLine size={13} /> {t('Trace the picture')}</button>
          </>
        ) : <p className="text-[11px] text-gray-500 dark:text-gray-400">{t('Drop or paste a picture on the glyph to trace it, or use the Picture tool (I).')}</p>}
      </div>
    </Panel>
  );
};

export const AnchorsPanel = ({ project, apply, current }) => {
  const t = useT();
  const g = project.glyphs[current];
  const list = [];
  (project.anchors || []).forEach(c => ['bases', 'marks'].forEach(role => { const at = c[role]?.[g.name]; if (at) list.push({ c, role, at }); }));
  return (
    <Panel id="anchors" title="Anchors" summary={list.length ? String(list.length) : ''} defaultOpen={list.length > 0}>
      {!list.length ? <p className="text-[11px] text-gray-500 dark:text-gray-400">{t('No anchors. Use the Anchor tool (Shift+A) to place one where marks should attach.')}</p> : (
        <ul className="space-y-1.5">
          {list.map(({ c, role, at }) => (
            <li key={`${c.id}${role}`} className="flex items-end gap-1.5">
              <span className={cn('text-xs font-medium w-[4.75rem] shrink-0 truncate pb-1', role === 'marks' ? 'text-violet-700 dark:text-violet-300' : 'text-red-700 dark:text-red-300')} title={role === 'marks' ? t('This mark attaches here') : t('Marks attach here')}>{role === 'marks' ? `_${c.name}` : c.name}</span>
              <NumberField label="X" value={at[0]} onChange={(v) => apply((p) => setAnchors(p, c.id, role, [[g.name, [v, at[1]]]]), t('Moved an anchor'))} className="flex-1" />
              <NumberField label="Y" value={at[1]} onChange={(v) => apply((p) => setAnchors(p, c.id, role, [[g.name, [at[0], v]]]), t('Moved an anchor'))} className="flex-1" />
              <IconBtn icon={Trash2} label="Remove the anchor" onClick={() => apply((p) => setAnchors(p, c.id, role, [[g.name, null]]), t('Removed an anchor'))} className="w-6 h-6 mb-0.5" size={13} />
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
};

export const GuidesPanel = ({ project, apply, current }) => {
  const t = useT();
  const g = project.glyphs[current];
  const guides = g.meta?.guides || [];
  const setList = (next, label) => apply((p) => setMeta(p, [current], { guides: next }), label);
  return (
    <Panel id="guides" title="Guides" summary={guides.length ? String(guides.length) : ''} defaultOpen={false}>
      {!guides.length && <p className="text-[11px] text-gray-500 dark:text-gray-400">{t('Drag from a ruler to make a guide; drag it back onto the ruler to remove it.')}</p>}
      <ul className="space-y-1.5">
        {guides.map((gd, i) => {
          const axis = Number.isFinite(gd.y) ? 'y' : 'x';
          return (
            <li key={i} className="flex items-end gap-1.5">
              <NumberField label={axis === 'y' ? t('Level at y') : t('Upright at x')} value={gd[axis]} onChange={(v) => setList(guides.map((x, k) => (k === i ? { ...x, [axis]: v } : x)), t('Moved a guide'))} className="flex-1" />
              <button type="button" onClick={() => apply((p) => {
                const settings = sourceOf(p).settings || {};
                const font = [...(settings.guides || []), { [axis]: gd[axis], label: gd.name || 'Guide' }];
                return setMeta(setSource(p, { settings: { ...settings, guides: font } }), [current], { guides: guides.filter((_, k) => k !== i) });
              }, t('Made a font guide'))} className="text-[11px] text-brand-700 dark:text-brand-300 hover:underline pb-1.5" title={t('Show it in every glyph')}>{t('For the font')}</button>
              <IconBtn icon={Trash2} label="Remove the guide" onClick={() => setList(guides.filter((_, k) => k !== i), t('Removed a guide'))} className="w-6 h-6 mb-0.5" size={13} />
            </li>
          );
        })}
      </ul>
    </Panel>
  );
};

export const PartsLibraryPanel = ({ project, apply, current, pointSel }) => (
  <Panel id="parts" title="Parts library" defaultOpen={false}>
    <PartsPanel project={project} apply={apply} current={current} pointSel={pointSel} />
  </Panel>
);

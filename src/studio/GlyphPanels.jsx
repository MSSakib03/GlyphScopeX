// Inspector panels for the glyph being drawn, as in FontLab's Layers, Anchors and Guides panels:
// what lies behind the outline (the background and the picture to trace), the places where marks
// attach, and the glyph's own guides.

import React, { useMemo } from 'react';
import { Eye, EyeOff, Lock, Unlock, Trash2, ScanLine } from 'lucide-react';
import { cn, plural } from '../utils/utils';
import { setMeta, setSource, sourceOf } from '../fontlab/engine/source';
import { addAnchorClass, anchorsFromFont, readFontAnchors, setAnchors } from '../fontlab/engine/anchors';
import { charOf } from '../fontlab/labUtils';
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

/** `onMarks` opens Features › Marks. */
export const AnchorsPanel = ({ project, apply, current, onMarks = null }) => {
  const t = useT();
  const g = project.glyphs[current];
  const list = [];
  (project.anchors || []).forEach(c => ['bases', 'marks'].forEach(role => { const at = c[role]?.[g.name]; if (at) list.push({ c, role, at }); }));
  // the places the font came with (its GPOS table), left out once they were taken over
  const found = useMemo(() => { try { return readFontAnchors(project.raw.GPOS); } catch { return []; } }, [project.raw.GPOS]);
  const nameOf = (gid) => { const x = project.glyphs[gid]; return x && !x.removed ? charOf(x) || x.name : null; };
  const some = (names) => `${names.slice(0, 4).join(' ')}${names.length > 4 ? '…' : ''}`;
  const has = (points, gid) => !!points?.[project.glyphs[gid]?.name];
  const own = found.flatMap((s, k) => {
    const mine = s.marks.get(current); const rows = [];
    if (mine) rows.push({ role: 'marks', cls: mine.cls, at: mine.at });
    (s.bases.get(current) || []).forEach((at, cls) => at && rows.push({ role: 'bases', cls, at }));
    return rows.flatMap((row) => {
      const marks = [...s.marks].filter(([gid, m]) => m.cls === row.cls && nameOf(gid)).map(([gid]) => gid); const letters = row.role === 'marks' ? [...s.bases].filter(([gid, l]) => l[row.cls] && nameOf(gid)).map(([gid]) => gid) : [];
      const taken = (project.anchors || []).some(c => c.kind === s.kind && has(c[row.role], current) && marks.every(gid => has(c.marks, gid)));
      return marks.length && !taken ? [{ ...row, key: `${k} ${row.role} ${row.cls}`, text: row.role === 'marks' ? some(letters.map(nameOf)) : some(marks.map(nameOf)) }] : [];
    });
  });
  const takeOver = () => apply((p) => {
    const taken = (c, role) => (p.anchors || []).some(x => x.kind === c.kind && x[role]?.[g.name] && Object.keys(c.marks).every(n => x.marks[n]));
    return anchorsFromFont(p).filter(c => (c.bases[g.name] && !taken(c, 'bases')) || (c.marks[g.name] && !taken(c, 'marks'))).reduce((q, c) => addAnchorClass(q, c), p);
  }, t('Took over the font’s mark positions'));
  const idle = list.filter(({ c, role }) => !Object.keys(c[role === 'marks' ? 'bases' : 'marks'] || {}).length);
  const link = 'text-brand-700 dark:text-brand-300 hover:underline';
  const where = onMarks ? <button type="button" onClick={onMarks} className={link}>{t('Features › Marks')}</button> : t('Features › Marks');
  return (
    <Panel id="anchors" title="Anchors" summary={list.length + own.length ? String(list.length + own.length) : ''} defaultOpen={list.length > 0}>
      {!list.length ? own.length === 0 && <p className="text-[11px] text-gray-500 dark:text-gray-400">{t('No anchors. Use the Anchor tool (Shift+A) to place one where marks should attach.')}</p> : (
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
      {idle.length > 0 && <p className="mt-1.5 text-[11px] text-amber-700 dark:text-amber-300">{t(idle[0].role === 'bases' ? 'No mark uses {n} yet. Open the mark, take the Anchor tool and click where it attaches, or add it in' : 'No letter has {n} yet. Open a letter, take the Anchor tool and click where this mark goes, or add it in', { n: `“${idle[0].c.name}”` })} {where}.</p>}
      {own.length > 0 && (
        <div className={cn('space-y-1 text-[11px] text-gray-500 dark:text-gray-400', list.length > 0 && 'mt-2 pt-2 border-t border-gray-100 dark:border-gray-800')}>
          <p>{t('Places the font came with:')}</p>
          <ul className="space-y-0.5">{own.slice(0, 8).map(o => <li key={o.key} className="flex gap-2"><span className={cn('flex-1 min-w-0 truncate', o.role === 'marks' ? 'text-violet-700 dark:text-violet-300' : 'text-red-700 dark:text-red-300')} title={o.role === 'marks' ? t('This mark attaches here') : t('Marks attach here')}>{o.role === 'marks' ? t('on {n}', { n: o.text }) : t('for {n}', { n: o.text })}</span><span className="tabular-nums">X {o.at[0]} Y {o.at[1]}</span></li>)}</ul>
          {own.length > 8 && <p>{t('and {n} more', { n: own.length - 8 })}</p>}
          <p><button type="button" onClick={takeOver} className={link}>{t('Change them here')}</button> · {where}</p>
        </div>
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

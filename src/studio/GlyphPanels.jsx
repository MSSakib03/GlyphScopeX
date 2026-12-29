// Inspector panels for the glyph being drawn, as in FontLab's Anchors and Guides panels: the places
// where marks attach, and the glyph's own guides. (Its layers are in LayersPanel.jsx.)

import React, { useMemo } from 'react';
import { Trash2 } from 'lucide-react';
import { cn } from '../utils/utils';
import { setMeta, setSource, sourceOf } from '../fontlab/engine/source';
import { addAnchorClass, anchorsFromFont, readFontAnchors, setAnchors } from '../fontlab/engine/anchors';
import { anchorWord } from './glyphWords';
import { isSlanted, guideThrough } from '../fontlab/engine/slantedGuides';
import { charOf } from '../fontlab/labUtils';
import { useT } from '../fontlab/i18n';
import NumberField from './NumberField';
import { Panel, IconBtn } from './ui';
import PartsPanel from './PartsPanel';

/** `onMarks` opens Forms › Marks. `seen`, `applySeen`: the font as the master in view draws it: the places are those one sees on its letter. */
export const AnchorsPanel = ({ project, apply, seen = project, applySeen = apply, current, onMarks = null }) => {
  const t = useT();
  const g = project.glyphs[current];
  const list = [];
  (seen.anchors || []).forEach(c => ['bases', 'marks'].forEach(role => { const at = c[role]?.[g.name]; if (at) list.push({ c, role, at }); }));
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
  const where = onMarks ? <button type="button" onClick={onMarks} className={link}>{t('Forms › Marks')}</button> : t('Forms › Marks');
  return (
    <Panel id="anchors" title="Anchors" summary={list.length + own.length ? String(list.length + own.length) : ''} defaultOpen={list.length > 0}>
      {!list.length ? own.length === 0 && <p className="text-[11px] text-gray-500 dark:text-gray-400">{t('No anchors. Use the Anchor tool to place one where marks should attach.')}</p> : (
        <ul className="space-y-1.5">
          {list.map(({ c, role, at }) => (
            <li key={`${c.id}${role}`} className="flex items-end gap-1.5">
              <span data-anchor-name className={cn('text-xs font-medium w-[4.75rem] shrink-0 break-words leading-tight pb-1', role === 'marks' ? 'text-violet-700 dark:text-violet-300' : 'text-red-700 dark:text-red-300')} title={`${c.name}: ${role === 'marks' ? t('This mark attaches here') : t('Marks attach here')}`}>{role === 'marks' ? `_${anchorWord(c.name, list.map(x => x.c.name))}` : anchorWord(c.name, list.map(x => x.c.name))}</span>
              <NumberField label="X" ariaLabel={`X of the anchor ${c.name}`} value={at[0]} onChange={(v) => applySeen((p) => setAnchors(p, c.id, role, [[g.name, [v, at[1]]]]), t('Moved an anchor'))} className="flex-1" />
              <NumberField label="Y" ariaLabel={`Y of the anchor ${c.name}`} value={at[1]} onChange={(v) => applySeen((p) => setAnchors(p, c.id, role, [[g.name, [at[0], v]]]), t('Moved an anchor'))} className="flex-1" />
              <IconBtn icon={Trash2} label="Remove the anchor" onClick={() => applySeen((p) => setAnchors(p, c.id, role, [[g.name, null]]), t('Removed an anchor'))} className="w-6 h-6 mb-0.5" size={13} />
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
      {!guides.length && <p className="text-[11px] text-gray-500 dark:text-gray-400">{t('Drag from a ruler to make a guide; drag it back onto the ruler to remove it. For one at an angle, right-click the canvas or press long: Slanted guide here.')}</p>}
      <ul className="space-y-1.5">
        {guides.map((gd, i) => {
          const axis = Number.isFinite(gd.y) ? 'y' : 'x'; const slanted = isSlanted(gd); const put = (to) => setList(guides.map((x, k) => (k === i ? { ...x, ...to } : x)), t('Moved a guide'));
          return (
            <li key={i} className="flex items-end gap-1.5">
              {slanted ? <><NumberField label={t('Angle °')} round={false} value={gd.angle} onChange={v => put(guideThrough(...gd.through, v))} className="flex-1" /><NumberField label="X" value={gd.through[0]} onChange={v => put({ through: [v, gd.through[1]] })} className="flex-1" /><NumberField label="Y" value={gd.through[1]} onChange={v => put({ through: [gd.through[0], v] })} className="flex-1" /></> : <NumberField label={axis === 'y' ? t('Level at y') : t('Upright at x')} value={gd[axis]} onChange={(v) => setList(guides.map((x, k) => (k === i ? { ...x, [axis]: v } : x)), t('Moved a guide'))} className="flex-1" />}
              <button type="button" onClick={() => apply((p) => {
                const settings = sourceOf(p).settings || {};
                const font = [...(settings.guides || []), { ...(slanted ? { through: gd.through, angle: gd.angle } : { [axis]: gd[axis] }), label: gd.name || 'Guide' }];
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

export const PartsLibraryPanel = ({ project, apply, current, pointSel, onOpenGlyph = null, main = true }) => (
  <Panel id="parts" title="Parts library" defaultOpen={false}>
    <PartsPanel project={project} apply={apply} current={current} pointSel={pointSel} onOpenGlyph={onOpenGlyph} main={main} />
  </Panel>
);

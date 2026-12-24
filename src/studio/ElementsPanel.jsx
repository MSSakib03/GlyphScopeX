// Two of FontLab's panels at the right: Layers & Masters (which version of the glyph is drawn)
// and Elements (every shape of the glyph as a row: pick it, order it, copy it, remove it).

import React, { useMemo } from 'react';
import { ArrowDown, ArrowUp, Copy, Trash2, Plus, Link2 } from 'lucide-react';
import { cn, plural } from '../utils/utils';
import { useT } from '../fontlab/i18n';
import { boundsOfContours, contoursToPath, signedArea, wrongDirection } from '../fontlab/engine/outline';
import { resolveContours } from '../fontlab/engine/project';
import { setOutline } from '../fontlab/engine/edits';
import { keysOfContours, pickedContours } from '../fontlab/engine/canvasOps';
import { glyphMasterStatus } from '../fontlab/engine/masters';
import { Panel, IconBtn } from './ui';

const Shape = ({ contours, className }) => {
  const b = boundsOfContours(contours);
  if (!b) return <span className={className} />;
  const w = Math.max(1, b.xMax - b.xMin); const h = Math.max(1, b.yMax - b.yMin); const m = Math.max(w, h) * 0.08;
  return <svg viewBox={`${b.xMin - m} ${-b.yMax - m} ${w + 2 * m} ${h + 2 * m}`} className={className} aria-hidden="true"><path d={contoursToPath(contours, 0)} transform="scale(1,-1)" fill="currentColor" /></svg>;
};

export const MastersPanel = ({ project, current, info, master, onMaster, onManage }) => {
  const t = useT();
  const status = useMemo(() => (current !== null ? glyphMasterStatus(project, current) : {}), [project, current]);
  return (
    <Panel id="masters" title="Layers & masters" summary={master || info.mainName} actions={<IconBtn icon={Plus} label="Add or change masters" onClick={onManage} className="w-6 h-6" size={13} />}>
      <ul className="-mx-1">
        {info.all.map((m) => {
          const on = (m.main && !master) || m.name === master;
          return (
            <li key={m.name}>
              <button type="button" onClick={() => onMaster(m.main ? null : m.name)} aria-pressed={on} className={cn('w-full flex items-center gap-2 px-2 h-7 rounded-md text-left text-xs', on ? 'bg-brand-600 text-white dark:bg-brand-500' : 'text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800')}>
                <span className="flex-1 truncate">{m.name}</span>
                {!m.main && status[m.name] === 'differs' && <span className={on ? 'text-white/80' : 'text-amber-700 dark:text-amber-400'} title={t('Its points don’t match the main master')}>≠</span>}
              </button>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
};

export const ElementsPanel = ({ project, apply, current, pointSel, setPointSel, onOpenGlyph }) => {
  const t = useT();
  const g = project.glyphs[current];
  const picked = new Set(pickedContours(pointSel));
  const edit = (fn, label) => apply(p => setOutline(p, current, { contours: fn(p.glyphs[current].contours) }), label);
  const swap = (i, d) => { edit((cs) => { const n = cs.slice(); [n[i], n[i + d]] = [n[i + d], n[i]]; return n; }, 'Changed the order of shapes'); setPointSel(keysOfContours(g.contours.map((_, k) => (k === i + d ? g.contours[i] : k === i ? g.contours[i + d] : g.contours[k])), [i + d])); };
  const parts = g.components || [];
  const free = useMemo(() => new Set(wrongDirection(g.contours)), [g.contours]); // drawn the other way round with nothing about them: shapes, not holes
  return (
    <Panel id="elements" title="Elements" summary={parts.length ? plural(parts.length, 'part') : plural(g.contours.length, 'contour')}>
      {!parts.length && !g.contours.length && <p className="text-[11px] text-gray-500 dark:text-gray-400">{t('Nothing drawn yet.')}</p>}
      {parts.length > 0 && (
        <ul className="-mx-1">
          {parts.map((c, i) => (
            <li key={i}><button type="button" onClick={() => onOpenGlyph(c.glyph)} title={t('Draw this part')} className="w-full flex items-center gap-2 px-2 h-9 rounded-md text-left text-xs text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800">
              <Shape contours={resolveContours(project, c.glyph)} className="w-7 h-7 shrink-0" /><span className="flex-1 truncate">{project.glyphs[c.glyph]?.name}</span><Link2 size={12} className="text-sky-500" /><span className="text-[10px] text-gray-500 dark:text-gray-400 tabular-nums">{c.dx}, {c.dy}</span>
            </button></li>
          ))}
        </ul>
      )}
      <ul className="-mx-1 max-h-64 overflow-y-auto custom-scrollbar">
        {g.contours.map((c, i) => {
          const on = picked.has(i); const hole = signedArea(c) > 0 && !free.has(i);
          return (
            <li key={i} className={cn('group flex items-center rounded-md', on ? 'bg-brand-100 dark:bg-brand-900' : 'hover:bg-gray-100 dark:hover:bg-gray-800')}>
              <button type="button" onClick={(e) => { const keys = keysOfContours(g.contours, [i]); setPointSel(e.shiftKey || e.ctrlKey || e.metaKey ? (on ? new Set([...pointSel].filter(k => !keys.has(k))) : new Set([...pointSel, ...keys])) : keys); }} aria-pressed={on} className="flex-1 min-w-0 flex items-center gap-2 pl-2 h-9 text-left text-xs text-gray-700 dark:text-gray-200">
                <Shape contours={[c]} className={cn('w-7 h-7 shrink-0', hole && 'text-gray-300 dark:text-gray-600')} />
                <span className="flex-1 truncate">{hole ? t('Hole') : t('Shape')} {i + 1}</span><span className="text-[10px] text-gray-500 dark:text-gray-400 tabular-nums pr-1">{c.filter(p => p.on).length}</span>
              </button>
              <span className="hidden group-hover:flex group-focus-within:flex pr-1">
                <IconBtn icon={ArrowUp} label="Move up" disabled={i === 0} onClick={() => swap(i, -1)} className="w-6 h-6" size={12} />
                <IconBtn icon={ArrowDown} label="Move down" disabled={i === g.contours.length - 1} onClick={() => swap(i, 1)} className="w-6 h-6" size={12} />
                <IconBtn icon={Copy} label="Duplicate" onClick={() => { edit(cs => [...cs, c.map(p => ({ ...p, x: p.x + 20, y: p.y + 20 }))], 'Copied a shape'); }} className="w-6 h-6" size={12} />
                <IconBtn icon={Trash2} label="Delete" onClick={() => { edit(cs => cs.filter((_, k) => k !== i), 'Deleted a shape'); setPointSel(new Set()); }} className="w-6 h-6" size={12} />
              </span>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
};

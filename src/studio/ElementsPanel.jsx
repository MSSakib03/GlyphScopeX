// The Masters panel at the right (which version of the glyph is drawn), and the small picture of a shape
// that the lists of shapes show (LayersPanel.jsx).

import React, { useMemo } from 'react';
import { Plus } from 'lucide-react';
import { cn } from '../utils/utils';
import { useT } from '../fontlab/i18n';
import { boundsOfContours, contoursToPath } from '../fontlab/engine/outline';
import { glyphMasterStatus } from '../fontlab/engine/masters';
import { Panel, IconBtn } from './ui';
import { Variations } from './CanvasWidgets';

/** Contours as a small picture. `within`: the whole they are a part of, pale around them and in the same frame, so that one sees which part it is. */
export const Shape = ({ contours, within = null, className, style }) => {
  const b = boundsOfContours(within || contours);
  if (!b) return <span className={className} />;
  const w = Math.max(1, b.xMax - b.xMin); const h = Math.max(1, b.yMax - b.yMin); const m = Math.max(w, h) * 0.08;
  return <svg viewBox={`${b.xMin - m} ${-b.yMax - m} ${w + 2 * m} ${h + 2 * m}`} className={className} style={style} aria-hidden="true">{within && <path d={contoursToPath(within, 0)} transform="scale(1,-1)" fill="currentColor" opacity={0.22} />}<path d={contoursToPath(contours, 0)} transform="scale(1,-1)" fill="currentColor" /></svg>;
};

export const MastersPanel = ({ project, current, info, master, onMaster, onManage }) => {
  const t = useT();
  const status = useMemo(() => (current !== null ? glyphMasterStatus(project, current) : {}), [project, current]);
  return (
    <Panel id="masters" title="Masters" defaultOpen={info.all.length > 1} summary={master || info.mainName} actions={<IconBtn icon={Plus} label="Add or change masters" onClick={onManage} className="w-6 h-6 [@media(pointer:coarse)]:w-10 [@media(pointer:coarse)]:h-10" size={13} />}>
      <ul className="-mx-1">
        {info.all.map((m) => {
          const on = (m.main && !master) || m.name === master;
          return (
            <li key={m.name}>
              <button type="button" onClick={() => onMaster(m.main ? null : m.name)} aria-pressed={on} className={cn('w-full flex items-center gap-2 px-2 h-8 [@media(pointer:coarse)]:h-10 rounded-md text-left text-xs', on ? 'bg-brand-600 text-onpress dark:bg-brand-600' : 'text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800')}>
                <span className="flex-1 truncate">{m.name}</span>
                {!m.main && status[m.name] === 'differs' && <span className={on ? 'text-white/80' : 'text-amber-700 dark:text-amber-400'} title={t('Its points don’t match the main master')}>≠</span>}
              </button>
            </li>
          );
        })}
      </ul>
      {info.masters?.length > 0 && current !== null && (project.glyphs[current]?.contours?.length > 0 || project.glyphs[current]?.components?.length > 0) && <Variations project={project} gid={current} />}
    </Panel>
  );
};

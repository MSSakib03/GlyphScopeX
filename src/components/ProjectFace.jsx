// A project as it looks in a list: its own letters, or the first letter of its name while none is drawn.
import React from 'react';
import { LoaderCircle } from 'lucide-react';
import { cn } from '../utils/utils';

const ProjectFace = ({ pr, opening = false, className }) => {
  const f = pr.face; const pad = f?.d ? Math.max(f.w, f.h) * 0.04 : 0;
  return (
    <span aria-hidden="true" className={cn('flex items-center justify-center overflow-hidden bg-gray-100/80 dark:bg-gray-950/60 text-gray-900 dark:text-gray-100 group-hover:text-brand-700 dark:group-hover:text-brand-300 transition-colors', className)}>
      {opening ? <LoaderCircle size={22} className="animate-spin" /> : f?.d ? <svg viewBox={`${-pad} ${-pad} ${f.w + 2 * pad} ${f.h + 2 * pad}`} className="w-3/4 h-1/2" fill="currentColor"><path d={f.d} /></svg>
        : <span className="text-4xl font-semibold text-gray-400 dark:text-gray-600">{[...(pr.name || '').trim()][0]?.toUpperCase() || '?'}</span>}
    </span>
  );
};
export default ProjectFace;

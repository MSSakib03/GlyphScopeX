// A project as it looks in a list: its own letters, or the first letter of its name while none is drawn.
import React from 'react';
import { LoaderCircle } from 'lucide-react';
import { cn } from '../utils/utils';

const ProjectFace = ({ pr, opening = false, small = false, className }) => {
  const f = pr.face; const pad = f?.d ? Math.max(f.w, f.h) * 0.01 : 0;
  return (
    <span aria-hidden="true" className={cn('flex items-center justify-center overflow-hidden bg-paper text-ink', className)}>
      {opening ? <LoaderCircle size={small ? 16 : 24} className="animate-spin" /> : f?.d ? <svg viewBox={`${-pad} ${-pad} ${f.w + 2 * pad} ${f.h + 2 * pad}`} className={small ? 'h-5 w-10' : 'h-11 w-[78%] 2xl:h-[52px]'} fill="currentColor"><path d={f.d} /></svg>
        : <span className={cn('font-semibold text-edge', small ? 'text-lg' : 'text-4xl')}>{[...(pr.name || '').trim()][0]?.toUpperCase() || '?'}</span>}
    </span>
  );
};
export default ProjectFace;

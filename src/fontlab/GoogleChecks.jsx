// The checks for Google Fonts in Problems: a switch, and their list while it is on (engine/googleChecks.js).

import React, { useEffect, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { cn, plural } from '../utils/utils';
import { useWorked } from '../studio/useWorked';
import { googleChecking } from './engine/googleChecks';
import { loadPathOps, pathOpsReady } from './engine/pathops';
import { panelCls } from './labUtils';
import IssueCard from './IssueCard';

const List = ({ project, use, family, onShowGlyphs }) => {
  // (overlaps are looked for once the shape tools have come; without them the rest is still told)
  const [tools, setTools] = useState(pathOpsReady); useEffect(() => { let off = false; if (!tools) loadPathOps().then(() => { if (!off) setTools(true); }).catch(() => {}); return () => { off = true; }; }, [tools]);
  const [found] = useWorked(() => googleChecking(project), [project, tools]);
  if (!found) return <p role="status" className="text-xs text-gray-600 dark:text-gray-400">Checking…</p>;
  const { issues, passed } = found;
  return (
    <div className="space-y-2">
      <p role="status" data-google={issues.length} className={cn('flex items-start gap-2 text-sm', issues.length ? 'text-gray-800 dark:text-gray-200' : 'text-emerald-700 dark:text-emerald-400')}>{!issues.length && <CheckCircle2 size={16} className="shrink-0 mt-0.5" />}{issues.length ? `${plural(issues.length, 'thing')} to put right, ${passed.length} as they should be.` : `All ${passed.length} are as they should be.`}</p>
      <ul className="space-y-2" aria-label="For Google Fonts">{issues.map(issue => <IssueCard key={issue.id} issue={issue} project={project} family={family} use={use} onShowGlyphs={onShowGlyphs} />)}</ul>
      {passed.length > 0 && <details className="text-xs text-gray-600 dark:text-gray-400"><summary className="cursor-pointer [@media(pointer:coarse)]:py-2.5">As they should be: {passed.length}</summary><p className="mt-1">{passed.join(' · ')}</p></details>}
    </div>
  );
};

const GoogleChecks = ({ on, setOn, ...rest }) => (
  <section aria-label="Checks for Google Fonts" className="space-y-2">
    <label className={cn(panelCls, 'p-4 flex items-start gap-2.5 cursor-pointer')}>
      <input type="checkbox" checked={on} onChange={e => setOn(e.target.checked)} className="mt-0.5 rounded text-brand-600" />
      <span className="min-w-0"><span className="block text-sm font-semibold text-gray-900 dark:text-white">Check for Google Fonts too</span><span className="block text-xs text-gray-600 dark:text-gray-400">For a font you want to send in: names, licence, version, line spacing and what else can be read from the font. This is GlyphScopeX’s own list; Google Fonts runs its own checks and looks at every font itself.</span></span>
    </label>
    {on && <List {...rest} />}
  </section>
);
export default GoogleChecks;
